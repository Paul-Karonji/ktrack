import { Injectable } from '@nestjs/common';
import type { AuditVerification } from '@votewatch/shared';
import { AUDIT_GENESIS, auditHash } from '@votewatch/shared/server';
import { Db, LOCK_AUDIT, Tx, lock } from './prisma';

export interface AuditInput {
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
}

@Injectable()
export class Audit {
  constructor(private readonly db: Db) {}

  /** Appends one entry to the hash chain inside the caller's transaction. */
  async append(tx: Tx, input: AuditInput): Promise<void> {
    await lock(tx, LOCK_AUDIT, 'chain');
    const last = await tx.auditLog.findFirst({ orderBy: { seq: 'desc' }, select: { hash: true } });
    const entry = {
      prevHash: last?.hash ?? AUDIT_GENESIS,
      actorId: input.actorId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      details: JSON.parse(JSON.stringify(input.details ?? {})),
      createdAt: new Date(),
    };
    await tx.auditLog.create({ data: { ...entry, hash: auditHash(entry) } });
  }

  /**
   * Walks the whole chain. Detects edits, removals and reordering. Removing
   * entries from the end is only detectable by comparing headHash with a copy
   * recorded earlier.
   */
  async verify(): Promise<AuditVerification> {
    let prevHash = AUDIT_GENESIS;
    let entries = 0;
    let cursor = 0;
    for (;;) {
      const batch = await this.db.auditLog.findMany({ where: { seq: { gt: cursor } }, orderBy: { seq: 'asc' }, take: 500 });
      for (const { seq, hash, ...rest } of batch) {
        if (rest.prevHash !== prevHash || auditHash(rest) !== hash) {
          return { valid: false, entries, headHash: prevHash, brokenAtSeq: seq };
        }
        prevHash = hash;
        cursor = seq;
        entries += 1;
      }
      if (batch.length < 500) return { valid: true, entries, headHash: prevHash, brokenAtSeq: null };
    }
  }
}
