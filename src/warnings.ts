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

export function findWarnings(payouts: readonly Payout[], book: PayeeBook): Warning[] {
  const warnings: Warning[] = [];
  const owners = new Map<string, string>();
  const paid = new Map<string, string>();
  for (const payout of payouts) {
    const { id, payeeName, account, bank, amountMinor, currency } = payout;
    const changed = compareWithBook(payout, book);
    if (changed) warnings.push(changed);

    const owner = owners.get(`${bank}/${account}`);
    if (owner !== undefined && keyOf(owner) !== keyOf(payeeName)) {
      warnings.push({ kind: 'SHARED_ACCOUNT', payoutId: id, text: `${payeeName} and ${owner} use the same account` });
    }
    owners.set(`${bank}/${account}`, payeeName);

    const same = `${bank}/${account}/${amountMinor}/${currency}`;
    const earlier = paid.get(same);
    if (earlier !== undefined) {
      warnings.push({ kind: 'POSSIBLE_DUPLICATE', payoutId: id, text: `Same account and amount as ${earlier}` });
    }
    paid.set(same, id);
  }
  return warnings;
}
