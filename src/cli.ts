#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { parseArgs, styleText } from 'node:util';
import {
  approve, createKeyFile, createSeal, openKeyFile, parseFile, provePayout, readLog, release, rememberPayees,
  SealError, verifyFile, type KeyFile, type PayeeBook, type Policy, type Seal,
} from './index.ts';
import { formatAmount } from './money.ts';
import { maskAccount } from './payout.ts';
import { needed } from './seal.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    as: { type: 'string' },
    key: { type: 'string' },
    policy: { type: 'string', default: 'policy.json' },
    book: { type: 'string', default: 'payees.json' },
    log: { type: 'string', default: 'releases.log' },
    seal: { type: 'string' },
    out: { type: 'string' },
    id: { type: 'string' },
    converted: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

function readJson<T>(path: string): T {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    throw new SealError('INVALID_FILE', `Cannot read ${path}`);
  }
}

function writeJson(path: string, value: unknown, flag: 'w' | 'wx' = 'w'): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { flag, mode: 0o600 });
}

function option(name: 'as' | 'key' | 'out' | 'id'): string {
  const value = values[name];
  if (!value) throw new SealError('INVALID_FILE', `Missing --${name}`);
  return value;
}
