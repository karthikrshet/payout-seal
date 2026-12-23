# Design notes

## Why each field has its own hash

A hash of the whole file says that something changed. Finance teams need to know what. With one salted hash per field, the tool can say "P-2001: account changed" without storing the old account number in the seal.
