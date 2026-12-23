import assert from 'node:assert/strict';
import test from 'node:test';
import { merkleProof, merkleRoot, rootFromProof } from '../src/merkle.ts';

const leaves = (count: number) => Array.from({ length: count }, (_, i) => Buffer.from(`leaf ${i}`));

test('every leaf of every size can be proven', () => {
  for (let size = 1; size <= 40; size++) {
    const list = leaves(size);
    const root = merkleRoot(list);
    list.forEach((leaf, i) => assert.deepEqual(rootFromProof(leaf, merkleProof(list, i)), root));
  }
});

test('the root matches a hand-computed RFC 6962 tree', async () => {
  const { createHash } = await import('node:crypto');
  const h = (...parts: Array<Buffer | string>) => createHash('sha256').update(Buffer.concat(parts.map((p) => Buffer.from(p as string)))).digest();
  const [a, b, c] = ['leaf 0', 'leaf 1', 'leaf 2'].map((text) => h(Buffer.from([0]), text)) as [Buffer, Buffer, Buffer];
  const node = Buffer.from([1]);
  assert.deepEqual(merkleRoot(leaves(3)), h(node, h(node, a, b), c));
});

test('an inner node cannot be used as a leaf', () => {
  const [a, b] = leaves(2);
  const inner = Buffer.concat([merkleRoot([a!]), merkleRoot([b!])]);
  assert.notDeepEqual(merkleRoot([inner]), merkleRoot([a!, b!]));
});
