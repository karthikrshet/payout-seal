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

test('CSV that programs read differently is refused', () => {
  for (const line of ['1,"A,123,5,USD', '1,A"B,123,5,USD', '1,"A"B,123,5,USD', '1,A,123,5', '1,A,123,5,USD,extra']) {
    refuses('INVALID_FILE', () => parse(`${HEADER}${line}\n`));
  }
});

test('unknown columns are reported and repeated ones refused', () => {
  const file = parse('id,payee,account,amount,currency,amount 2\n1,A,123,5,USD,900\n');
  assert.deepEqual(file.unread, ['column "amount 2"']);
  refuses('INVALID_FILE', () => parse('id,payee,account,iban,amount,currency\n1,A,1,2,5,USD\n'));
  refuses('INVALID_FILE', () => parse('id,payee,amount,currency\n1,A,5,USD\n'));
});

test('hidden characters and formulas are refused', () => {
  for (const name of ['A\u202Eb', 'A\u200Bb', 'A\u0007b', '=HYPERLINK(1)', '@SUM(1)']) {
    refuses('INVALID_FILE', () => parse(`${HEADER}1,${name},123,5,USD\n`));
  }
});

test('an IBAN with one wrong digit is refused', () => {
  refuses('INVALID_FILE', () => parse(`${HEADER}1,A,DE89370400440532013001,5,USD\n`), 'check digits');
  parse(`${HEADER}1,A,DE89 3704 0044 0532 0130 00,5,USD\n`);
});

test('empty files, duplicate ids and broken text are refused', () => {
  refuses('INVALID_FILE', () => parse(''));
  refuses('INVALID_FILE', () => parse(HEADER));
  refuses('INVALID_FILE', () => parse(`${HEADER}1,A,1,5,USD\n1,B,2,5,USD\n`), 'twice');
  refuses('INVALID_FILE', () => parseFile(Buffer.from([0x69, 0x64, 0xff, 0xfe])));
  refuses('INVALID_FILE', () => parse(`${HEADER}1,A\0,1,5,USD\n`));
});
