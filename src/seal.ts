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
