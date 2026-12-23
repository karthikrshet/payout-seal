import { createHash } from 'node:crypto';

/** Encode fields as `u32 length || bytes` so text cannot move between fields. */
export function encodeFields(fields: ReadonlyArray<string | Uint8Array>): Buffer {
  return Buffer.concat(fields.flatMap((field) => {
    const bytes = Buffer.from(field as string);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    return [length, bytes];
  }));
}

export function sha256(data: Uint8Array): Buffer {
  return createHash('sha256').update(data).digest();
}

/** Hash a list of fields under a purpose label. */
export function hashFields(purpose: string, fields: ReadonlyArray<string | Uint8Array>): Buffer {
  return sha256(encodeFields([`payout-seal/${purpose}/v1`, ...fields]));
}
