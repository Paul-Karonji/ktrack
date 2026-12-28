import {
  BadRequestException,
  Body,
  CanActivate,
  ConflictException,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  Post,
  Query,
  UnprocessableEntityException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import {
  Assignment,
  AssignmentRequestSchema,
  Page,
  PageSchema,
  SessionUser,
  Submission,
  SubmissionInput,
  SubmissionSchema,
} from '@votewatch/shared';
import { sha256, submissionHash } from '@votewatch/shared/server';
import { z } from 'zod';
import { config } from '../config';
import { Audit } from '../common/audit';
import { CurrentUser, RequireRole } from '../common/auth';
import { Events } from '../common/events';
import { ZodPipe } from '../common/http';
import { Db, LOCK_USER, Tx, isUniqueViolation, lock } from '../common/prisma';
import { MAX_PHOTO_BYTES, Storage, cleanImage } from '../common/storage';
import { readFormCode, stationOf } from '../form-code';
import { Groups, toGroupSubmission } from '../groups';
import { isActive } from '../rules';
import { submissionInclude, toStation, toSubmission } from '../serialize';

/** Plenty for honest corrections; too few to bury a station's evidence. */
const MAX_REPORTS_PER_STATION_CONTEST = 10;
const MAX_PENDING_REQUESTS = 5;
const UPLOADS_PER_MINUTE = { default: { limit: config.UPLOAD_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } };

@Injectable()
class ApprovedGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    requireApproved(context.switchToHttp().getRequest().user);
    return true;
  }
}

function requireApproved(user: SessionUser) {
  if (user.status !== 'APPROVED') throw new ForbiddenException('Your account is still waiting for approval');
}

@Controller('api')
@RequireRole('OBSERVER')
export class ObserverController {
  constructor(
    private readonly db: Db,
    private readonly storage: Storage,
    private readonly audit: Audit,
    private readonly groups: Groups,
    private readonly events: Events,
  ) {}

  @Get('me/assignments')
  async assignments(@CurrentUser() user: SessionUser): Promise<Assignment[]> {
    const rows = await this.db.assignment.findMany({
      where: { observerId: user.id },
      include: { pollingStation: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((a) => ({
      id: a.id,
      status: a.status,
      createdAt: a.createdAt.toISOString(),
      station: toStation(a.pollingStation),
    }));
  }

  /** Asks to cover a station. An administrator must approve it. */
  @Post('me/assignments')
  async requestAssignment(
    @CurrentUser() user: SessionUser,
    @Body(new ZodPipe(AssignmentRequestSchema)) body: z.output<typeof AssignmentRequestSchema>,
  ): Promise<{ id: string; status: string }> {
    const station = await this.db.pollingStation.findFirst({ where: { id: body.pollingStationId, active: true } });
    if (!station) throw new NotFoundException('That polling station does not exist');
    const key = { observerId: user.id, pollingStationId: station.id };
    try {
      return await this.db.tx(async (tx) => {
        const existing = await tx.assignment.findUnique({ where: { observerId_pollingStationId: key } });
        if (existing) return { id: existing.id, status: existing.status };
        await lock(tx, LOCK_USER, user.id);
        const waiting = await tx.assignment.count({ where: { observerId: user.id, status: 'PENDING' } });
        if (waiting >= MAX_PENDING_REQUESTS) {
          throw new HttpException('Wait for your earlier station requests to be decided', 429);
        }
        const created = await tx.assignment.create({ data: key });
        await this.audit.append(tx, {
          actorId: user.id,
          action: 'ASSIGNMENT_REQUESTED',
          targetType: 'Assignment',
          targetId: created.id,
          details: { stationId: station.id },
        });
        return { id: created.id, status: created.status };
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('You already asked for this station');
      throw error;
    }
  }

  @Get('me/submissions')
  async mine(
    @CurrentUser() user: SessionUser,
    @Query(new ZodPipe(PageSchema)) q: z.output<typeof PageSchema>,
  ): Promise<Page<Submission>> {
    const where = { observerId: user.id };
    const [rows, total] = await Promise.all([
      this.db.submission.findMany({
        where,
        include: submissionInclude,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.submission.count({ where }),
    ]);
    return { items: rows.map((r) => toSubmission(r, this.storage)), total, page: q.page, pageSize: q.pageSize };
  }

  /** The API receives the bytes, checks them and hashes them itself. */
  @Throttle(UPLOADS_PER_MINUTE)
  // Guards run before the body is read, so unapproved accounts cannot make it buffer.
  @UseGuards(ApprovedGuard)
  @Post('photos')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 0 } }))
  async upload(
    @CurrentUser() user: SessionUser,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<{ id: string; sha256: string }> {
    if (!file) throw new BadRequestException('Attach a photo');
    if (file.size > MAX_PHOTO_BYTES) throw new PayloadTooLargeException('The photo is larger than 5 MB');
    const today = await this.db.photo.count({
      where: { uploaderId: user.id, createdAt: { gt: new Date(Date.now() - 24 * 60 * 60_000) } },
    });
    if (today >= config.UPLOADS_PER_DAY) {
      throw new UnprocessableEntityException('Daily limit of uploads reached. Contact your coordinator');
    }

    const bytes = await cleanImage(file.buffer);
    if (!bytes) throw new BadRequestException('Only readable JPEG, PNG or WebP photos are accepted');
    const key = `photos/${randomUUID()}.jpg`;
    await this.storage.put(key, bytes, 'image/jpeg');
    const photo = await this.db.photo.create({
      data: { uploaderId: user.id, key, sha256: sha256(bytes), size: bytes.length, mime: 'image/jpeg', formCode: await readFormCode(bytes) },
    });
    return { id: photo.id, sha256: photo.sha256 };
  }

  @Post('submissions')
  @HttpCode(201)
  async submit(
    @CurrentUser() user: SessionUser,
    @Body(new ZodPipe(SubmissionSchema)) body: SubmissionInput,
  ): Promise<Submission> {
    requireApproved(user);
    const replay = await this.findByClientKey(this.db, user.id, body.clientKey);
    if (replay) return toSubmission(replay, this.storage);

    const assignment = await this.db.assignment.findUnique({
      where: { observerId_pollingStationId: { observerId: user.id, pollingStationId: body.pollingStationId } },
      include: { pollingStation: true },
    });
    if (assignment?.status !== 'APPROVED' || !assignment.pollingStation.active) {
      throw new ForbiddenException('You are not approved for this polling station');
    }
    // The whole ballot, or nothing: a partial report could favour one candidate.
    const ballot = await this.db.candidate.findMany({
      where: { contestId: body.contestId, active: true, contest: { active: true } },
      select: { id: true },
    });
    const listed = new Set(body.entries.map((e) => e.candidateId));
    if (ballot.length !== listed.size || ballot.some((c) => !listed.has(c.id))) {
      throw new BadRequestException('Give a figure for every candidate on the ballot, and no others');
    }

    const photo = await this.db.photo.findFirst({ where: { id: body.photoId, uploaderId: user.id } });
    if (!photo) throw new BadRequestException('Upload the tally sheet photo again');
    const bytes = await this.storage.get(photo.key);
    if (!bytes || sha256(bytes) !== photo.sha256) {
      throw new ConflictException('The stored photo no longer matches what was uploaded. Upload it again');
    }

    let row;
    try {
      row = await this.db.tx((tx) => this.record(tx, user, body, photo, assignment.pollingStation));
    } catch (error) {
      // Two copies of the same retry arriving together.
      if (!isUniqueViolation(error)) throw error;
      const stored = await this.findByClientKey(this.db, user.id, body.clientKey);
      if (!stored) throw error;
      return toSubmission(stored, this.storage);
    }
    this.events.tallyUpdated(body.contestId);
    return toSubmission(row, this.storage);
  }

  private findByClientKey(client: Tx, observerId: string, clientKey: string) {
    return client.submission.findUnique({
      where: { observerId_clientKey: { observerId, clientKey } },
      include: submissionInclude,
    });
  }

  private async record(
    tx: Tx,
    user: SessionUser,
    body: SubmissionInput,
    photo: { id: string; sha256: string; formCode: string | null },
    station: { code: string | null; registeredVoters: number | null },
  ) {
    const { pollingStationId: stationId, contestId } = body;
    const { registeredVoters } = station;
    await this.groups.lock(tx, stationId, contestId);
    const replay = await this.findByClientKey(tx, user.id, body.clientKey);
    if (replay) return replay;

    const group = await this.groups.load(tx, stationId, contestId);
    const mine = group.filter((s) => s.observerId === user.id);
    if (mine.length >= MAX_REPORTS_PER_STATION_CONTEST) {
      throw new UnprocessableEntityException('Too many reports for this station and contest. Contact your coordinator');
    }
    const target = body.correctsId ? mine.find((s) => s.id === body.correctsId) : undefined;
    if (body.correctsId && (!target || target.status === 'SUPERSEDED')) {
      throw new BadRequestException('You can only correct your own latest report for this station and contest');
    }
    // The report being corrected, and everything it corrected before that.
    const chain = new Set<string>();
    for (let link = target; link && !chain.has(link.id); link = mine.find((s) => s.id === link!.correctsId)) chain.add(link.id);

    const reused = await tx.submission.findFirst({
      where: {
        OR: [
          { photoId: photo.id, id: { notIn: [...chain] } },
          { photo: { sha256: photo.sha256 }, observerId: { not: user.id } },
          { photo: { sha256: photo.sha256 }, observerId: user.id, NOT: { pollingStationId: stationId, contestId } },
        ],
      },
      select: { id: true },
    });
    if (reused) throw new BadRequestException('That photo is already attached to another report');

    const total = body.entries.reduce((sum, e) => sum + e.votes, 0);
    const overLimit = registeredVoters !== null && total > registeredVoters;
    // Once a coordinator has rejected someone here, only they can let a new one count.
    const rejectedBefore = mine.some((s) => s.reviewedAt && (s.status === 'INVALID' || s.status === 'SUSPICIOUS'));
    const duplicate = mine.map(toGroupSubmission).some((s) => !chain.has(s.id) && isActive(s));

    // Only a code that names another listed station counts against a report.
    // An unread or unknown code may be a poor photo or an outdated list.
    const formStation = photo.formCode && stationOf(photo.formCode);
    const otherStation =
      station.code && formStation && formStation !== station.code
        ? await tx.pollingStation.findUnique({ where: { code: formStation }, select: { name: true, ward: true } })
        : null;

    const status = overLimit ? 'INVALID' : rejectedBefore || duplicate || otherStation ? 'SUSPICIOUS' : 'VALID';
    const statusReason = overLimit
      ? `The ${total} votes exceed the ${registeredVoters} registered voters`
      : rejectedBefore
        ? 'A coordinator rejected an earlier report of yours here. This one waits for their review'
        : duplicate
          ? 'You already reported this contest. Use "Correct" to change your figures'
          : otherStation
            ? `The QR code on this form is for ${[otherStation.name, otherStation.ward].filter(Boolean).join(', ')}. It is not counted until a coordinator checks it. If you sent the wrong photo, use "Correct"`
            : null;

    const createdAt = new Date();
    const correctsId = target?.id ?? null;
    const created = await tx.submission.create({
      data: {
        clientKey: body.clientKey,
        observerId: user.id,
        pollingStationId: stationId,
        contestId,
        photoId: photo.id,
        correctsId,
        status,
        statusReason,
        createdAt,
        hash: submissionHash({
          observerId: user.id,
          pollingStationId: stationId,
          contestId,
          photoSha256: photo.sha256,
          correctsId,
          createdAt,
          entries: body.entries,
        }),
        entries: { create: body.entries },
      },
    });

    // Originals are kept as filed. An administrator's decision on one stands.
    if (status === 'VALID') {
      // Refused and duplicate reports keep their status, so they can never be restored.
      const replaced = mine.filter((s) => chain.has(s.id) && !s.reviewedAt && (s.status === 'VALID' || s.status === 'CONFLICT'));
      await tx.submission.updateMany({
        where: { id: { in: replaced.map((s) => s.id) } },
        data: { status: 'SUPERSEDED', statusReason: 'Replaced by a correction' },
      });
    }
    await this.audit.append(tx, {
      actorId: user.id,
      action: correctsId ? 'CORRECTION' : 'SUBMISSION',
      targetType: 'Submission',
      targetId: created.id,
      details: { stationId, contestId, status, hash: created.hash, correctsId },
    });
    await this.groups.settle(tx, stationId, contestId, user.id);
    return tx.submission.findUniqueOrThrow({ where: { id: created.id }, include: submissionInclude });
  }
}
