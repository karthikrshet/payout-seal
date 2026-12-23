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
