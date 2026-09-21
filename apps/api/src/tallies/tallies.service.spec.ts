import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ObservationStatus } from '@prisma/client';
import { firstValueFrom, toArray, take } from 'rxjs';
import { TalliesService, CandidateTally, StationTallyResult, OverallTallyResult } from './tallies.service';
import { TalliesController } from './tallies.controller';
import { PrismaService } from '../prisma/prisma.service';

describe('TalliesService', () => {
  let service: TalliesService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      observation: {
        findMany: vi.fn(),
      },
    };

    service = new TalliesService(mockPrisma as unknown as PrismaService);
  });

  describe('Validation of Input Parameters', () => {
    it('throws BadRequestException when position is missing or empty in getOverallTally', async () => {
      await expect(service.getOverallTally('')).rejects.toThrow(BadRequestException);
      await expect(service.getOverallTally('   ')).rejects.toThrow(BadRequestException);
      await expect(service.getOverallTally(null as any)).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when stationId or position is missing in getStationTally', async () => {
      await expect(service.getStationTally('', 'Presidential')).rejects.toThrow(BadRequestException);
      await expect(service.getStationTally('station-1', '')).rejects.toThrow(BadRequestException);
      await expect(service.getStationTally('   ', 'Presidential')).rejects.toThrow(BadRequestException);
      await expect(service.getStationTally('station-1', '   ')).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when position is missing or empty in emitTallyUpdate', () => {
      expect(() => service.emitTallyUpdate('')).toThrow(BadRequestException);
      expect(() => service.emitTallyUpdate('   ')).toThrow(BadRequestException);
      expect(() => service.emitTallyUpdate(null as any)).toThrow(BadRequestException);
    });
  });

  describe('Aggregation of VALID Observations (getOverallTally)', () => {
    it('returns empty tally with 0 totalVotes and 0 reportingStations when no observations exist', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([]);

      const result = await service.getOverallTally('Presidential');

      expect(result).toEqual<OverallTallyResult>({
        position: 'Presidential',
        totalVotes: 0,
        reportingStations: 0,
        candidates: [],
      });

      expect(mockPrisma.observation.findMany).toHaveBeenCalledWith({
        where: {
          position: 'Presidential',
          status: ObservationStatus.VALID,
        },
        select: {
          candidateName: true,
          votes: true,
          pollingStationId: true,
          status: true,
        },
      });
    });

    it('aggregates votes only from status = VALID observations across multiple stations', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([
        {
          candidateName: 'Sarah Jenkins',
          votes: 120,
          pollingStationId: 'station-001',
          status: ObservationStatus.VALID,
        },
        {
          candidateName: 'Michael Torres',
          votes: 80,
          pollingStationId: 'station-001',
          status: ObservationStatus.VALID,
        },
        {
          candidateName: 'Sarah Jenkins',
          votes: 180,
          pollingStationId: 'station-002',
          status: ObservationStatus.VALID,
        },
        {
          candidateName: 'Michael Torres',
          votes: 120,
          pollingStationId: 'station-002',
          status: ObservationStatus.VALID,
        },
      ]);

      const result = await service.getOverallTally('Presidential');

      // Total votes: 120 + 80 + 180 + 120 = 500
      // Sarah Jenkins: 300 / 500 = 60.00%
      // Michael Torres: 200 / 500 = 40.00%
      // Reporting stations: station-001, station-002 -> 2
      expect(result.position).toBe('Presidential');
      expect(result.totalVotes).toBe(500);
      expect(result.reportingStations).toBe(2);
      expect(result.candidates).toEqual([
        {
          candidateName: 'Sarah Jenkins',
          votes: 300,
          percentage: 60,
        },
        {
          candidateName: 'Michael Torres',
          votes: 200,
          percentage: 40,
        },
      ]);
    });

    it('sorts candidates descending by vote count and breaks ties alphabetically', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([
        {
          candidateName: 'Charlie Adams',
          votes: 100,
          pollingStationId: 'station-1',
          status: ObservationStatus.VALID,
        },
        {
          candidateName: 'Alice Baker',
          votes: 250,
          pollingStationId: 'station-1',
          status: ObservationStatus.VALID,
        },
        {
          candidateName: 'Bob Clark',
          votes: 100,
          pollingStationId: 'station-1',
          status: ObservationStatus.VALID,
        },
      ]);

      const result = await service.getOverallTally('Governor');

      expect(result.totalVotes).toBe(450);
      expect(result.candidates[0].candidateName).toBe('Alice Baker');
      expect(result.candidates[0].votes).toBe(250);
      // Charlie and Bob are tied at 100 votes; alphabetical tiebreaker: Bob Clark before Charlie Adams
      expect(result.candidates[1].candidateName).toBe('Bob Clark');
      expect(result.candidates[2].candidateName).toBe('Charlie Adams');
    });
  });

  describe('Strict Exclusion of CONFLICT, SUSPICIOUS, and INVALID Observations', () => {
    it('strictly excludes observations marked CONFLICT, SUSPICIOUS, or INVALID from total and candidate percentages', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([
        {
          candidateName: 'Sarah Jenkins',
          votes: 150,
          pollingStationId: 'station-001',
          status: ObservationStatus.VALID,
        },
        {
          candidateName: 'Michael Torres',
          votes: 100,
          pollingStationId: 'station-001',
          status: ObservationStatus.VALID,
        },
        // Below rows simulate records that must be excluded:
        {
          candidateName: 'Sarah Jenkins',
          votes: 999,
          pollingStationId: 'station-002',
          status: ObservationStatus.CONFLICT,
        },
        {
          candidateName: 'Michael Torres',
          votes: 500,
          pollingStationId: 'station-003',
          status: ObservationStatus.SUSPICIOUS,
        },
        {
          candidateName: 'David Ochieng',
          votes: 300,
          pollingStationId: 'station-004',
          status: ObservationStatus.INVALID,
        },
      ]);

      const result = await service.getOverallTally('Presidential');

      // Only the 2 VALID observations should be counted:
      // Total votes: 150 + 100 = 250
      // Sarah Jenkins: 150 / 250 = 60.00%
      // Michael Torres: 100 / 250 = 40.00%
      // David Ochieng: completely excluded (0 valid votes)
      // Reporting stations: only station-001 has valid submissions
      expect(result.totalVotes).toBe(250);
      expect(result.reportingStations).toBe(1);
      expect(result.candidates).toHaveLength(2);
      expect(result.candidates).toEqual([
        {
          candidateName: 'Sarah Jenkins',
          votes: 150,
          percentage: 60,
        },
        {
          candidateName: 'Michael Torres',
          votes: 100,
          percentage: 40,
        },
      ]);

      const candidateNames = result.candidates.map((c) => c.candidateName);
      expect(candidateNames).not.toContain('David Ochieng');
    });
  });

  describe('Mathematical Precision & Percentage Calculation', () => {
    it('calculates percentages accurately rounded to 2 decimal places', async () => {
      // 1 vote vs 2 votes out of 3 total votes
      // 1 / 3 = 33.3333... -> 33.33%
      // 2 / 3 = 66.6666... -> 66.67%
      mockPrisma.observation.findMany.mockResolvedValue([
        {
          candidateName: 'Candidate Alpha',
          votes: 1,
          pollingStationId: 'station-1',
          status: ObservationStatus.VALID,
        },
        {
          candidateName: 'Candidate Beta',
          votes: 2,
          pollingStationId: 'station-1',
          status: ObservationStatus.VALID,
        },
      ]);

      const result = await service.getOverallTally('Presidential');

      expect(result.totalVotes).toBe(3);
      expect(result.candidates[0].candidateName).toBe('Candidate Beta');
      expect(result.candidates[0].votes).toBe(2);
      expect(result.candidates[0].percentage).toBe(66.67);

      expect(result.candidates[1].candidateName).toBe('Candidate Alpha');
      expect(result.candidates[1].votes).toBe(1);
      expect(result.candidates[1].percentage).toBe(33.33);
    });

    it('handles sole candidate receiving 100% of votes', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([
        {
          candidateName: 'Unopposed Leader',
          votes: 450,
          pollingStationId: 'station-1',
          status: ObservationStatus.VALID,
        },
      ]);

      const result = await service.getOverallTally('Senator');

      expect(result.totalVotes).toBe(450);
      expect(result.candidates).toEqual([
        {
          candidateName: 'Unopposed Leader',
          votes: 450,
          percentage: 100,
        },
      ]);
    });

    it('handles zero votes for candidate when totalVotes > 0', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([
        {
          candidateName: 'Candidate Alpha',
          votes: 100,
          pollingStationId: 'station-1',
          status: ObservationStatus.VALID,
        },
        {
          candidateName: 'Candidate Zero',
          votes: 0,
          pollingStationId: 'station-1',
          status: ObservationStatus.VALID,
        },
      ]);

      const result = await service.getOverallTally('Presidential');

      expect(result.totalVotes).toBe(100);
      expect(result.candidates).toEqual([
        {
          candidateName: 'Candidate Alpha',
          votes: 100,
          percentage: 100,
        },
        {
          candidateName: 'Candidate Zero',
          votes: 0,
          percentage: 0,
        },
      ]);
    });
  });

  describe('Station-Level Tallies (getStationTally)', () => {
    it('returns station-specific tally filtered by pollingStationId', async () => {
      const targetStationId = 'station-target-001';

      mockPrisma.observation.findMany.mockResolvedValue([
        {
          candidateName: 'Sarah Jenkins',
          votes: 140,
          pollingStationId: targetStationId,
          status: ObservationStatus.VALID,
        },
        {
          candidateName: 'Michael Torres',
          votes: 60,
          pollingStationId: targetStationId,
          status: ObservationStatus.VALID,
        },
      ]);

      const result = await service.getStationTally(targetStationId, 'Presidential');

      expect(result).toEqual<StationTallyResult>({
        position: 'Presidential',
        stationId: targetStationId,
        totalVotes: 200,
        reportingStations: 1,
        candidates: [
          {
            candidateName: 'Sarah Jenkins',
            votes: 140,
            percentage: 70,
          },
          {
            candidateName: 'Michael Torres',
            votes: 60,
            percentage: 30,
          },
        ],
      });

      expect(mockPrisma.observation.findMany).toHaveBeenCalledWith({
        where: {
          pollingStationId: targetStationId,
          position: 'Presidential',
          status: ObservationStatus.VALID,
        },
        select: {
          candidateName: true,
          votes: true,
          pollingStationId: true,
          status: true,
        },
      });
    });

    it('returns reportingStations: 0 and totalVotes: 0 when station has no valid observations', async () => {
      const stationWithoutVotes = 'empty-station-999';
      mockPrisma.observation.findMany.mockResolvedValue([]);

      const result = await service.getStationTally(stationWithoutVotes, 'Presidential');

      expect(result).toEqual<StationTallyResult>({
        position: 'Presidential',
        stationId: stationWithoutVotes,
        totalVotes: 0,
        reportingStations: 0,
        candidates: [],
      });
    });
  });

  describe('Real-Time SSE Stream & Broadcasting', () => {
    it('emits TALLY_UPDATED event with position and timestamp when emitTallyUpdate is called', async () => {
      const stream$ = service.getTallyStream();

      const eventPromise = firstValueFrom(stream$);

      service.emitTallyUpdate('Presidential');

      const message = await eventPromise;

      expect(message).toBeDefined();
      expect(message.type).toBe('TALLY_UPDATED');
      expect(message.data).toEqual({
        type: 'TALLY_UPDATED',
        position: 'Presidential',
        timestamp: expect.any(String),
      });

      // Timestamp should be valid ISO 8601 string
      const parsedDate = new Date((message.data as any).timestamp);
      expect(!isNaN(parsedDate.getTime())).toBe(true);
    });

    it('broadcasts updates to multiple concurrent subscribers', async () => {
      const stream$ = service.getTallyStream();

      const sub1Promise = firstValueFrom(stream$);
      const sub2Promise = firstValueFrom(stream$);

      service.emitTallyUpdate('Governor');

      const [msg1, msg2] = await Promise.all([sub1Promise, sub2Promise]);

      expect((msg1.data as any).position).toBe('Governor');
      expect((msg2.data as any).position).toBe('Governor');
    });

    it('emits sequential events for different positions', async () => {
      const stream$ = service.getTallyStream();

      const eventsPromise = firstValueFrom(stream$.pipe(take(2), toArray()));

      service.emitTallyUpdate('Presidential');
      service.emitTallyUpdate('Governor');

      const events = await eventsPromise;

      expect(events).toHaveLength(2);
      expect((events[0].data as any).position).toBe('Presidential');
      expect((events[1].data as any).position).toBe('Governor');
    });
  });
});

describe('TalliesController', () => {
  let controller: TalliesController;
  let mockTalliesService: Partial<TalliesService>;

  beforeEach(() => {
    mockTalliesService = {
      getOverallTally: vi.fn(),
      getStationTally: vi.fn(),
      getTallyStream: vi.fn(),
    };

    controller = new TalliesController(mockTalliesService as unknown as TalliesService);
  });

  describe('GET /tallies', () => {
    it('throws BadRequestException if position query param is missing or empty', async () => {
      await expect(controller.getTallies(undefined)).rejects.toThrow(BadRequestException);
      await expect(controller.getTallies('   ')).rejects.toThrow(BadRequestException);
    });

    it('delegates to getOverallTally when stationId is omitted', async () => {
      const mockResult: OverallTallyResult = {
        position: 'Presidential',
        totalVotes: 500,
        reportingStations: 3,
        candidates: [{ candidateName: 'Sarah Jenkins', votes: 500, percentage: 100 }],
      };
      vi.mocked(mockTalliesService.getOverallTally!).mockResolvedValue(mockResult);

      const result = await controller.getTallies('Presidential');

      expect(result).toBe(mockResult);
      expect(mockTalliesService.getOverallTally).toHaveBeenCalledWith('Presidential');
      expect(mockTalliesService.getStationTally).not.toHaveBeenCalled();
    });

    it('delegates to getStationTally when stationId is provided', async () => {
      const mockResult: StationTallyResult = {
        position: 'Presidential',
        stationId: 'st-01',
        totalVotes: 150,
        reportingStations: 1,
        candidates: [{ candidateName: 'Sarah Jenkins', votes: 150, percentage: 100 }],
      };
      vi.mocked(mockTalliesService.getStationTally!).mockResolvedValue(mockResult);

      const result = await controller.getTallies('Presidential', 'st-01');

      expect(result).toBe(mockResult);
      expect(mockTalliesService.getStationTally).toHaveBeenCalledWith('st-01', 'Presidential');
    });

    it('accepts pollingStationId as alias for stationId', async () => {
      const mockResult: StationTallyResult = {
        position: 'Presidential',
        stationId: 'st-alias-02',
        totalVotes: 100,
        reportingStations: 1,
        candidates: [],
      };
      vi.mocked(mockTalliesService.getStationTally!).mockResolvedValue(mockResult);

      const result = await controller.getTallies('Presidential', undefined, 'st-alias-02');

      expect(result).toBe(mockResult);
      expect(mockTalliesService.getStationTally).toHaveBeenCalledWith('st-alias-02', 'Presidential');
    });
  });

  describe('GET /admin/tallies', () => {
    it('throws BadRequestException if position query param is missing or empty', async () => {
      await expect(controller.getAdminTallies(undefined)).rejects.toThrow(BadRequestException);
      await expect(controller.getAdminTallies('   ')).rejects.toThrow(BadRequestException);
    });

    it('delegates to getOverallTally across all stations for position', async () => {
      const mockResult: OverallTallyResult = {
        position: 'Presidential',
        totalVotes: 1200,
        reportingStations: 5,
        candidates: [],
      };
      vi.mocked(mockTalliesService.getOverallTally!).mockResolvedValue(mockResult);

      const result = await controller.getAdminTallies('Presidential');

      expect(result).toBe(mockResult);
      expect(mockTalliesService.getOverallTally).toHaveBeenCalledWith('Presidential');
    });
  });

  describe('GET /tallies/stream (SSE)', () => {
    it('returns observable from talliesService.getTallyStream', () => {
      const mockObservable = {} as any;
      vi.mocked(mockTalliesService.getTallyStream!).mockReturnValue(mockObservable);

      const result = controller.streamTallies();

      expect(result).toBe(mockObservable);
      expect(mockTalliesService.getTallyStream).toHaveBeenCalled();
    });
  });
});
