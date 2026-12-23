import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { approve, checkHead, checkProof, createSeal, parseFile, provePayout, readLog, release } from '../src/index.ts';
import { appendLog, withLock } from '../src/log.ts';
import { refuses, rows, team, toCsv, toPain001 } from './fixtures.ts';

const { keys, policy } = team();

function ready(list = rows) {
  const bytes = toCsv(list);
  let seal = createSeal({ bytes, fileName: 'p.csv', policy, maker: { id: 'alice', key: keys.alice } });
  for (const id of ['bob', 'carol'] as const) seal = approve({ seal, bytes, policy, approver: { id, key: keys[id] } });
  return { seal, bytes, policy };
}
function folder() {
  const path = mkdtempSync(join(tmpdir(), 'payout-seal-'));
  return { logPath: join(path, 'releases.log'), out: (name: string) => join(path, name) };
}

test('a second release of the same file is refused', () => {
  const { logPath, out } = folder();
  const input = { ...ready(), logPath };
  release({ ...input, outPath: out('1.csv') });
  assert.deepEqual(readFileSync(out('1.csv')), input.bytes);
  refuses('ALREADY_RELEASED', () => release({ ...input, outPath: out('2.csv') }));
  assert.equal(existsSync(out('2.csv')), false);
});

test('the same payouts under a new seal or format are refused', () => {
  const { logPath, out } = folder();
  release({ ...ready(), logPath, outPath: out('1.csv') });
  refuses('ALREADY_RELEASED', () => release({ ...ready(), logPath, outPath: out('2.csv') }));
  refuses('ALREADY_RELEASED', () => release({ ...ready([...rows].reverse()), logPath, outPath: out('3.csv') }));
  refuses('ALREADY_RELEASED', () =>
    release({ ...ready(), bytes: toPain001(), allowConverted: true, logPath, outPath: out('4.xml') }));
});

test('a changed file is never written or logged', () => {
  const { logPath, out } = folder();
  const bytes = toCsv([{ ...rows[0]!, amount: '1.00' }, ...rows.slice(1)]);
  refuses('CONTENT_CHANGED', () => release({ ...ready(), bytes, logPath, outPath: out('1.csv') }));
  assert.equal(existsSync(out('1.csv')), false);
  assert.deepEqual(readLog(logPath), []);
});

test('two releases cannot overlap', () => {
  const { logPath, out } = folder();
  withLock(logPath, () => {
    refuses('ALREADY_RELEASED', () => release({ ...ready(), logPath, outPath: out('1.csv') }), 'running');
  });
  release({ ...ready(), logPath, outPath: out('1.csv') });
});

test('edits to the log are detected', () => {
  const { logPath, out } = folder();
  for (let i = 1; i <= 3; i++) release({ ...ready([{ ...rows[0]!, id: `R-${i}` }]), logPath, outPath: out(`${i}.csv`) });
  const [one, two, three] = readFileSync(logPath, 'utf8').trim().split('\n') as [string, string, string];
  const broken = [[one.replace('bob', 'eve'), two, three], [one, three], [two, one, three], [one, 'x', three]];
  for (const lines of broken) {
    writeFileSync(logPath, `${lines.join('\n')}\n`);
    refuses('LOG_BROKEN', () => readLog(logPath));
  }
});

test('a shortened log is detected with a recorded head', () => {
  const { logPath, out } = folder();
  release({ ...ready(), logPath, outPath: out('1.csv') });
  const head = readLog(logPath).at(-1)!.hash;
  checkHead(readLog(logPath), head);
  writeFileSync(logPath, '');
  refuses('LOG_BROKEN', () => checkHead(readLog(logPath), head));
  appendFileSync(logPath, '');
});

test('one payout can be proven without showing the others', () => {
  const { seal, bytes } = ready();
  const { payouts } = parseFile(bytes);
  const proof = provePayout(seal, 'P-1002');
  const mine = payouts.find(({ id }) => id === 'P-1002')!;
  checkProof(proof, mine, seal.root);
  assert.ok(!JSON.stringify(proof).includes('Northwind'));
  refuses('CONTENT_CHANGED', () => checkProof(proof, { ...mine, amountMinor: 1n }, seal.root));
  refuses('BAD_SIGNATURE', () => checkProof(proof, mine, ready().seal.root));
  refuses('BAD_SIGNATURE', () => checkProof({ ...proof, steps: proof.steps.slice(1) }, mine, seal.root));
});

test('an entry rewritten with a valid hash of its own still breaks the chain', () => {
  const { logPath, out } = folder();
  for (let i = 1; i <= 2; i++) release({ ...ready([{ ...rows[0]!, id: `W-${i}` }]), logPath, outPath: out(`${i}.csv`) });
  const second = readFileSync(logPath, 'utf8').trim().split('\n')[1]!;
  const forgery = folder();
  appendLog(forgery.logPath, { event: 'released', sealId: 'x', root: 'x', content: 'x', note: 'forged' });
  writeFileSync(logPath, `${readFileSync(forgery.logPath, 'utf8')}${second}\n`);
  refuses('LOG_BROKEN', () => readLog(logPath), 'entry 2');
});
