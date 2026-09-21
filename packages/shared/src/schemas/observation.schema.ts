import { z } from 'zod';

/**
 * Zod Schemas for API validation and type inference across the VoteWatch platform.
 */

export const CandidateSubmissionSchema = z.object({
  candidateName: z.string().min(1, 'Candidate name is required'),
  votes: z.number().int('Votes must be an integer').min(0, 'Votes cannot be negative'),
});

export const ObservationSubmissionSchema = z.object({
  pollingStationId: z.string().uuid('Invalid polling station ID format'),
  position: z.string().min(1, 'Position is required'),
  photoUrl: z.string().url('Photo URL must be a valid URL'),
  candidates: z.array(CandidateSubmissionSchema).min(1, 'At least one candidate result is required'),
});

export const ObserverSignupSchema = z.object({
  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(50, 'Username cannot exceed 50 characters'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const AdminLoginSchema = z.object({
  username: z.string().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

export const UpdateObservationStatusSchema = z.object({
  status: z.enum(['VALID', 'SUSPICIOUS', 'INVALID']),
  comment: z.string().min(1, 'Comment is required when updating observation status'),
});

export type CandidateSubmission = z.infer<typeof CandidateSubmissionSchema>;
export type ObservationSubmission = z.infer<typeof ObservationSubmissionSchema>;
export type ObserverSignup = z.infer<typeof ObserverSignupSchema>;
export type AdminLogin = z.infer<typeof AdminLoginSchema>;
export type UpdateObservationStatus = z.infer<typeof UpdateObservationStatusSchema>;
