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
