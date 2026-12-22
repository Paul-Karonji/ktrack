import { describe, expect, it } from 'vitest';
import { canonicalJson } from './canonical';
import { submissionHash } from './server';
import { SignupSchema, SubmissionSchema } from './schemas';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const base = { clientKey: id(1), pollingStationId: id(2), contestId: id(3), photoId: id(4) };

describe('canonicalJson', () => {
  it('does not depend on key order, at any depth', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } })).toBe(
      canonicalJson({ a: { c: null, d: [1, { y: 2, z: 1 }] }, b: 1 }),
    );
  });
});

describe('submissionHash', () => {
  const input = {
    observerId: id(1),
    pollingStationId: id(2),
    contestId: id(3),
    photoSha256: 'a'.repeat(64),
    correctsId: null,
    createdAt: new Date('2026-09-22T09:00:00.000Z'),
    entries: [
      { candidateId: id(5), votes: 1 },
      { candidateId: id(6), votes: 2 },
    ],
  };
  it('ignores entry order but not votes or photo bytes', () => {
    const h = submissionHash(input);
    expect(submissionHash({ ...input, entries: [...input.entries].reverse() })).toBe(h);
    expect(submissionHash({ ...input, photoSha256: 'b'.repeat(64) })).not.toBe(h);
    expect(submissionHash({ ...input, entries: [{ candidateId: id(5), votes: 2 }] })).not.toBe(h);
  });
});

describe('schemas', () => {
  it('rejects a candidate listed twice', () => {
    const entries = [
      { candidateId: id(5), votes: 1 },
      { candidateId: id(5), votes: 1 },
    ];
    expect(SubmissionSchema.safeParse({ ...base, entries }).success).toBe(false);
  });
  it.each([-1, 1.5, 2_000_000])('rejects a vote count of %s', (votes) => {
    expect(SubmissionSchema.safeParse({ ...base, entries: [{ candidateId: id(5), votes }] }).success).toBe(false);
  });
  it('lowercases usernames and rejects weak passwords', () => {
    expect(SignupSchema.parse({ username: 'Amina_1', password: 'long-enough-pw' }).username).toBe('amina_1');
    expect(SignupSchema.safeParse({ username: 'amina', password: 'short' }).success).toBe(false);
  });
});
