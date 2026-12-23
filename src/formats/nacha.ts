import { SealError } from '../errors.ts';
import { makePayout, type Payout } from '../payout.ts';
import type { ParsedFile } from './types.ts';

const CREDITS = new Set(['22', '32']); // Checking and savings credits.

const cut = (line: string, from: number, to: number): string => line.slice(from - 1, to);

function digits(text: string, label: string): bigint {
  if (!/^\d+$/.test(text)) throw new SealError('INVALID_FILE', `NACHA ${label} is not a number`);
  return BigInt(text);
}
