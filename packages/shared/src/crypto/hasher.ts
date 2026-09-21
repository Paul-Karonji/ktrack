import { createHash } from 'node:crypto';

/**
 * Calculates a SHA-256 hex digest for a string payload.
 */
function sha256(payload: string): string {
  return createHash('sha256').update(payload).digest('hex');
}

/**
 * Calculates a deterministic SHA-256 cryptographic hash for an observation record.
 * Format:
 * SHA-256(observerId + ":" + pollingStationId + ":" + position + ":" + candidateName + ":" + votes + ":" + photoUrl + ":" + (createdAt instanceof Date ? createdAt.toISOString() : createdAt))
 */
export function calculateObservationHash(data: {
  observerId: string;
  pollingStationId: string;
  position: string;
  candidateName: string;
  votes: number;
  photoUrl: string;
  createdAt: string | Date;
}): string {
  const createdStr = data.createdAt instanceof Date ? data.createdAt.toISOString() : data.createdAt;
  const payload = `${data.observerId}:${data.pollingStationId}:${data.position}:${data.candidateName}:${data.votes}:${data.photoUrl}:${createdStr}`;
  return sha256(payload);
}

/**
 * Calculates a deterministic SHA-256 cryptographic hash for an immutable audit log entry.
 * Format:
 * SHA-256(actorId + ":" + actionType + ":" + targetId + ":" + (timestamp instanceof Date ? timestamp.toISOString() : timestamp) + ":" + (details ? JSON.stringify(details) : ""))
 */
export function calculateAuditHash(data: {
  actorId: string;
  actionType: string;
  targetId: string;
  timestamp: string | Date;
  details?: any;
}): string {
  const timeStr = data.timestamp instanceof Date ? data.timestamp.toISOString() : data.timestamp;
  const detailsStr = data.details ? JSON.stringify(data.details) : '';
  const payload = `${data.actorId}:${data.actionType}:${data.targetId}:${timeStr}:${detailsStr}`;
  return sha256(payload);
}

/**
 * Calculates a deterministic SHA-256 cryptographic hash for a polling station record.
 * Format:
 * SHA-256(name + ":" + (county ?? "") + ":" + (ward ?? "") + ":" + createdById + ":" + (createdAt instanceof Date ? createdAt.toISOString() : createdAt))
 */
export function calculateStationHash(data: {
  name: string;
  county?: string | null;
  ward?: string | null;
  createdById: string;
  createdAt: string | Date;
}): string {
  const createdStr = data.createdAt instanceof Date ? data.createdAt.toISOString() : data.createdAt;
  const countyStr = data.county ?? '';
  const wardStr = data.ward ?? '';
  const payload = `${data.name}:${countyStr}:${wardStr}:${data.createdById}:${createdStr}`;
  return sha256(payload);
}

/**
 * Calculates a deterministic SHA-256 cryptographic hash for a user record.
 * Format:
 * SHA-256(username + ":" + role + ":" + (createdAt instanceof Date ? createdAt.toISOString() : createdAt))
 */
export function calculateUserHash(data: {
  username: string;
  role: string;
  createdAt: string | Date;
}): string {
  const createdStr = data.createdAt instanceof Date ? data.createdAt.toISOString() : data.createdAt;
  const payload = `${data.username}:${data.role}:${createdStr}`;
  return sha256(payload);
}

/**
 * Calculates a deterministic SHA-256 cryptographic hash for a candidate record.
 * Format:
 * SHA-256(name + ":" + position + ":" + (createdAt instanceof Date ? createdAt.toISOString() : createdAt))
 */
export function calculateCandidateHash(data: {
  name: string;
  position: string;
  createdAt: string | Date;
}): string {
  const createdStr = data.createdAt instanceof Date ? data.createdAt.toISOString() : data.createdAt;
  const payload = `${data.name}:${data.position}:${createdStr}`;
  return sha256(payload);
}

/**
 * Calculates a deterministic SHA-256 cryptographic hash for a conflict record.
 * Format:
 * SHA-256(observationId1 + ":" + observationId2 + ":" + reason + ":" + (createdAt instanceof Date ? createdAt.toISOString() : createdAt))
 */
export function calculateConflictHash(data: {
  observationId1: string;
  observationId2: string;
  reason: string;
  createdAt: string | Date;
}): string {
  const createdStr = data.createdAt instanceof Date ? data.createdAt.toISOString() : data.createdAt;
  const payload = `${data.observationId1}:${data.observationId2}:${data.reason}:${createdStr}`;
  return sha256(payload);
}

/**
 * Verifies that a stored observation hash matches the recalculation from the observation data.
 */
export function verifyObservationHash(
  storedHash: string,
  data: Parameters<typeof calculateObservationHash>[0]
): boolean {
  return calculateObservationHash(data) === storedHash;
}

