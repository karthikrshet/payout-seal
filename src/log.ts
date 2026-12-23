import { closeSync, existsSync, fsyncSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { hashFields } from './encoding.ts';
import { SealError } from './errors.ts';

export interface LogEntry {
  readonly number: number;
  readonly at: string;
  readonly event: string;
  readonly sealId: string;
  readonly root: string;
  /** Hash of the payouts themselves, the same for every seal of the same batch. */
  readonly content: string;
  readonly note: string;
  readonly previous: string;
  readonly hash: string;
}

const START = hashFields('log-start', []).toString('base64url');

const entryHash = (entry: Omit<LogEntry, 'hash'>): string => hashFields('log', [
  String(entry.number), entry.at, entry.event, entry.sealId, entry.root, entry.content, entry.note, entry.previous,
]).toString('base64url');
