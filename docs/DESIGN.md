# Design notes

## Why each field has its own hash

A hash of the whole file says that something changed. Finance teams need to know what. With one salted hash per field, the tool can say "P-2001: account changed" without storing the old account number in the seal.

## Why some valid XML is refused

`12<!-- -->500.00` is `12500.00` to one parser and `12` to another. If this tool and the bank disagree, an attacker can use the gap. Payout files do not need comments, CDATA or custom entities, so refusing them costs nothing.
