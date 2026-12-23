import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFile } from '../src/index.ts';
import { refuses, rows, toCsv } from './fixtures.ts';

const parse = (text: string) => parseFile(Buffer.from(text));
const HEADER = 'id,payee,account,amount,currency\n';

test('a CSV file is read', () => {
  const { format, payouts } = parseFile(toCsv());
  assert.equal(format, 'csv');
  assert.equal(payouts.length, rows.length);
  assert.equal(payouts[0]?.amountMinor, 1_250_000n);
  assert.equal(payouts[2]?.payeeName, 'Müller & Söhne');
});

test('quotes, semicolons and Windows line endings are read', () => {
  const file = parse('id;Payee Name;account;amount;currency\r\n1;"Smith; ""Joe"" Ltd";123;5.00;USD\r\n');
  assert.equal(file.payouts[0]?.payeeName, 'Smith; "Joe" Ltd');
});
