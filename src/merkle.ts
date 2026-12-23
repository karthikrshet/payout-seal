import { hashFields, sha256 } from './encoding.ts';

/**
 * RFC 6962 tree: leaves and inner nodes get different prefixes, so an inner
 * node can never be passed off as a payout.
 */
const LEAF = Buffer.from([0]);
const NODE = Buffer.from([1]);

const hashLeaf = (data: Uint8Array): Buffer => sha256(Buffer.concat([LEAF, data]));
const hashNode = (left: Uint8Array, right: Uint8Array): Buffer => sha256(Buffer.concat([NODE, left, right]));

/** Largest power of two smaller than `size`. */
const split = (size: number): number => 2 ** Math.floor(Math.log2(size - 1));

export function merkleRoot(leaves: readonly Uint8Array[]): Buffer {
  if (leaves.length === 0) return hashFields('empty', []);
  if (leaves.length === 1) return hashLeaf(leaves[0]!);
  const middle = split(leaves.length);
  return hashNode(merkleRoot(leaves.slice(0, middle)), merkleRoot(leaves.slice(middle)));
}

export interface ProofStep {
  readonly side: 'left' | 'right';
  readonly hash: string;
}

export function merkleProof(leaves: readonly Uint8Array[], index: number): ProofStep[] {
  if (!Number.isInteger(index) || index < 0 || index >= leaves.length) throw new RangeError('No such leaf');
  if (leaves.length === 1) return [];
  const middle = split(leaves.length);
  const left = leaves.slice(0, middle);
  const right = leaves.slice(middle);
  return index < middle
    ? [...merkleProof(left, index), { side: 'right', hash: merkleRoot(right).toString('base64url') }]
    : [...merkleProof(right, index - middle), { side: 'left', hash: merkleRoot(left).toString('base64url') }];
}

export function rootFromProof(leaf: Uint8Array, proof: readonly ProofStep[]): Buffer {
  return proof.reduce((hash, step) => {
    const sibling = Buffer.from(step.hash, 'base64url');
    return step.side === 'left' ? hashNode(sibling, hash) : hashNode(hash, sibling);
  }, hashLeaf(leaf));
}
