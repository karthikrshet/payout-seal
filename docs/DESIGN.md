# Design notes

## Why each field has its own hash

A hash of the whole file says that something changed. Finance teams need to know what. With one salted hash per field, the tool can say "P-2001: account changed" without storing the old account number in the seal.

## Why some valid XML is refused

`12<!-- -->500.00` is `12500.00` to one parser and `12` to another. If this tool and the bank disagree, an attacker can use the gap. Payout files do not need comments, CDATA or custom entities, so refusing them costs nothing.

## Why the log entry is written before the copy

If the computer crashes between the two, the batch counts as released but was not uploaded. Someone has to look at it and make a new seal. In the other order, a crash could lead to paying twice, which is worse.

## How two formats are compared

Every parser returns the same seven fields: id, payee name, account, bank code, amount in minor units, currency and reference. The seal covers those fields, so the order of rows and the file format do not matter. The parser also lists everything it did not understand, and a converted file with such data is refused.

## Proof for one payee

Payouts are the leaves of a Merkle tree built like RFC 6962. A proof holds one row and the hashes next to its path, so a payee can check that they were in the batch. Random salts stop them from guessing the neighbours.
