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

const HIDDEN = /[\p{Cc}\p{Cs}\p{Co}\p{Zl}\p{Zp}\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/u;

function clean(value: string, label: string, required: boolean): string {
  const text = value.normalize('NFC').trim().replace(/ {2,}/g, ' ');
  if (required && text === '') throw new SealError('INVALID_FILE', `${label} is empty`);
  if (text.length > 140) throw new SealError('INVALID_FILE', `${label} is too long`);
  if (HIDDEN.test(text)) throw new SealError('INVALID_FILE', `${label} contains hidden characters`);
  if (/^[=@]/.test(text)) throw new SealError('INVALID_FILE', `${label} starts like a spreadsheet formula`);
  return text;
}

function code(value: string, label: string, required: boolean): string {
  const text = value.replace(/[ -]/g, '').toUpperCase();
  if (text === '' && !required) return '';
  if (!/^[A-Z0-9]{1,34}$/.test(text)) throw new SealError('INVALID_FILE', `${label} "${value}" is not valid`);
  return text;
}

/** A typo or a partly edited IBAN fails this check. */
export function isValidIban(account: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(account)) return false;
  const digits = (account.slice(4) + account.slice(0, 4)).replace(/[A-Z]/g, (char) => String(char.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

export function makePayout(raw: Omit<Payout, 'amountMinor'> & { amountMinor: bigint }): Payout {
  exponentOf(raw.currency);
  const id = clean(raw.id, 'Payout id', true);
  const account = code(raw.account, `${id}: account`, true);
  if (/^[A-Z]{2}\d{2}[A-Z0-9]{11,}$/.test(account) && !isValidIban(account)) {
    throw new SealError('INVALID_FILE', `${id}: IBAN ${account} has wrong check digits`);
  }
  return Object.freeze({
    id,
    payeeName: clean(raw.payeeName, `${id}: payee name`, true),
    account,
    bank: code(raw.bank, `${id}: bank code`, false),
    amountMinor: raw.amountMinor,
    currency: raw.currency,
    reference: clean(raw.reference, `${id}: reference`, false),
  });
}

export function checkBatch(payouts: readonly Payout[]): void {
  if (payouts.length === 0) throw new SealError('INVALID_FILE', 'The file contains no payouts');
  const seen = new Set<string>();
  for (const { id } of payouts) {
    if (seen.has(id)) throw new SealError('INVALID_FILE', `Payout id "${id}" appears twice`);
    seen.add(id);
  }
}

export function totals(payouts: readonly Payout[]): Map<string, bigint> {
  const sums = new Map<string, bigint>();
  for (const { currency, amountMinor } of payouts) sums.set(currency, (sums.get(currency) ?? 0n) + amountMinor);
  return new Map([...sums].sort(([a], [b]) => (a < b ? -1 : 1)));
}

export function maskAccount(account: string): string {
  return `****${account.slice(-4)}`;
}
