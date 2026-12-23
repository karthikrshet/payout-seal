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
