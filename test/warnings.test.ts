import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFile, rememberPayees } from '../src/index.ts';
import { findWarnings } from '../src/warnings.ts';
import { rows, toCsv } from './fixtures.ts';

const { payouts } = parseFile(toCsv());
const kinds = (list: typeof payouts, book = {}) => findWarnings(list, book).map(({ kind, payoutId }) => `${kind} ${payoutId}`);

test('new payees are flagged once and then remembered', () => {
  assert.equal(kinds(payouts).length, 3);
  assert.deepEqual(kinds(payouts, rememberPayees({}, payouts)), []);
});

test('changed bank details are flagged with masked accounts', () => {
  const book = rememberPayees({}, payouts);
  const [changed] = findWarnings([{ ...payouts[0]!, account: 'GB29NWBK60161331926819' }], book);
  assert.equal(changed?.kind, 'BANK_DETAILS_CHANGED');
  assert.equal(changed?.text, 'Northwind Traders was paid on ****3000 before, now ****6819');
});

test('shared accounts and possible duplicates are flagged', () => {
  const list = parseFile(toCsv([rows[0]!, { ...rows[0]!, id: 'P-2' }, { ...rows[0]!, id: 'P-3', name: 'Other Ltd', amount: '1.00' }])).payouts;
  const found = kinds(list, rememberPayees({}, list.slice(0, 1)));
  assert.ok(found.includes('POSSIBLE_DUPLICATE P-2'));
  assert.ok(found.includes('SHARED_ACCOUNT P-3'));
});

test('a payee named __proto__ is handled like any other', () => {
  const list = [{ ...payouts[0]!, payeeName: '__proto__' }, { ...payouts[1]!, payeeName: 'constructor' }];
  assert.deepEqual(findWarnings(list, {}).map(({ kind }) => kind), ['NEW_PAYEE', 'NEW_PAYEE']);
});
