import assert from 'node:assert/strict';
import test from 'node:test';
import { approve, createSeal, verifyFile, type Seal } from '../src/index.ts';
import { refuses, rows, team, toCsv, toPain001 } from './fixtures.ts';

const NOW = 1_800_000_000_000;
const book = Object.fromEntries(rows.map(({ name, account, bank }) => [name.toLowerCase(), { account, bank }]));
const { keys, policy } = team();

function sealed(list = rows, approvers: Array<'bob' | 'carol'> = ['bob', 'carol']): { bytes: Buffer; seal: Seal } {
  const bytes = toCsv(list);
  let seal = createSeal({ bytes, fileName: 'payouts.csv', policy, maker: { id: 'alice', key: keys.alice }, payeeBook: book, now: NOW });
  for (const id of approvers) seal = approve({ seal, bytes, policy, approver: { id, key: keys[id] }, payeeBook: book, now: NOW });
  return { bytes, seal: JSON.parse(JSON.stringify(seal)) as Seal };
}

test('an approved file verifies', () => {
  const { bytes, seal } = sealed();
  const result = verifyFile({ seal, bytes, policy, now: NOW });
  assert.equal(result.match, 'exact');
  assert.deepEqual(result.approvers, ['bob', 'carol']);
  assert.deepEqual(seal.warnings, []);
});

for (const [field, value, label] of [
  ['amount', '125000.00', 'amount'], ['account', 'GB29NWBK60161331926819', 'account'], ['name', 'Mallory Ltd', 'payee name'],
  ['bank', 'DEUTDEFFXXX', 'bank code'], ['reference', 'INV-00', 'reference'],
] as const) {
  test(`changing the ${label} after approval is refused and named`, () => {
    const { seal } = sealed();
    const bytes = toCsv([{ ...rows[0]!, [field]: value }, ...rows.slice(1)]);
    refuses('CONTENT_CHANGED', () => verifyFile({ seal, bytes, policy, now: NOW }), `P-1001: ${label} changed`);
  });
}

test('adding or removing a payout is refused and named', () => {
  const { seal } = sealed();
  const added = toCsv([...rows, { ...rows[0]!, id: 'P-9', account: '666' }]);
  refuses('CONTENT_CHANGED', () => verifyFile({ seal, bytes: added, policy, now: NOW }), 'P-9: added');
  refuses('CONTENT_CHANGED', () => verifyFile({ seal, bytes: toCsv(rows.slice(1)), policy, now: NOW }), 'P-1001: removed');
});

test('swapping two amounts is refused even though the total is the same', () => {
  const { seal } = sealed();
  const bytes = toCsv([{ ...rows[0]!, amount: '840.50' }, { ...rows[1]!, amount: '12500.00' }, rows[2]!]);
  refuses('CONTENT_CHANGED', () => verifyFile({ seal, bytes, policy, now: NOW }), 'P-1002: amount changed');
});

test('a converted bank file is accepted only when asked for', () => {
  const { seal } = sealed();
  const bytes = toPain001();
  refuses('CONTENT_CHANGED', () => verifyFile({ seal, bytes, policy, now: NOW }), 'converted file');
  assert.equal(verifyFile({ seal, bytes, policy, now: NOW, allowConverted: true }).match, 'converted');
});

test('a converted file with data nobody approved is refused', () => {
  const { seal } = sealed();
  const check = (bytes: Buffer, rules = policy) => verifyFile({ seal, bytes, policy: rules, now: NOW, allowConverted: true });
  refuses('NOT_COVERED', () => check(toPain001(rows, { transfer: '<UltmtCdtr><Nm>X</Nm></UltmtCdtr>' })), 'UltmtCdtr');
  refuses('NOT_COVERED', () => check(toPain001(rows, { debtor: 'GB29NWBK60161331926819' })), 'GB29');
});

test('two approvals are needed above the limit, one below it', () => {
  const { bytes, seal } = sealed(rows, ['bob']);
  refuses('NEEDS_APPROVAL', () => verifyFile({ seal, bytes, policy, now: NOW }), 'Needs 2 approvals, has 1');
  const small = sealed(rows.slice(1), ['bob']);
  assert.deepEqual(verifyFile({ ...small, policy, now: NOW }).approvers, ['bob']);
});

test('a maker cannot approve their own file', () => {
  const { bytes, seal } = sealed(rows, []);
  refuses('NOT_ALLOWED', () => approve({ seal, bytes, policy, approver: { id: 'alice', key: keys.alice }, payeeBook: book }));
});

test('one person cannot count twice', () => {
  const { bytes, seal } = sealed(rows, ['bob']);
  refuses('NOT_ALLOWED', () => approve({ seal, bytes, policy, approver: { id: 'bob', key: keys.bob }, payeeBook: book }));
  const copied = { ...seal, approvals: [seal.approvals[0]!, seal.approvals[0]!] };
  refuses('BAD_SIGNATURE', () => verifyFile({ seal: copied, bytes, policy, now: NOW }), 'twice');
  const renamed = { ...seal, approvals: [seal.approvals[0]!, { ...seal.approvals[0]!, approver: 'carol' }] };
  refuses('BAD_SIGNATURE', () => verifyFile({ seal: renamed, bytes, policy, now: NOW }), 'carol');
});

test('an outsider cannot approve', () => {
  const { bytes, seal } = sealed(rows, []);
  refuses('NOT_ALLOWED', () => approve({ seal, bytes, policy, approver: { id: 'mallory', key: keys.mallory }, payeeBook: book }));
  refuses('INVALID_KEY', () => approve({ seal, bytes, policy, approver: { id: 'bob', key: keys.mallory }, payeeBook: book }));
});

test('approvals cannot be moved to another seal', () => {
  const { seal: approved } = sealed();
  const { bytes, seal } = sealed(rows, []);
  refuses('BAD_SIGNATURE', () => verifyFile({ seal: { ...seal, approvals: approved.approvals }, bytes, policy, now: NOW }));
});

test('a seal does not verify under another policy', () => {
  const { bytes, seal } = sealed(rows, ['bob']);
  const weaker = { ...policy, tiers: [{ currency: 'EUR', above: '0', approvals: 1 }] };
  refuses('NOT_ALLOWED', () => verifyFile({ seal, bytes, policy: weaker, now: NOW }), 'different policy');
});

test('an old seal expires', () => {
  const { bytes, seal } = sealed();
  verifyFile({ seal, bytes, policy, now: NOW + 24 * 3_600_000 });
  refuses('EXPIRED', () => verifyFile({ seal, bytes, policy, now: NOW + 24 * 3_600_000 + 1 }));
});

test('any edit to the seal file is refused', () => {
  const { bytes, seal } = sealed();
  const edits: Array<Partial<Seal>> = [
    { createdAt: NOW + 1 }, { sealId: 'x' }, { totals: { EUR: '1' } }, { root: 'AAAA' }, { rows: seal.rows.slice(1) },
    { debtors: ['X'] }, { file: { ...seal.file, name: 'other.csv' } }, { rows: [null as never] },
    { warnings: [{ kind: 'NEW_PAYEE', payoutId: 'P-1001', text: 'x' }] }, { makerSignature: '' }, { version: 2 as never },
  ];
  for (const change of edits) assert.throws(() => verifyFile({ seal: { ...seal, ...change }, bytes, policy, now: NOW }), { name: 'SealError' });
});

test('rows from another seal of the same file are refused', () => {
  const { bytes, seal } = sealed();
  const { seal: other } = sealed();
  refuses('BAD_SIGNATURE', () => verifyFile({ seal: { ...seal, rows: other.rows }, bytes, policy, now: NOW }), 'rows');
});

test('a file that debits an unlisted account cannot be sealed', () => {
  const rules = { ...policy, debtors: ['DE89370400440532013000'] };
  const seal = (debtor: string) => createSeal({
    bytes: toPain001(rows, { debtor }), fileName: 'p.xml', policy: rules, maker: { id: 'alice', key: keys.alice },
  });
  assert.deepEqual(seal('DE89370400440532013000').debtors, ['DE89370400440532013000']);
  refuses('NOT_ALLOWED', () => seal('GB29NWBK60161331926819'), 'GB29NWBK60161331926819');
});

test('a maker needs the matching key and role', () => {
  const as = (id: string, key: typeof keys.bob) => () =>
    createSeal({ bytes: toCsv(), fileName: 'p.csv', policy, maker: { id, key } });
  refuses('INVALID_KEY', as('alice', keys.mallory));
  refuses('NOT_ALLOWED', as('bob', keys.bob));
});
