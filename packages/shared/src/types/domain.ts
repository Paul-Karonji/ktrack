/**
 * VoteWatch Domain Models & Types
 * Defines the core domain entities, roles, and status enums.
 */

export enum Role {
  OBSERVER = 'OBSERVER',
  ADMIN = 'ADMIN',
}

export enum ObservationStatus {
  VALID = 'VALID',
  SUSPICIOUS = 'SUSPICIOUS',
  INVALID = 'INVALID',
  CONFLICT = 'CONFLICT',
}

export interface User {
  id: string;
  username: string;
  passwordHash: string;
  role: Role;
  createdAt: Date | string;
  updatedAt: Date | string;
  hash: string;
}

export interface PollingStation {
  id: string;
  name: string;
  county?: string | null;
  ward?: string | null;
  registeredVoters?: number | null;
  createdById: string;
  createdAt: Date | string;
  hash: string;
}

export interface ObserverPollingStation {
  id: string;
  observerId: string;
  pollingStationId: string;
  assignedAt: Date | string;
  hash: string;
}

export interface Candidate {
  id: string;
  name: string;
  position: string;
  createdAt: Date | string;
  hash: string;
}

export interface Observation {
  id: string;
  submissionGroupId: string;
  observerId: string;
  pollingStationId: string;
  position: string;
  candidateName: string;
  votes: number;
  photoUrl: string;
  status: ObservationStatus;
  createdAt: Date | string;
  hash: string;
}

export interface Conflict {
  id: string;
  observationId1: string;
  observationId2: string;
  reason: string;
  createdAt: Date | string;
  hash: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actionType: string;
  targetId: string;
  targetTable: string;
  details?: Record<string, any> | any;
  timestamp: Date | string;
  hash: string;
}
