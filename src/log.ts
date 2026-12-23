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

/** Throws if any entry was changed, removed from the middle or reordered. */
export function readLog(path: string): LogEntry[] {
  if (!existsSync(path)) return [];
  const entries = readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line, index) => {
    try {
      return JSON.parse(line) as LogEntry;
    } catch {
      throw new SealError('LOG_BROKEN', `Log entry ${index + 1} cannot be read`);
    }
  });
  let previous = START;
  entries.forEach((entry, index) => {
    if (entry.number !== index + 1 || entry.previous !== previous || entry.hash !== entryHash(entry)) {
      throw new SealError('LOG_BROKEN', `Log entry ${index + 1} was changed`);
    }
    previous = entry.hash;
  });
  return entries;
}

/** Keep the head hash somewhere else, then nobody can shorten the log unseen. */
export function checkHead(entries: readonly LogEntry[], head: string): void {
  if (head !== START && !entries.some(({ hash }) => hash === head)) {
    throw new SealError('LOG_BROKEN', 'The log no longer contains the entry you recorded');
  }
}

/** Creating a file with `wx` is atomic, so two releases can never overlap. */
export function withLock<T>(path: string, action: () => T): T {
  const lock = `${path}.lock`;
  let handle: number;
  try {
    handle = openSync(lock, 'wx');
  } catch {
    throw new SealError('ALREADY_RELEASED', `Another release is running. If it crashed, delete ${lock}`);
  }
  try {
    return action();
  } finally {
    closeSync(handle);
    rmSync(lock);
  }
}

export function appendLog(path: string, event: Pick<LogEntry, 'event' | 'sealId' | 'root' | 'content' | 'note'>, now = Date.now()): LogEntry {
  const entries = readLog(path);
  const body = {
    number: entries.length + 1, at: new Date(now).toISOString(), ...event, previous: entries.at(-1)?.hash ?? START,
  };
  const entry: LogEntry = { ...body, hash: entryHash(body) };
  const handle = openSync(path, 'a', 0o600);
  try {
    writeSync(handle, `${JSON.stringify(entry)}\n`);
    fsyncSync(handle);
  } finally {
    closeSync(handle);
  }
  return entry;
}
