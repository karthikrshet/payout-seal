import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
const samples = new URL('./files/', import.meta.url);
const folder = mkdtempSync(join(tmpdir(), 'payout-seal-demo-'));
const steps: Array<{ title: string; command: string; output: string; refused: boolean }> = [];

function run(args: string[]): { output: string; status: number } {
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', cli, ...args], {
    cwd: folder, encoding: 'utf8',
    env: { ...process.env, PAYOUT_SEAL_PASSPHRASE: 'demo passphrase only', FORCE_COLOR: '1', NO_COLOR: undefined },
  });
  return { output: (result.stdout + result.stderr).trimEnd(), status: result.status ?? 1 };
}

for (const name of ['payouts.csv', 'payees.json', 'bank.xml']) writeFileSync(join(folder, name), readFileSync(new URL(name, samples)));
mkdirSync(join(folder, 'outbox'));
const people = ['alice', 'bob', 'carol'].map((id) => {
  run(['keygen', '--as', id]);
  const { publicKey } = JSON.parse(readFileSync(join(folder, `${id}.key.json`), 'utf8')) as { publicKey: string };
  return { id, publicKey, roles: [id === 'alice' ? 'maker' : 'approver'] };
});
writeFileSync(join(folder, 'policy.json'), JSON.stringify({
  version: 1, people, tiers: [{ currency: 'EUR', above: '0', approvals: 1 }, { currency: 'EUR', above: '10000', approvals: 2 }],
  approvalsForChangedBankDetails: 2, validHours: 24, debtors: ['DE75512108001245126199'],
}, null, 2));

const JSON_OUTPUT = process.argv.includes('--json');

function step(title: string, command: string, expected: 'works' | 'refused'): void {
  const { output, status } = run(command.split(' '));
  if ((status === 0) !== (expected === 'works')) throw new Error(`Unexpected result for "${command}":\n${output}`);
  steps.push({ title, command: `payout-seal ${command}`, output, refused: status !== 0 });
  if (!JSON_OUTPUT) console.log(`\n${title}\n$ payout-seal ${command}\n${output}`);
}

function edit(name: string, from: string, to: string): void {
  const path = join(folder, name);
  const before = readFileSync(path, 'utf8');
  if (!before.includes(from)) throw new Error(`${from} is not in ${name}`);
  writeFileSync(path, before.replace(from, to));
}

step('Alice prepares the payouts and seals the file', 'seal payouts.csv --as alice --key alice.key.json', 'works');
step('Bob sees the total and the warning, and approves', 'approve payouts.csv --as bob --key bob.key.json', 'works');
step('One approval is not enough for this amount', 'verify payouts.csv', 'refused');
step('Carol approves too', 'approve payouts.csv --as carol --key carol.key.json', 'works');

edit('payouts.csv', 'NL91ABNA0417164300', 'GB82WEST12345698765432');
step('Someone edits one account number before the upload', 'verify payouts.csv', 'refused');
edit('payouts.csv', 'GB82WEST12345698765432', 'NL91ABNA0417164300');

step('The bank wants XML. Same payouts, so the approval still counts', 'verify bank.xml --seal payouts.csv.seal.json --converted', 'works');
step('Release it: checked, logged and copied for upload', 'release bank.xml --seal payouts.csv.seal.json --converted --out outbox', 'works');
step('Sending the same batch again is refused', 'release payouts.csv --out outbox', 'refused');

edit('releases.log', 'bob', 'eve');
step('Editing the release log is noticed', 'log releases.log', 'refused');

if (JSON_OUTPUT) console.log(JSON.stringify(steps));
else console.log(`\nAll files are in ${folder}`);
