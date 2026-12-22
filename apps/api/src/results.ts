import { Injectable, NotFoundException } from '@nestjs/common';
import type { ContestResults, StationResult } from '@votewatch/shared';
import { Events } from './common/events';
import { Db } from './common/prisma';
import { toGroupSubmission } from './groups';
import { tallyGroup } from './rules';
import { toStation } from './serialize';

const CACHE_MS = 3000;

export interface Computed {
  results: ContestResults;
  stations: StationResult[];
}

@Injectable()
export class Results {
  /** Cleared on every change; the age limit covers writes by other instances. */
  private cache = new Map<string, { at: number; value: Promise<Computed> }>();

  constructor(
    private readonly db: Db,
    events: Events,
  ) {
    events.onUpdate(() => this.cache.clear());
  }

  async forContest(contestId: string): Promise<Computed> {
    const hit = this.cache.get(contestId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const contest = await this.db.contest.findUnique({ where: { id: contestId }, include: { candidates: true } });
    if (!contest) throw new NotFoundException('That contest does not exist');

    const value = this.compute(contest);
    this.cache.set(contestId, { at: Date.now(), value });
    value.catch(() => this.cache.delete(contestId));
    return value;
  }

  private async compute(contest: { id: string; name: string; candidates: { id: string; name: string }[] }): Promise<Computed> {
    const rows = await this.db.submission.findMany({
      where: { contestId: contest.id, status: { in: ['VALID', 'CONFLICT'] } },
      include: { entries: true, pollingStation: true, observer: { select: { status: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const stationCount = await this.db.pollingStation.count({ where: { active: true } });
    const byStation = Map.groupBy(rows, (r) => r.pollingStationId);
    const names = new Map(contest.candidates.map((c) => [c.id, c.name]));
    const totals = new Map<string, number>(contest.candidates.map((c) => [c.id, 0]));
    const counts = { confirmed: 0, verified: 0, unconfirmed: 0, disputed: 0 };
    const stations: StationResult[] = [];

    for (const group of byStation.values()) {
      const tally = tallyGroup(group.map(toGroupSubmission));
      if (!tally) continue;
      counts[tally.confidence.toLowerCase() as keyof typeof counts] += 1;
      const entries = tally.entries
        .map((e) => ({ candidateId: e.candidateId, candidateName: names.get(e.candidateId) ?? '', votes: e.votes }))
        .sort((a, b) => b.votes - a.votes || a.candidateName.localeCompare(b.candidateName));
      for (const e of entries) totals.set(e.candidateId, (totals.get(e.candidateId) ?? 0) + e.votes);
      stations.push({
        station: toStation(group[0].pollingStation),
        confidence: tally.confidence,
        observers: tally.observers,
        totalVotes: entries.reduce((s, e) => s + e.votes, 0),
        entries,
      });
    }
    stations.sort((a, b) => a.station.name.localeCompare(b.station.name));

    const totalVotes = [...totals.values()].reduce((a, b) => a + b, 0);
    const candidates = [...totals]
      .map(([candidateId, votes]) => ({
        candidateId,
        candidateName: names.get(candidateId) ?? '',
        votes,
        percentage: totalVotes ? Math.round((votes / totalVotes) * 10_000) / 100 : 0,
      }))
      .sort((a, b) => b.votes - a.votes || a.candidateName.localeCompare(b.candidateName));

    const header = { contest: { id: contest.id, name: contest.name }, totalVotes, stationCount };
    return { results: { ...header, stations: counts, candidates }, stations };
  }
}
