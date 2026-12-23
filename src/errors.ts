export type ErrorCode =
  | 'INVALID_FILE'
  | 'INVALID_POLICY'
  | 'INVALID_SEAL'
  | 'INVALID_KEY'
  | 'NOT_ALLOWED'
  | 'CONTENT_CHANGED'
  | 'NOT_COVERED'
  | 'BAD_SIGNATURE'
  | 'NEEDS_APPROVAL'
  | 'EXPIRED'
  | 'ALREADY_RELEASED'
  | 'LOG_BROKEN';

export class SealError extends Error {
  readonly code: ErrorCode;
  /** One line per problem, ready to show to a person. */
  readonly details: readonly string[];

  constructor(code: ErrorCode, message: string, details: readonly string[] = []) {
    super(message);
    this.name = 'SealError';
    this.code = code;
    this.details = details;
  }
}
