import { SealError } from './errors.ts';
import { hashFields } from './encoding.ts';
import { importPublicKey } from './keys.ts';
import { parseAmount } from './money.ts';

export interface Person {
  readonly id: string;
  readonly publicKey: string;
  readonly roles: ReadonlyArray<'maker' | 'approver'>;
}

export interface Tier {
  readonly currency: string;
  /** Applies when the batch total is above this decimal amount. */
  readonly above: string;
  readonly approvals: number;
}

export interface Policy {
  readonly version: 1;
  readonly people: readonly Person[];
  readonly tiers: readonly Tier[];
  /** Approvals needed when a known payee has new bank details. */
  readonly approvalsForChangedBankDetails: number;
  /** Hours an approved file may wait before release. */
  readonly validHours: number;
  /** Accounts the money may come from. Leave out to skip this check. */
  readonly debtors?: readonly string[];
}

function checkPeople(people: readonly Person[]): number {
  const invalid = (reason: string): never => {
    throw new SealError('INVALID_POLICY', reason);
  };
  if (!Array.isArray(people)) invalid('people must be a list');
  if (new Set(people.map(({ id }) => id)).size !== people.length) invalid('Two people have the same id');
  // One person with two names could otherwise approve twice.
  if (new Set(people.map(({ publicKey }) => publicKey)).size !== people.length) invalid('Two people share a key');
  for (const person of people) {
    if (!/^[\w.@-]{1,64}$/.test(person.id)) invalid(`"${person.id}" is not a valid person id`);
    if (!Array.isArray(person.roles) || person.roles.length === 0) invalid(`${person.id} has no role`);
    try {
      importPublicKey(person.publicKey);
    } catch {
      invalid(`The public key of ${person.id} is not valid`);
    }
  }
  return people.filter(({ roles }) => roles.includes('approver')).length;
}

export function checkPolicy(policy: Policy): Policy {
  const invalid = (reason: string): never => {
    throw new SealError('INVALID_POLICY', reason);
  };
  if (policy?.version !== 1) invalid('Unsupported policy version');
  const approvers = checkPeople(policy.people);
  const reachable = (count: number): boolean => Number.isInteger(count) && count >= 1 && count <= approvers;
  if (!Array.isArray(policy.tiers) || policy.tiers.length === 0) invalid('At least one tier is required');
  for (const tier of policy.tiers) {
    parseAmount(tier.above, tier.currency, true);
    if (!reachable(tier.approvals)) invalid(`A ${tier.currency} tier needs between 1 and ${approvers} approvals`);
  }
  if (!reachable(policy.approvalsForChangedBankDetails)) invalid('approvalsForChangedBankDetails cannot be reached');
  if (!(policy.validHours > 0 && policy.validHours <= 168)) invalid('validHours must be between 0 and 168');
  return policy;
}

/** A currency without a tier is refused instead of slipping through. */
export function approvalsNeeded(policy: Policy, totals: ReadonlyMap<string, bigint>, bankDetailsChanged: boolean): number {
  let needed = bankDetailsChanged ? policy.approvalsForChangedBankDetails : 1;
  for (const [currency, total] of totals) {
    const matching = policy.tiers.filter((tier) =>
      tier.currency === currency && total > parseAmount(tier.above, currency, true));
    if (matching.length === 0) throw new SealError('NOT_ALLOWED', `The policy does not allow payouts in ${currency}`);
    needed = Math.max(needed, ...matching.map(({ approvals }) => approvals));
  }
  return needed;
}

export function policyFingerprint(policy: Policy): string {
  return hashFields('policy', [
    ...policy.people.flatMap(({ id, publicKey, roles }) => [id, publicKey, roles.join(',')]),
    'tiers', ...policy.tiers.flatMap(({ currency, above, approvals }) => [currency, above, String(approvals)]),
    'rules', String(policy.approvalsForChangedBankDetails), String(policy.validHours),
    'debtors', policy.debtors ? 'listed' : 'any', ...(policy.debtors ?? []),
  ]).toString('base64url');
}

export function findPerson(policy: Policy, id: string, role: 'maker' | 'approver'): Person {
  const person = policy.people.find((candidate) => candidate.id === id);
  if (!person?.roles.includes(role)) throw new SealError('NOT_ALLOWED', `${id} is not ${role === 'maker' ? 'a maker' : 'an approver'} in this policy`);
  return person;
}
