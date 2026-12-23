import { SealError } from './errors.ts';

const EXPONENTS: Readonly<Record<string, number>> = {
  BIF: 0, CLP: 0, DJF: 0, GNF: 0, ISK: 0, JPY: 0, KMF: 0, KRW: 0, PYG: 0,
  RWF: 0, UGX: 0, UYI: 0, VND: 0, VUV: 0, XAF: 0, XOF: 0, XPF: 0,
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3,
  CLF: 4, UYW: 4,
};
const KNOWN = new Set([...Intl.supportedValuesOf('currency'), ...Object.keys(EXPONENTS)]);

export function exponentOf(currency: string): number {
  if (!KNOWN.has(currency)) throw new SealError('INVALID_FILE', `Unknown currency "${currency}"`);
  return EXPONENTS[currency] ?? 2;
}

/**
 * Only plain decimals with a dot are accepted. `1,000` or `1.000` can mean
 * different amounts in different countries, so anything ambiguous is refused.
 */
export function parseAmount(text: string, currency: string, allowZero = false): bigint {
  const exponent = exponentOf(currency);
  const match = /^(\d{1,15})(?:\.(\d+))?$/.exec(text);
  const fraction = match?.[2] ?? '';
  if (!match || fraction.length > exponent) {
    throw new SealError('INVALID_FILE', `"${text}" is not a valid ${currency} amount`);
  }
  const minor = BigInt(match[1]! + fraction.padEnd(exponent, '0'));
  if (minor === 0n && !allowZero) throw new SealError('INVALID_FILE', 'Amounts must be greater than zero');
  return minor;
}

export function formatAmount(minor: bigint, currency: string): string {
  const exponent = exponentOf(currency);
  const digits = minor.toString().padStart(exponent + 1, '0');
  const whole = digits.slice(0, digits.length - exponent).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${currency} ${exponent ? `${whole}.${digits.slice(-exponent)}` : whole}`;
}
