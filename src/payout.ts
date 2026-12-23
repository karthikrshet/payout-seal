import { SealError } from './errors.ts';
import { exponentOf } from './money.ts';

export interface Payout {
  /** Unique within the file, for example the end-to-end id. */
  readonly id: string;
  readonly payeeName: string;
  /** IBAN or account number, without spaces, upper case. */
  readonly account: string;
  /** BIC, routing number, sort code or IFSC. Empty when the file has none. */
  readonly bank: string;
  readonly amountMinor: bigint;
  readonly currency: string;
  readonly reference: string;
}

/** Order used for hashing. */
export const PAYOUT_FIELDS = ['id', 'payeeName', 'account', 'bank', 'amountMinor', 'currency', 'reference'] as const;
export type PayoutField = (typeof PAYOUT_FIELDS)[number];
