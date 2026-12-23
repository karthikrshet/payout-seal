import { maskAccount, type Payout } from './payout.ts';

/** Payees paid before, keyed by name. */
export interface PayeeBook {
  readonly [name: string]: { readonly account: string; readonly bank: string };
}

const keyOf = (name: string): string => name.normalize('NFKC').toLowerCase();

export function rememberPayees(book: PayeeBook, payouts: readonly Payout[]): PayeeBook {
  const entries = payouts.map(({ payeeName, account, bank }) => [keyOf(payeeName), { account, bank }]);
  return { ...book, ...Object.fromEntries(entries) as PayeeBook };
}

export type WarningKind = 'BANK_DETAILS_CHANGED' | 'NEW_PAYEE' | 'SHARED_ACCOUNT' | 'POSSIBLE_DUPLICATE' | 'UNREAD_DATA';

export interface Warning {
  readonly kind: WarningKind;
  readonly payoutId: string;
  readonly text: string;
}
