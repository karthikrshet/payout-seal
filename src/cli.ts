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

async function passphrase(): Promise<string> {
  const fromEnvironment = process.env['PAYOUT_SEAL_PASSPHRASE'];
  if (fromEnvironment) return fromEnvironment;
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const reader = createInterface({ input: process.stdin, output: silent, terminal: true });
  process.stderr.write('Passphrase: ');
  const answer = await new Promise<string>((resolve) => reader.question('', resolve));
  reader.close();
  process.stderr.write('\n');
  return answer;
}

const line = (label: string, text: string): void => console.log(`${label.padEnd(10)} ${text}`);
const good = (text: string): string => styleText('green', text);
const bad = (text: string): string => styleText('red', text);

/** Show the batch from the file itself, so people see what they sign. */
function printBatch(name: string, bytes: Uint8Array, seal: Seal, policy: Policy): void {
  const { payouts, format } = parseFile(bytes);
  line('File', `${name} (${format}, ${payouts.length} payouts)`);
  for (const [currency, total] of Object.entries(seal.totals)) line('Total', formatAmount(BigInt(total), currency));
  const [largest] = [...payouts].sort((a, b) => (a.amountMinor < b.amountMinor ? 1 : -1));
  if (largest) {
    line('Largest', `${formatAmount(largest.amountMinor, largest.currency)} to ${largest.payeeName} ${maskAccount(largest.account)}`);
  }
  for (const { payoutId, text } of seal.warnings) line('Warning', styleText('yellow', payoutId ? `${payoutId}: ${text}` : text));
  line('Approvals', `${seal.approvals.length} of ${needed(seal, policy)}`);
}

async function keygen(): Promise<void> {
  const path = positionals[1] ?? `${option('as')}.key.json`;
  const file = createKeyFile(await passphrase());
  writeJson(path, file, 'wx');
  line('Key', `${path} (encrypted, keep it private)`);
  line('Public', file.publicKey);
}

async function sealCommand(path: string): Promise<void> {
  const bytes = readFileSync(path);
  const policy = readJson<Policy>(values.policy);
  const book = existsSync(values.book) ? readJson<PayeeBook>(values.book) : {};
  const key = openKeyFile(readJson<KeyFile>(option('key')), await passphrase());
  const seal = createSeal({ bytes, fileName: basename(path), policy, maker: { id: option('as'), key }, payeeBook: book });
  writeJson(sealPath(path), seal, 'wx');
  printBatch(path, bytes, seal, policy);
  line('Sealed', good(sealPath(path)));
}

const sealPath = (path: string): string => values.seal ?? `${path}.seal.json`;

async function approveCommand(path: string): Promise<void> {
  const bytes = readFileSync(path);
  const policy = readJson<Policy>(values.policy);
  const book = existsSync(values.book) ? readJson<PayeeBook>(values.book) : {};
  const key = openKeyFile(readJson<KeyFile>(option('key')), await passphrase());
  const seal = approve({
    seal: readJson<Seal>(sealPath(path)), bytes, policy, approver: { id: option('as'), key }, payeeBook: book,
  });
  writeJson(sealPath(path), seal);
  printBatch(path, bytes, seal, policy);
  line('Approved', good(`by ${option('as')}`));
}

function verifyCommand(path: string): void {
  const { match, approvers, payouts } = verifyFile({
    seal: readJson<Seal>(sealPath(path)), bytes: readFileSync(path), policy: readJson<Policy>(values.policy),
    allowConverted: values.converted,
  });
  line('Match', match === 'exact' ? 'exactly the approved file' : 'converted file with the same payouts');
  line('Approved', `by ${approvers.join(', ')}`);
  line('Result', good(`safe to release, ${payouts.length} payouts`));
}

function releaseCommand(path: string): void {
  const outPath = join(option('out'), basename(path));
  const { entry, payouts } = release({
    seal: readJson<Seal>(sealPath(path)), bytes: readFileSync(path), policy: readJson<Policy>(values.policy),
    allowConverted: values.converted, logPath: values.log, outPath,
  });
  const book = existsSync(values.book) ? readJson<PayeeBook>(values.book) : {};
  writeJson(values.book, rememberPayees(book, payouts));
  line('Released', good(outPath));
  line('Log', `entry ${entry.number}, head ${entry.hash}`);
}

function proveCommand(path: string): void {
  console.log(JSON.stringify(provePayout(readJson<Seal>(sealPath(path)), option('id')), null, 2));
}

function logCommand(path: string): void {
  const entries = readLog(path);
  for (const { number, at, event, note } of entries) line(String(number), `${at} ${event} ${note}`);
  line('Log', good(`${entries.length} entries, none changed`));
  line('Head', entries.at(-1)?.hash ?? 'empty');
}

const HELP = `payout-seal: detect any change to a payout file between approval and upload

  payout-seal keygen --as <person>                    create an encrypted signing key
  payout-seal seal <file> --as <person> --key <key>   seal a file as its maker
  payout-seal approve <file> --as <person> --key <key>
  payout-seal verify <file>                           check a file against its seal
  payout-seal release <file> --out <folder>           verify, log and copy for upload
  payout-seal prove <file> --id <payout>              prove one payout to its payee
  payout-seal log <file>                              check the release log

Options
  --policy <file>   who may approve (default policy.json)
  --book <file>     accounts payees were paid on before (default payees.json)
  --log <file>      release log (default releases.log)
  --seal <file>     seal file (default <file>.seal.json)
  --converted       accept another format with the same payouts

The passphrase is asked for, or read from PAYOUT_SEAL_PASSPHRASE.`;

const commands: Readonly<Record<string, (path: string) => void | Promise<void>>> = {
  keygen, seal: sealCommand, approve: approveCommand, verify: verifyCommand,
  release: releaseCommand, prove: proveCommand, log: logCommand,
};

try {
  const [name = '', path = ''] = positionals;
  const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
  if (!command || values.help) console.log(HELP);
  else if (!path && name !== 'keygen') throw new SealError('INVALID_FILE', 'Name the file to work on');
  else await command(path);
  if (!command && name) process.exitCode = 2;
} catch (error) {
  if (error instanceof SealError) {
    console.error(`${bad('Refused')}    ${error.message}`);
    for (const detail of error.details) console.error(`           ${detail}`);
  } else {
    console.error(`${bad('Error')}      ${error instanceof Error ? error.message : String(error)}`);
  }
  process.exitCode = 1;
}
