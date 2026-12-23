import { SealError } from '../errors.ts';
import { parseAmount } from '../money.ts';
import { makePayout } from '../payout.ts';
import type { ParsedFile } from './types.ts';

/** Banks and spreadsheets disagree on sloppy CSV, so sloppy CSV is refused. */
export function splitCsv(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 0;
  const fail = (reason: string): never => {
    throw new SealError('INVALID_FILE', `CSV line ${rows.length + 1}: ${reason}`);
  };
  while (at < text.length) {
    let value: string;
    if (text[at] === '"') {
      let end = at + 1;
      while (text[end] !== '"' || text[end + 1] === '"') {
        if (end >= text.length) fail('quote is never closed');
        end += text[end] === '"' ? 2 : 1;
      }
      value = text.slice(at + 1, end).replaceAll('""', '"');
      at = end + 1;
    } else {
      let end = at;
      while (end < text.length && text[end] !== separator && text[end] !== '\n' && text[end] !== '\r') end++;
      value = text.slice(at, end);
      if (value.includes('"')) fail('quote in the middle of a value');
      at = end;
    }
    row.push(value);
    if (text[at] === separator) {
      at++;
      if (at === text.length) row.push('');
      continue;
    }
    if (text.startsWith('\r\n', at)) at += 2;
    else if (text[at] === '\n') at++;
    else if (at < text.length) fail('unexpected text after a quoted value');
    rows.push(row);
    row = [];
  }
  if (row.length > 0) rows.push(row);
  return rows;
}
