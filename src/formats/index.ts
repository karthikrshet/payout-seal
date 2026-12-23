import { SealError } from '../errors.ts';
import { checkBatch } from '../payout.ts';
import { parseCsv } from './csv.ts';
import { parseNacha } from './nacha.ts';
import { parsePain001 } from './pain001.ts';
import type { ParsedFile } from './types.ts';

export type { FormatName, ParsedFile } from './types.ts';

const LIMIT = 50 * 1024 * 1024;

/** Decode and parse a payout file. The name and extension are never trusted. */
export function parseFile(bytes: Uint8Array): ParsedFile {
  if (bytes.length > LIMIT) throw new SealError('INVALID_FILE', 'The file is larger than 50 MB');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new SealError('INVALID_FILE', 'The file is not valid UTF-8');
  }
  if (text.includes('\0')) throw new SealError('INVALID_FILE', 'The file contains null characters');
  const parsed = text.trimStart().startsWith('<') ? parsePain001(text)
    : /^101.{91}\r?\n/.test(text) ? parseNacha(text)
      : parseCsv(text);
  checkBatch(parsed.payouts);
  return parsed;
}
