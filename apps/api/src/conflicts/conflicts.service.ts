import { Injectable } from '@nestjs/common';
import { Observation, ObservationStatus } from '@prisma/client';

export interface EvaluateCandidateInput {
  candidateName: string;
  votes: number;
}

export interface EvaluateConflictsInput {
  observerId: string;
  pollingStationId: string;
  position: string;
  registeredVoters?: number | null;
  candidates: EvaluateCandidateInput[];
  existingObservations: Observation[];
}

export interface CandidateEvaluationResult {
  candidateName: string;
  votes: number;
  status: ObservationStatus;
  reason?: string;
}

export interface ExistingObservationUpdate {
  id: string;
  status: ObservationStatus;
}

export interface ConflictToCreate {
  existingObservationId: string;
  candidateName: string;
  reason: string;
}

export interface ConflictEvaluationResult {
  candidateEvaluations: CandidateEvaluationResult[];
  existingObservationsToUpdate: ExistingObservationUpdate[];
  conflictsToCreate: ConflictToCreate[];
}

@Injectable()
export class ConflictsService {
  /**
   * Evaluates election observation submission against conflict rules:
   * Rule 1 (Duplicate): Same observer submits again for same station/position/candidate -> marks SUSPICIOUS.
   * Rule 2 (Vote Mismatch): Different observer reports different vote count for same station/position/candidate -> marks both as CONFLICT.
   * Rule 3 (Threshold & Sanity): Total votes exceed registeredVoters threshold OR negative votes -> marks INVALID.
   * Default: VALID.
   */
  evaluateConflicts(input: EvaluateConflictsInput): ConflictEvaluationResult {
    const {
      observerId,
      registeredVoters,
      candidates,
      existingObservations,
    } = input;

    const candidateEvaluations: CandidateEvaluationResult[] = [];
    const existingObservationsToUpdateMap = new Map<string, ObservationStatus>();
    const conflictsToCreate: ConflictToCreate[] = [];

    // Calculate total votes across all candidates in this submission
    const totalVotesInSubmission = candidates.reduce(
      (sum, c) => sum + (c.votes || 0),
      0,
    );

    // Rule 3: Check registered voter threshold & sanity (non-negative votes)
    const isOverThreshold =
      registeredVoters !== null &&
      registeredVoters !== undefined &&
      registeredVoters > 0 &&
      totalVotesInSubmission > registeredVoters;

    const hasNegativeVotes = candidates.some((c) => c.votes < 0);

    if (isOverThreshold || hasNegativeVotes) {
      const reason = isOverThreshold
        ? `Total candidate votes (${totalVotesInSubmission}) exceed registered voters limit (${registeredVoters})`
        : 'Negative vote count detected';

      for (const candidate of candidates) {
        candidateEvaluations.push({
          candidateName: candidate.candidateName,
          votes: candidate.votes,
          status: ObservationStatus.INVALID,
          reason,
        });
      }

      return {
        candidateEvaluations,
        existingObservationsToUpdate: [],
        conflictsToCreate: [],
      };
    }

    // Evaluate each candidate individually
    for (const candidate of candidates) {
      const existingForCandidate = existingObservations.filter(
        (obs) =>
          obs.candidateName.trim().toLowerCase() ===
          candidate.candidateName.trim().toLowerCase(),
      );

      // Rule 1: Duplicate submission by SAME observer -> SUSPICIOUS
      const sameObserverObs = existingForCandidate.find(
        (obs) => obs.observerId === observerId,
      );

      if (sameObserverObs) {
        candidateEvaluations.push({
          candidateName: candidate.candidateName,
          votes: candidate.votes,
          status: ObservationStatus.SUSPICIOUS,
          reason: `Duplicate submission: observer ${observerId} already submitted for candidate "${candidate.candidateName}"`,
        });
        continue;
      }

      // Rule 2: Vote Count Mismatch with DIFFERENT observer(s) -> CONFLICT
      const differentObserverObs = existingForCandidate.filter(
        (obs) => obs.observerId !== observerId,
      );

      const mismatchedObs = differentObserverObs.filter(
        (obs) => obs.votes !== candidate.votes,
      );

      if (mismatchedObs.length > 0) {
        candidateEvaluations.push({
          candidateName: candidate.candidateName,
          votes: candidate.votes,
          status: ObservationStatus.CONFLICT,
          reason: `Vote count mismatch: reported ${candidate.votes}, previous observer(s) reported ${mismatchedObs.map((o) => o.votes).join(', ')}`,
        });

        for (const obs of mismatchedObs) {
          existingObservationsToUpdateMap.set(obs.id, ObservationStatus.CONFLICT);
          conflictsToCreate.push({
            existingObservationId: obs.id,
            candidateName: candidate.candidateName,
            reason: `Vote count discrepancy: ${obs.votes} vs ${candidate.votes}`,
          });
        }
        continue;
      }

      // Default: VALID
      candidateEvaluations.push({
        candidateName: candidate.candidateName,
        votes: candidate.votes,
        status: ObservationStatus.VALID,
      });
    }

    const existingObservationsToUpdate: ExistingObservationUpdate[] = Array.from(
      existingObservationsToUpdateMap.entries(),
    ).map(([id, status]) => ({ id, status }));

    return {
      candidateEvaluations,
      existingObservationsToUpdate,
      conflictsToCreate,
    };
  }
}
