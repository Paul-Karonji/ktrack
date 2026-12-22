/** Counting rules for one polling station and contest. Pure functions. */
import type { Confidence, SubmissionStatus } from '@votewatch/shared';

export interface GroupSubmission {
  id: string;
  observerId: string;
  status: SubmissionStatus;
  /** An administrator decided this one; automation never changes it. */
  reviewed: boolean;
  /** Filed by a suspended or rejected observer and never reviewed. */
  excluded?: boolean;
  entries: { candidateId: string; votes: number }[];
}

/** Identical candidate set and counts give an identical fingerprint. */
export function fingerprint(s: Pick<GroupSubmission, 'entries'>): string {
  return s.entries
    .map((e) => `${e.candidateId}=${e.votes}`)
    .sort()
    .join(',');
}

export const isActive = (s: GroupSubmission) => !s.excluded && (s.status === 'VALID' || s.status === 'CONFLICT');
const isAccepted = (s: GroupSubmission) => s.reviewed && s.status === 'VALID';

export function evaluate(subs: GroupSubmission[]): {
  changes: { id: string; status: 'VALID' | 'CONFLICT' }[];
  conflicting: string[];
} {
  const active = subs.filter(isActive);
  const accepted = active.find(isAccepted);
  const open = active.filter((s) => !s.reviewed);
  const agree = new Set(open.map(fingerprint)).size <= 1;
  const reference = accepted ? fingerprint(accepted) : agree && open[0] ? fingerprint(open[0]) : null;

  const next = open.map((s) => ({ s, status: fingerprint(s) === reference ? ('VALID' as const) : ('CONFLICT' as const) }));
  const conflicting = next.filter((n) => n.status === 'CONFLICT').map((n) => n.s.id);
  if (conflicting.length && accepted) conflicting.push(accepted.id);

  return {
    changes: next.filter((n) => n.status !== n.s.status).map((n) => ({ id: n.s.id, status: n.status })),
    conflicting,
  };
}

export interface GroupTally {
  confidence: Confidence;
  /** Distinct observers behind the counted figures. */
  observers: number;
  /** Empty when disputed. */
  entries: { candidateId: string; votes: number }[];
}

/** At most one set of figures is ever counted per station and contest. */
export function tallyGroup(subs: GroupSubmission[]): GroupTally | null {
  const active = subs.filter(isActive);
  if (!active.length) return null;
  const accepted = active.find(isAccepted);
  if (!accepted && active.some((s) => s.status === 'CONFLICT')) return { confidence: 'DISPUTED', observers: 0, entries: [] };

  const counted = accepted ?? active[0];
  const matching = active.filter((s) => fingerprint(s) === fingerprint(counted));
  const observers = new Set(matching.map((s) => s.observerId)).size;
  const confidence: Confidence = accepted ? 'VERIFIED' : observers >= 2 ? 'CONFIRMED' : 'UNCONFIRMED';
  return { confidence, observers, entries: counted.entries };
}
