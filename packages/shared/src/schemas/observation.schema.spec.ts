import { describe, it, expect } from 'vitest';
import {
  CandidateSubmissionSchema,
  ObservationSubmissionSchema,
  ObserverSignupSchema,
  AdminLoginSchema,
  UpdateObservationStatusSchema,
} from './observation.schema';

describe('Observation & Authentication Zod Schemas', () => {
  describe('CandidateSubmissionSchema', () => {
    it('should accept valid candidate submission', () => {
      const result = CandidateSubmissionSchema.safeParse({
        candidateName: 'Jane Doe',
        votes: 350,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.candidateName).toBe('Jane Doe');
        expect(result.data.votes).toBe(350);
      }
    });

    it('should reject empty candidate name', () => {
      const result = CandidateSubmissionSchema.safeParse({
        candidateName: '',
        votes: 10,
      });
      expect(result.success).toBe(false);
    });

    it('should reject negative vote count', () => {
      const result = CandidateSubmissionSchema.safeParse({
        candidateName: 'Jane Doe',
        votes: -1,
      });
      expect(result.success).toBe(false);
    });

    it('should reject non-integer vote count', () => {
      const result = CandidateSubmissionSchema.safeParse({
        candidateName: 'Jane Doe',
        votes: 12.5,
      });
      expect(result.success).toBe(false);
    });
  });

  describe('ObservationSubmissionSchema', () => {
    const validObservation = {
      pollingStationId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
      position: 'Presidential',
      photoUrl: 'https://pub-8390983c57874384ac907d4a94c0a972.r2.dev/photos/form34a.jpg',
      candidates: [
        { candidateName: 'Candidate Alpha', votes: 450 },
        { candidateName: 'Candidate Beta', votes: 320 },
      ],
    };

    it('should accept a valid observation submission payload', () => {
      const result = ObservationSubmissionSchema.safeParse(validObservation);
      expect(result.success).toBe(true);
    });

    it('should reject non-UUID polling station ID', () => {
      const result = ObservationSubmissionSchema.safeParse({
        ...validObservation,
        pollingStationId: 'invalid-not-a-uuid',
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid photo URL format', () => {
      const result = ObservationSubmissionSchema.safeParse({
        ...validObservation,
        photoUrl: 'not-a-url',
      });
      expect(result.success).toBe(false);
    });

    it('should reject empty candidate list', () => {
      const result = ObservationSubmissionSchema.safeParse({
        ...validObservation,
        candidates: [],
      });
      expect(result.success).toBe(false);
    });

    it('should reject empty position', () => {
      const result = ObservationSubmissionSchema.safeParse({
        ...validObservation,
        position: '',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('ObserverSignupSchema', () => {
    it('should accept valid observer credentials', () => {
      const result = ObserverSignupSchema.safeParse({
        username: 'observer_01',
        password: 'securePassword123',
      });
      expect(result.success).toBe(true);
    });

    it('should reject username with less than 3 characters', () => {
      const result = ObserverSignupSchema.safeParse({
        username: 'ab',
        password: 'securePassword123',
      });
      expect(result.success).toBe(false);
    });

    it('should reject password with less than 6 characters', () => {
      const result = ObserverSignupSchema.safeParse({
        username: 'observer_01',
        password: '12345',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('AdminLoginSchema', () => {
    it('should accept valid admin credentials', () => {
      const result = AdminLoginSchema.safeParse({
        username: 'admin',
        password: 'AdminPassword123!',
      });
      expect(result.success).toBe(true);
    });

    it('should reject empty username or password', () => {
      expect(AdminLoginSchema.safeParse({ username: '', password: '123' }).success).toBe(false);
      expect(AdminLoginSchema.safeParse({ username: 'admin', password: '' }).success).toBe(false);
    });
  });

  describe('UpdateObservationStatusSchema', () => {
    it('should accept VALID, SUSPICIOUS, or INVALID status with comment', () => {
      expect(
        UpdateObservationStatusSchema.safeParse({
          status: 'VALID',
          comment: 'Verified against R2 photo tally sheet',
        }).success
      ).toBe(true);

      expect(
        UpdateObservationStatusSchema.safeParse({
          status: 'SUSPICIOUS',
          comment: 'Numbers do not match tally sheet clearly',
        }).success
      ).toBe(true);

      expect(
        UpdateObservationStatusSchema.safeParse({
          status: 'INVALID',
          comment: 'Form 34A is illegible or corrupted',
        }).success
      ).toBe(true);
    });

    it('should reject statuses not permitted for manual admin transition like CONFLICT', () => {
      const result = UpdateObservationStatusSchema.safeParse({
        status: 'CONFLICT',
        comment: 'Auto detected conflict',
      });
      expect(result.success).toBe(false);
    });

    it('should reject empty comment', () => {
      const result = UpdateObservationStatusSchema.safeParse({
        status: 'VALID',
        comment: '',
      });
      expect(result.success).toBe(false);
    });
  });
});
