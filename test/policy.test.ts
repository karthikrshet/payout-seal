import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPolicy, type Policy } from '../src/index.ts';
import { approvalsNeeded, policyFingerprint } from '../src/policy.ts';
import { refuses, team } from './fixtures.ts';

const { policy } = team();
const [alice, bob, carol] = policy.people as [Policy['people'][0], Policy['people'][0], Policy['people'][0]];

test('unsafe policies are refused', () => {
  const wrong: Array<Partial<Policy>> = [
    { people: [alice, { ...bob, publicKey: alice.publicKey }] },
    { people: [alice, { ...bob, id: 'alice' }] },
    { people: [alice, { ...bob, publicKey: 'short' }] },
    { tiers: [] },
    { tiers: [{ currency: 'EUR', above: '0', approvals: 0 }] },
    { tiers: [{ currency: 'EUR', above: '0', approvals: 4 }] },
    { approvalsForChangedBankDetails: 0 },
    { validHours: 0 },
    { validHours: 9999 },
    { version: 2 as never },
  ];
  for (const change of wrong) refuses('INVALID_POLICY', () => checkPolicy({ ...policy, ...change }));
});

test('the strictest matching tier wins', () => {
  const need = (sums: Array<[string, bigint]>, changed = false) => approvalsNeeded(policy, new Map(sums), changed);
  assert.equal(need([['EUR', 1_000_000n]]), 1);
  assert.equal(need([['EUR', 1_000_001n]]), 2);
  assert.equal(need([['EUR', 1n]], true), 2);
  refuses('NOT_ALLOWED', () => need([['EUR', 1n], ['USD', 1n]]), 'USD');
});

test('every policy change alters the fingerprint', () => {
  const changes: Array<Partial<Policy>> = [
    { people: [alice, bob] }, { people: [alice, bob, { ...carol, roles: ['maker'] }] },
    { tiers: policy.tiers.slice(0, 1) }, { approvalsForChangedBankDetails: 1 }, { validHours: 1 }, { debtors: [] }, { debtors: ['X'] },
  ];
  const seen = new Set([policyFingerprint(policy), ...changes.map((change) => policyFingerprint({ ...policy, ...change }))]);
  assert.equal(seen.size, changes.length + 1);
});
