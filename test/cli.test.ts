import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));
const node = (...args: string[]) => spawnSync(process.execPath, args, { encoding: 'utf8' });

test('the command line works from key creation to release', { timeout: 120_000 }, () => {
  const { status, stdout, stderr } = node(path('../demo/story.ts'), '--json');
  assert.equal(status, 0, stderr);
  const steps = JSON.parse(stdout) as Array<{ refused: boolean; output: string }>;
  assert.equal(steps.filter(({ refused }) => refused).length, 4);
  assert.match(steps[4]!.output, /P-2001: account changed/);
});

test('help is shown and unknown commands fail', () => {
  assert.match(node(path('../src/cli.ts'), '--help').stdout, /payout-seal seal <file>/);
  assert.equal(node(path('../src/cli.ts'), 'constructor', 'x').status, 2);
  assert.equal(node(path('../src/cli.ts'), 'verify').status, 1);
});
