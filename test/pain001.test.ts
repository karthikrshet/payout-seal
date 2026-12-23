import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFile } from '../src/index.ts';
import { refuses, toCsv, toPain001 } from './fixtures.ts';

const edit = (from: string | RegExp, to: string) => Buffer.from(toPain001().toString().replace(from, to));

test('a pain.001 file has the same payouts as the CSV', () => {
  const xml = parseFile(toPain001());
  assert.equal(xml.format, 'pain.001');
  assert.deepEqual(xml.payouts, parseFile(toCsv()).payouts);
  assert.deepEqual(xml.unread, []);
});

test('XML that parsers read differently is refused', () => {
  for (const amount of ['12<!-- -->500.00', '<![CDATA[12500.00]]>', '&#49;2500.00', '1<?x?>2500.00']) {
    refuses('INVALID_FILE', () => parseFile(edit('>12500.00<', `>${amount}<`)));
  }
});

test('DOCTYPE and external entities are refused', () => {
  const doctype = '?>\n<!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]>';
  refuses('INVALID_FILE', () => parseFile(edit('?>', doctype)));
});

test('repeated elements are refused', () => {
  refuses('INVALID_FILE', () => parseFile(edit('</InstdAmt>', '</InstdAmt><InstdAmt Ccy="EUR">1.00</InstdAmt>')));
  refuses('INVALID_FILE', () => parseFile(edit('</IBAN></Id>', '</IBAN><Othr><Id>999</Id></Othr></Id>')));
  refuses('INVALID_FILE', () => parseFile(edit('</Nm></Cdtr>', '</Nm><Nm>Mallory</Nm></Cdtr>')));
});

test('other namespaces and prefixes are refused', () => {
  refuses('INVALID_FILE', () => parseFile(edit('pain.001.001.09', 'pain.008.001.08')));
  refuses('INVALID_FILE', () => parseFile(edit('<GrpHdr>', '<GrpHdr><x:Nm xmlns:x="y">a</x:Nm>')));
});

test('wrong counts and control sums are refused', () => {
  refuses('INVALID_FILE', () => parseFile(edit('<NbOfTxs>3', '<NbOfTxs>4')), 'says 4');
  refuses('INVALID_FILE', () => parseFile(edit(/<CtrlSum>[\d.]+/, '<CtrlSum>1.00')), 'control sum');
});

test('elements that are not understood are reported', () => {
  const { unread } = parseFile(toPain001(undefined, { transfer: '<UltmtCdtr><Nm>Someone else</Nm></UltmtCdtr>' }));
  assert.deepEqual(unread, ['element PmtInf/CdtTrfTxInf/UltmtCdtr/Nm']);
});

test('the account the money comes from is read', () => {
  assert.deepEqual(parseFile(toPain001(undefined, { debtor: 'DE89370400440532013000' })).debtors, ['DE89370400440532013000']);
});
