import type { Seal, SealedRow } from './seal.ts';
import { rowBytes } from './seal.ts';
import { hashFields } from './encoding.ts';
import { SealError } from './errors.ts';
import { merkleProof, rootFromProof, type ProofStep } from './merkle.ts';
import { PAYOUT_FIELDS, type Payout } from './payout.ts';

/** Give this to one vendor. It reveals nothing about other payouts. */
export interface PayoutProof {
  readonly sealId: string;
  readonly root: string;
  readonly row: SealedRow;
  readonly steps: readonly ProofStep[];
}

export function provePayout(seal: Seal, payoutId: string): PayoutProof {
  const index = seal.rows.findIndex(({ id }) => id === payoutId);
  if (index < 0) throw new SealError('INVALID_SEAL', `There is no payout ${payoutId} in this seal`);
  return { sealId: seal.sealId, root: seal.root, row: seal.rows[index]!, steps: merkleProof(seal.rows.map(rowBytes), index) };
}

/** `root` must come from a source you trust, such as the release log. */
export function checkProof(proof: PayoutProof, payout: Payout, root: string): void {
  const matches = PAYOUT_FIELDS.every((field) =>
    hashFields('field', [proof.row.salt, field, String(payout[field])]).toString('base64url') === proof.row.fields[field]);
  if (!matches || proof.row.id !== payout.id) throw new SealError('CONTENT_CHANGED', 'The proof is for a different payout');
  if (proof.root !== root || rootFromProof(rowBytes(proof.row), proof.steps).toString('base64url') !== root) {
    throw new SealError('BAD_SIGNATURE', 'The payout is not part of this batch');
  }
}
