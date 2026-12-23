# Threat model

## What is protected

The payouts people approved are the payouts the bank receives, once.

## Who we assume attacks

| Attacker | Can do |
| --- | --- |
| Someone with access to the folder or server | Read and replace payout files, seal files and the log |
| A dishonest maker | Use their own valid key and a modified tool |
| A dishonest approver | Use their own valid key |
| A careless process | Upload the same file twice, or an old one |

## Defences

| Attack | Defence | Where |
| --- | --- | --- |
| Change a payout | Salted hash per field, Merkle root signed by everyone | `src/seal.ts` |
| Seal other rows than the file shows | Rows, totals and warnings are recomputed from the file for each approval | `src/seal.ts` |
| Approve alone | Makers never count, people and keys must be distinct | `src/policy.ts` |
| Swap the policy | Its fingerprint is part of every signature | `src/policy.ts` |
| Show one amount here and another to the bank | Ambiguous CSV and XML is refused | `src/formats/` |
| Swap the file between check and upload | The checked bytes are written to a new file | `src/release.ts` |
| Release twice | Lock, log entry before the copy, content hash | `src/release.ts` |
| Rewrite history | Every log entry covers the one before | `src/log.ts` |
| Steal a key file | scrypt and AES-256-GCM | `src/keys.ts` |

## Not covered

- **The bank portal.** Compare the total and count shown by the bank with the output of `verify`.
- **Collusion.** Enough dishonest approvers can approve anything. The log records who approved each release.
- **A shortened log.** Cutting the newest entries leaves a valid shorter log. Record the head printed by `release` somewhere else, then use `checkHead`.
- **The computer that runs the tool.** Malware on the release machine can upload whatever it wants.
- **Payee book quality.** Warnings are only as good as the accounts recorded in it.

## Assumptions

- Each approver runs their own copy of the tool, with their own policy and payee book.
- The release machine gets its policy from a trusted place, not from the folder with the payout files.
- Cryptography comes from Node.js: Ed25519, SHA-256, scrypt and AES-256-GCM.
