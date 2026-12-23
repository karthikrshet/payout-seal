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

export function parseNacha(text: string): ParsedFile {
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
  if (lines.some((line) => line.length !== 94)) throw new SealError('INVALID_FILE', 'NACHA lines must have 94 characters');
  const all: Payout[] = [];
  const debtors = new Set<string>();
  let batch: Payout[] = [];
  let addendaInBatch = 0;
  let addendaTotal = 0;
  let finished = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (finished) {
      if (!/^9+$/.test(line)) throw new SealError('INVALID_FILE', 'NACHA file has data after its end');
    } else if (line[0] === '5') {
      if (!['PPD', 'CCD'].includes(cut(line, 51, 53))) throw new SealError('INVALID_FILE', 'Only PPD and CCD batches are supported');
      batch = [];
      addendaInBatch = 0;
      debtors.add(cut(line, 41, 50).trim());
    } else if (line[0] === '6') {
      const addenda: string[] = [];
      while (lines[i + 1]?.[0] === '7') addenda.push(lines[++i]!);
      if ((addenda.length > 0) !== (line[78] === '1')) throw new SealError('INVALID_FILE', 'NACHA addenda do not match');
      batch.push(readEntry(line, addenda));
      addendaInBatch += addenda.length;
    } else if (line[0] === '8') {
      checkControl(line, batch, { count: 5, hash: 11, credit: 33 }, addendaInBatch);
      all.push(...batch);
      addendaTotal += addendaInBatch;
      batch = [];
    } else if (line[0] === '9') {
      if (batch.length > 0) throw new SealError('INVALID_FILE', 'NACHA batch is not closed');
      checkControl(line, all, { count: 14, hash: 22, credit: 44 }, addendaTotal);
      finished = true;
    } else if (line[0] !== '1' || i !== 0) {
      throw new SealError('INVALID_FILE', `NACHA line ${i + 1} is not expected here`);
    }
  }
  if (!finished) throw new SealError('INVALID_FILE', 'NACHA file has no control record');
  return { format: 'nacha', payouts: all, debtors: [...debtors].filter(Boolean), unread: [] };
}
