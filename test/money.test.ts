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

test('amounts that can be read two ways are refused', () => {
  for (const text of ['1,000', '1.000', '1e3', '-5', '+5', ' 5', '', '.5', '5.', '0', '0.00', '٣', '0x10']) {
    refuses('INVALID_FILE', () => parseAmount(text, 'USD'));
  }
  refuses('INVALID_FILE', () => parseAmount('1.5', 'JPY'));
});

test('amounts are grouped for reading', () => {
  assert.equal(formatAmount(123_456_789n, 'USD'), 'USD 1,234,567.89');
  assert.equal(formatAmount(7n, 'USD'), 'USD 0.07');
  assert.equal(formatAmount(1_500n, 'JPY'), 'JPY 1,500');
});
