import { Injectable } from '@nestjs/common';
import { Audit } from './common/audit';
import { LOCK_GROUP, Tx, lock } from './common/prisma';
import { GroupSubmission, evaluate, isActive } from './rules';

export const groupKey = (stationId: string, contestId: string) => `${stationId}:${contestId}`;

export function toGroupSubmission(row: {
  id: string;
  observerId: string;
  status: GroupSubmission['status'];
  reviewedAt: Date | null;
  observer: { status: string };
  entries: { candidateId: string; votes: number }[];
}): GroupSubmission {
  const reviewed = row.reviewedAt !== null;
  const excluded = !reviewed && (row.observer.status === 'SUSPENDED' || row.observer.status === 'REJECTED');
  return { id: row.id, observerId: row.observerId, status: row.status, reviewed, excluded, entries: row.entries };
}

/**
 * Every write to a station and contest holds this lock, then calls settle(), so
 * simultaneous submissions are always compared with each other.
 */
@Injectable()
export class Groups {
  constructor(private readonly audit: Audit) {}

  lock(tx: Tx, stationId: string, contestId: string): Promise<void> {
    return lock(tx, LOCK_GROUP, groupKey(stationId, contestId));
  }

  load(tx: Tx, stationId: string, contestId: string) {
    return tx.submission.findMany({
      where: { pollingStationId: stationId, contestId },
      include: { entries: true, observer: { select: { status: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Applies the rules and keeps the open conflict record in step. */
  async settle(tx: Tx, stationId: string, contestId: string, actorId: string): Promise<void> {
    const rows = await this.load(tx, stationId, contestId);
    const { changes, conflicting } = evaluate(rows.map(toGroupSubmission));
    for (const change of changes) {
      await tx.submission.update({
        where: { id: change.id },
        data: { status: change.status, statusReason: change.status === 'CONFLICT' ? 'Observers reported different figures' : null },
      });
    }

    const open = await tx.conflict.findFirst({ where: { pollingStationId: stationId, contestId, resolvedAt: null } });
    if (conflicting.length) {
      const conflict =
        open ??
        (await tx.conflict.create({
          data: { pollingStationId: stationId, contestId, reason: 'Observers reported different figures' },
        }));
      // Agreeing reports are listed too: a decision covers every one of them.
      const members = rows.map(toGroupSubmission).filter(isActive);
      await tx.conflictMember.createMany({
        data: members.map((s) => ({ conflictId: conflict.id, submissionId: s.id })),
        skipDuplicates: true,
      });
      if (!open) {
        await this.audit.append(tx, {
          actorId,
          action: 'CONFLICT_OPENED',
          targetType: 'Conflict',
          targetId: conflict.id,
          details: { stationId, contestId, submissions: conflicting },
        });
      }
    } else if (open) {
      await tx.conflict.update({
        where: { id: open.id },
        data: { resolvedAt: new Date(), resolution: 'The remaining reports now agree' },
      });
      await this.audit.append(tx, {
        actorId,
        action: 'CONFLICT_CLEARED',
        targetType: 'Conflict',
        targetId: open.id,
        details: { stationId, contestId },
      });
    }
  }
}
