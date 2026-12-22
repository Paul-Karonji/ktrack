import {
  Controller,
  Get,
  Header,
  MessageEvent,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  ServiceUnavailableException,
  Sse,
  StreamableFile,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Contest, ContestResults, Page, PageSchema, Station, StationDetail, StationResult, Verification } from '@votewatch/shared';
import { sha256, submissionHash } from '@votewatch/shared/server';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { z } from 'zod';
import { config } from '../config';
import { Public } from '../common/auth';
import { Events } from '../common/events';
import { ZodPipe } from '../common/http';
import { Db } from '../common/prisma';
import { Storage } from '../common/storage';
import { Results } from '../results';
import { submissionInclude, toStation, toSubmission } from '../serialize';

const SearchSchema = PageSchema.extend({ q: z.string().trim().max(80).optional() });
const ContestQuery = SearchSchema.extend({ contestId: z.string().uuid('Choose a contest') });
const DetailQuery = z.object({ contestId: z.string().uuid('Choose a contest') });

const paginate = <T>(items: T[], page: number, pageSize: number): Page<T> => ({
  items: items.slice((page - 1) * pageSize, page * pageSize),
  total: items.length,
  page,
  pageSize,
});

/** Everything here is public and never names an observer. */
@Public()
@Controller('api')
export class PublicController {
  constructor(
    private readonly db: Db,
    private readonly storage: Storage,
    private readonly events: Events,
    private readonly results: Results,
  ) {}

  @SkipThrottle()
  @Get('health')
  async health() {
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Database unreachable');
    }
    return {
      status: 'ok',
      streams: this.events.openStreams,
      ...(config.NODE_ENV === 'test' ? { memory: (globalThis.gc?.(), process.memoryUsage().heapUsed) } : {}),
    };
  }

  @Get('contests')
  async contests(): Promise<Contest[]> {
    const rows = await this.db.contest.findMany({
      where: { active: true },
      include: { candidates: { where: { active: true }, orderBy: { name: 'asc' } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      active: c.active,
      candidates: c.candidates.map(({ id, name, active }) => ({ id, name, active })),
    }));
  }

  @Get('stations')
  async stations(@Query(new ZodPipe(SearchSchema)) q: z.output<typeof SearchSchema>): Promise<Page<Station>> {
    const contains = q.q ? { contains: q.q, mode: 'insensitive' as const } : null;
    const where = {
      active: true,
      ...(contains ? { OR: [{ name: contains }, { county: contains }, { ward: contains }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.pollingStation.findMany({ where, orderBy: { name: 'asc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.db.pollingStation.count({ where }),
    ]);
    return { items: rows.map(toStation), total, page: q.page, pageSize: q.pageSize };
  }

  @Get('results')
  async contestResults(@Query(new ZodPipe(DetailQuery)) q: z.output<typeof DetailQuery>): Promise<ContestResults> {
    return (await this.results.forContest(q.contestId)).results;
  }

  @Get('results/stations')
  async stationResults(@Query(new ZodPipe(ContestQuery)) q: z.output<typeof ContestQuery>): Promise<Page<StationResult>> {
    const needle = q.q?.toLowerCase();
    const all = (await this.results.forContest(q.contestId)).stations.filter(
      ({ station }) =>
        !needle || [station.name, station.county, station.ward].some((v) => v?.toLowerCase().includes(needle)),
    );
    return paginate(all, q.page, q.pageSize);
  }

  @Get('results/stations/:stationId')
  async stationDetail(
    @Param('stationId', ParseUUIDPipe) stationId: string,
    @Query(new ZodPipe(DetailQuery)) q: z.output<typeof DetailQuery>,
  ): Promise<StationDetail> {
    const { results, stations } = await this.results.forContest(q.contestId);
    const found = stations.find((s) => s.station.id === stationId);
    if (!found) throw new NotFoundException('No reports for this station yet');
    const evidence = await this.db.submission.findMany({
      // Rejected and duplicate reports are not published.
      where: {
        pollingStationId: stationId,
        contestId: q.contestId,
        status: { in: ['VALID', 'CONFLICT', 'SUPERSEDED'] },
        // A suspended observer's report stays visible only if it was checked and counts.
        OR: [{ observer: { status: { notIn: ['SUSPENDED', 'REJECTED'] } } }, { reviewedAt: { not: null } }],
      },
      include: submissionInclude,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
    return {
      ...found,
      contest: results.contest,
      evidence: evidence.map((row) => {
        const { reviewComment: _, ...rest } = toSubmission(row, this.storage);
        return rest;
      }),
    };
  }

  /** Recomputes the record hash and the stored photo's hash. */
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('submissions/:id/verify')
  async verify(@Param('id', ParseUUIDPipe) id: string): Promise<Verification> {
    const row = await this.db.submission.findUnique({ where: { id }, include: { entries: true, photo: true } });
    if (!row) throw new NotFoundException('That report does not exist');
    const bytes = await this.storage.get(row.photo.key);
    const calculatedHash = submissionHash({
      observerId: row.observerId,
      pollingStationId: row.pollingStationId,
      contestId: row.contestId,
      photoSha256: row.photo.sha256,
      correctsId: row.correctsId,
      createdAt: row.createdAt,
      entries: row.entries,
    });
    return {
      submissionId: id,
      recordIntact: calculatedHash === row.hash,
      photoIntact: bytes !== null && sha256(bytes) === row.photo.sha256,
      storedHash: row.hash,
      calculatedHash,
    };
  }

  /** Local storage driver only. R2 photos are served by R2. */
  @Get('photos/:id/image')
  @Header('Cache-Control', 'public, max-age=86400, immutable')
  async image(@Param('id', ParseUUIDPipe) id: string): Promise<StreamableFile> {
    const photo = await this.db.photo.findFirst({ where: { id, submissions: { some: {} } } });
    const bytes = photo && (await this.storage.get(photo.key));
    if (!photo || !bytes) throw new NotFoundException('Photo not found');
    return new StreamableFile(bytes, { type: photo.mime });
  }

  @SkipThrottle()
  @Sse('tallies/stream')
  stream(@Req() req: Request): Observable<MessageEvent> {
    return this.events.stream(config.TRUST_PROXY > 0 ? (req.ip ?? null) : null);
  }
}
