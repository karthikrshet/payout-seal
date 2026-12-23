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
