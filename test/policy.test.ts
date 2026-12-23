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
