/** Response shapes shared by the API and the web app. */
export type Role = 'OBSERVER' | 'ADMIN';
export type AccountStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
export type SubmissionStatus = 'VALID' | 'CONFLICT' | 'SUSPICIOUS' | 'INVALID' | 'SUPERSEDED';
export type Confidence = 'VERIFIED' | 'CONFIRMED' | 'UNCONFIRMED' | 'DISPUTED';

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SessionUser {
  id: string;
  username: string;
  role: Role;
  status: AccountStatus;
  mustChangePassword: boolean;
}

export interface StationRef {
  id: string;
  name: string;
  /** IEBC's 15-digit code. Null for stations added by hand. */
  code: string | null;
}

export interface Station extends StationRef {
  county: string | null;
  constituency: string | null;
  ward: string | null;
  registeredVoters: number | null;
  active: boolean;
}

export interface Candidate {
  id: string;
  name: string;
  active: boolean;
}

export interface Contest {
  id: string;
  name: string;
  active: boolean;
  candidates: Candidate[];
}

export interface Assignment {
  id: string;
  status: AccountStatus;
  createdAt: string;
  station: Station;
  observer?: { id: string; username: string };
}

export interface Observer {
  id: string;
  username: string;
  status: AccountStatus;
  createdAt: string;
  submissions: number;
}

export interface VoteLine {
  candidateId: string;
  candidateName: string;
  votes: number;
}

/**
 * What the QR code on the photographed form says. DIFFERENT names another
 * station; UNREAD proves nothing. Null when the station has no IEBC code.
 */
export type FormCheck = 'MATCH' | 'DIFFERENT' | 'UNREAD' | null;

export interface Submission {
  id: string;
  status: SubmissionStatus;
  statusReason: string | null;
  reviewed: boolean;
  reviewComment: string | null;
  createdAt: string;
  correctsId: string | null;
  hash: string;
  photo: { id: string; url: string; sha256: string };
  formCheck: FormCheck;
  station: StationRef;
  contest: { id: string; name: string };
  entries: VoteLine[];
  observer?: { id: string; username: string };
}

export interface Conflict {
  id: string;
  reason: string;
  createdAt: string;
  resolvedAt: string | null;
  resolution: string | null;
  station: StationRef;
  contest: { id: string; name: string };
  submissions: Submission[];
}

export interface CandidateTotal extends VoteLine {
  percentage: number;
}

export interface ContestResults {
  contest: { id: string; name: string };
  totalVotes: number;
  /** Stations open for reporting. */
  stationCount: number;
  stations: { confirmed: number; verified: number; unconfirmed: number; disputed: number };
  candidates: CandidateTotal[];
}

export interface StationResult {
  station: Station;
  confidence: Confidence;
  observers: number;
  totalVotes: number;
  entries: VoteLine[];
}

export interface StationDetail extends StationResult {
  contest: { id: string; name: string };
  evidence: Omit<Submission, 'observer' | 'reviewComment'>[];
}

export interface AuditEntry {
  seq: number;
  action: string;
  targetType: string;
  targetId: string;
  details: unknown;
  createdAt: string;
  prevHash: string;
  hash: string;
  actor: string | null;
}

export interface AuditVerification {
  valid: boolean;
  entries: number;
  headHash: string;
  brokenAtSeq: number | null;
}

export interface Verification {
  submissionId: string;
  recordIntact: boolean;
  photoIntact: boolean;
  storedHash: string;
  calculatedHash: string;
}

export interface TallyEvent {
  type: 'TALLY_UPDATED';
  contestId: string | null;
}
