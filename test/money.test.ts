import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAmount, parseAmount } from '../src/money.ts';
import { refuses } from './fixtures.ts';

test('amounts become exact minor units', () => {
  assert.equal(parseAmount('1250', 'USD'), 125_000n);
  assert.equal(parseAmount('1250.5', 'USD'), 125_050n);
  assert.equal(parseAmount('900000000000000.01', 'USD'), 90_000_000_000_000_001n);
  assert.equal(parseAmount('5', 'JPY'), 5n);
  assert.equal(parseAmount('1.234', 'KWD'), 1_234n);
});
