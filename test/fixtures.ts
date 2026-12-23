import { generateKeyPairSync } from 'node:crypto';
import type { ErrorCode, Policy } from '../src/index.ts';
import { exportPublicKey } from '../src/keys.ts';
import assert from 'node:assert/strict';

export interface Row {
  id: string; name: string; account: string; bank: string; amount: string; currency: string; reference: string;
}

export const rows: readonly Row[] = [
  { id: 'P-1001', name: 'Northwind Traders', account: 'DE89370400440532013000', bank: 'COBADEFFXXX', amount: '12500.00', currency: 'EUR', reference: 'INV-88' },
  { id: 'P-1002', name: 'Cedar Tooling', account: 'GB29NWBK60161331926819', bank: 'NWBKGB2L', amount: '840.50', currency: 'EUR', reference: 'INV-91' },
  { id: 'P-1003', name: 'Müller & Söhne', account: 'FR1420041010050500013M02606', bank: 'PSSTFRPPXXX', amount: '99.99', currency: 'EUR', reference: 'INV-92' },
];

export function toCsv(list: readonly Row[] = rows): Buffer {
  const lines = list.map((r) => [r.id, r.name, r.account, r.bank, r.amount, r.currency, r.reference].join(','));
  return Buffer.from(`id,payee,iban,bic,amount,currency,reference\n${lines.join('\n')}\n`);
}

export function toPain001(list: readonly Row[] = rows, extra: { header?: string; transfer?: string; debtor?: string } = {}): Buffer {
  const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  const cents = list.reduce((sum, { amount }) => sum + BigInt(amount.replace('.', '')), 0n).toString();
  const transfers = list.map((r) => `
      <CdtTrfTxInf>
        <PmtId><EndToEndId>${r.id}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="${r.currency}">${r.amount}</InstdAmt></Amt>
        <CdtrAgt><FinInstnId><BICFI>${r.bank}</BICFI></FinInstnId></CdtrAgt>
        <Cdtr><Nm>${escape(r.name)}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${r.account}</IBAN></Id></CdtrAcct>
        <RmtInf><Ustrd>${r.reference}</Ustrd></RmtInf>${extra.transfer ?? ''}
      </CdtTrfTxInf>`).join('');
  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09">
  <CstmrCdtTrfInitn>
    <GrpHdr><MsgId>M1</MsgId><CreDtTm>2026-12-23T10:00:00Z</CreDtTm><NbOfTxs>${list.length}</NbOfTxs><CtrlSum>${cents.slice(0, -2)}.${cents.slice(-2)}</CtrlSum>${extra.header ?? ''}</GrpHdr>
    <PmtInf><PmtInfId>B1</PmtInfId><PmtMtd>TRF</PmtMtd><Dbtr><Nm>Acme</Nm></Dbtr>${extra.debtor
      ? `<DbtrAcct><Id><IBAN>${extra.debtor}</IBAN></Id></DbtrAcct>` : ''}${transfers}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`);
}

export interface AchRow { trace: string; name: string; account: string; routing: string; cents: bigint; code?: string }

export function toNacha(list: readonly AchRow[], change: { credit?: bigint; hash?: bigint } = {}): Buffer {
  const pad = (value: string | bigint | number, size: number): string => String(value).padStart(size, '0');
  const credit = change.credit ?? list.reduce((sum, { cents }) => sum + cents, 0n);
  const hash = change.hash ?? list.reduce((sum, { routing }) => sum + BigInt(routing.slice(0, 8)), 0n) % 10_000_000_000n;
  const lines = [
    `101 021000021 12345678901${'2612231000A094101'}${'FIRST BANK'.padEnd(23)}${'ACME INC'.padEnd(23)}`.padEnd(94),
    `5220${'ACME INC'.padEnd(16)}${''.padEnd(20)}1234567890PPD${'PAYOUT'.padEnd(10)}      261224   1${'02100002'}${pad(1, 7)}`,
    ...list.map((row) => `6${row.code ?? '22'}${row.routing}${row.account.padEnd(17)}${pad(row.cents, 10)}${''.padEnd(15)}${row.name.padEnd(22)}  0${row.trace}`),
    `8220${pad(list.length, 6)}${pad(hash, 10)}${pad(0, 12)}${pad(credit, 12)}1234567890${''.padEnd(25)}02100002${pad(1, 7)}`,
    `9${pad(1, 6)}${pad(1, 6)}${pad(list.length, 8)}${pad(hash, 10)}${pad(0, 12)}${pad(credit, 12)}`.padEnd(94),
  ];
  while (lines.length % 10) lines.push('9'.repeat(94));
  return Buffer.from(`${lines.join('\n')}\n`);
}

export function team() {
  const person = () => generateKeyPairSync('ed25519').privateKey;
  const keys = { alice: person(), bob: person(), carol: person(), mallory: person() };
  const policy: Policy = {
    version: 1,
    people: [
      { id: 'alice', publicKey: exportPublicKey(keys.alice), roles: ['maker', 'approver'] },
      { id: 'bob', publicKey: exportPublicKey(keys.bob), roles: ['approver'] },
      { id: 'carol', publicKey: exportPublicKey(keys.carol), roles: ['approver'] },
    ],
    tiers: [
      { currency: 'EUR', above: '0', approvals: 1 },
      { currency: 'EUR', above: '10000.00', approvals: 2 },
    ],
    approvalsForChangedBankDetails: 2,
    validHours: 24,
  };
  return { keys, policy };
}

export function refuses(code: ErrorCode, action: () => unknown, detail?: string): void {
  assert.throws(action, (error: { code?: string; details?: string[]; message?: string }) => {
    assert.equal(error.code, code, error.message);
    if (detail) assert.ok(`${error.message} ${error.details?.join(' ')}`.includes(detail), `${error.message} ${error.details}`);
    return true;
  });
}
