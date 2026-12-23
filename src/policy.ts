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
