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
