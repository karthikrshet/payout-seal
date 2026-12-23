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

function compareWithBook(payout: Payout, book: PayeeBook): Warning | undefined {
  const key = keyOf(payout.payeeName);
  const known = Object.hasOwn(book, key) ? book[key] : undefined;
  if (!known) return { kind: 'NEW_PAYEE', payoutId: payout.id, text: `${payout.payeeName} has not been paid before` };
  if (known.account === payout.account && known.bank === payout.bank) return undefined;
  return {
    kind: 'BANK_DETAILS_CHANGED',
    payoutId: payout.id,
    text: `${payout.payeeName} was paid on ${maskAccount(known.account)} before, now ${maskAccount(payout.account)}`,
  };
}
