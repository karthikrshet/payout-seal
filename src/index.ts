export { createSeal, approve, verifyFile, describeChanges } from './seal.ts';
export type { Seal, SealedRow, Approval, Match, Verified, CreateSealInput, ApproveInput, VerifyInput } from './seal.ts';
export { SealError, type ErrorCode } from './errors.ts';
export { checkPolicy, type Policy, type Person, type Tier } from './policy.ts';
