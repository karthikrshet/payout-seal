import { writeFileSync } from 'node:fs';
import { hashFields } from './encoding.ts';
import { SealError } from './errors.ts';
import { appendLog, readLog, withLock, type LogEntry } from './log.ts';
import { PAYOUT_FIELDS, type Payout } from './payout.ts';
import { verifyFile, type Verified, type VerifyInput } from './seal.ts';

function contentHash(payouts: readonly Payout[]): string {
  const sorted = [...payouts].sort((a, b) => (a.id < b.id ? -1 : 1));
  return hashFields('content', sorted.flatMap((payout) => PAYOUT_FIELDS.map((field) => String(payout[field])))).toString('base64url');
}

export interface ReleaseInput extends VerifyInput {
  logPath: string;
  /** Where the verified bytes are written. Upload this copy, not the original. */
  outPath: string;
}

/**
 * The same bytes that were checked are written out, so the file cannot be
 * swapped between the check and the upload. The log entry comes first: after a
 * crash a file may need a new seal, but it can never be released twice.
 */
export function release(input: ReleaseInput): Verified & { entry: LogEntry } {
  return withLock(input.logPath, () => {
    const verified = verifyFile(input);
    const { sealId, root } = input.seal;
    const content = contentHash(verified.payouts);
    const earlier = readLog(input.logPath).find((entry) =>
      entry.event === 'released' && (entry.sealId === sealId || entry.content === content));
    if (earlier) throw new SealError('ALREADY_RELEASED', `Already released on ${earlier.at} as log entry ${earlier.number}`);
    const entry = appendLog(input.logPath, {
      event: 'released', sealId, root, content, note: `${verified.approvers.join(', ')} (${verified.match} file)`,
    }, input.now);
    writeFileSync(input.outPath, input.bytes, { flag: 'wx', mode: 0o600 });
    return { ...verified, entry };
  });
}
