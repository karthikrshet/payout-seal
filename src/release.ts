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
