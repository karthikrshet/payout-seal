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
