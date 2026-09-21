import {
  Injectable,
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ObservationStatus,
  UpdateObservationStatusSchema,
} from '@votewatch/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TalliesService } from '../tallies/tallies.service';

export interface ObservationFilterQuery {
  pollingStationId?: string;
  stationId?: string;
  position?: string;
  candidateName?: string;
  status?: ObservationStatus | string;
}

export interface UpdateObservationStatusDto {
  status: 'VALID' | 'SUSPICIOUS' | 'INVALID';
  comment: string;
}

export interface UpdateObservationStatusResponse {
  status: 'success';
  observation: any;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly talliesService: TalliesService,
  ) {}

  /**
   * Retrieves observations matching optional query filters, ordered by createdAt descending.
   * Query filters: pollingStationId, stationId, position, candidateName, status.
   * Returns observation records with station details, observer username, photoUrl, status, votes, timestamp, hash.
   */
  async getObservations(filters?: ObservationFilterQuery): Promise<any[]> {
    const where: Prisma.ObservationWhereInput = {};

    const stationId = filters?.pollingStationId?.trim() || filters?.stationId?.trim();
    if (stationId) {
      where.pollingStationId = stationId;
    }

    if (filters?.position?.trim()) {
      where.position = filters.position.trim();
    }

    if (filters?.candidateName?.trim()) {
      where.candidateName = {
        contains: filters.candidateName.trim(),
        mode: 'insensitive',
      };
    }

    if (filters?.status?.trim()) {
      const statusUpper = filters.status.trim().toUpperCase();
      if (statusUpper in ObservationStatus) {
        where.status = statusUpper as ObservationStatus;
      }
    }

    const observations = await this.prisma.observation.findMany({
      where,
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

    return observations.map((obs) => ({
      ...obs,
      station: obs.pollingStation,
      observerUsername: obs.observer?.username ?? null,
      timestamp: obs.createdAt,
    }));
  }

  /**
   * Flags/overrides observation status (VALID, SUSPICIOUS, or INVALID) with a mandatory comment.
   * Strict Immutability: Admins CANNOT edit votes or candidate names.
   * Writes an immutable AuditLog entry with deterministic SHA-256 hash.
   * Triggers real-time SSE push via talliesService.emitTallyUpdate(position).
   * Returns { status: 'success', observation }.
   */
  async updateObservationStatus(
    id: string,
    dto: UpdateObservationStatusDto,
    adminId: string,
  ): Promise<UpdateObservationStatusResponse> {
    const cleanId = id?.trim();
    if (!cleanId) {
      throw new BadRequestException('Observation ID is required');
    }

    const cleanAdminId = adminId?.trim();
    if (!cleanAdminId) {
      throw new UnauthorizedException('Admin identity required');
    }

    // Validate DTO with shared Zod schema
    const parseResult = UpdateObservationStatusSchema.safeParse(dto);
    if (!parseResult.success) {
      const messages = parseResult.error.errors
        .map((e) => e.message)
        .join('; ');
      throw new BadRequestException(messages || 'Invalid status update payload');
    }

    const { status, comment } = parseResult.data;
    if (!comment.trim()) {
      throw new BadRequestException('Comment is required when updating observation status');
    }

    // Check observation existence
    const observation = await this.prisma.observation.findUnique({
      where: { id: cleanId },
    });

    if (!observation) {
      throw new NotFoundException(`Observation with ID "${cleanId}" not found`);
    }

    const previousStatus = observation.status;

    // Update status ONLY (protecting votes, candidate name, position, photo, and timestamps)
    const updatedObservation = await this.prisma.observation.update({
      where: { id: cleanId },
      data: {
        status: status as ObservationStatus,
      },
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

    // Write immutable AuditLog entry with deterministic SHA-256 hash
    await this.auditService.createLog({
      actorId: cleanAdminId,
      actionType: 'FLAG_STATUS',
      targetId: cleanId,
      targetTable: 'Observation',
      details: {
        previousStatus,
        newStatus: status,
        comment: comment.trim(),
        position: observation.position,
        candidateName: observation.candidateName,
        pollingStationId: observation.pollingStationId,
        votes: observation.votes,
      },
    });

    // Broadcast real-time SSE update so live dashboards update immediately
    this.talliesService.emitTallyUpdate(observation.position);

    const formattedObs = {
      ...updatedObservation,
      station: updatedObservation.pollingStation,
      observerUsername: updatedObservation.observer?.username ?? null,
      timestamp: updatedObservation.createdAt,
    };

    return {
      status: 'success',
      observation: formattedObs,
    };
  }

  /**
   * Retrieves all active and historical conflicts with full nested details for observation1 and observation2
   * (candidateName, position, votes, photoUrl, station name, createdAt).
   */
  async getConflicts(): Promise<any[]> {
    const conflicts = await this.prisma.conflict.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        observation1: {
          include: {
            pollingStation: {
              select: {
                id: true,
                name: true,
                county: true,
                ward: true,
              },
            },
            observer: {
              select: {
                id: true,
                username: true,
              },
            },
          },
        },
        observation2: {
          include: {
            pollingStation: {
              select: {
                id: true,
                name: true,
                county: true,
                ward: true,
              },
            },
            observer: {
              select: {
                id: true,
                username: true,
              },
            },
          },
        },
      },
    });

    return conflicts.map((c) => ({
      ...c,
      observation1: {
        ...c.observation1,
        stationName: c.observation1.pollingStation?.name ?? '',
        observerUsername: c.observation1.observer?.username ?? '',
      },
      observation2: {
        ...c.observation2,
        stationName: c.observation2.pollingStation?.name ?? '',
        observerUsername: c.observation2.observer?.username ?? '',
      },
    }));
  }

  /**
   * Retrieves audit logs sorted by timestamp descending.
   */
  async getAuditLogs(limit?: number): Promise<any[]> {
    return this.auditService.getAuditLogs({ limit });
  }
}
