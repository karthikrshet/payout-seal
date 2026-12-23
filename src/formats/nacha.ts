import { SealError } from '../errors.ts';
import { makePayout, type Payout } from '../payout.ts';
import type { ParsedFile } from './types.ts';

const CREDITS = new Set(['22', '32']); // Checking and savings credits.

const cut = (line: string, from: number, to: number): string => line.slice(from - 1, to);

function digits(text: string, label: string): bigint {
  if (!/^\d+$/.test(text)) throw new SealError('INVALID_FILE', `NACHA ${label} is not a number`);
  return BigInt(text);
}

export function isValidRouting(routing: string): boolean {
  if (!/^\d{9}$/.test(routing)) return false;
  const weights = [3, 7, 1, 3, 7, 1, 3, 7, 1];
  return [...routing].reduce((sum, digit, i) => sum + Number(digit) * weights[i]!, 0) % 10 === 0;
}

function readEntry(line: string, addenda: readonly string[]): Payout {
  const code = cut(line, 2, 3);
  if (!CREDITS.has(code)) throw new SealError('INVALID_FILE', `NACHA transaction code ${code} is not a payout`);
  const routing = cut(line, 4, 12);
  if (!isValidRouting(routing)) throw new SealError('INVALID_FILE', `Routing number ${routing} is not valid`);
  return makePayout({
    id: cut(line, 80, 94).trim(),
    payeeName: cut(line, 55, 76),
    account: cut(line, 13, 29).trim(),
    bank: routing,
    amountMinor: digits(cut(line, 30, 39), 'amount'),
    currency: 'USD',
    reference: addenda.map((record) => cut(record, 4, 83).trim()).join(' ') || cut(line, 40, 54).trim(),
  });
}
