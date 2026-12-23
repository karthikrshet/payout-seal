import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFile } from '../src/index.ts';
import { refuses, toNacha, type AchRow } from './fixtures.ts';

const list: AchRow[] = [
  { trace: '021000020000001', name: 'NORTHWIND TRADERS', account: '123456789', routing: '021000021', cents: 1_250_000n },
  { trace: '021000020000002', name: 'CEDAR TOOLING', account: '55500011', routing: '011401533', cents: 84_050n },
];

test('a NACHA file is read', () => {
  const { format, payouts, debtors } = parseFile(toNacha(list));
  assert.equal(format, 'nacha');
  assert.deepEqual(debtors, ['1234567890']);
  assert.deepEqual(payouts.map(({ payeeName, account, bank, amountMinor }) => [payeeName, account, bank, amountMinor]), [
    ['NORTHWIND TRADERS', '123456789', '021000021', 1_250_000n],
    ['CEDAR TOOLING', '55500011', '011401533', 84_050n],
  ]);
});

test('wrong NACHA totals and hashes are refused', () => {
  refuses('INVALID_FILE', () => parseFile(toNacha(list, { credit: 1n })), 'credit total');
  refuses('INVALID_FILE', () => parseFile(toNacha(list, { hash: 1n })), 'entry hash');
});

test('debits are refused', () => {
  refuses('INVALID_FILE', () => parseFile(toNacha([{ ...list[0]!, code: '27' }])), 'not a payout');
});

test('a mistyped routing number is refused', () => {
  refuses('INVALID_FILE', () => parseFile(toNacha([{ ...list[0]!, routing: '021000022' }])), 'Routing number');
});

test('data after the end of a NACHA file is refused', () => {
  const lines = toNacha(list).toString().trimEnd().split('\n');
  refuses('INVALID_FILE', () => parseFile(Buffer.from([...lines, lines[2]].join('\n'))), 'after its end');
  refuses('INVALID_FILE', () => parseFile(Buffer.from(lines.slice(0, 3).join('\n'))), 'no control record');
});

test('batch types with another layout are refused', () => {
  const international = Buffer.from(toNacha(list).toString().replace('7890PPD', '7890IAT'));
  refuses('INVALID_FILE', () => parseFile(international), 'PPD and CCD');
});
