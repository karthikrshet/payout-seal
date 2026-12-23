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
