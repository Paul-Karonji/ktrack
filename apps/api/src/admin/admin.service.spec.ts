import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ObservationStatus, Role, calculateAuditHash } from '@votewatch/shared';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { AuditService } from '../audit/audit.service';
import { TalliesService } from '../tallies/tallies.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AdminService', () => {
  let adminService: AdminService;
  let auditService: AuditService;
  let mockPrisma: any;
  let mockTalliesService: any;

  const mockAdminId = 'admin-user-uuid-1';
  const mockStationId = 'station-uuid-1';
  const mockObservationId = 'obs-uuid-1';

  const baseObservation = {
    id: mockObservationId,
    submissionGroupId: 'group-uuid-1',
    observerId: 'observer-uuid-1',
    pollingStationId: mockStationId,
    position: 'Presidential',
    candidateName: 'Sarah Jenkins',
    votes: 350,
    photoUrl: 'https://r2.votewatch.org/photos/ballot-1.jpg',
    status: ObservationStatus.CONFLICT,
    createdAt: new Date('2026-09-22T08:00:00.000Z'),
    hash: 'fake-obs-sha256-hash',
    pollingStation: {
      id: mockStationId,
      name: 'Nairobi Primary School Gate A',
      county: 'Nairobi',
      ward: 'Kilimani',
      registeredVoters: 800,
    },
    observer: {
      id: 'observer-uuid-1',
      username: 'observer_john',
    },
  };

  beforeEach(() => {
    mockPrisma = {
      observation: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      conflict: {
        findMany: vi.fn(),
      },
      auditLog: {
        create: vi.fn(),
        findMany: vi.fn(),
      },
    };

    mockTalliesService = {
      emitTallyUpdate: vi.fn(),
    };

    auditService = new AuditService(mockPrisma as unknown as PrismaService);
    adminService = new AdminService(
      mockPrisma as unknown as PrismaService,
      auditService,
      mockTalliesService as unknown as TalliesService,
    );
  });

  describe('Observation Filtering & Listing (getObservations)', () => {
    it('returns observations without filters ordered by createdAt desc', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([baseObservation]);

      const results = await adminService.getObservations();

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe(mockObservationId);
      expect(results[0].station.name).toBe('Nairobi Primary School Gate A');
      expect(results[0].observerUsername).toBe('observer_john');
      expect(results[0].photoUrl).toBe(baseObservation.photoUrl);
      expect(results[0].status).toBe(ObservationStatus.CONFLICT);
      expect(results[0].votes).toBe(350);
      expect(results[0].timestamp).toEqual(baseObservation.createdAt);
      expect(results[0].hash).toBe('fake-obs-sha256-hash');

      expect(mockPrisma.observation.findMany).toHaveBeenCalledWith({
        where: {},
        orderBy: { createdAt: 'desc' },
        include: {
          pollingStation: {
            select: {
              id: true,
              name: true,
              county: true,
              ward: true,
              registeredVoters: true,
            },
          },
          observer: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      });
    });

    it('filters observations by pollingStationId', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([baseObservation]);

      await adminService.getObservations({ pollingStationId: mockStationId });

      expect(mockPrisma.observation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { pollingStationId: mockStationId },
        }),
      );
    });

    it('filters observations by stationId alias', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([baseObservation]);

      await adminService.getObservations({ stationId: mockStationId });

      expect(mockPrisma.observation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { pollingStationId: mockStationId },
        }),
      );
    });

    it('filters observations by position', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([baseObservation]);

      await adminService.getObservations({ position: 'Presidential' });

      expect(mockPrisma.observation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { position: 'Presidential' },
        }),
      );
    });

    it('filters observations by candidateName using case-insensitive contains', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([baseObservation]);

      await adminService.getObservations({ candidateName: 'Jenkins' });

      expect(mockPrisma.observation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            candidateName: {
              contains: 'Jenkins',
              mode: 'insensitive',
            },
          },
        }),
      );
    });

    it('filters observations by status', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([baseObservation]);

      await adminService.getObservations({ status: 'SUSPICIOUS' });

      expect(mockPrisma.observation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: ObservationStatus.SUSPICIOUS },
        }),
      );
    });

    it('combines multiple filters correctly', async () => {
      mockPrisma.observation.findMany.mockResolvedValue([baseObservation]);

      await adminService.getObservations({
        pollingStationId: mockStationId,
        position: 'Presidential',
        candidateName: 'Sarah',
        status: 'VALID',
      });

      expect(mockPrisma.observation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            pollingStationId: mockStationId,
            position: 'Presidential',
            candidateName: {
              contains: 'Sarah',
              mode: 'insensitive',
            },
            status: ObservationStatus.VALID,
          },
        }),
      );
    });
  });

  describe('Observation Status Flagging (updateObservationStatus)', () => {
    it('updates observation status to VALID with comment, writes AuditLog with SHA-256, and emits SSE update', async () => {
      mockPrisma.observation.findUnique.mockResolvedValue(baseObservation);
      const updatedObs = {
        ...baseObservation,
        status: ObservationStatus.VALID,
      };
      mockPrisma.observation.update.mockResolvedValue(updatedObs);
      mockPrisma.auditLog.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'audit-log-1', ...args.data }),
      );

      const response = await adminService.updateObservationStatus(
        mockObservationId,
        {
          status: 'VALID',
          comment: 'Verified against stamped Form 34A photo evidence',
        },
        mockAdminId,
      );

      expect(response.status).toBe('success');
      expect(response.observation.status).toBe(ObservationStatus.VALID);

      // Verify DB update: ONLY status is modified
      expect(mockPrisma.observation.update).toHaveBeenCalledWith({
        where: { id: mockObservationId },
        data: { status: ObservationStatus.VALID },
        include: expect.any(Object),
      });

      // Verify AuditLog creation
      expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
      const auditCallArgs = mockPrisma.auditLog.create.mock.calls[0][0].data;
      expect(auditCallArgs.actorId).toBe(mockAdminId);
      expect(auditCallArgs.actionType).toBe('FLAG_STATUS');
      expect(auditCallArgs.targetId).toBe(mockObservationId);
      expect(auditCallArgs.targetTable).toBe('Observation');
      expect(auditCallArgs.details).toEqual({
        previousStatus: ObservationStatus.CONFLICT,
        newStatus: 'VALID',
        comment: 'Verified against stamped Form 34A photo evidence',
        position: 'Presidential',
        candidateName: 'Sarah Jenkins',
        pollingStationId: mockStationId,
        votes: 350,
      });

      // Verify deterministic SHA-256 hash
      const expectedHash = calculateAuditHash({
        actorId: mockAdminId,
        actionType: 'FLAG_STATUS',
        targetId: mockObservationId,
        timestamp: auditCallArgs.timestamp,
        details: auditCallArgs.details,
      });
      expect(auditCallArgs.hash).toBe(expectedHash);

      // Verify SSE tally update invocation with observation position
      expect(mockTalliesService.emitTallyUpdate).toHaveBeenCalledWith('Presidential');
    });

    it('updates observation status to SUSPICIOUS with comment', async () => {
      mockPrisma.observation.findUnique.mockResolvedValue(baseObservation);
      const updatedObs = {
        ...baseObservation,
        status: ObservationStatus.SUSPICIOUS,
      };
      mockPrisma.observation.update.mockResolvedValue(updatedObs);
      mockPrisma.auditLog.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'audit-log-2', ...args.data }),
      );

      const response = await adminService.updateObservationStatus(
        mockObservationId,
        {
          status: 'SUSPICIOUS',
          comment: 'Photo is blurry; flagged for manual recount verification',
        },
        mockAdminId,
      );

      expect(response.status).toBe('success');
      expect(response.observation.status).toBe(ObservationStatus.SUSPICIOUS);
      expect(mockPrisma.observation.update).toHaveBeenCalledWith({
        where: { id: mockObservationId },
        data: { status: ObservationStatus.SUSPICIOUS },
        include: expect.any(Object),
      });
      expect(mockTalliesService.emitTallyUpdate).toHaveBeenCalledWith('Presidential');
    });

    it('updates observation status to INVALID with comment', async () => {
      mockPrisma.observation.findUnique.mockResolvedValue(baseObservation);
      const updatedObs = {
        ...baseObservation,
        status: ObservationStatus.INVALID,
      };
      mockPrisma.observation.update.mockResolvedValue(updatedObs);
      mockPrisma.auditLog.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'audit-log-3', ...args.data }),
      );

      const response = await adminService.updateObservationStatus(
        mockObservationId,
        {
          status: 'INVALID',
          comment: 'Duplicate entry with doctored numbers',
        },
        mockAdminId,
      );

      expect(response.status).toBe('success');
      expect(response.observation.status).toBe(ObservationStatus.INVALID);
      expect(mockTalliesService.emitTallyUpdate).toHaveBeenCalledWith('Presidential');
    });

    it('throws NotFoundException when observation does not exist', async () => {
      mockPrisma.observation.findUnique.mockResolvedValue(null);

      await expect(
        adminService.updateObservationStatus(
          'non-existent-id',
          { status: 'VALID', comment: 'Validating non-existent' },
          mockAdminId,
        ),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.observation.update).not.toHaveBeenCalled();
      expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
      expect(mockTalliesService.emitTallyUpdate).not.toHaveBeenCalled();
    });

    it('throws UnauthorizedException when admin identity is missing', async () => {
      await expect(
        adminService.updateObservationStatus(
          mockObservationId,
          { status: 'VALID', comment: 'Validating without admin id' },
          '',
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws BadRequestException when observation id is missing', async () => {
      await expect(
        adminService.updateObservationStatus(
          '',
          { status: 'VALID', comment: 'Validating without obs id' },
          mockAdminId,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when comment is missing or empty', async () => {
      await expect(
        adminService.updateObservationStatus(
          mockObservationId,
          { status: 'VALID', comment: '' },
          mockAdminId,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        adminService.updateObservationStatus(
          mockObservationId,
          { status: 'VALID', comment: '   ' },
          mockAdminId,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        adminService.updateObservationStatus(
          mockObservationId,
          { status: 'VALID' } as any,
          mockAdminId,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when status is not VALID, SUSPICIOUS, or INVALID', async () => {
      // CONFLICT is not an allowable manual admin target status
      await expect(
        adminService.updateObservationStatus(
          mockObservationId,
          { status: 'CONFLICT' as any, comment: 'Cannot set conflict directly' },
          mockAdminId,
        ),
      ).rejects.toThrow(BadRequestException);

      // Unknown status
      await expect(
        adminService.updateObservationStatus(
          mockObservationId,
          { status: 'PENDING' as any, comment: 'Not a valid status' },
          mockAdminId,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Conflict Listing with Nested Details (getConflicts)', () => {
    it('returns active and historical conflicts with full nested details for observation1 and observation2', async () => {
      const mockConflict = {
        id: 'conflict-1',
        observationId1: 'obs-1',
        observationId2: 'obs-2',
        reason: 'Vote count discrepancy: 350 vs 400',
        createdAt: new Date('2026-09-22T08:30:00.000Z'),
        hash: 'conflict-hash-1',
        observation1: {
          id: 'obs-1',
          candidateName: 'Sarah Jenkins',
          position: 'Presidential',
          votes: 350,
          photoUrl: 'https://r2.votewatch.org/photos/obs1.jpg',
          createdAt: new Date('2026-09-22T08:10:00.000Z'),
          pollingStation: {
            id: 'station-1',
            name: 'Station 1 Gate A',
            county: 'Nairobi',
            ward: 'Kilimani',
          },
          observer: {
            id: 'observer-1',
            username: 'observer_alice',
          },
        },
        observation2: {
          id: 'obs-2',
          candidateName: 'Sarah Jenkins',
          position: 'Presidential',
          votes: 400,
          photoUrl: 'https://r2.votewatch.org/photos/obs2.jpg',
          createdAt: new Date('2026-09-22T08:20:00.000Z'),
          pollingStation: {
            id: 'station-1',
            name: 'Station 1 Gate A',
            county: 'Nairobi',
            ward: 'Kilimani',
          },
          observer: {
            id: 'observer-2',
            username: 'observer_bob',
          },
        },
      };

      mockPrisma.conflict.findMany.mockResolvedValue([mockConflict]);

      const conflicts = await adminService.getConflicts();

      expect(conflicts).toHaveLength(1);
      const c = conflicts[0];
      expect(c.id).toBe('conflict-1');
      expect(c.reason).toBe('Vote count discrepancy: 350 vs 400');

      // Observation 1 evidence
      expect(c.observation1.candidateName).toBe('Sarah Jenkins');
      expect(c.observation1.position).toBe('Presidential');
      expect(c.observation1.votes).toBe(350);
      expect(c.observation1.photoUrl).toBe('https://r2.votewatch.org/photos/obs1.jpg');
      expect(c.observation1.stationName).toBe('Station 1 Gate A');
      expect(c.observation1.observerUsername).toBe('observer_alice');

      // Observation 2 evidence
      expect(c.observation2.candidateName).toBe('Sarah Jenkins');
      expect(c.observation2.position).toBe('Presidential');
      expect(c.observation2.votes).toBe(400);
      expect(c.observation2.photoUrl).toBe('https://r2.votewatch.org/photos/obs2.jpg');
      expect(c.observation2.stationName).toBe('Station 1 Gate A');
      expect(c.observation2.observerUsername).toBe('observer_bob');

      expect(mockPrisma.conflict.findMany).toHaveBeenCalledWith({
        orderBy: { createdAt: 'desc' },
        include: expect.objectContaining({
          observation1: expect.any(Object),
          observation2: expect.any(Object),
        }),
      });
    });
  });

  describe('Audit Log Retrieval (getAuditLogs)', () => {
    it('returns audit logs sorted by timestamp desc', async () => {
      const mockLogs = [
        {
          id: 'log-2',
          actorId: mockAdminId,
          actionType: 'FLAG_STATUS',
          targetId: mockObservationId,
          targetTable: 'Observation',
          details: { comment: 'Approved' },
          timestamp: new Date('2026-09-22T09:00:00.000Z'),
          hash: 'hash-log-2',
          actor: { id: mockAdminId, username: 'admin', role: Role.ADMIN },
        },
        {
          id: 'log-1',
          actorId: 'observer-1',
          actionType: 'SUBMISSION',
          targetId: 'group-1',
          targetTable: 'Observation',
          details: { count: 2 },
          timestamp: new Date('2026-09-22T08:00:00.000Z'),
          hash: 'hash-log-1',
          actor: { id: 'observer-1', username: 'observer_john', role: Role.OBSERVER },
        },
      ];

      mockPrisma.auditLog.findMany.mockResolvedValue(mockLogs);

      const logs = await adminService.getAuditLogs();

      expect(logs).toHaveLength(2);
      expect(logs[0].id).toBe('log-2');
      expect(logs[1].id).toBe('log-1');
      expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith({
        where: {},
        orderBy: { timestamp: 'desc' },
        take: undefined,
        include: {
          actor: {
            select: {
              id: true,
              username: true,
              role: true,
            },
          },
        },
      });
    });

    it('passes limit parameter to getAuditLogs', async () => {
      mockPrisma.auditLog.findMany.mockResolvedValue([]);

      await adminService.getAuditLogs(10);

      expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 10,
        }),
      );
    });
  });
});

describe('AuditService', () => {
  let auditService: AuditService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      auditLog: {
        create: vi.fn(),
        findMany: vi.fn(),
      },
    };
    auditService = new AuditService(mockPrisma as unknown as PrismaService);
  });

  describe('createLog', () => {
    it('creates an immutable audit log with deterministic SHA-256 hash', async () => {
      const fixedDate = new Date('2026-09-22T10:00:00.000Z');
      mockPrisma.auditLog.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'new-audit-id', ...args.data }),
      );

      const result = await auditService.createLog({
        actorId: 'admin-1',
        actionType: 'FLAG_STATUS',
        targetId: 'obs-1',
        targetTable: 'Observation',
        details: { previousStatus: 'CONFLICT', newStatus: 'VALID' },
        timestamp: fixedDate,
      });

      expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
      const callData = mockPrisma.auditLog.create.mock.calls[0][0].data;

      const expectedHash = calculateAuditHash({
        actorId: 'admin-1',
        actionType: 'FLAG_STATUS',
        targetId: 'obs-1',
        timestamp: fixedDate,
        details: { previousStatus: 'CONFLICT', newStatus: 'VALID' },
      });

      expect(callData.hash).toBe(expectedHash);
      expect(result.hash).toBe(expectedHash);
    });

    it('throws BadRequestException if required fields are missing', async () => {
      await expect(
        auditService.createLog({
          actorId: '',
          actionType: 'FLAG_STATUS',
          targetId: 'obs-1',
          targetTable: 'Observation',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        auditService.createLog({
          actorId: 'admin-1',
          actionType: '',
          targetId: 'obs-1',
          targetTable: 'Observation',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        auditService.createLog({
          actorId: 'admin-1',
          actionType: 'FLAG_STATUS',
          targetId: '',
          targetTable: 'Observation',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        auditService.createLog({
          actorId: 'admin-1',
          actionType: 'FLAG_STATUS',
          targetId: 'obs-1',
          targetTable: '',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});

describe('AdminController', () => {
  let controller: AdminController;
  let mockAdminService: any;

  const mockAdminUser = {
    id: 'admin-uuid-1',
    username: 'admin',
    role: Role.ADMIN,
  };

  beforeEach(() => {
    mockAdminService = {
      getObservations: vi.fn(),
      updateObservationStatus: vi.fn(),
      getConflicts: vi.fn(),
      getAuditLogs: vi.fn(),
    };

    controller = new AdminController(mockAdminService as unknown as AdminService);
  });

  describe('GET /observations', () => {
    it('delegates to adminService.getObservations with query filters', async () => {
      const mockResult = [{ id: 'obs-1' }];
      mockAdminService.getObservations.mockResolvedValue(mockResult);

      const result = await controller.getObservations(
        'station-1',
        undefined,
        'Presidential',
        'Sarah',
        'VALID',
      );

      expect(result).toBe(mockResult);
      expect(mockAdminService.getObservations).toHaveBeenCalledWith({
        pollingStationId: 'station-1',
        stationId: undefined,
        position: 'Presidential',
        candidateName: 'Sarah',
        status: 'VALID',
      });
    });
  });

  describe('PATCH /observations/:id', () => {
    it('delegates to adminService.updateObservationStatus with user id', async () => {
      const mockResponse = { status: 'success', observation: { id: 'obs-1' } };
      mockAdminService.updateObservationStatus.mockResolvedValue(mockResponse);

      const body = {
        status: 'VALID' as const,
        comment: 'Verified evidence',
      };

      const result = await controller.updateObservationStatus(
        'obs-1',
        body,
        mockAdminUser,
      );

      expect(result).toBe(mockResponse);
      expect(mockAdminService.updateObservationStatus).toHaveBeenCalledWith(
        'obs-1',
        body,
        mockAdminUser.id,
      );
    });

    it('throws UnauthorizedException if user identity is missing', async () => {
      await expect(
        controller.updateObservationStatus(
          'obs-1',
          { status: 'VALID', comment: 'ok' },
          null,
        ),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('GET /conflicts', () => {
    it('delegates to adminService.getConflicts', async () => {
      const mockConflicts = [{ id: 'conflict-1' }];
      mockAdminService.getConflicts.mockResolvedValue(mockConflicts);

      const result = await controller.getConflicts();

      expect(result).toBe(mockConflicts);
      expect(mockAdminService.getConflicts).toHaveBeenCalled();
    });
  });

  describe('GET /audit-logs', () => {
    it('delegates to adminService.getAuditLogs with parsed limit', async () => {
      const mockLogs = [{ id: 'log-1' }];
      mockAdminService.getAuditLogs.mockResolvedValue(mockLogs);

      const result = await controller.getAuditLogs('25');

      expect(result).toBe(mockLogs);
      expect(mockAdminService.getAuditLogs).toHaveBeenCalledWith(25);
    });

    it('handles non-numeric or omitted limit', async () => {
      mockAdminService.getAuditLogs.mockResolvedValue([]);

      await controller.getAuditLogs(undefined);
      expect(mockAdminService.getAuditLogs).toHaveBeenCalledWith(undefined);

      await controller.getAuditLogs('invalid');
      expect(mockAdminService.getAuditLogs).toHaveBeenCalledWith(undefined);
    });
  });
});
