import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PollingStation, ObserverPollingStation } from '@prisma/client';
import { calculateStationHash } from '@votewatch/shared';
import { PrismaService } from '../prisma/prisma.service';

export interface CreatePollingStationInput {
  name: string;
  county?: string | null;
  ward?: string | null;
  registeredVoters?: number | null;
}

/**
 * Calculates a deterministic SHA-256 cryptographic hash for an observer polling station assignment.
 * Format:
 * SHA-256(observerId + ":" + pollingStationId + ":" + (assignedAt instanceof Date ? assignedAt.toISOString() : assignedAt))
 */
export function calculateAssignmentHash(data: {
  observerId: string;
  pollingStationId: string;
  assignedAt: string | Date;
}): string {
  const assignedStr =
    data.assignedAt instanceof Date
      ? data.assignedAt.toISOString()
      : data.assignedAt;
  const payload = `${data.observerId}:${data.pollingStationId}:${assignedStr}`;
  return createHash('sha256').update(payload).digest('hex');
}

@Injectable()
export class PollingStationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * List all registered polling stations.
   * Public or authenticated.
   */
  async listStations(): Promise<PollingStation[]> {
    return this.prisma.pollingStation.findMany({
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Look up a polling station by ID.
   */
  async getStationById(id: string): Promise<PollingStation | null> {
    return this.prisma.pollingStation.findUnique({
      where: { id },
    });
  }

  /**
   * Creates a new polling station with deterministic SHA-256 cryptographic hash.
   * Rejects duplicate names with ConflictException (409).
   */
  async createStation(
    data: CreatePollingStationInput,
    createdById: string,
  ): Promise<PollingStation> {
    const trimmedName = data.name?.trim();
    if (!trimmedName) {
      throw new BadRequestException('Polling station name is required');
    }

    // Check for existing station with the same unique name
    const existing = await this.prisma.pollingStation.findUnique({
      where: { name: trimmedName },
    });
    if (existing) {
      throw new ConflictException(
        `Polling station "${trimmedName}" already exists`,
      );
    }

    const createdAt = new Date();
    const county = data.county?.trim() || null;
    const ward = data.ward?.trim() || null;
    const registeredVoters =
      data.registeredVoters !== undefined && data.registeredVoters !== null
        ? Math.floor(data.registeredVoters)
        : null;

    const hash = calculateStationHash({
      name: trimmedName,
      county,
      ward,
      createdById,
      createdAt,
    });

    try {
      return await this.prisma.pollingStation.create({
        data: {
          name: trimmedName,
          county,
          ward,
          registeredVoters,
          createdById,
          createdAt,
          hash,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException(
          `Polling station "${trimmedName}" already exists`,
        );
      }
      throw error;
    }
  }

  /**
   * Assigns an observer to a polling station.
   * Rejects non-existent stations with NotFoundException (404).
   * Computes SHA-256 hash of assignment.
   * Idempotently returns existing assignment if already assigned.
   */
  async assignObserver(
    observerId: string,
    pollingStationId: string,
  ): Promise<ObserverPollingStation> {
    const cleanObserverId = observerId?.trim();
    const cleanStationId = pollingStationId?.trim();

    if (!cleanObserverId) {
      throw new BadRequestException('observerId is required');
    }
    if (!cleanStationId) {
      throw new BadRequestException('pollingStationId is required');
    }

    // Check if station exists
    const station = await this.prisma.pollingStation.findUnique({
      where: { id: cleanStationId },
    });
    if (!station) {
      throw new NotFoundException(
        `Polling station with ID "${cleanStationId}" not found`,
      );
    }

    // Check if already assigned (idempotent lookup)
    const existingAssignment =
      await this.prisma.observerPollingStation.findUnique({
        where: {
          observerId_pollingStationId: {
            observerId: cleanObserverId,
            pollingStationId: cleanStationId,
          },
        },
      });
    if (existingAssignment) {
      return existingAssignment;
    }

    const assignedAt = new Date();
    const hash = calculateAssignmentHash({
      observerId: cleanObserverId,
      pollingStationId: cleanStationId,
      assignedAt,
    });

    try {
      return await this.prisma.observerPollingStation.create({
        data: {
          observerId: cleanObserverId,
          pollingStationId: cleanStationId,
          assignedAt,
          hash,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        const concurrentAssignment =
          await this.prisma.observerPollingStation.findUnique({
            where: {
              observerId_pollingStationId: {
                observerId: cleanObserverId,
                pollingStationId: cleanStationId,
              },
            },
          });
        if (concurrentAssignment) {
          return concurrentAssignment;
        }
      }
      throw error;
    }
  }

  /**
   * Returns polling stations assigned to the specified observer.
   */
  async getAssignedStations(observerId: string): Promise<PollingStation[]> {
    const cleanObserverId = observerId?.trim();
    if (!cleanObserverId) {
      return [];
    }

    const assignments = await this.prisma.observerPollingStation.findMany({
      where: { observerId: cleanObserverId },
      include: {
        pollingStation: true,
      },
      orderBy: { assignedAt: 'desc' },
    });

    return assignments.map((assignment) => assignment.pollingStation);
  }

  /**
   * Helper method for Task 7 (Observation Ingestion & Conflict Engine):
   * Validates whether an observer is assigned to a polling station.
   */
  async isObserverAssignedToStation(
    observerId: string,
    stationId: string,
  ): Promise<boolean> {
    if (!observerId || !stationId) {
      return false;
    }

    const assignment = await this.prisma.observerPollingStation.findUnique({
      where: {
        observerId_pollingStationId: {
          observerId: observerId.trim(),
          pollingStationId: stationId.trim(),
        },
      },
    });

    return !!assignment;
  }
}
