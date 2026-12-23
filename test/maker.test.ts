import assert from 'node:assert/strict';
import test from 'node:test';
import { approve, createSeal, type PayeeBook } from '../src/index.ts';
import { encodeFields } from '../src/encoding.ts';
import { signBytes } from '../src/keys.ts';
import type { Seal } from '../src/seal.ts';
import { refuses, rows, team, toCsv } from './fixtures.ts';

const { keys, policy } = team();
const known: PayeeBook = Object.fromEntries(rows.map(({ name, account, bank }) => [name.toLowerCase(), { account, bank }]));
const maker = { id: 'alice', key: keys.alice };
const bob = { id: 'bob', key: keys.bob };

/** Sign a changed seal properly, as a dishonest maker with a real key would. */
function resign(seal: Seal, change: Partial<Seal>): Seal {
  const next = { ...seal, ...change };
  const totals = Object.entries(next.totals);
  const makerSignature = signBytes(encodeFields([
    'payout-seal/statement/v1', next.sealId, String(next.createdAt), next.maker,
    next.file.name, next.file.format, next.file.sha256, String(totals.length), ...totals.flat(),
    next.root, String(next.rows.length), String(next.debtors.length), ...next.debtors,
    String(next.warnings.length), ...next.warnings.flatMap(({ kind, payoutId, text }) => [kind, payoutId, text]), next.policy,
  ]), keys.alice);
  return { ...next, makerSignature };
}

test('rows that differ from the file are caught when approving', () => {
  const honest = createSeal({ bytes: toCsv(), fileName: 'p.csv', policy, maker, payeeBook: known });
  const evil = createSeal({ bytes: toCsv([{ ...rows[0]!, account: '666' }, ...rows.slice(1)]), fileName: 'p.csv', policy, maker });
  const mixed = resign(evil, { file: honest.file, warnings: [] });
  refuses('CONTENT_CHANGED', () => approve({ seal: mixed, bytes: toCsv(), policy, approver: bob, payeeBook: known }), 'account');
});

test('a total that is too low is caught when approving', () => {
  const seal = createSeal({ bytes: toCsv(), fileName: 'p.csv', policy, maker, payeeBook: known });
  const low = resign(seal, { totals: { EUR: '100' } });
  refuses('INVALID_SEAL', () => approve({ seal: low, bytes: toCsv(), policy, approver: bob, payeeBook: known }), 'totals');
});

test('a missing warning is caught when approving', () => {
  const book = { ...known, 'cedar tooling': { account: 'OLD123', bank: 'NWBKGB2L' } };
  const seal = createSeal({ bytes: toCsv(), fileName: 'p.csv', policy, maker, payeeBook: book });
  assert.equal(seal.warnings[0]?.kind, 'BANK_DETAILS_CHANGED');
  const quiet = resign(seal, { warnings: [] });
  refuses('NOT_COVERED', () => approve({ seal: quiet, bytes: toCsv(), policy, approver: bob, payeeBook: book }), 'Cedar Tooling');
  approve({ seal, bytes: toCsv(), policy, approver: bob, payeeBook: book });
});
