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

function checkControl(line: string, payouts: readonly Payout[], from: { count: number; hash: number; credit: number }, addenda: number): void {
  const credits = payouts.reduce((sum, payout) => sum + payout.amountMinor, 0n);
  const hash = payouts.reduce((sum, { bank }) => sum + BigInt(bank.slice(0, 8)), 0n) % 10_000_000_000n;
  const count = digits(line.slice(from.count - 1, from.count + (from.count === 14 ? 7 : 5)), 'entry count');
  if (count !== BigInt(payouts.length + addenda)) throw new SealError('INVALID_FILE', 'NACHA entry count does not match');
  if (digits(cut(line, from.hash, from.hash + 9), 'entry hash') !== hash) {
    throw new SealError('INVALID_FILE', 'NACHA entry hash does not match');
  }
  if (digits(cut(line, from.credit, from.credit + 11), 'credit total') !== credits) {
    throw new SealError('INVALID_FILE', 'NACHA credit total does not match');
  }
}
