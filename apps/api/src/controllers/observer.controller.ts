import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  PayloadTooLargeException,
  Post,
  Query,
  UploadedFile,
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
import { Db, Tx, isUniqueViolation } from '../common/prisma';
import { MAX_PHOTO_BYTES, Storage, sniffImage } from '../common/storage';
import { Groups, toGroupSubmission } from '../groups';
import { submissionInclude, toStation, toSubmission } from '../serialize';

const UPLOADS_PER_MINUTE = { default: { limit: config.UPLOAD_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } };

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
  @Post('photos')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 0 } }))
  async upload(
    @CurrentUser() user: SessionUser,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<{ id: string; sha256: string }> {
    requireApproved(user);
    if (!file) throw new BadRequestException('Attach a photo');
    if (file.size > MAX_PHOTO_BYTES) throw new PayloadTooLargeException('The photo is larger than 5 MB');
    const type = sniffImage(file.buffer);
    if (!type) throw new BadRequestException('Only JPEG, PNG or WebP photos are accepted');

    const key = `photos/${randomUUID()}.${type.ext}`;
    await this.storage.put(key, file.buffer, type.mime);
    const photo = await this.db.photo.create({
      data: { uploaderId: user.id, key, sha256: sha256(file.buffer), size: file.size, mime: type.mime },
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
    const candidates = await this.db.candidate.count({
      where: {
        id: { in: body.entries.map((e) => e.candidateId) },
        contestId: body.contestId,
        active: true,
        contest: { active: true },
      },
    });
    if (candidates !== body.entries.length) {
      throw new BadRequestException('A candidate is not on the ballot for this contest');
    }

    const photo = await this.db.photo.findFirst({ where: { id: body.photoId, uploaderId: user.id } });
    if (!photo) throw new BadRequestException('Upload the tally sheet photo again');
    const bytes = await this.storage.get(photo.key);
    if (!bytes || sha256(bytes) !== photo.sha256) {
      throw new ConflictException('The stored photo no longer matches what was uploaded. Upload it again');
    }

    let row;
    try {
      row = await this.db.tx((tx) => this.record(tx, user, body, photo, assignment.pollingStation.registeredVoters));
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
    photo: { id: string; sha256: string },
    registeredVoters: number | null,
  ) {
    const { pollingStationId: stationId, contestId } = body;
    await this.groups.lock(tx, stationId, contestId);
    const replay = await this.findByClientKey(tx, user.id, body.clientKey);
    if (replay) return replay;

    const group = await this.groups.load(tx, stationId, contestId);
    const mine = group.filter((s) => s.observerId === user.id);
    const target = body.correctsId ? mine.find((s) => s.id === body.correctsId) : undefined;
    if (body.correctsId && (!target || target.status === 'SUPERSEDED')) {
      throw new BadRequestException('You can only correct your own latest report for this station and contest');
    }
    const photoUsedElsewhere = await tx.submission.findFirst({
      where: { photoId: photo.id, NOT: { id: target?.id ?? '' } },
      select: { id: true },
    });
    if (photoUsedElsewhere) throw new BadRequestException('That photo is already attached to another report');

    const total = body.entries.reduce((sum, e) => sum + e.votes, 0);
    const overLimit = registeredVoters !== null && total > registeredVoters;
    const duplicate = mine
      .map(toGroupSubmission)
      .some((s) => s.id !== target?.id && (s.status === 'VALID' || s.status === 'CONFLICT'));

    const status = overLimit ? 'INVALID' : duplicate ? 'SUSPICIOUS' : 'VALID';
    const statusReason = overLimit
      ? `The ${total} votes exceed the ${registeredVoters} registered voters`
      : duplicate
        ? 'You already reported this contest. Use "Correct" to change your figures'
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

    // The original is kept as filed. An administrator's decision on it stands.
    if (target && status === 'VALID' && !target.reviewedAt) {
      await tx.submission.update({
        where: { id: target.id },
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
