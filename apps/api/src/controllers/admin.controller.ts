import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import {
  ActiveSchema,
  Assignment,
  AssignmentDecisionSchema,
  AuditEntry,
  AuditVerification,
  CandidateSchema,
  Conflict,
  Contest,
  ContestSchema,
  Observer,
  ObserverStatusSchema,
  Page,
  PageSchema,
  ResolveSchema,
  ReviewSchema,
  SessionUser,
  Station,
  StationSchema,
  StationUpdateSchema,
  Submission,
} from '@votewatch/shared';
import { z } from 'zod';
import { Audit } from '../common/audit';
import { CurrentUser, RequireRole } from '../common/auth';
import { Events } from '../common/events';
import { LoginGate } from '../common/login-gate';
import { ZodPipe } from '../common/http';
import { Db, Tx, isUniqueViolation } from '../common/prisma';
import { Storage } from '../common/storage';
import { Groups, toGroupSubmission } from '../groups';
import { fingerprint, isActive } from '../rules';
import { stationSearch, submissionInclude, toStation, toSubmission } from '../serialize';
import { BCRYPT_ROUNDS } from './auth.controller';

const AccountStatus = z.enum(['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED']);
const ObserversQuery = PageSchema.extend({ status: AccountStatus.optional(), q: z.string().trim().max(50).optional() });
const AssignmentsQuery = PageSchema.extend({ status: AccountStatus.optional() });
const SubmissionsQuery = PageSchema.extend({
  status: z.enum(['VALID', 'CONFLICT', 'SUSPICIOUS', 'INVALID', 'SUPERSEDED']).optional(),
  contestId: z.string().uuid().optional(),
  stationId: z.string().uuid().optional(),
  q: z.string().trim().max(80).optional(),
});
const StationsQuery = PageSchema.extend({ q: z.string().trim().max(80).optional() });
const ConflictsQuery = PageSchema.extend({ state: z.enum(['open', 'resolved']).default('open') });

const window = (q: { page: number; pageSize: number }) => ({ skip: (q.page - 1) * q.pageSize, take: q.pageSize });
const page = <T>(items: T[], total: number, q: { page: number; pageSize: number }): Page<T> => ({
  items,
  total,
  page: q.page,
  pageSize: q.pageSize,
});

async function unique<T>(work: Promise<T>, message: string): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictException(message);
    throw error;
  }
}

@Controller('api/admin')
@RequireRole('ADMIN')
export class AdminController {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly groups: Groups,
    private readonly events: Events,
    private readonly storage: Storage,
    private readonly gate: LoginGate,
  ) {}

  /** Runs a change and its audit entry in one transaction. */
  private audited<T>(
    admin: SessionUser,
    action: string,
    targetType: string,
    details: Record<string, unknown>,
    work: (tx: Tx) => Promise<T & { id: string }>,
  ): Promise<T & { id: string }> {
    return this.db.tx(async (tx) => {
      const result = await work(tx);
      await this.audit.append(tx, { actorId: admin.id, action, targetType, targetId: result.id, details });
      return result;
    });
  }

  @Get('summary')
  async summary() {
    const [pendingObservers, pendingAssignments, openConflicts, byStatus] = await Promise.all([
      this.db.user.count({ where: { role: 'OBSERVER', status: 'PENDING' } }),
      this.db.assignment.count({ where: { status: 'PENDING' } }),
      this.db.conflict.count({ where: { resolvedAt: null } }),
      this.db.submission.groupBy({ by: ['status'], _count: true }),
    ]);
    return {
      pendingObservers,
      pendingAssignments,
      openConflicts,
      submissions: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
    };
  }

  // ---- observers ----

  @Get('observers')
  async observers(@Query(new ZodPipe(ObserversQuery)) q: z.output<typeof ObserversQuery>): Promise<Page<Observer>> {
    const where = {
      role: 'OBSERVER' as const,
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { username: { contains: q.q.toLowerCase() } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.user.findMany({ where, orderBy: { createdAt: 'desc' }, include: { _count: { select: { submissions: true } } }, ...window(q) }),
      this.db.user.count({ where }),
    ]);
    return page(
      rows.map((u) => ({
        id: u.id,
        username: u.username,
        status: u.status,
        createdAt: u.createdAt.toISOString(),
        submissions: u._count.submissions,
      })),
      total,
      q,
    );
  }

  @Patch('observers/:id/status')
  async setObserverStatus(
    @CurrentUser() admin: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ObserverStatusSchema)) body: z.output<typeof ObserverStatusSchema>,
  ) {
    await this.observerOrThrow(id);
    const groups = await this.db.submission.findMany({
      where: { observerId: id },
      distinct: ['pollingStationId', 'contestId'],
      select: { pollingStationId: true, contestId: true },
      orderBy: [{ pollingStationId: 'asc' }, { contestId: 'asc' }],
    });
    await this.db.tx(async (tx) => {
      // Every group lock first, in a fixed order, then the audit lock.
      for (const g of groups) await this.groups.lock(tx, g.pollingStationId, g.contestId);
      await tx.user.update({
        where: { id },
        data: { status: body.status, ...(body.status === 'APPROVED' ? {} : { tokenVersion: { increment: 1 } }) },
      });
      await this.audit.append(tx, { actorId: admin.id, action: `OBSERVER_${body.status}`, targetType: 'User', targetId: id });
      for (const g of groups) await this.groups.settle(tx, g.pollingStationId, g.contestId, admin.id);
    });
    this.events.tallyUpdated(null);
    return { id, status: body.status };
  }

  /** Accounts have no email, so an administrator hands over a one-time password. */
  @Post('observers/:id/reset-password')
  @HttpCode(200)
  async resetPassword(@CurrentUser() admin: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.observerOrThrow(id);
    const temporaryPassword = randomBytes(12).toString('base64url');
    const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);
    await this.audited(admin, 'PASSWORD_RESET', 'User', {}, (tx) =>
      tx.user.update({
        where: { id },
        data: { passwordHash, mustChangePassword: true, failedLogins: 0, lockedUntil: null, tokenVersion: { increment: 1 } },
      }),
    );
    this.gate.clear((await this.db.user.findUniqueOrThrow({ where: { id } })).username);
    return { temporaryPassword };
  }

  private async observerOrThrow(id: string) {
    const user = await this.db.user.findFirst({ where: { id, role: 'OBSERVER' } });
    if (!user) throw new NotFoundException('That observer does not exist');
  }

  // ---- station assignments ----

  @Get('assignments')
  async assignments(@Query(new ZodPipe(AssignmentsQuery)) q: z.output<typeof AssignmentsQuery>): Promise<Page<Assignment>> {
    const where = q.status ? { status: q.status } : {};
    const [rows, total] = await Promise.all([
      this.db.assignment.findMany({
        where,
        include: { pollingStation: true, observer: { select: { id: true, username: true } } },
        orderBy: { createdAt: 'desc' },
        ...window(q),
      }),
      this.db.assignment.count({ where }),
    ]);
    return page(
      rows.map((a) => ({
        id: a.id,
        status: a.status,
        createdAt: a.createdAt.toISOString(),
        station: toStation(a.pollingStation),
        observer: a.observer,
      })),
      total,
      q,
    );
  }

  @Patch('assignments/:id')
  async decideAssignment(
    @CurrentUser() admin: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(AssignmentDecisionSchema)) body: z.output<typeof AssignmentDecisionSchema>,
  ) {
    if (!(await this.db.assignment.findUnique({ where: { id } }))) throw new NotFoundException('That request does not exist');
    await this.audited(admin, `ASSIGNMENT_${body.status}`, 'Assignment', {}, (tx) =>
      tx.assignment.update({ where: { id }, data: { status: body.status, decidedById: admin.id, decidedAt: new Date() } }),
    );
    return { id, status: body.status };
  }

  // ---- stations ----

  @Get('stations')
  async stations(@Query(new ZodPipe(StationsQuery)) q: z.output<typeof StationsQuery>): Promise<Page<Station>> {
    const where = stationSearch(q.q);
    const [rows, total] = await Promise.all([
      this.db.pollingStation.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...window(q) }),
      this.db.pollingStation.count({ where }),
    ]);
    return page(rows.map(toStation), total, q);
  }

  @Post('stations')
  async createStation(
    @CurrentUser() admin: SessionUser,
    @Body(new ZodPipe(StationSchema)) body: z.output<typeof StationSchema>,
  ): Promise<Station> {
    const row = await unique(
      this.audited(admin, 'STATION_CREATED', 'PollingStation', { ...body }, (tx) =>
        tx.pollingStation.create({ data: { ...body, createdById: admin.id } }),
      ),
      'A station with that name already exists',
    );
    return toStation(row);
  }

  @Patch('stations/:id')
  async updateStation(
    @CurrentUser() admin: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(StationUpdateSchema)) body: z.output<typeof StationUpdateSchema>,
  ): Promise<Station> {
    if (!(await this.db.pollingStation.findUnique({ where: { id } }))) throw new NotFoundException('That station does not exist');
    const row = await unique(
      this.audited(admin, 'STATION_UPDATED', 'PollingStation', { ...body }, (tx) =>
        tx.pollingStation.update({ where: { id }, data: body }),
      ),
      'A station with that name already exists',
    );
    this.events.tallyUpdated(null);
    return toStation(row);
  }

  // ---- contests and candidates ----

  @Get('contests')
  async contests(): Promise<Contest[]> {
    const rows = await this.db.contest.findMany({
      include: { candidates: { orderBy: { name: 'asc' } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      active: c.active,
      candidates: c.candidates.map(({ id, name, active }) => ({ id, name, active })),
    }));
  }

  @Post('contests')
  async createContest(@CurrentUser() admin: SessionUser, @Body(new ZodPipe(ContestSchema)) body: z.output<typeof ContestSchema>) {
    const row = await unique(
      this.audited(admin, 'CONTEST_CREATED', 'Contest', { ...body }, (tx) => tx.contest.create({ data: body })),
      'That contest already exists',
    );
    return { id: row.id, name: row.name };
  }

  @Patch('contests/:id')
  async updateContest(
    @CurrentUser() admin: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ActiveSchema)) body: z.output<typeof ActiveSchema>,
  ) {
    if (!(await this.db.contest.findUnique({ where: { id } }))) throw new NotFoundException('That contest does not exist');
    await this.audited(admin, 'CONTEST_UPDATED', 'Contest', { ...body }, (tx) => tx.contest.update({ where: { id }, data: body }));
    return { id, ...body };
  }

  @Post('candidates')
  async createCandidate(
    @CurrentUser() admin: SessionUser,
    @Body(new ZodPipe(CandidateSchema)) body: z.output<typeof CandidateSchema>,
  ) {
    if (!(await this.db.contest.findUnique({ where: { id: body.contestId } }))) {
      throw new NotFoundException('That contest does not exist');
    }
    const row = await unique(
      this.audited(admin, 'CANDIDATE_CREATED', 'Candidate', { ...body }, (tx) => tx.candidate.create({ data: body })),
      'That candidate is already in this contest',
    );
    this.events.tallyUpdated(body.contestId);
    return { id: row.id, name: row.name };
  }

  @Patch('candidates/:id')
  async updateCandidate(
    @CurrentUser() admin: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ActiveSchema)) body: z.output<typeof ActiveSchema>,
  ) {
    if (!(await this.db.candidate.findUnique({ where: { id } }))) throw new NotFoundException('That candidate does not exist');
    await this.audited(admin, 'CANDIDATE_UPDATED', 'Candidate', { ...body }, (tx) =>
      tx.candidate.update({ where: { id }, data: body }),
    );
    return { id, ...body };
  }

  // ---- submissions ----

  @Get('submissions')
  async submissions(@Query(new ZodPipe(SubmissionsQuery)) q: z.output<typeof SubmissionsQuery>): Promise<Page<Submission>> {
    const where = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.contestId ? { contestId: q.contestId } : {}),
      ...(q.stationId ? { pollingStationId: q.stationId } : {}),
      ...(q.q ? { pollingStation: stationSearch(q.q) } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.submission.findMany({ where, include: submissionInclude, orderBy: { createdAt: 'desc' }, ...window(q) }),
      this.db.submission.count({ where }),
    ]);
    return page(rows.map((r) => toSubmission(r, this.storage, true)), total, q);
  }

  @Patch('submissions/:id/review')
  async review(
    @CurrentUser() admin: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ReviewSchema)) body: z.output<typeof ReviewSchema>,
  ): Promise<Submission> {
    const target = await this.db.submission.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('That report does not exist');
    const { pollingStationId: stationId, contestId } = target;

    const row = await this.db.tx(async (tx) => {
      await this.groups.lock(tx, stationId, contestId);
      const group = await this.groups.load(tx, stationId, contestId);
      const current = group.find((s) => s.id === id)!;
      if (current.status === 'SUPERSEDED' && body.status === 'VALID') {
        throw new ConflictException('This report was replaced by a correction');
      }
      if (body.status === 'VALID') {
        // A report that was corrected cannot count beside its correction.
        const replacedByLive = group.some((s) => {
          if (s.status !== 'VALID' && s.status !== 'CONFLICT') return false;
          const seen = new Set<string>();
          for (let at = s.correctsId; at && !seen.has(at); at = group.find((g) => g.id === at)?.correctsId ?? null) {
            if (at === id) return true;
            seen.add(at);
          }
          return false;
        });
        if (replacedByLive) throw new ConflictException('A correction of this report is counted. Reject that first');
        const other = group.find((s) => s.id !== id && s.reviewedAt && s.status === 'VALID');
        if (other && fingerprint(other) !== fingerprint(current)) {
          throw new ConflictException('Different figures are already approved here. Reject them first');
        }
      }
      await tx.submission.update({
        where: { id },
        data: {
          status: body.status,
          statusReason: null,
          reviewComment: body.comment,
          reviewedById: admin.id,
          reviewedAt: new Date(),
        },
      });
      // Rejecting the report that stands in for earlier figures brings those back.
      const live = current.status === 'VALID' || current.status === 'CONFLICT';
      const otherLive = group.some(
        (s) => s.id !== id && s.observerId === current.observerId && (s.status === 'VALID' || s.status === 'CONFLICT'),
      );
      if (body.status !== 'VALID' && live && !otherLive) {
        const seen = new Set<string>();
        let earlier = group.find((s) => s.id === current.correctsId);
        while (earlier && !seen.has(earlier.id) && earlier.status !== 'SUPERSEDED') {
          seen.add(earlier.id);
          earlier = group.find((s) => s.id === earlier!.correctsId);
        }
        if (earlier?.status === 'SUPERSEDED' && !earlier.reviewedAt) {
          await tx.submission.update({ where: { id: earlier.id }, data: { status: 'VALID', statusReason: null } });
        }
      }
      await this.audit.append(tx, {
        actorId: admin.id,
        action: 'SUBMISSION_REVIEWED',
        targetType: 'Submission',
        targetId: id,
        details: { previousStatus: current.status, newStatus: body.status, comment: body.comment },
      });
      await this.groups.settle(tx, stationId, contestId, admin.id);
      return tx.submission.findUniqueOrThrow({ where: { id }, include: submissionInclude });
    });
    this.events.tallyUpdated(contestId);
    return toSubmission(row, this.storage, true);
  }

  // ---- conflicts ----

  @Get('conflicts')
  async conflicts(@Query(new ZodPipe(ConflictsQuery)) q: z.output<typeof ConflictsQuery>): Promise<Page<Conflict>> {
    const where = { resolvedAt: q.state === 'open' ? null : { not: null } };
    const [rows, total] = await Promise.all([
      this.db.conflict.findMany({
        where,
        include: {
          pollingStation: { select: { id: true, name: true, code: true } },
          contest: { select: { id: true, name: true } },
          members: { include: { submission: { include: submissionInclude } }, orderBy: { submission: { createdAt: 'asc' } } },
        },
        orderBy: { createdAt: 'desc' },
        ...window(q),
      }),
      this.db.conflict.count({ where }),
    ]);
    return page(
      rows.map((c) => ({
        id: c.id,
        reason: c.reason,
        createdAt: c.createdAt.toISOString(),
        resolvedAt: c.resolvedAt?.toISOString() ?? null,
        resolution: c.resolution,
        station: c.pollingStation,
        contest: c.contest,
        submissions: c.members.map((m) => toSubmission(m.submission, this.storage, true)),
      })),
      total,
      q,
    );
  }

  /** Decides every report in the group at once, with its audit entry, or nothing. */
  @Post('conflicts/:id/resolve')
  @HttpCode(200)
  async resolve(
    @CurrentUser() admin: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ResolveSchema)) body: z.output<typeof ResolveSchema>,
  ) {
    const conflict = await this.db.conflict.findUnique({ where: { id } });
    if (!conflict) throw new NotFoundException('That conflict does not exist');
    const { pollingStationId: stationId, contestId } = conflict;

    await this.db.tx(async (tx) => {
      await this.groups.lock(tx, stationId, contestId);
      const fresh = await tx.conflict.findUniqueOrThrow({ where: { id }, include: { members: true } });
      if (fresh.resolvedAt) throw new ConflictException('This conflict is already resolved');
      const group = await this.groups.load(tx, stationId, contestId);
      const active = group.filter((s) => isActive(toGroupSubmission(s)));
      // Never decide on a report the administrator has not been shown.
      const seen = new Set(body.seenSubmissionIds);
      if (active.some((s) => !seen.has(s.id))) {
        throw new ConflictException('A new report arrived for this station. Review it before deciding');
      }
      const accepted = body.acceptedSubmissionId
        ? active.find((s) => s.id === body.acceptedSubmissionId && fresh.members.some((m) => m.submissionId === s.id))
        : null;
      if (body.acceptedSubmissionId && !accepted) {
        throw new BadRequestException('That report is not an open part of this conflict');
      }

      const now = new Date();
      const decided = { reviewedById: admin.id, reviewedAt: now, reviewComment: body.comment, statusReason: null };
      const outcome: Record<string, string> = {};
      for (const s of active) {
        const agrees = accepted && fingerprint(toGroupSubmission(s)) === fingerprint(accepted);
        const status = agrees ? 'VALID' : 'INVALID';
        const data =
          s.id === accepted?.id
            ? { status: 'VALID' as const, ...decided }
            : agrees
              ? { status: 'VALID' as const, statusReason: null }
              : { status: 'INVALID' as const, ...decided };
        await tx.submission.update({ where: { id: s.id }, data });
        outcome[s.id] = status;
      }
      await tx.conflict.update({ where: { id }, data: { resolvedAt: now, resolvedById: admin.id, resolution: body.comment } });
      await this.audit.append(tx, {
        actorId: admin.id,
        action: 'CONFLICT_RESOLVED',
        targetType: 'Conflict',
        targetId: id,
        details: { acceptedSubmissionId: body.acceptedSubmissionId, outcome, comment: body.comment },
      });
      await this.groups.settle(tx, stationId, contestId, admin.id);
    });
    this.events.tallyUpdated(contestId);
    return { id, resolved: true };
  }

  // ---- audit log ----

  @Get('audit')
  async auditLog(@Query(new ZodPipe(PageSchema)) q: z.output<typeof PageSchema>): Promise<Page<AuditEntry>> {
    const [rows, total] = await Promise.all([
      this.db.auditLog.findMany({ orderBy: { seq: 'desc' }, ...window(q) }),
      this.db.auditLog.count(),
    ]);
    const ids = [...new Set(rows.map((r) => r.actorId).filter((v): v is string => !!v))];
    const names = new Map(
      (await this.db.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true } })).map((u) => [
        u.id,
        u.username,
      ]),
    );
    return page(
      rows.map(({ actorId, createdAt, ...r }) => ({
        ...r,
        createdAt: createdAt.toISOString(),
        actor: actorId ? (names.get(actorId) ?? null) : null,
      })),
      total,
      q,
    );
  }

  @Get('audit/verify')
  verifyAudit(): Promise<AuditVerification> {
    return this.audit.verify();
  }
}
