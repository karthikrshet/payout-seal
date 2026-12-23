import {
  createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, scryptSync,
  sign, verify, type KeyObject,
} from 'node:crypto';
import { SealError } from './errors.ts';

export function exportPublicKey(key: KeyObject): string {
  const publicKey = key.type === 'private' ? createPublicKey(key) : key;
  return Buffer.from(publicKey.export({ format: 'jwk' }).x!, 'base64url').toString('base64url');
}

export function importPublicKey(text: string): KeyObject {
  if (!/^[\w-]{43}$/.test(text)) throw new SealError('INVALID_KEY', 'A public key must be 32 bytes in base64url');
  return createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: text } });
}
