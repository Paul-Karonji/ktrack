/**
 * Soak test on a throwaway database: repeated rounds of submissions and live
 * stream connections, sampling the server's heap after a forced collection.
 * Run with: pnpm --filter @votewatch/api run soak
 */
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { fixture, observers, photo } from './helpers';
import { migrateAndSeed, startApi, startDatabase, testEnv } from './server';

const ROUNDS = 8;
const SUBMISSIONS = 100;
const STREAMS = 200;

async function main() {
  const db = await startDatabase();
  const env = { ...testEnv(db.url), NODE_OPTIONS: '--expose-gc' };
  migrateAndSeed(env);
  const api = await startApi(env);
  process.env.TEST_API_URL = api.url;
  const health = async () => (await (await fetch(`${api.url}/api/health`)).json()) as { memory: number; streams: number };

  try {
    const samples: number[] = [];
    let sent = 0;
    for (let round = 1; round <= ROUNDS; round++) {
      // Ten fresh stations each round, one observer each: an observer may only
      // file a handful of reports per station.
      const sites: { f: Awaited<ReturnType<typeof fixture>>; o: Awaited<ReturnType<typeof observers>>[number] }[] = [];
      for (let i = 0; i < 10; i++) {
        const f = await fixture(1_000_000);
        sites.push({ f, o: (await observers(f, 1))[0] });
      }
      // Some viewers stay connected while reports arrive.
      const aborts = Array.from({ length: STREAMS }, () => new AbortController());
      const bodies = await Promise.all(
        aborts.map(async (a) => (await fetch(`${api.url}/api/tallies/stream`, { signal: a.signal })).body!.getReader()),
      );
      const drain = bodies.map(async (r) => {
        for (;;) if ((await r.read()).done) return;
      });
      for (let i = 0; i < SUBMISSIONS; i += sites.length) {
        await Promise.all(
          sites.map(async ({ f, o }) => {
            const uploaded = await o.upload(photo(96));
            const res = await o.post('/api/submissions', {
              clientKey: randomUUID(),
              pollingStationId: f.stationId,
              contestId: f.contestId,
              photoId: uploaded.data.id,
              entries: f.candidates.map((candidateId) => ({ candidateId, votes: 5 })),
            });
            if (res.status !== 201) throw new Error(`submit ${res.status}`);
            sent++;
          }),
        );
        await fetch(`${api.url}/api/results?contestId=${sites[0].f.contestId}`);
      }
      aborts.forEach((a) => a.abort());
      await Promise.allSettled(drain);
      await new Promise((r) => setTimeout(r, 1500));
      const h = await health();
      samples.push(h.memory);
      console.log(`round ${round}: ${sent} submissions, ${round * STREAMS} streams opened, ${h.streams} still open, heap ${(h.memory / 1e6).toFixed(1)} MB`);
      if (h.streams !== 0) throw new Error('streams were not released');
    }
    const half = Math.floor(samples.length / 2);
    const growth = Math.min(...samples.slice(half)) - Math.min(...samples.slice(0, half));
    console.log(`heap floor change, second half against first: ${(growth / 1e6).toFixed(1)} MB`);
    if (growth > 25e6) throw new Error('heap keeps growing');
    console.log('SOAK PASSED');
  } finally {
    api.process.kill();
    await db.stop();
  }
}

it('memory and streams stay bounded under load', async () => {
  await main();
  expect(true).toBe(true);
});
