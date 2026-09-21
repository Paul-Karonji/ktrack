import { Injectable, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { calculateAuditHash } from '@votewatch/shared';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateAuditLogInput {
  actorId: string;
  actionType: string;
  targetId: string;
  targetTable: string;
  details?: Record<string, any> | any;
  timestamp?: Date;
}

export interface GetAuditLogsQuery {
  actorId?: string;
  actionType?: string;
  targetId?: string;
  targetTable?: string;
  limit?: number;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records an immutable audit log entry with a deterministic SHA-256 hash.
   */
  async createLog(
    input: CreateAuditLogInput,
    tx?: Prisma.TransactionClient,
  ): Promise<any> {
    const actorId = input.actorId?.trim();
    const actionType = input.actionType?.trim();
    const targetId = input.targetId?.trim();
    const targetTable = input.targetTable?.trim();

    if (!actorId) {
      throw new BadRequestException('actorId is required for audit log');
    }
    if (!actionType) {
      throw new BadRequestException('actionType is required for audit log');
    }
    if (!targetId) {
      throw new BadRequestException('targetId is required for audit log');
    }
    if (!targetTable) {
      throw new BadRequestException('targetTable is required for audit log');
    }

    const timestamp = input.timestamp ?? new Date();
    const hash = calculateAuditHash({
      actorId,
      actionType,
      targetId,
      timestamp,
      details: input.details,
    });

    const client = tx || this.prisma;

    return client.auditLog.create({
      data: {
        actorId,
        actionType,
        targetId,
        targetTable,
        details: input.details ?? undefined,
        timestamp,
        hash,
      },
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
  }

  /**
   * Retrieves audit logs sorted by timestamp descending.
   */
  async getAuditLogs(query?: GetAuditLogsQuery): Promise<any[]> {
    const where: Prisma.AuditLogWhereInput = {};

    if (query?.actorId?.trim()) {
      where.actorId = query.actorId.trim();
    }
    if (query?.actionType?.trim()) {
      where.actionType = query.actionType.trim();
    }
    if (query?.targetId?.trim()) {
      where.targetId = query.targetId.trim();
    }
    if (query?.targetTable?.trim()) {
      where.targetTable = query.targetTable.trim();
    }

    return this.prisma.auditLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: query?.limit,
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
  }
}
