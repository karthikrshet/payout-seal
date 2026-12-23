import { randomBytes, randomUUID, type KeyObject } from 'node:crypto';
import { encodeFields, hashFields, sha256 } from './encoding.ts';
import { SealError } from './errors.ts';
import { parseFile, type FormatName, type ParsedFile } from './formats/index.ts';
import { exportPublicKey, isSigned, signBytes } from './keys.ts';
import { merkleRoot } from './merkle.ts';
import { PAYOUT_FIELDS, totals, type Payout, type PayoutField } from './payout.ts';
import { approvalsNeeded, checkPolicy, findPerson, policyFingerprint, type Policy } from './policy.ts';
import { findWarnings, type PayeeBook, type Warning } from './warnings.ts';

export interface SealedRow {
  readonly id: string;
  /** Random per row, so hashes of short account numbers cannot be looked up. */
  readonly salt: string;
  /** One salted hash per field, so a change can be named exactly. */
  readonly fields: Readonly<Record<PayoutField, string>>;
}

export interface Approval {
  readonly approver: string;
  readonly approvedAt: number;
  readonly signature: string;
}

export interface Seal {
  readonly version: 1;
  readonly sealId: string;
  readonly createdAt: number;
  readonly maker: string;
  readonly file: { readonly name: string; readonly format: FormatName; readonly sha256: string };
  readonly totals: Readonly<Record<string, string>>;
  readonly root: string;
  readonly rows: readonly SealedRow[];
  readonly debtors: readonly string[];
  readonly warnings: readonly Warning[];
  readonly policy: string;
  readonly makerSignature: string;
  readonly approvals: readonly Approval[];
}

function sealRow(payout: Payout, salt: string): SealedRow {
  const fields = Object.fromEntries(PAYOUT_FIELDS.map((field) => [
    field, hashFields('field', [salt, field, String(payout[field])]).toString('base64url'),
  ])) as Record<PayoutField, string>;
  return { id: payout.id, salt, fields };
}

/** Bytes of one row that go into the Merkle tree. */
export function rowBytes(row: SealedRow): Buffer {
  return encodeFields([row.id, row.salt, ...PAYOUT_FIELDS.map((field) => row.fields[field])]);
}

const byId = <T extends { id: string }>(items: readonly T[]): T[] => [...items].sort((a, b) => (a.id < b.id ? -1 : 1));

type Unsigned = Omit<Seal, 'makerSignature' | 'approvals'>;

function statement(seal: Unsigned): Buffer {
  const totalEntries = Object.entries(seal.totals);
  return encodeFields([
    'payout-seal/statement/v1', seal.sealId, String(seal.createdAt), seal.maker,
    seal.file.name, seal.file.format, seal.file.sha256,
    String(totalEntries.length), ...totalEntries.flat(),
    seal.root, String(seal.rows.length),
    String(seal.debtors.length), ...seal.debtors,
    String(seal.warnings.length), ...seal.warnings.flatMap(({ kind, payoutId, text }) => [kind, payoutId, text]),
    seal.policy,
  ]);
}

const approvalBytes = (seal: Unsigned, approver: string, approvedAt: number): Buffer =>
  encodeFields(['payout-seal/approval/v1', statement(seal), approver, String(approvedAt)]);

function checkDebtors(debtors: readonly string[], policy: Policy): void {
  const unknown = policy.debtors ? debtors.filter((debtor) => !policy.debtors!.includes(debtor)) : [];
  if (unknown.length > 0) {
    throw new SealError('NOT_ALLOWED', 'The file takes money from an account the policy does not list', unknown);
  }
}

function checkKey(key: KeyObject, publicKey: string, id: string): void {
  if (exportPublicKey(key) !== publicKey) throw new SealError('INVALID_KEY', `This key does not belong to ${id}`);
}

const totalsOf = (payouts: readonly Payout[]): Record<string, string> =>
  Object.fromEntries([...totals(payouts)].map(([currency, sum]) => [currency, sum.toString()]));

function warningsOf(parsed: ParsedFile, book: PayeeBook): Warning[] {
  return [
    ...findWarnings(byId(parsed.payouts), book),
    ...parsed.unread.map((item): Warning => ({
      kind: 'UNREAD_DATA', payoutId: '', text: `The file has a ${item} that was not checked`,
    })),
  ];
}

export interface CreateSealInput {
  bytes: Uint8Array;
  fileName: string;
  policy: Policy;
  maker: { id: string; key: KeyObject };
  payeeBook?: PayeeBook;
  now?: number;
}

export function createSeal({ bytes, fileName, policy, maker, payeeBook = {}, now = Date.now() }: CreateSealInput): Seal {
  checkPolicy(policy);
  checkKey(maker.key, findPerson(policy, maker.id, 'maker').publicKey, maker.id);
  const parsed = parseFile(bytes);
  checkDebtors(parsed.debtors, policy);
  const payouts = byId(parsed.payouts);
  const rows = payouts.map((payout) => sealRow(payout, randomBytes(16).toString('base64url')));
  const unsigned: Unsigned = {
    version: 1,
    sealId: randomUUID(),
    createdAt: now,
    maker: maker.id,
    file: { name: fileName, format: parsed.format, sha256: sha256(bytes).toString('base64url') },
    totals: totalsOf(payouts),
    root: merkleRoot(rows.map(rowBytes)).toString('base64url'),
    rows,
    debtors: parsed.debtors,
    warnings: warningsOf(parsed, payeeBook),
    policy: policyFingerprint(policy),
  };
  needed(unsigned, policy);
  return { ...unsigned, makerSignature: signBytes(statement(unsigned), maker.key), approvals: [] };
}

export function needed(seal: Unsigned, policy: Policy): number {
  const sums = new Map(Object.entries(seal.totals).map(([currency, sum]) => [currency, BigInt(sum)]));
  return approvalsNeeded(policy, sums, seal.warnings.some(({ kind }) => kind === 'BANK_DETAILS_CHANGED'));
}

export function describeChanges(seal: Seal, payouts: readonly Payout[]): string[] {
  const now = new Map(payouts.map((payout) => [payout.id, payout]));
  const changes: string[] = [];
  for (const row of seal.rows) {
    const payout = now.get(row.id);
    now.delete(row.id);
    if (!payout) {
      changes.push(`${row.id}: removed`);
      continue;
    }
    const current = sealRow(payout, row.salt);
    const fields = PAYOUT_FIELDS.filter((field) => current.fields[field] !== row.fields[field]);
    if (fields.length > 0) changes.push(`${row.id}: ${fields.map((field) => LABELS[field]).join(', ')} changed`);
  }
  for (const id of now.keys()) changes.push(`${id}: added`);
  return changes;
}

const LABELS: Readonly<Record<PayoutField, string>> = {
  id: 'id', payeeName: 'payee name', account: 'account', bank: 'bank code',
  amountMinor: 'amount', currency: 'currency', reference: 'reference',
};

function checkSeal(seal: Seal, policy: Policy): void {
  checkPolicy(policy);
  if (seal?.version !== 1 || !Array.isArray(seal.rows) || !Array.isArray(seal.approvals)) {
    throw new SealError('INVALID_SEAL', 'This is not a payout-seal file');
  }
  if (seal.policy !== policyFingerprint(policy)) {
    throw new SealError('NOT_ALLOWED', 'The seal was made under a different policy');
  }
  const maker = findPerson(policy, seal.maker, 'maker');
  let root: string;
  let signed: boolean;
  try {
    root = merkleRoot(seal.rows.map(rowBytes)).toString('base64url');
    signed = isSigned(statement(seal), seal.makerSignature, maker.publicKey);
  } catch {
    throw new SealError('INVALID_SEAL', 'The seal file is damaged');
  }
  if (root !== seal.root) throw new SealError('BAD_SIGNATURE', 'The rows in the seal were edited');
  if (!signed) throw new SealError('BAD_SIGNATURE', `The signature of ${seal.maker} does not match`);
}

export type Match = 'exact' | 'converted';

/**
 * `exact`: the same bytes that were approved. `converted`: another file with
 * the same payouts, for example a bank file generated from an approved CSV.
 */
function compareFile(seal: Seal, bytes: Uint8Array, policy: Policy, allowConverted: boolean): { match: Match; parsed: ParsedFile } {
  const parsed = parseFile(bytes);
  // Checked even when the bytes are identical: a dishonest maker could seal
  // rows or totals that differ from the file the approvers looked at.
  const changes = describeChanges(seal, parsed.payouts);
  if (changes.length > 0) throw new SealError('CONTENT_CHANGED', 'The payouts are not the ones that were approved', changes);
  if (JSON.stringify(totalsOf(parsed.payouts)) !== JSON.stringify(seal.totals)) {
    throw new SealError('INVALID_SEAL', 'The totals in the seal do not match the file');
  }
  if (sha256(bytes).toString('base64url') === seal.file.sha256) return { match: 'exact', parsed };
  if (!allowConverted) {
    throw new SealError('CONTENT_CHANGED', 'The payouts match, but the file itself is different', [
      'If this is a bank file made from the approved one, verify it as a converted file',
    ]);
  }
  if (parsed.unread.length > 0) {
    throw new SealError('NOT_COVERED', 'The converted file has data nobody approved', parsed.unread);
  }
  const debtors = parsed.debtors.filter((debtor) => !seal.debtors.includes(debtor) && !policy.debtors?.includes(debtor));
  if (debtors.length > 0) {
    throw new SealError('NOT_COVERED', 'The converted file takes money from an account nobody approved', debtors);
  }
  return { match: 'converted', parsed };
}

export interface ApproveInput {
  seal: Seal;
  /** The file itself: approvers sign what they can see, never only a hash. */
  bytes: Uint8Array;
  policy: Policy;
  approver: { id: string; key: KeyObject };
  /** The approver's own payee book, so a maker cannot leave out warnings. */
  payeeBook?: PayeeBook;
  now?: number;
}

export function approve({ seal, bytes, policy, approver, payeeBook = {}, now = Date.now() }: ApproveInput): Seal {
  checkSeal(seal, policy);
  const { parsed } = compareFile(seal, bytes, policy, false);
  const missing = warningsOf(parsed, payeeBook).filter(({ text }) => !seal.warnings.some((warning) => warning.text === text));
  if (missing.length > 0) {
    throw new SealError('NOT_COVERED', 'The maker left out warnings', missing.map(({ text }) => text));
  }
  const person = findPerson(policy, approver.id, 'approver');
  checkKey(approver.key, person.publicKey, approver.id);
  if (approver.id === seal.maker) throw new SealError('NOT_ALLOWED', 'The maker cannot approve their own file');
  if (seal.approvals.some((approval) => approval.approver === approver.id)) {
    throw new SealError('NOT_ALLOWED', `${approver.id} has already approved this file`);
  }
  const signature = signBytes(approvalBytes(seal, approver.id, now), approver.key);
  return { ...seal, approvals: [...seal.approvals, { approver: approver.id, approvedAt: now, signature }] };
}

function checkApprovals(seal: Seal, policy: Policy): void {
  const seen = new Set<string>();
  for (const { approver, approvedAt, signature } of seal.approvals) {
    const person = findPerson(policy, approver, 'approver');
    if (approver === seal.maker) throw new SealError('NOT_ALLOWED', 'The maker approved their own file');
    if (seen.has(approver)) throw new SealError('BAD_SIGNATURE', `${approver} is counted twice`);
    seen.add(approver);
    if (!isSigned(approvalBytes(seal, approver, approvedAt), signature, person.publicKey)) {
      throw new SealError('BAD_SIGNATURE', `The approval of ${approver} does not match`);
    }
  }
}

export interface VerifyInput {
  seal: Seal;
  bytes: Uint8Array;
  policy: Policy;
  /** Accept a different file format with the same payouts. */
  allowConverted?: boolean;
  now?: number;
}

export interface Verified {
  readonly match: Match;
  readonly approvers: readonly string[];
  readonly payouts: readonly Payout[];
}

export function verifyFile({ seal, bytes, policy, allowConverted = false, now = Date.now() }: VerifyInput): Verified {
  checkSeal(seal, policy);
  const { match, parsed } = compareFile(seal, bytes, policy, allowConverted);
  checkApprovals(seal, policy);
  const required = needed(seal, policy);
  if (seal.approvals.length < required) {
    throw new SealError('NEEDS_APPROVAL', `Needs ${required} approvals, has ${seal.approvals.length}`);
  }
  if (now > seal.createdAt + policy.validHours * 3_600_000) {
    throw new SealError('EXPIRED', `The seal is older than ${policy.validHours} hours`);
  }
  return { match, approvers: seal.approvals.map(({ approver }) => approver), payouts: parsed.payouts };
}
