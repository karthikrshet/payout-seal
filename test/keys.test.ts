import assert from 'node:assert/strict';
import test from 'node:test';
import { createKeyFile, exportPublicKey, openKeyFile } from '../src/index.ts';
import { isSigned, signBytes } from '../src/keys.ts';
import { refuses } from './fixtures.ts';

const passphrase = 'correct horse battery';
const file = createKeyFile(passphrase);

test('a key file opens with its passphrase and signs', () => {
  const key = openKeyFile(JSON.parse(JSON.stringify(file)), passphrase);
  assert.equal(exportPublicKey(key), file.publicKey);
  assert.equal(isSigned(Buffer.from('a'), signBytes(Buffer.from('a'), key), file.publicKey), true);
  assert.equal(isSigned(Buffer.from('b'), signBytes(Buffer.from('a'), key), file.publicKey), false);
});

test('wrong passphrases and edited key files are refused', () => {
  refuses('INVALID_KEY', () => openKeyFile(file, 'wrong passphrase'));
  refuses('INVALID_KEY', () => openKeyFile({ ...file, publicKey: createKeyFile(passphrase).publicKey }, passphrase));
  refuses('INVALID_KEY', () => createKeyFile('short'));
});
