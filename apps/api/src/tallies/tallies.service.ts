import { Injectable, BadRequestException, MessageEvent } from '@nestjs/common';
import { ObservationStatus } from '@prisma/client';
import { Subject, Observable } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';

export interface CandidateTally {
  candidateName: string;
  votes: number;
  percentage: number;
}

export interface StationTallyResult {
  position: string;
  stationId: string;
  totalVotes: number;
  reportingStations: number;
  candidates: CandidateTally[];
}

export interface OverallTallyResult {
  position: string;
  totalVotes: number;
  reportingStations: number;
  candidates: CandidateTally[];
}

export interface TallyUpdatePayload {
  type: 'TALLY_UPDATED';
  position: string;
  timestamp: string;
}

@Injectable()
export class TalliesService {
  private readonly tallyUpdateSubject = new Subject<MessageEvent>();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Aggregates official vote counts for a position across all polling stations.
   * Formula: strictly sums votes where status = VALID. Excludes CONFLICT, SUSPICIOUS, INVALID.
   * Calculates total votes, percentage per candidate rounded to 2 decimal places,
   * and count of distinct reporting stations.
   */
  async getOverallTally(position: string): Promise<OverallTallyResult> {
    const cleanPosition = position?.trim();
    if (!cleanPosition) {
      throw new BadRequestException('Position is required');
    }

    const observations = await this.prisma.observation.findMany({
      where: {
        position: cleanPosition,
        status: ObservationStatus.VALID,
      },
      select: {
        candidateName: true,
        votes: true,
        pollingStationId: true,
        status: true,
      },
    });

    // Defense-in-depth: ensure only VALID observations are included
    const validObservations = observations.filter(
      (obs) => (obs.status as string) === ObservationStatus.VALID,
    );

    let totalVotes = 0;
    const candidateVotesMap = new Map<string, number>();
    const reportingStationsSet = new Set<string>();

    for (const obs of validObservations) {
      totalVotes += obs.votes;
      const currentVotes = candidateVotesMap.get(obs.candidateName) || 0;
      candidateVotesMap.set(obs.candidateName, currentVotes + obs.votes);
      if (obs.pollingStationId) {
        reportingStationsSet.add(obs.pollingStationId);
      }
    }

    const candidates: CandidateTally[] = Array.from(candidateVotesMap.entries())
      .map(([candidateName, votes]) => {
        const percentage = totalVotes > 0
          ? Number(((votes / totalVotes) * 100).toFixed(2))
          : 0;
        return {
          candidateName,
          votes,
          percentage,
        };
      })
      .sort((a, b) => b.votes - a.votes || a.candidateName.localeCompare(b.candidateName));

    return {
      position: cleanPosition,
      totalVotes,
      reportingStations: reportingStationsSet.size,
      candidates,
    };
  }

  /**
   * Aggregates official vote counts for a specific polling station and position.
   * Formula: strictly sums votes where status = VALID. Excludes CONFLICT, SUSPICIOUS, INVALID.
   */
  async getStationTally(
    stationId: string,
    position: string,
  ): Promise<StationTallyResult> {
    const cleanStationId = stationId?.trim();
    if (!cleanStationId) {
      throw new BadRequestException('Polling station ID is required');
    }

    const cleanPosition = position?.trim();
    if (!cleanPosition) {
      throw new BadRequestException('Position is required');
    }

    const observations = await this.prisma.observation.findMany({
      where: {
        pollingStationId: cleanStationId,
        position: cleanPosition,
        status: ObservationStatus.VALID,
      },
      select: {
        candidateName: true,
        votes: true,
        pollingStationId: true,
        status: true,
      },
    });

    // Defense-in-depth: ensure only VALID observations are included
    const validObservations = observations.filter(
      (obs) => (obs.status as string) === ObservationStatus.VALID,
    );

    let totalVotes = 0;
    const candidateVotesMap = new Map<string, number>();

    for (const obs of validObservations) {
      totalVotes += obs.votes;
      const currentVotes = candidateVotesMap.get(obs.candidateName) || 0;
      candidateVotesMap.set(obs.candidateName, currentVotes + obs.votes);
    }

    const candidates: CandidateTally[] = Array.from(candidateVotesMap.entries())
      .map(([candidateName, votes]) => {
        const percentage = totalVotes > 0
          ? Number(((votes / totalVotes) * 100).toFixed(2))
          : 0;
        return {
          candidateName,
          votes,
          percentage,
        };
      })
      .sort((a, b) => b.votes - a.votes || a.candidateName.localeCompare(b.candidateName));

    return {
      position: cleanPosition,
      stationId: cleanStationId,
      totalVotes,
      reportingStations: validObservations.length > 0 ? 1 : 0,
      candidates,
    };
  }

  /**
   * Broadcasts a real-time Server-Sent Event (SSE) notification to all active listeners.
   * Triggered when a new observation is ingested or an admin updates an observation status flag.
   */
  emitTallyUpdate(position: string): void {
    const cleanPosition = position?.trim();
    if (!cleanPosition) {
      throw new BadRequestException('Position is required');
    }

    const eventPayload: TallyUpdatePayload = {
      type: 'TALLY_UPDATED',
      position: cleanPosition,
      timestamp: new Date().toISOString(),
    };

    const sseMessage: MessageEvent = {
      data: eventPayload,
      type: 'TALLY_UPDATED',
    };

    this.tallyUpdateSubject.next(sseMessage);
  }

  /**
   * Returns an Observable stream of MessageEvent instances for SSE clients.
   */
  getTallyStream(): Observable<MessageEvent> {
    return this.tallyUpdateSubject.asObservable();
  }
}
