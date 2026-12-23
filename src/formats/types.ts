import type { Payout } from '../payout.ts';

export type FormatName = 'csv' | 'pain.001' | 'nacha';

export interface ParsedFile {
  readonly format: FormatName;
  readonly payouts: readonly Payout[];
  /** Accounts or company ids the money is taken from, when the file says so. */
  readonly debtors: readonly string[];
  /** Data in the file that this tool does not understand. Never ignored silently. */
  readonly unread: readonly string[];
}
