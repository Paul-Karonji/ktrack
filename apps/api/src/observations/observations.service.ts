import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Observation } from '@prisma/client';
import {
  calculateObservationHash,
  verifyObservationHash,
  calculateAuditHash,
  calculateConflictHash,
} from '@votewatch/shared';
import { PrismaService } from '../prisma/prisma.service';
import { PollingStationsService } from '../polling-stations/polling-stations.service';
import { ConflictsService } from '../conflicts/conflicts.service';
import { TalliesService } from '../tallies/tallies.service';

export interface CandidateSubmissionItem {
  candidateName: string;
  votes: number;
}

export interface SubmitObservationsDto {
  pollingStationId: string;
  position: string;
  photoUrl: string;
  candidates: CandidateSubmissionItem[];
}

export interface SubmissionResult {
  submissionGroupId: string;
  count: number;
  observations: Observation[];
}

export interface HashVerificationResult {
  observationId: string;
  verified: boolean;
  storedHash: string;
  calculatedHash: string;
}

@Injectable()
export class ObservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pollingStationsService: PollingStationsService,
    private readonly conflictsService: ConflictsService,
    private readonly talliesService: TalliesService,
  ) {}

  /**
   * Ingests multi-candidate or single-candidate observation submissions atomically.
   * Enforces station assignment, computes SHA-256 hashes, evaluates conflict engine,
   * updates conflicting rows, and logs an immutable audit trail.
   */
  async submitObservations(
    dto: SubmitObservationsDto,
    observerId: string,
  ): Promise<SubmissionResult> {
    const cleanObserverId = observerId?.trim();
    if (!cleanObserverId) {
      throw new ForbiddenException('Observer identity required');
    }

    if (!dto || typeof dto !== 'object') {
      throw new BadRequestException('Request payload is required');
    }

    const pollingStationId = dto.pollingStationId?.trim();
    const position = dto.position?.trim();
    const photoUrl = dto.photoUrl?.trim();
    const candidates = dto.candidates;

    if (!pollingStationId) {
      throw new BadRequestException('pollingStationId is required');
    }
    if (!position) {
      throw new BadRequestException('position is required');
    }
    if (!photoUrl) {
      throw new BadRequestException('photoUrl is required');
    }
    if (!Array.isArray(candidates) || candidates.length === 0) {
      throw new BadRequestException('At least one candidate submission is required');
    }

    // Validate candidates: names and vote counts
    for (const c of candidates) {
      if (!c.candidateName || typeof c.candidateName !== 'string' || !c.candidateName.trim()) {
        throw new BadRequestException('Each candidate must have a valid name');
      }
      if (typeof c.votes !== 'number' || isNaN(c.votes) || c.votes < 0) {
        throw new BadRequestException('Vote counts cannot be negative');
      }
    }

    // Check station assignment: observer cannot submit for an unassigned station
    const isAssigned = await this.pollingStationsService.isObserverAssignedToStation(
      cleanObserverId,
      pollingStationId,
    );
    if (!isAssigned) {
      throw new ForbiddenException('Observer is not assigned to this polling station');
    }

    // Execute atomic transaction
    const result = await this.prisma.$transaction(async (tx) => {
      // Confirm polling station exists and fetch metadata (registeredVoters)
      const station = await tx.pollingStation.findUnique({
        where: { id: pollingStationId },
      });
      if (!station) {
        throw new NotFoundException(`Polling station with ID "${pollingStationId}" not found`);
      }

      // Query existing observations for this station and position
      const existingObservations = await tx.observation.findMany({
        where: {
          pollingStationId,
          position,
        },
      });

      // Run conflict detection engine
      const evaluation = this.conflictsService.evaluateConflicts({
        observerId: cleanObserverId,
        pollingStationId,
        position,
        registeredVoters: station.registeredVoters,
        candidates: candidates.map((c) => ({
          candidateName: c.candidateName.trim(),
          votes: Math.floor(c.votes),
        })),
        existingObservations,
      });

      const submissionGroupId = randomUUID();
      const submissionTime = new Date();
      const createdObservations: Observation[] = [];

      // Create observation records for each candidate
      for (const candidateEval of evaluation.candidateEvaluations) {
        const obsId = randomUUID();
        const hash = calculateObservationHash({
          observerId: cleanObserverId,
          pollingStationId,
          position,
          candidateName: candidateEval.candidateName,
          votes: candidateEval.votes,
          photoUrl,
          createdAt: submissionTime,
        });

        const created = await tx.observation.create({
          data: {
            id: obsId,
            submissionGroupId,
            observerId: cleanObserverId,
            pollingStationId,
            position,
            candidateName: candidateEval.candidateName,
            votes: candidateEval.votes,
            photoUrl,
            status: candidateEval.status,
            createdAt: submissionTime,
            hash,
          },
        });

        createdObservations.push(created);
      }

      // Update existing observations flagged for conflict
      for (const update of evaluation.existingObservationsToUpdate) {
        await tx.observation.update({
          where: { id: update.id },
          data: { status: update.status },
        });
      }

      // Insert Conflict table records
      for (const conflict of evaluation.conflictsToCreate) {
        const matchedNewObs = createdObservations.find(
          (o) =>
            o.candidateName.trim().toLowerCase() ===
            conflict.candidateName.trim().toLowerCase(),
        );

        if (matchedNewObs) {
          const conflictCreatedAt = new Date();
          const conflictHash = calculateConflictHash({
            observationId1: conflict.existingObservationId,
            observationId2: matchedNewObs.id,
            reason: conflict.reason,
            createdAt: conflictCreatedAt,
          });

          await tx.conflict.create({
            data: {
              id: randomUUID(),
              observationId1: conflict.existingObservationId,
              observationId2: matchedNewObs.id,
              reason: conflict.reason,
              createdAt: conflictCreatedAt,
              hash: conflictHash,
            },
          });
        }
      }

      // Record AuditLog entry for this submission
      const auditDetails = {
        submissionGroupId,
        pollingStationId,
        position,
        candidateCount: createdObservations.length,
        photoUrl,
        observations: createdObservations.map((o) => ({
          id: o.id,
          candidateName: o.candidateName,
          votes: o.votes,
          status: o.status,
        })),
      };

      const auditHash = calculateAuditHash({
        actorId: cleanObserverId,
        actionType: 'SUBMISSION',
        targetId: submissionGroupId,
        timestamp: submissionTime,
        details: auditDetails,
      });

      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          actorId: cleanObserverId,
          actionType: 'SUBMISSION',
          targetId: submissionGroupId,
          targetTable: 'Observation',
          details: auditDetails,
          timestamp: submissionTime,
          hash: auditHash,
        },
      });

      return {
        submissionGroupId,
        count: createdObservations.length,
        observations: createdObservations,
      };
    });

    // Notify real-time tally engine of new submission for this position
    this.talliesService.emitTallyUpdate(position);

    return result;
  }

  /**
   * Retrieves all observations submitted by a specific observer, ordered by createdAt descending.
   */
  async getObservationsByObserver(observerId: string): Promise<Observation[]> {
    const cleanObserverId = observerId?.trim();
    if (!cleanObserverId) {
      return [];
    }

    return this.prisma.observation.findMany({
      where: { observerId: cleanObserverId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Validates tamper integrity of an observation by recalculating its SHA-256 hash.
   */
  async verifyObservationHash(observationId: string): Promise<HashVerificationResult> {
    const cleanId = observationId?.trim();
    if (!cleanId) {
      throw new BadRequestException('observationId is required');
    }

    const observation = await this.prisma.observation.findUnique({
      where: { id: cleanId },
    });

    if (!observation) {
      throw new NotFoundException(`Observation with ID "${cleanId}" not found`);
    }

    const calculatedHash = calculateObservationHash({
      observerId: observation.observerId,
      pollingStationId: observation.pollingStationId,
      position: observation.position,
      candidateName: observation.candidateName,
      votes: observation.votes,
      photoUrl: observation.photoUrl,
      createdAt: observation.createdAt,
    });

    const verified = verifyObservationHash(observation.hash, {
      observerId: observation.observerId,
      pollingStationId: observation.pollingStationId,
      position: observation.position,
      candidateName: observation.candidateName,
      votes: observation.votes,
      photoUrl: observation.photoUrl,
      createdAt: observation.createdAt,
    });

    return {
      observationId: observation.id,
      verified,
      storedHash: observation.hash,
      calculatedHash,
    };
  }
}
