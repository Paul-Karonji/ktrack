import { createHash } from 'node:crypto';
import { canonicalJson } from './canonical';

export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** SHA-256 of the canonical JSON form of a record. */
export function hashRecord(record: unknown): string {
  return sha256(canonicalJson(record));
}

export interface SubmissionHashInput {
  observerId: string;
  pollingStationId: string;
  contestId: string;
  photoSha256: string;
  correctsId: string | null;
  createdAt: Date;
  entries: { candidateId: string; votes: number }[];
}

/** Fingerprint of one ballot submission, including the photo bytes' hash. */
export function submissionHash(input: SubmissionHashInput): string {
  const entries = input.entries
    .map((e) => ({ candidateId: e.candidateId, votes: e.votes }))
    .sort((a, b) => a.candidateId.localeCompare(b.candidateId));
  return hashRecord({ ...input, entries });
}

export interface AuditHashInput {
  prevHash: string;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  details: unknown;
  createdAt: Date;
}

export const AUDIT_GENESIS = '0'.repeat(64);

export function auditHash(input: AuditHashInput): string {
  return hashRecord(input);
}
