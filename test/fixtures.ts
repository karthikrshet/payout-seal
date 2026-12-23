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
