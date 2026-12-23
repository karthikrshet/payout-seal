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

const COLUMNS = {
  id: ['id', 'payout_id', 'payment_id', 'end_to_end_id'],
  payeeName: ['name', 'payee', 'payee_name', 'beneficiary', 'beneficiary_name', 'vendor', 'supplier'],
  account: ['account', 'account_number', 'iban', 'beneficiary_account'],
  bank: ['bank', 'bank_code', 'bic', 'swift', 'routing_number', 'sort_code', 'ifsc'],
  amount: ['amount'],
  currency: ['currency'],
  reference: ['reference', 'memo', 'remarks', 'narration', 'invoice'],
} as const;
type Column = keyof typeof COLUMNS;

function mapColumns(header: readonly string[]): { index: Map<Column, number>; unread: string[] } {
  const index = new Map<Column, number>();
  const unread: string[] = [];
  header.forEach((title, position) => {
    const key = title.trim().toLowerCase().replace(/[ -]/g, '_');
    const column = (Object.keys(COLUMNS) as Column[]).find((name) => (COLUMNS[name] as readonly string[]).includes(key));
    if (!column) unread.push(`column "${title.trim()}"`);
    else if (index.has(column)) throw new SealError('INVALID_FILE', `Two columns could be the ${column}`);
    else index.set(column, position);
  });
  for (const column of ['id', 'payeeName', 'account', 'amount', 'currency'] as const) {
    if (!index.has(column)) throw new SealError('INVALID_FILE', `The CSV has no ${column} column`);
  }
  return { index, unread };
}

export function parseCsv(text: string): ParsedFile {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const [header, ...rows] = splitCsv(text, firstLine.includes(';') ? ';' : ',');
  if (!header) throw new SealError('INVALID_FILE', 'The file is empty');
  const { index, unread } = mapColumns(header);
  const payouts = rows.map((row, number) => {
    if (row.length !== header.length) {
      throw new SealError('INVALID_FILE', `CSV line ${number + 2} has ${row.length} values, expected ${header.length}`);
    }
    const get = (column: Column): string => row[index.get(column) ?? -1] ?? '';
    const currency = get('currency').trim();
    return makePayout({
      id: get('id'),
      payeeName: get('payeeName'),
      account: get('account'),
      bank: get('bank'),
      amountMinor: parseAmount(get('amount').trim(), currency),
      currency,
      reference: get('reference'),
    });
  });
  return { format: 'csv', payouts, debtors: [], unread };
}
