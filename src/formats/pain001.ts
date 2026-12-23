import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { SealError } from '../errors.ts';
import { parseAmount } from '../money.ts';
import { makePayout, type Payout } from '../payout.ts';
import type { ParsedFile } from './types.ts';

/**
 * Comments, CDATA, entities and prefixes are legal XML, but two programs can
 * read them differently. An attacker could show one amount here and another to
 * the bank, so files that use them are refused.
 */
function checkXml(text: string): void {
  const refuse = (reason: string): never => {
    throw new SealError('INVALID_FILE', `XML ${reason}`);
  };
  if (/<!/.test(text)) refuse('comments, CDATA and DOCTYPE are not accepted');
  if (/<\?/.test(text.replace(/^<\?xml [^?]*\?>/, ''))) refuse('processing instructions are not accepted');
  if (/<\/?[\w.-]+:/.test(text)) refuse('namespace prefixes are not accepted');
  if (/&(?!(?:amp|lt|gt|quot|apos);)/.test(text)) refuse('contains an unknown entity');
  if (XMLValidator.validate(text) !== true) refuse('is not well formed');
}

type Node = { [name: string]: unknown };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
});

function children(node: unknown, name: string): Node[] {
  const value = (node as Node | undefined)?.[name];
  if (value === undefined) return [];
  return (Array.isArray(value) ? value : [value]) as Node[];
}

/** Follow a path. More than one match means the file is ambiguous. */
function value(node: unknown, path: string): string {
  let current: unknown = node;
  for (const name of path.split('/')) {
    const found = children(current, name);
    if (found.length > 1) throw new SealError('INVALID_FILE', `<${name}> appears more than once`);
    current = found[0];
  }
  if (typeof current === 'object' && current !== null) return String((current as Node)['#text'] ?? '');
  return typeof current === 'string' ? current : '';
}

const UNDERSTOOD = new Set([
  'GrpHdr/MsgId', 'GrpHdr/CreDtTm', 'GrpHdr/NbOfTxs', 'GrpHdr/CtrlSum', 'GrpHdr/InitgPty/Nm',
  'PmtInf/PmtInfId', 'PmtInf/PmtMtd', 'PmtInf/BtchBookg', 'PmtInf/NbOfTxs', 'PmtInf/CtrlSum',
  'PmtInf/ReqdExctnDt', 'PmtInf/ReqdExctnDt/Dt', 'PmtInf/PmtTpInf/SvcLvl/Cd', 'PmtInf/ChrgBr',
  'PmtInf/Dbtr/Nm', 'PmtInf/DbtrAcct/Id/IBAN', 'PmtInf/DbtrAcct/Id/Othr/Id', 'PmtInf/DbtrAcct/Ccy',
  'PmtInf/DbtrAgt/FinInstnId/BICFI', 'PmtInf/DbtrAgt/FinInstnId/BIC',
  ...[
    'PmtId/InstrId', 'PmtId/EndToEndId', 'Amt/InstdAmt', 'Cdtr/Nm', 'CdtrAcct/Id/IBAN', 'CdtrAcct/Id/Othr/Id',
    'CdtrAgt/FinInstnId/BICFI', 'CdtrAgt/FinInstnId/BIC', 'CdtrAgt/FinInstnId/ClrSysMmbId/MmbId', 'RmtInf/Ustrd',
  ].map((path) => `PmtInf/CdtTrfTxInf/${path}`),
]);

function findUnread(node: unknown, path = ''): string[] {
  if (typeof node !== 'object' || node === null) return UNDERSTOOD.has(path) ? [] : [`element ${path}`];
  return Object.entries(node).flatMap(([name, child]) => {
    if (name === '#text') return UNDERSTOOD.has(path) ? [] : [`element ${path}`];
    if (name.startsWith('@')) return name === '@xmlns' || name === '@Ccy' ? [] : [`attribute ${path}/${name}`];
    return [child].flat().flatMap((item) => findUnread(item, path ? `${path}/${name}` : name));
  });
}

function readTransfer(transfer: Node): Payout {
  const amount = children(children(transfer, 'Amt')[0], 'InstdAmt')[0];
  const currency = String(amount?.['@Ccy'] ?? '');
  const iban = value(transfer, 'CdtrAcct/Id/IBAN');
  const other = value(transfer, 'CdtrAcct/Id/Othr/Id');
  if (iban && other) throw new SealError('INVALID_FILE', 'A payout has both an IBAN and another account number');
  const bankCodes = ['BICFI', 'BIC', 'ClrSysMmbId/MmbId']
    .map((path) => value(transfer, `CdtrAgt/FinInstnId/${path}`)).filter(Boolean);
  if (bankCodes.length > 1) throw new SealError('INVALID_FILE', 'A payout has more than one bank code');
  return makePayout({
    id: value(transfer, 'PmtId/EndToEndId'),
    payeeName: value(transfer, 'Cdtr/Nm'),
    account: iban || other,
    bank: bankCodes[0] ?? '',
    amountMinor: parseAmount(value(transfer, 'Amt/InstdAmt'), currency),
    currency,
    reference: value(transfer, 'RmtInf/Ustrd'),
  });
}

/** ISO 20022 sums plain numbers across currencies, so compare as decimals. */
function checkControls(node: Node, transfers: readonly Node[], where: string): void {
  const count = value(node, 'NbOfTxs');
  if (count && count !== String(transfers.length)) {
    throw new SealError('INVALID_FILE', `${where} says ${count} payouts, but there are ${transfers.length}`);
  }
  const stated = value(node, 'CtrlSum');
  if (!stated) return;
  const scale = (text: string): bigint => {
    const match = /^(\d+)(?:\.(\d{1,5}))?$/.exec(text);
    if (!match) throw new SealError('INVALID_FILE', `${where} has an invalid control sum`);
    return BigInt(match[1]! + (match[2] ?? '').padEnd(5, '0'));
  };
  const actual = transfers.reduce((sum, transfer) => sum + scale(value(transfer, 'Amt/InstdAmt')), 0n);
  if (scale(stated) !== actual) throw new SealError('INVALID_FILE', `${where} control sum does not match the payouts`);
}

export function parsePain001(text: string): ParsedFile {
  checkXml(text);
  const root = parser.parse(text) as Node;
  const document = children(root, 'Document')[0];
  if (!/^urn:iso:std:iso:20022:tech:xsd:pain\.001\.001\.\d{2}$/.test(String(document?.['@xmlns'] ?? ''))) {
    throw new SealError('INVALID_FILE', 'This XML is not a pain.001 file');
  }
  const [body, ...extra] = children(document, 'CstmrCdtTrfInitn');
  if (!body || extra.length > 0) throw new SealError('INVALID_FILE', 'Expected exactly one CstmrCdtTrfInitn');
  const batches = children(body, 'PmtInf');
  const transfers = batches.flatMap((batch) => children(batch, 'CdtTrfTxInf'));
  checkControls(children(body, 'GrpHdr')[0] ?? {}, transfers, 'The file header');
  for (const batch of batches) checkControls(batch, children(batch, 'CdtTrfTxInf'), 'A payment batch');
  const debtors = batches
    .map((batch) => value(batch, 'DbtrAcct/Id/IBAN') || value(batch, 'DbtrAcct/Id/Othr/Id')).filter(Boolean);
  return {
    format: 'pain.001',
    payouts: transfers.map(readTransfer),
    debtors: [...new Set(debtors)],
    unread: [...new Set(findUnread(body))],
  };
}
