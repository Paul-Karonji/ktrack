import { describe, it, expect } from 'vitest';
import {
  calculateObservationHash,
  calculateAuditHash,
  calculateStationHash,
  calculateUserHash,
  calculateCandidateHash,
  verifyObservationHash,
} from './hasher';

describe('Cryptographic Hasher', () => {
  describe('calculateObservationHash', () => {
    const validData = {
      observerId: 'obs-uuid-001',
      pollingStationId: 'station-uuid-101',
      position: 'Presidential',
      candidateName: 'Alice Candidate',
      votes: 1250,
      photoUrl: 'https://pub-8390983c57874384ac907d4a94c0a972.r2.dev/photos/form34a.jpg',
      createdAt: '2026-09-22T10:00:00.000Z',
    };

    const expectedHash = '5cc656eb7f92f826c5644898d8c8f9763b72fe6e8826729eb32de7d0159e704c';

    it('should compute exact deterministic SHA-256 hash for observation test vector', () => {
      const hash = calculateObservationHash(validData);
      expect(hash).toBe(expectedHash);
    });

    it('should handle Date object for createdAt identically to ISO string', () => {
      const hash = calculateObservationHash({
        ...validData,
        createdAt: new Date('2026-09-22T10:00:00.000Z'),
      });
      expect(hash).toBe(expectedHash);
    });

    it('should produce a completely different hash if votes count changes by 1', () => {
      const hashOriginal = calculateObservationHash(validData);
      const hashTampered = calculateObservationHash({
        ...validData,
        votes: 1251,
      });
      expect(hashTampered).not.toBe(hashOriginal);
      expect(hashTampered).toHaveLength(64);
    });

    it('should produce a completely different hash if observerId changes', () => {
      const hashOriginal = calculateObservationHash(validData);
      const hashTampered = calculateObservationHash({
        ...validData,
        observerId: 'obs-uuid-002',
      });
      expect(hashTampered).not.toBe(hashOriginal);
    });

    it('should produce a completely different hash if candidateName changes', () => {
      const hashOriginal = calculateObservationHash(validData);
      const hashTampered = calculateObservationHash({
        ...validData,
        candidateName: 'Bob Candidate',
      });
      expect(hashTampered).not.toBe(hashOriginal);
    });

    it('should produce a completely different hash if photoUrl changes', () => {
      const hashOriginal = calculateObservationHash(validData);
      const hashTampered = calculateObservationHash({
        ...validData,
        photoUrl: 'https://pub-8390983c57874384ac907d4a94c0a972.r2.dev/photos/tampered.jpg',
      });
      expect(hashTampered).not.toBe(hashOriginal);
    });
  });

  describe('calculateAuditHash', () => {
    const auditDataWithDetails = {
      actorId: 'admin-uuid-001',
      actionType: 'FLAG_STATUS',
      targetId: 'obs-uuid-999',
      timestamp: '2026-09-22T12:00:00.000Z',
      details: { status: 'SUSPICIOUS', reason: 'discrepancy' },
    };

    const expectedAuditHash = '472e9a61a95096fa52cba21fd2cf6dd41c43cec9759180c29cb8244e04fcf4ad';

    it('should compute exact deterministic SHA-256 hash for audit entry with details', () => {
      const hash = calculateAuditHash(auditDataWithDetails);
      expect(hash).toBe(expectedAuditHash);
    });

    it('should compute exact deterministic SHA-256 hash when timestamp is Date object', () => {
      const hash = calculateAuditHash({
        ...auditDataWithDetails,
        timestamp: new Date('2026-09-22T12:00:00.000Z'),
      });
      expect(hash).toBe(expectedAuditHash);
    });

    it('should compute exact deterministic SHA-256 hash when details are omitted', () => {
      const hash = calculateAuditHash({
        actorId: 'admin-uuid-001',
        actionType: 'LOGIN',
        targetId: 'user-001',
        timestamp: '2026-09-22T12:00:00.000Z',
      });
      expect(hash).toBe('da4ee557750a2d961f5d854c884c3866ed3bec5b640cc0fb5e1412d1d8911c60');
    });

    it('should produce a different hash if actionType changes', () => {
      const hashOriginal = calculateAuditHash(auditDataWithDetails);
      const hashTampered = calculateAuditHash({
        ...auditDataWithDetails,
        actionType: 'DELETE_ATTEMPT',
      });
      expect(hashTampered).not.toBe(hashOriginal);
    });
  });

  describe('calculateStationHash', () => {
    const stationData = {
      name: 'Nairobi Primary School Stn 1',
      county: 'Nairobi',
      ward: 'Kilimani',
      createdById: 'admin-001',
      createdAt: '2026-09-22T08:00:00.000Z',
    };

    const expectedStationHash = 'a2e47825d217b37b6e0ffa54ec03e5f7777c4ceb239c1aac99c3e6b35e4564ac';

    it('should compute exact deterministic SHA-256 hash for station with county and ward', () => {
      const hash = calculateStationHash(stationData);
      expect(hash).toBe(expectedStationHash);
    });

    it('should compute exact deterministic SHA-256 hash when county and ward are null or undefined', () => {
      const hashWithNull = calculateStationHash({
        name: 'Polling Center 9',
        county: null,
        ward: null,
        createdById: 'admin-002',
        createdAt: '2026-09-22T09:00:00.000Z',
      });
      expect(hashWithNull).toBe('70f32fae9ff4c143a5694e158935d94aecfc6f70bc553b0a1dd42b8adfe9db06');

      const hashWithUndefined = calculateStationHash({
        name: 'Polling Center 9',
        createdById: 'admin-002',
        createdAt: new Date('2026-09-22T09:00:00.000Z'),
      });
      expect(hashWithUndefined).toBe('70f32fae9ff4c143a5694e158935d94aecfc6f70bc553b0a1dd42b8adfe9db06');
    });
  });

  describe('calculateUserHash', () => {
    it('should compute deterministic SHA-256 hash for user', () => {
      const hash = calculateUserHash({
        username: 'admin',
        role: 'ADMIN',
        createdAt: '2026-09-22T08:00:00.000Z',
      });
      expect(hash).toHaveLength(64);
      expect(typeof hash).toBe('string');
    });
  });

  describe('calculateCandidateHash', () => {
    it('should compute deterministic SHA-256 hash for candidate', () => {
      const hash = calculateCandidateHash({
        name: 'Sarah Jenkins',
        position: 'Presidential',
        createdAt: '2026-09-22T08:00:00.000Z',
      });
      expect(hash).toHaveLength(64);
      expect(typeof hash).toBe('string');
    });
  });

  describe('verifyObservationHash', () => {
    const validData = {
      observerId: 'obs-uuid-001',
      pollingStationId: 'station-uuid-101',
      position: 'Presidential',
      candidateName: 'Alice Candidate',
      votes: 1250,
      photoUrl: 'https://pub-8390983c57874384ac907d4a94c0a972.r2.dev/photos/form34a.jpg',
      createdAt: '2026-09-22T10:00:00.000Z',
    };

    const validHash = '5cc656eb7f92f826c5644898d8c8f9763b72fe6e8826729eb32de7d0159e704c';

    it('should return true when storedHash matches calculated hash', () => {
      expect(verifyObservationHash(validHash, validData)).toBe(true);
    });

    it('should return false when storedHash does not match calculated hash', () => {
      expect(verifyObservationHash('invalid_hash_string', validData)).toBe(false);
    });

    it('should return false when observation data was altered after hash creation', () => {
      const tamperedData = { ...validData, votes: 9999 };
      expect(verifyObservationHash(validHash, tamperedData)).toBe(false);
    });
  });
});
