/**
 * @votewatch/shared
 * Shared domain types, Zod schemas, and cryptographic utilities for the VoteWatch election observation platform.
 */

export const VOTEWATCH_VERSION = '0.1.0';

export interface HealthCheckResponse {
  status: 'ok' | 'degraded' | 'error';
  timestamp: string;
  version: string;
}
