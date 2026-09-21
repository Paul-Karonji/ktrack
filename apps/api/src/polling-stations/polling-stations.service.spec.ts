import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { calculateStationHash } from '@votewatch/shared';
import {
  PollingStationsService,
  calculateAssignmentHash,
} from './polling-stations.service';
import { PollingStationsController } from './polling-stations.controller';
import { PrismaService } from '../prisma/prisma.service';

describe('PollingStationsService', () => {
  let service: PollingStationsService;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      pollingStation: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      observerPollingStation: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
      },
    };

    service = new PollingStationsService(mockPrisma as unknown as PrismaService);
  });

  describe('listStations', () => {
    it('returns registered stations', async () => {
      const mockStations = [
        {
          id: 'station-1',
          name: 'Central Primary 01',
          county: 'Nairobi',
          ward: 'CBD',
          registeredVoters: 850,
          createdById: 'admin-1',
          createdAt: new Date('2026-09-22T08:00:00.000Z'),
          hash: 'station-hash-1',
        },
        {
          id: 'station-2',
          name: 'Westlands High 02',
          county: 'Nairobi',
          ward: 'Parklands',
          registeredVoters: 1200,
          createdById: 'admin-1',
          createdAt: new Date('2026-09-22T08:30:00.000Z'),
          hash: 'station-hash-2',
        },
      ];

      mockPrisma.pollingStation.findMany.mockResolvedValue(mockStations);

      const result = await service.listStations();

      expect(result).toEqual(mockStations);
      expect(mockPrisma.pollingStation.findMany).toHaveBeenCalledWith({
        orderBy: { name: 'asc' },
      });
    });
  });

  describe('createStation', () => {
    const validStationInput = {
      name: 'Moi Avenue Primary School',
      county: 'Nairobi',
      ward: 'Starehe',
      registeredVoters: 1500,
    };
    const creatorId = 'admin-user-001';

    it('succeeds, persists attributes, and computes valid SHA-256 hash', async () => {
      mockPrisma.pollingStation.findUnique.mockResolvedValue(null);
      mockPrisma.pollingStation.create.mockImplementation(async ({ data }: any) => {
        return {
          id: 'station-uuid-1234',
          ...data,
        };
      });

      const result = await service.createStation(validStationInput, creatorId);

      // Verify duplicate lookup was performed
      expect(mockPrisma.pollingStation.findUnique).toHaveBeenCalledWith({
        where: { name: 'Moi Avenue Primary School' },
      });

      // Verify creation call
      expect(mockPrisma.pollingStation.create).toHaveBeenCalledTimes(1);
      const createArg = mockPrisma.pollingStation.create.mock.calls[0][0].data;

      expect(createArg.name).toBe('Moi Avenue Primary School');
      expect(createArg.county).toBe('Nairobi');
      expect(createArg.ward).toBe('Starehe');
      expect(createArg.registeredVoters).toBe(1500);
      expect(createArg.createdById).toBe(creatorId);
      expect(createArg.createdAt).toBeInstanceOf(Date);

      // Verify cryptographic SHA-256 hash calculation using calculateStationHash
      const expectedHash = calculateStationHash({
        name: createArg.name,
        county: createArg.county,
        ward: createArg.ward,
        createdById: creatorId,
        createdAt: createArg.createdAt,
      });
      expect(createArg.hash).toBe(expectedHash);
      expect(createArg.hash).toMatch(/^[a-f0-9]{64}$/);

      expect(result.id).toBe('station-uuid-1234');
      expect(result.hash).toBe(expectedHash);
    });

    it('handles optional fields (county, ward, registeredVoters) when omitted', async () => {
      mockPrisma.pollingStation.findUnique.mockResolvedValue(null);
      mockPrisma.pollingStation.create.mockImplementation(async ({ data }: any) => {
        return { id: 'station-minimal', ...data };
      });

      const result = await service.createStation(
        { name: 'Rural Outpost Polling' },
        creatorId,
      );

      const createArg = mockPrisma.pollingStation.create.mock.calls[0][0].data;
      expect(createArg.name).toBe('Rural Outpost Polling');
      expect(createArg.county).toBeNull();
      expect(createArg.ward).toBeNull();
      expect(createArg.registeredVoters).toBeNull();

      const expectedHash = calculateStationHash({
        name: 'Rural Outpost Polling',
        county: null,
        ward: null,
        createdById: creatorId,
        createdAt: createArg.createdAt,
      });
      expect(createArg.hash).toBe(expectedHash);
      expect(result.id).toBe('station-minimal');
    });

    it('throws 409 ConflictException when station name already exists', async () => {
      mockPrisma.pollingStation.findUnique.mockResolvedValue({
        id: 'existing-station',
        name: 'Moi Avenue Primary School',
      });

      await expect(
        service.createStation(validStationInput, creatorId),
      ).rejects.toThrow(ConflictException);

      expect(mockPrisma.pollingStation.create).not.toHaveBeenCalled();
    });

    it('throws 409 ConflictException on Prisma unique constraint violation (P2002)', async () => {
      mockPrisma.pollingStation.findUnique.mockResolvedValue(null);
      mockPrisma.pollingStation.create.mockRejectedValue({
        code: 'P2002',
        message: 'Unique constraint failed on the fields: (`name`)',
      });

      await expect(
        service.createStation(validStationInput, creatorId),
      ).rejects.toThrow(ConflictException);
    });

    it('throws BadRequestException if name is missing or empty', async () => {
      await expect(
        service.createStation({ name: '   ' }, creatorId),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('assignObserver', () => {
    const observerId = 'obs-user-001';
    const pollingStationId = 'station-uuid-101';

    it('creates ObserverPollingStation with SHA-256 hash', async () => {
      mockPrisma.pollingStation.findUnique.mockResolvedValue({
        id: pollingStationId,
        name: 'Station 101',
      });
      mockPrisma.observerPollingStation.findUnique.mockResolvedValue(null);
      mockPrisma.observerPollingStation.create.mockImplementation(
        async ({ data }: any) => ({
          id: 'assign-uuid-999',
          ...data,
        }),
      );

      const result = await service.assignObserver(observerId, pollingStationId);

      expect(mockPrisma.pollingStation.findUnique).toHaveBeenCalledWith({
        where: { id: pollingStationId },
      });

      expect(mockPrisma.observerPollingStation.findUnique).toHaveBeenCalledWith({
        where: {
          observerId_pollingStationId: {
            observerId,
            pollingStationId,
          },
        },
      });

      expect(mockPrisma.observerPollingStation.create).toHaveBeenCalledTimes(1);
      const createArg =
        mockPrisma.observerPollingStation.create.mock.calls[0][0].data;

      expect(createArg.observerId).toBe(observerId);
      expect(createArg.pollingStationId).toBe(pollingStationId);
      expect(createArg.assignedAt).toBeInstanceOf(Date);
      expect(createArg.hash).toMatch(/^[a-f0-9]{64}$/);

      const expectedHash = calculateAssignmentHash({
        observerId,
        pollingStationId,
        assignedAt: createArg.assignedAt,
      });
      expect(createArg.hash).toBe(expectedHash);
      expect(result.id).toBe('assign-uuid-999');
    });

    it('throws 404 NotFoundException when station does not exist', async () => {
      mockPrisma.pollingStation.findUnique.mockResolvedValue(null);

      await expect(
        service.assignObserver(observerId, 'non-existent-station'),
      ).rejects.toThrow(NotFoundException);

      expect(mockPrisma.observerPollingStation.create).not.toHaveBeenCalled();
    });

    it('idempotently returns existing assignment if already assigned', async () => {
      const existingAssignment = {
        id: 'existing-assignment-id',
        observerId,
        pollingStationId,
        assignedAt: new Date('2026-09-22T09:00:00.000Z'),
        hash: 'existing-hash-12345',
      };

      mockPrisma.pollingStation.findUnique.mockResolvedValue({
        id: pollingStationId,
        name: 'Station 101',
      });
      mockPrisma.observerPollingStation.findUnique.mockResolvedValue(
        existingAssignment,
      );

      const result = await service.assignObserver(observerId, pollingStationId);

      expect(result).toEqual(existingAssignment);
      expect(mockPrisma.observerPollingStation.create).not.toHaveBeenCalled();
    });
  });

  describe('isObserverAssignedToStation', () => {
    const observerId = 'obs-user-001';
    const stationId = 'station-101';

    it('returns true when observer is assigned to station', async () => {
      mockPrisma.observerPollingStation.findUnique.mockResolvedValue({
        id: 'assign-1',
        observerId,
        pollingStationId: stationId,
      });

      const isAssigned = await service.isObserverAssignedToStation(
        observerId,
        stationId,
      );

      expect(isAssigned).toBe(true);
      expect(mockPrisma.observerPollingStation.findUnique).toHaveBeenCalledWith({
        where: {
          observerId_pollingStationId: {
            observerId,
            pollingStationId: stationId,
          },
        },
      });
    });

    it('returns false when observer is not assigned to station', async () => {
      mockPrisma.observerPollingStation.findUnique.mockResolvedValue(null);

      const isAssigned = await service.isObserverAssignedToStation(
        observerId,
        stationId,
      );

      expect(isAssigned).toBe(false);
    });

    it('returns false when observerId or stationId is missing', async () => {
      expect(await service.isObserverAssignedToStation('', stationId)).toBe(false);
      expect(await service.isObserverAssignedToStation(observerId, '')).toBe(false);
    });
  });

  describe('getAssignedStations', () => {
    it('returns stations assigned to the observer', async () => {
      const observerId = 'obs-user-001';
      const mockStation1 = {
        id: 'stn-1',
        name: 'Nairobi South Primary',
        county: 'Nairobi',
      };
      const mockStation2 = {
        id: 'stn-2',
        name: 'Kileleshwa Secondary',
        county: 'Nairobi',
      };

      mockPrisma.observerPollingStation.findMany.mockResolvedValue([
        {
          id: 'assign-1',
          observerId,
          pollingStationId: 'stn-1',
          pollingStation: mockStation1,
        },
        {
          id: 'assign-2',
          observerId,
          pollingStationId: 'stn-2',
          pollingStation: mockStation2,
        },
      ]);

      const result = await service.getAssignedStations(observerId);

      expect(result).toEqual([mockStation1, mockStation2]);
      expect(mockPrisma.observerPollingStation.findMany).toHaveBeenCalledWith({
        where: { observerId },
        include: { pollingStation: true },
        orderBy: { assignedAt: 'desc' },
      });
    });
  });
});

describe('PollingStationsController', () => {
  let controller: PollingStationsController;
  let mockService: any;

  beforeEach(() => {
    mockService = {
      listStations: vi.fn(),
      createStation: vi.fn(),
      assignObserver: vi.fn(),
      getAssignedStations: vi.fn(),
    };

    controller = new PollingStationsController(
      mockService as PollingStationsService,
    );
  });

  it('listStations delegates to service.listStations', async () => {
    mockService.listStations.mockResolvedValue([{ id: '1', name: 'Station 1' }]);
    const result = await controller.listStations();
    expect(result).toEqual([{ id: '1', name: 'Station 1' }]);
    expect(mockService.listStations).toHaveBeenCalledTimes(1);
  });

  it('createStation validates body and delegates to service.createStation', async () => {
    const user = { id: 'admin-1', role: 'ADMIN' };
    const body = {
      name: 'Kisumu City Hall',
      county: 'Kisumu',
      ward: 'Central',
      registeredVoters: 2500,
    };
    mockService.createStation.mockResolvedValue({ id: 'stn-new', ...body });

    const result = await controller.createStation(body, user);
    expect(result.id).toBe('stn-new');
    expect(mockService.createStation).toHaveBeenCalledWith(body, 'admin-1');
  });

  it('createStation throws BadRequestException when name is missing', async () => {
    const user = { id: 'admin-1' };
    await expect(
      controller.createStation({ name: '' } as any, user),
    ).rejects.toThrow(BadRequestException);
  });

  it('assignObserver validates pollingStationId and delegates to service.assignObserver', async () => {
    const user = { id: 'obs-1', role: 'OBSERVER' };
    const body = { pollingStationId: 'station-uuid-abc' };
    mockService.assignObserver.mockResolvedValue({
      id: 'assign-1',
      observerId: 'obs-1',
      pollingStationId: 'station-uuid-abc',
    });

    const result = await controller.assignObserver(body, user);
    expect(result.id).toBe('assign-1');
    expect(mockService.assignObserver).toHaveBeenCalledWith(
      'obs-1',
      'station-uuid-abc',
    );
  });

  it('assignObserver throws BadRequestException when pollingStationId is missing', async () => {
    const user = { id: 'obs-1' };
    await expect(
      controller.assignObserver({ pollingStationId: '' }, user),
    ).rejects.toThrow(BadRequestException);
  });

  it('getAssignedStations delegates to service.getAssignedStations with user id', async () => {
    const user = { id: 'obs-1' };
    mockService.getAssignedStations.mockResolvedValue([
      { id: 'stn-1', name: 'Station 1' },
    ]);

    const result = await controller.getAssignedStations(user);
    expect(result).toEqual([{ id: 'stn-1', name: 'Station 1' }]);
    expect(mockService.getAssignedStations).toHaveBeenCalledWith('obs-1');
  });
});
