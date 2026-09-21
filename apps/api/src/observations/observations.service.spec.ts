import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ObservationStatus } from '@prisma/client';
import {
  calculateObservationHash,
  calculateAuditHash,
  verifyObservationHash,
} from '@votewatch/shared';
import { ObservationsService } from './observations.service';
import { ObservationsController } from './observations.controller';
import { ConflictsService } from '../conflicts/conflicts.service';
import { PollingStationsService } from '../polling-stations/polling-stations.service';
import { PrismaService } from '../prisma/prisma.service';
import { TalliesService } from '../tallies/tallies.service';

describe('ObservationsService & Conflict Detection Engine', () => {
  let service: ObservationsService;
  let conflictsService: ConflictsService;
  let mockPollingStationsService: Partial<PollingStationsService>;
  let mockTalliesService: Partial<TalliesService>;
  let mockPrisma: any;

  const mockObserverId = 'observer-user-001';
  const mockStationId = '11111111-2222-3333-4444-555555555555';
  const mockPhotoUrl = 'https://pub-r2.votewatch.org/tally-sheets/station-1.jpg';

  beforeEach(() => {
    conflictsService = new ConflictsService();

    mockPollingStationsService = {
      isObserverAssignedToStation: vi.fn(),
    };

    mockTalliesService = {
      emitTallyUpdate: vi.fn(),
    };

    mockPrisma = {
      $transaction: vi.fn(async (callback: any) => {
        return callback(mockPrisma);
      }),
      pollingStation: {
        findUnique: vi.fn(),
      },
      observation: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      conflict: {
        create: vi.fn(),
      },
      auditLog: {
        create: vi.fn(),
      },
    };

    service = new ObservationsService(
      mockPrisma as unknown as PrismaService,
      mockPollingStationsService as unknown as PollingStationsService,
      conflictsService,
      mockTalliesService as unknown as TalliesService,
    );
  });

  describe('Station Assignment Authorization', () => {
    it('throws ForbiddenException (403) when observer is NOT assigned to station', async () => {
      vi.mocked(mockPollingStationsService.isObserverAssignedToStation!).mockResolvedValue(false);

      const payload = {
        pollingStationId: mockStationId,
        position: 'Presidential',
        photoUrl: mockPhotoUrl,
        candidates: [{ candidateName: 'Sarah Jenkins', votes: 150 }],
      };

      await expect(
        service.submitObservations(payload, mockObserverId),
      ).rejects.toThrow(ForbiddenException);

      expect(mockPollingStationsService.isObserverAssignedToStation).toHaveBeenCalledWith(
        mockObserverId,
        mockStationId,
      );
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('Single Candidate Observation Submission', () => {
    it('successfully persists single observation, computes valid SHA-256 hash, and logs audit record', async () => {
      vi.mocked(mockPollingStationsService.isObserverAssignedToStation!).mockResolvedValue(true);

      mockPrisma.pollingStation.findUnique.mockResolvedValue({
        id: mockStationId,
        name: 'Nairobi Central Primary',
        registeredVoters: 1000,
      });

      mockPrisma.observation.findMany.mockResolvedValue([]);

      mockPrisma.observation.create.mockImplementation(async ({ data }: any) => ({
        id: data.id || 'obs-uuid-single',
        ...data,
      }));

      mockPrisma.auditLog.create.mockImplementation(async ({ data }: any) => ({
        id: data.id || 'audit-uuid-1',
        ...data,
      }));

      const payload = {
        pollingStationId: mockStationId,
        position: 'Presidential',
        photoUrl: mockPhotoUrl,
        candidates: [{ candidateName: 'Sarah Jenkins', votes: 150 }],
      };

      const result = await service.submitObservations(payload, mockObserverId);

      expect(result.submissionGroupId).toBeDefined();
      expect(result.count).toBe(1);
      expect(result.observations).toHaveLength(1);

      const obs = result.observations[0];
      expect(obs.candidateName).toBe('Sarah Jenkins');
      expect(obs.votes).toBe(150);
      expect(obs.status).toBe(ObservationStatus.VALID);
      expect(obs.submissionGroupId).toBe(result.submissionGroupId);

      // Verify SHA-256 hash
      const expectedHash = calculateObservationHash({
        observerId: mockObserverId,
        pollingStationId: mockStationId,
        position: 'Presidential',
        candidateName: 'Sarah Jenkins',
        votes: 150,
        photoUrl: mockPhotoUrl,
        createdAt: obs.createdAt,
      });
      expect(obs.hash).toBe(expectedHash);
      expect(verifyObservationHash(obs.hash, {
        observerId: mockObserverId,
        pollingStationId: mockStationId,
        position: 'Presidential',
        candidateName: 'Sarah Jenkins',
        votes: 150,
        photoUrl: mockPhotoUrl,
        createdAt: obs.createdAt,
      })).toBe(true);

      // Verify AuditLog creation
      expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
      const auditCall = mockPrisma.auditLog.create.mock.calls[0][0].data;
      expect(auditCall.actorId).toBe(mockObserverId);
      expect(auditCall.actionType).toBe('SUBMISSION');
      expect(auditCall.targetId).toBe(result.submissionGroupId);
      expect(auditCall.targetTable).toBe('Observation');
      expect(auditCall.hash).toBeDefined();

      // Verify SSE tally update emission
      expect(mockTalliesService.emitTallyUpdate).toHaveBeenCalledWith('Presidential');
    });
  });

  describe('Multi-Candidate Observation Submission', () => {
    it('persists all candidate observations atomically with same submissionGroupId and distinct hashes', async () => {
      vi.mocked(mockPollingStationsService.isObserverAssignedToStation!).mockResolvedValue(true);

      mockPrisma.pollingStation.findUnique.mockResolvedValue({
        id: mockStationId,
        name: 'Nairobi Central Primary',
        registeredVoters: 2000,
      });

      mockPrisma.observation.findMany.mockResolvedValue([]);

      mockPrisma.observation.create.mockImplementation(async ({ data }: any) => ({
        id: data.id || `obs-uuid-${Math.random()}`,
        ...data,
      }));

      mockPrisma.auditLog.create.mockImplementation(async ({ data }: any) => ({
        id: 'audit-multi',
        ...data,
      }));

      const payload = {
        pollingStationId: mockStationId,
        position: 'Presidential',
        photoUrl: mockPhotoUrl,
        candidates: [
          { candidateName: 'Sarah Jenkins', votes: 450 },
          { candidateName: 'Michael Torres', votes: 320 },
          { candidateName: 'Amara Okafor', votes: 110 },
        ],
      };

      const result = await service.submitObservations(payload, mockObserverId);

      expect(result.count).toBe(3);
      expect(result.observations).toHaveLength(3);

      const groupIds = new Set(result.observations.map((o) => o.submissionGroupId));
      expect(groupIds.size).toBe(1);
      expect(result.observations[0].submissionGroupId).toBe(result.submissionGroupId);

      // Check each candidate observation
      const jenkinsObs = result.observations.find((o) => o.candidateName === 'Sarah Jenkins');
      const torresObs = result.observations.find((o) => o.candidateName === 'Michael Torres');
      const okaforObs = result.observations.find((o) => o.candidateName === 'Amara Okafor');

      expect(jenkinsObs?.status).toBe(ObservationStatus.VALID);
      expect(torresObs?.status).toBe(ObservationStatus.VALID);
      expect(okaforObs?.status).toBe(ObservationStatus.VALID);

      // Distinct hashes
      const hashes = new Set(result.observations.map((o) => o.hash));
      expect(hashes.size).toBe(3);

      expect(mockPrisma.observation.create).toHaveBeenCalledTimes(3);
      expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('Conflict Rule 1: Duplicate Submission Detection', () => {
    it('marks observation as SUSPICIOUS when same observer submits again for same station/position/candidate', async () => {
      vi.mocked(mockPollingStationsService.isObserverAssignedToStation!).mockResolvedValue(true);

      mockPrisma.pollingStation.findUnique.mockResolvedValue({
        id: mockStationId,
        name: 'Nairobi Central Primary',
        registeredVoters: 1000,
      });

      // Existing observation by the SAME observer
      const existingObservation = {
        id: 'obs-existing-1',
        submissionGroupId: 'prev-group',
        observerId: mockObserverId,
        pollingStationId: mockStationId,
        position: 'Presidential',
        candidateName: 'Sarah Jenkins',
        votes: 150,
        photoUrl: 'https://prev-url.jpg',
        status: ObservationStatus.VALID,
        createdAt: new Date('2026-09-22T08:00:00.000Z'),
        hash: 'existing-hash-1',
      };

      mockPrisma.observation.findMany.mockResolvedValue([existingObservation]);

      mockPrisma.observation.create.mockImplementation(async ({ data }: any) => ({
        id: 'obs-new-duplicate',
        ...data,
      }));

      mockPrisma.auditLog.create.mockImplementation(async ({ data }: any) => ({
        id: 'audit-dup',
        ...data,
      }));

      const payload = {
        pollingStationId: mockStationId,
        position: 'Presidential',
        photoUrl: mockPhotoUrl,
        candidates: [{ candidateName: 'Sarah Jenkins', votes: 150 }],
      };

      const result = await service.submitObservations(payload, mockObserverId);

      expect(result.count).toBe(1);
      expect(result.observations[0].status).toBe(ObservationStatus.SUSPICIOUS);
      expect(mockPrisma.conflict.create).not.toHaveBeenCalled();
    });
  });

  describe('Conflict Rule 2: Vote Count Mismatch Between Observers', () => {
    it('marks both observations as CONFLICT and inserts row into Conflict table with SHA-256 hash', async () => {
      vi.mocked(mockPollingStationsService.isObserverAssignedToStation!).mockResolvedValue(true);

      const otherObserverId = 'observer-user-002';

      mockPrisma.pollingStation.findUnique.mockResolvedValue({
        id: mockStationId,
        name: 'Nairobi Central Primary',
        registeredVoters: 1000,
      });

      // Existing observation by a DIFFERENT observer with 100 votes
      const existingObs = {
        id: 'obs-other-001',
        submissionGroupId: 'other-group',
        observerId: otherObserverId,
        pollingStationId: mockStationId,
        position: 'Presidential',
        candidateName: 'Sarah Jenkins',
        votes: 100,
        photoUrl: 'https://other-url.jpg',
        status: ObservationStatus.VALID,
        createdAt: new Date('2026-09-22T08:15:00.000Z'),
        hash: 'other-hash',
      };

      mockPrisma.observation.findMany.mockResolvedValue([existingObs]);

      mockPrisma.observation.create.mockImplementation(async ({ data }: any) => ({
        id: 'obs-new-mismatch',
        ...data,
      }));

      mockPrisma.observation.update.mockResolvedValue({
        ...existingObs,
        status: ObservationStatus.CONFLICT,
      });

      mockPrisma.conflict.create.mockImplementation(async ({ data }: any) => ({
        id: 'conflict-uuid-1',
        ...data,
      }));

      mockPrisma.auditLog.create.mockImplementation(async ({ data }: any) => ({
        id: 'audit-conflict',
        ...data,
      }));

      // Current observer reports 125 votes (discrepancy!)
      const payload = {
        pollingStationId: mockStationId,
        position: 'Presidential',
        photoUrl: mockPhotoUrl,
        candidates: [{ candidateName: 'Sarah Jenkins', votes: 125 }],
      };

      const result = await service.submitObservations(payload, mockObserverId);

      // 1. New observation is marked CONFLICT
      expect(result.count).toBe(1);
      expect(result.observations[0].status).toBe(ObservationStatus.CONFLICT);

      // 2. Existing observation is updated to CONFLICT
      expect(mockPrisma.observation.update).toHaveBeenCalledWith({
        where: { id: existingObs.id },
        data: { status: ObservationStatus.CONFLICT },
      });

      // 3. Row inserted into Conflict table
      expect(mockPrisma.conflict.create).toHaveBeenCalledTimes(1);
      const conflictCall = mockPrisma.conflict.create.mock.calls[0][0].data;
      expect(conflictCall.observationId1).toBe(existingObs.id);
      expect(conflictCall.observationId2).toBe(result.observations[0].id);
      expect(conflictCall.reason).toMatch(/100.*125|discrepancy/i);
      expect(conflictCall.hash).toBeDefined();
    });

    it('keeps status as VALID when different observer reports identical matching vote count', async () => {
      vi.mocked(mockPollingStationsService.isObserverAssignedToStation!).mockResolvedValue(true);

      const otherObserverId = 'observer-user-002';

      mockPrisma.pollingStation.findUnique.mockResolvedValue({
        id: mockStationId,
        name: 'Nairobi Central Primary',
        registeredVoters: 1000,
      });

      const existingObs = {
        id: 'obs-other-matching',
        submissionGroupId: 'other-group',
        observerId: otherObserverId,
        pollingStationId: mockStationId,
        position: 'Presidential',
        candidateName: 'Sarah Jenkins',
        votes: 100,
        photoUrl: 'https://other-url.jpg',
        status: ObservationStatus.VALID,
        createdAt: new Date('2026-09-22T08:15:00.000Z'),
        hash: 'other-hash',
      };

      mockPrisma.observation.findMany.mockResolvedValue([existingObs]);

      mockPrisma.observation.create.mockImplementation(async ({ data }: any) => ({
        id: 'obs-new-matching',
        ...data,
      }));

      mockPrisma.auditLog.create.mockImplementation(async ({ data }: any) => ({
        id: 'audit-match',
        ...data,
      }));

      // Reports matching 100 votes
      const payload = {
        pollingStationId: mockStationId,
        position: 'Presidential',
        photoUrl: mockPhotoUrl,
        candidates: [{ candidateName: 'Sarah Jenkins', votes: 100 }],
      };

      const result = await service.submitObservations(payload, mockObserverId);

      expect(result.observations[0].status).toBe(ObservationStatus.VALID);
      expect(mockPrisma.observation.update).not.toHaveBeenCalled();
      expect(mockPrisma.conflict.create).not.toHaveBeenCalled();
    });
  });

  describe('Conflict Rule 3: Registered Voter Threshold & Negative Votes', () => {
    it('marks observations as INVALID when total votes exceed registeredVoters threshold', async () => {
      vi.mocked(mockPollingStationsService.isObserverAssignedToStation!).mockResolvedValue(true);

      mockPrisma.pollingStation.findUnique.mockResolvedValue({
        id: mockStationId,
        name: 'Small Rural Station',
        registeredVoters: 300,
      });

      mockPrisma.observation.findMany.mockResolvedValue([]);

      mockPrisma.observation.create.mockImplementation(async ({ data }: any) => ({
        id: data.id || 'obs-invalid',
        ...data,
      }));

      mockPrisma.auditLog.create.mockImplementation(async ({ data }: any) => ({
        id: 'audit-invalid',
        ...data,
      }));

      // Total votes = 200 + 150 = 350 > 300 threshold
      const payload = {
        pollingStationId: mockStationId,
        position: 'Presidential',
        photoUrl: mockPhotoUrl,
        candidates: [
          { candidateName: 'Candidate A', votes: 200 },
          { candidateName: 'Candidate B', votes: 150 },
        ],
      };

      const result = await service.submitObservations(payload, mockObserverId);

      expect(result.count).toBe(2);
      expect(result.observations[0].status).toBe(ObservationStatus.INVALID);
      expect(result.observations[1].status).toBe(ObservationStatus.INVALID);
    });

    it('rejects negative vote counts with BadRequestException (400)', async () => {
      vi.mocked(mockPollingStationsService.isObserverAssignedToStation!).mockResolvedValue(true);

      const payload = {
        pollingStationId: mockStationId,
        position: 'Presidential',
        photoUrl: mockPhotoUrl,
        candidates: [{ candidateName: 'Sarah Jenkins', votes: -10 }],
      };

      await expect(
        service.submitObservations(payload, mockObserverId),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Integrity & Tamper Verification (verifyObservationHash)', () => {
    it('verifies untampered observation hash successfully', async () => {
      const createdAt = new Date('2026-09-22T08:30:00.000Z');
      const validHash = calculateObservationHash({
        observerId: mockObserverId,
        pollingStationId: mockStationId,
        position: 'Presidential',
        candidateName: 'Sarah Jenkins',
        votes: 150,
        photoUrl: mockPhotoUrl,
        createdAt,
      });

      const mockObs = {
        id: 'obs-verify-1',
        observerId: mockObserverId,
        pollingStationId: mockStationId,
        position: 'Presidential',
        candidateName: 'Sarah Jenkins',
        votes: 150,
        photoUrl: mockPhotoUrl,
        status: ObservationStatus.VALID,
        createdAt,
        hash: validHash,
      };

      mockPrisma.observation.findUnique.mockResolvedValue(mockObs);

      const result = await service.verifyObservationHash('obs-verify-1');

      expect(result).toEqual({
        observationId: 'obs-verify-1',
        verified: true,
        storedHash: validHash,
        calculatedHash: validHash,
      });
    });

    it('detects tampered observation when stored hash does not match recomputed hash', async () => {
      const createdAt = new Date('2026-09-22T08:30:00.000Z');
      const mockObs = {
        id: 'obs-tampered',
        observerId: mockObserverId,
        pollingStationId: mockStationId,
        position: 'Presidential',
        candidateName: 'Sarah Jenkins',
        votes: 999, // Tampered count
        photoUrl: mockPhotoUrl,
        status: ObservationStatus.VALID,
        createdAt,
        hash: 'forged-hash-1234567890abcdef',
      };

      mockPrisma.observation.findUnique.mockResolvedValue(mockObs);

      const result = await service.verifyObservationHash('obs-tampered');

      expect(result.verified).toBe(false);
      expect(result.storedHash).toBe('forged-hash-1234567890abcdef');
      expect(result.calculatedHash).not.toBe(result.storedHash);
    });

    it('throws NotFoundException (404) for non-existent observation ID', async () => {
      mockPrisma.observation.findUnique.mockResolvedValue(null);

      await expect(
        service.verifyObservationHash('non-existent-id'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getObservationsByObserver', () => {
    it('returns all observations for current observer ordered by createdAt desc', async () => {
      const mockList = [
        {
          id: 'obs-1',
          submissionGroupId: 'grp-1',
          observerId: mockObserverId,
          position: 'Presidential',
          candidateName: 'Sarah Jenkins',
          votes: 100,
          createdAt: new Date('2026-09-22T09:00:00.000Z'),
        },
        {
          id: 'obs-2',
          submissionGroupId: 'grp-2',
          observerId: mockObserverId,
          position: 'Governor',
          candidateName: 'Alex Kim',
          votes: 50,
          createdAt: new Date('2026-09-22T08:00:00.000Z'),
        },
      ];

      mockPrisma.observation.findMany.mockResolvedValue(mockList);

      const result = await service.getObservationsByObserver(mockObserverId);

      expect(result).toEqual(mockList);
      expect(mockPrisma.observation.findMany).toHaveBeenCalledWith({
        where: { observerId: mockObserverId },
        orderBy: { createdAt: 'desc' },
      });
    });
  });

  describe('ObservationsController', () => {
    let controller: ObservationsController;

    beforeEach(() => {
      controller = new ObservationsController(service);
    });

    it('POST /observations delegates to service.submitObservations with current user ID', async () => {
      const submitSpy = vi.spyOn(service, 'submitObservations').mockResolvedValue({
        submissionGroupId: 'test-group',
        count: 1,
        observations: [] as any,
      });

      const body = {
        pollingStationId: mockStationId,
        position: 'Presidential',
        photoUrl: mockPhotoUrl,
        candidates: [{ candidateName: 'Sarah Jenkins', votes: 150 }],
      };

      const user = { id: mockObserverId, role: 'OBSERVER' };
      const res = await controller.submitObservations(body, user);

      expect(res.submissionGroupId).toBe('test-group');
      expect(submitSpy).toHaveBeenCalledWith(body, mockObserverId);
    });

    it('GET /observations/self delegates to service.getObservationsByObserver', async () => {
      const selfSpy = vi.spyOn(service, 'getObservationsByObserver').mockResolvedValue([]);

      const user = { id: mockObserverId, role: 'OBSERVER' };
      const res = await controller.getSelfObservations(user);

      expect(res).toEqual([]);
      expect(selfSpy).toHaveBeenCalledWith(mockObserverId);
    });

    it('POST /system/verify-hash delegates to service.verifyObservationHash', async () => {
      const verifySpy = vi.spyOn(service, 'verifyObservationHash').mockResolvedValue({
        observationId: 'obs-1',
        verified: true,
        storedHash: 'hash',
        calculatedHash: 'hash',
      });

      const res = await controller.verifyHash({ observationId: 'obs-1' });

      expect(res.verified).toBe(true);
      expect(verifySpy).toHaveBeenCalledWith('obs-1');
    });
  });
});
