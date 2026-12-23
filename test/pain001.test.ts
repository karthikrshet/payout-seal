import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFile } from '../src/index.ts';
import { refuses, toCsv, toPain001 } from './fixtures.ts';

const edit = (from: string | RegExp, to: string) => Buffer.from(toPain001().toString().replace(from, to));

test('a pain.001 file has the same payouts as the CSV', () => {
  const xml = parseFile(toPain001());
  assert.equal(xml.format, 'pain.001');
  assert.deepEqual(xml.payouts, parseFile(toCsv()).payouts);
  assert.deepEqual(xml.unread, []);
});
