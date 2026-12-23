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
