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

/** scrypt with 128 MB of memory makes guessing passphrases slow and expensive. */
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

export interface KeyFile {
  readonly version: 1;
  readonly publicKey: string;
  readonly salt: string;
  readonly iv: string;
  readonly tag: string;
  readonly encrypted: string;
}

export function createKeyFile(passphrase: string): KeyFile {
  if (passphrase.length < 12) throw new SealError('INVALID_KEY', 'Use a passphrase of at least 12 characters');
  const { privateKey } = generateKeyPairSync('ed25519');
  const publicKey = exportPublicKey(privateKey);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', scryptSync(passphrase, salt, 32, SCRYPT), iv);
  cipher.setAAD(Buffer.from(publicKey));
  const encrypted = Buffer.concat([cipher.update(privateKey.export({ format: 'der', type: 'pkcs8' })), cipher.final()]);
  const text = (bytes: Buffer): string => bytes.toString('base64url');
  return { version: 1, publicKey, salt: text(salt), iv: text(iv), tag: text(cipher.getAuthTag()), encrypted: text(encrypted) };
}

export function openKeyFile(file: KeyFile, passphrase: string): KeyObject {
  try {
    const bytes = (text: string): Buffer => Buffer.from(text, 'base64url');
    const key = scryptSync(passphrase, bytes(file.salt), 32, SCRYPT);
    const decipher = createDecipheriv('aes-256-gcm', key, bytes(file.iv), { authTagLength: 16 });
    decipher.setAAD(Buffer.from(file.publicKey));
    decipher.setAuthTag(bytes(file.tag));
    const der = Buffer.concat([decipher.update(bytes(file.encrypted)), decipher.final()]);
    return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  } catch {
    throw new SealError('INVALID_KEY', 'Wrong passphrase or damaged key file');
  }
}

export function signBytes(data: Uint8Array, key: KeyObject): string {
  return sign(null, data, key).toString('base64url');
}

export function isSigned(data: Uint8Array, signature: string, publicKey: string): boolean {
  return verify(null, data, importPublicKey(publicKey), Buffer.from(String(signature), 'base64url'));
}
