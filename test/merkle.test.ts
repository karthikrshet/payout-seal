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
