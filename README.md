<p align="center"><img src="docs/images/banner.png" alt="payout-seal: catch any change to a payout file before it reaches the bank" width="100%"></p>

# payout-seal

Seal a payout file when it is approved. If one account number, amount or name changes before the upload, the release is refused and you see which payout was touched.

[![CI](https://github.com/karthikrshet/payout-seal/actions/workflows/ci.yml/badge.svg)](https://github.com/karthikrshet/payout-seal/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 22.18+](https://img.shields.io/badge/node-22.18%2B-339933.svg)

Reads CSV, ISO 20022 `pain.001` and NACHA files.

[![Demo: a payout file is sealed, approved, attacked and released](docs/images/demo.gif)](docs/demo.mp4)

[Watch the full video](docs/demo.mp4). Every line of output comes from running `npm run demo`.

## The problem

Most companies approve payouts in one system and upload a file to the bank from another. In between, the file sits in a folder, an inbox or on an SFTP server. Anyone who can write there can replace an account number. The total stays the same, the approvals are real, and the bank pays the attacker.

## How it works

![The maker seals the file, approvers sign it, and the release step compares every payout with the seal](docs/images/how-it-works.png)

1. **Seal.** The maker's tool reads the file, hashes every field of every payout and signs the result.
2. **Approve.** Each approver sees the total, the largest payout and all warnings, taken from the file itself, and signs with their own key.
3. **Release.** Just before the upload, the file is compared with the seal. It has to match, with enough approvals, in time, and only once.

## Quick start

```bash
git clone https://github.com/karthikrshet/payout-seal.git
cd payout-seal
npm install
npm run demo
```

The demo creates three people, a policy and a payout file in a temporary folder, then plays through an attack.

## Commands

```bash
npm run build && npm link

payout-seal keygen --as alice
payout-seal seal payouts.csv --as alice --key alice.key.json
payout-seal approve payouts.csv --as bob --key bob.key.json
payout-seal verify payouts.csv
payout-seal release payouts.csv --out outbox
payout-seal log releases.log
```

Upload the copy in `outbox`, not the original. It holds exactly the bytes that were checked.

### When the bank needs another format

Approve the CSV your team can read, then check the bank file made from it:

```bash
payout-seal release bank.xml --seal payouts.csv.seal.json --converted --out outbox
```

This passes only if both files contain the same payouts. Anything in the bank file that nobody approved, such as another debit account or an extra party, is refused.

## The policy file

```json
{
  "version": 1,
  "people": [
    { "id": "alice", "publicKey": "...", "roles": ["maker"] },
    { "id": "bob", "publicKey": "...", "roles": ["approver"] },
    { "id": "carol", "publicKey": "...", "roles": ["approver"] }
  ],
  "tiers": [
    { "currency": "EUR", "above": "0", "approvals": 1 },
    { "currency": "EUR", "above": "10000", "approvals": 2 }
  ],
  "approvalsForChangedBankDetails": 2,
  "validHours": 24,
  "debtors": ["DE75512108001245126199"]
}
```

`keygen` prints each person's public key. A currency without a tier cannot be paid. The policy is part of every signature, so a seal does not verify under a weaker policy.

## What it refuses

| Attack or mistake | Result |
| --- | --- |
| Any field of any payout changed, added or removed | `CONTENT_CHANGED`, with the payout id and field |
| Amounts of two payouts swapped, total unchanged | `CONTENT_CHANGED` |
| Too few approvals for the amount | `NEEDS_APPROVAL` |
| Maker approves their own file, or one person counts twice | `NOT_ALLOWED`, `BAD_SIGNATURE` |
| Maker hides a warning or states a lower total | `NOT_COVERED`, `INVALID_SEAL` |
| Same batch released twice, even in another format or under a new seal | `ALREADY_RELEASED` |
| Seal older than the policy allows | `EXPIRED` |
| Release log edited | `LOG_BROKEN` |
| XML comments, entities or repeated elements that programs read differently | `INVALID_FILE` |
| Wrong IBAN or routing check digits, wrong control totals | `INVALID_FILE` |

Each row has at least one test in [test/](test).

## Warnings approvers have to sign

- A known payee has new bank details. This is how most invoice fraud works, and it can require an extra approval.
- A payee has never been paid before.
- Two payees share one account.
- The same account gets the same amount twice.
- The file has a column or element the tool does not understand.

## Use it as a library

```ts
import { approve, createSeal, verifyFile } from 'payout-seal';

let seal = createSeal({ bytes, fileName: 'payouts.csv', policy, maker: { id: 'alice', key } });
seal = approve({ seal, bytes, policy, approver: { id: 'bob', key: bobsKey } });

const { match, payouts } = verifyFile({ seal, bytes, policy });
```

`provePayout` creates a proof for one payee that shows nothing about the others.

## Limits

- Version 0.1. It has not had an independent security audit.
- It protects the file up to the moment you upload it. What happens in the bank portal is outside its reach.
- If enough approvers work together, or their keys and passphrases are stolen, it cannot help.
- A seal file is as confidential as the payout file. Someone who has it can test guesses for account numbers.
- `pain.001` files with namespace prefixes and NACHA batches other than PPD and CCD are refused for now.

Read the [threat model](docs/THREAT_MODEL.md) before you use it with real money.

## Development

```bash
npm run typecheck
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE), by [Karthik Rajesh Shet](https://github.com/karthikrshet).
