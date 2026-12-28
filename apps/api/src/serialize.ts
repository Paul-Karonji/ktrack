import { Prisma } from '@prisma/client';
import type { Station, Submission } from '@votewatch/shared';
import type { Storage } from './common/storage';
import { checkForm } from './form-code';

export const submissionInclude = {
  photo: true,
  pollingStation: { select: { id: true, name: true, code: true } },
  contest: { select: { id: true, name: true } },
  observer: { select: { id: true, username: true } },
  entries: { include: { candidate: { select: { name: true } } }, orderBy: { candidate: { name: 'asc' } } },
} satisfies Prisma.SubmissionInclude;

export type SubmissionRow = Prisma.SubmissionGetPayload<{ include: typeof submissionInclude }>;

/** `withObserver` is for administrators only: public views never name observers. */
export function toSubmission(row: SubmissionRow, storage: Storage, withObserver = false): Submission {
  return {
    id: row.id,
    status: row.status,
    statusReason: row.statusReason,
    reviewed: row.reviewedAt !== null,
    reviewComment: row.reviewComment,
    createdAt: row.createdAt.toISOString(),
    correctsId: row.correctsId,
    hash: row.hash,
    photo: { id: row.photo.id, url: storage.url(row.photo), sha256: row.photo.sha256 },
    formCheck: checkForm(row.photo.formCode, row.pollingStation.code),
    station: row.pollingStation,
    contest: row.contest,
    entries: row.entries.map((e) => ({ candidateId: e.candidateId, candidateName: e.candidate.name, votes: e.votes })),
    ...(withObserver ? { observer: row.observer } : {}),
  };
}

export function toStation(s: Station): Station {
  const { id, name, code, county, constituency, ward, registeredVoters, active } = s;
  return { id, name, code, county, constituency, ward, registeredVoters, active };
}

/** Matches a name, a place, or the start of an IEBC code. */
export function stationSearch(q?: string): Prisma.PollingStationWhereInput {
  if (!q) return {};
  const contains = { contains: q, mode: 'insensitive' as const };
  return { OR: [{ name: contains }, { county: contains }, { constituency: contains }, { ward: contains }, { code: { startsWith: q } }] };
}
