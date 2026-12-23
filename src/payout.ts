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
