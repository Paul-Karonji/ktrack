import { describe, expect, it } from 'vitest';
import { body, fixture, observer, observers, openConflict, results, statuses, submit } from '../helpers';

describe('counting', () => {
  it('counts a single report once, as unconfirmed', async () => {
    const f = await fixture();
    await submit(f, await observer(f), [100, 40]);
    const r = await results(f);
    expect(r.total).toBe(140);
    expect(r.station.confidence).toBe('UNCONFIRMED');
  });

  it('counts two or three agreeing observers once, as confirmed', async () => {
    const f = await fixture();
    const [a, b, c] = await observers(f, 3);
    for (const who of [a, b]) await submit(f, who, [100, 40]);
    expect((await results(f)).total).toBe(140);
    await submit(f, c, [100, 40]);
    const r = await results(f);
    expect(r.total).toBe(140);
    expect(r.station).toMatchObject({ confidence: 'CONFIRMED', observers: 3 });
  });

  it('does not count a station where observers disagree, even with a two to one split', async () => {
    const f = await fixture();
    const [a, b, c] = await observers(f, 3);
    await submit(f, a, [100]);
    expect((await submit(f, b, [90])).data.status).toBe('CONFLICT');
    expect((await submit(f, c, [100])).data.status).toBe('CONFLICT');
    const r = await results(f);
    expect(r.total).toBe(0);
    expect(r.stations.disputed).toBe(1);
    expect((await openConflict(f)).submissions).toHaveLength(3);
  });

  it('treats different candidate lists as a conflict', async () => {
    const f = await fixture();
    const [a, b] = await observers(f, 2);
    await submit(f, a, [10, 5]);
    expect((await submit(f, b, [10])).data.status).toBe('CONFLICT');
    expect((await results(f)).total).toBe(0);
  });

  it('marks over-limit reports invalid and does not let them disturb later ones', async () => {
    const f = await fixture(1000);
    const [a, b] = await observers(f, 2);
    const bad = await submit(f, a, [5000]);
    expect(bad.data.status).toBe('INVALID');
    expect(bad.data.statusReason).toContain('registered voters');
    expect((await submit(f, b, [100])).data.status).toBe('VALID');
    expect((await results(f)).total).toBe(100);
  });

  it('marks a second report by the same observer as suspicious and ignores it', async () => {
    const f = await fixture();
    const a = await observer(f);
    await submit(f, a, [100]);
    expect((await submit(f, a, [999])).data.status).toBe('SUSPICIOUS');
    expect((await results(f)).total).toBe(100);
  });

  it('lets a correction replace the original, keeping it, and restores agreement', async () => {
    const f = await fixture();
    const [a, b] = await observers(f, 2);
    const first = (await submit(f, a, [100])).data;
    const wrong = (await submit(f, b, [10])).data;
    expect((await results(f)).total).toBe(0);

    const fixed = await submit(f, b, [100], { correctsId: wrong.id });
    expect(fixed.data).toMatchObject({ status: 'VALID', correctsId: wrong.id });
    expect(await statuses(f)).toMatchObject({ [first.id]: 'VALID', [wrong.id]: 'SUPERSEDED' });
    const r = await results(f);
    expect(r.total).toBe(100);
    expect(r.station.confidence).toBe('CONFIRMED');
    expect(await openConflict(f)).toBeUndefined();
  });

  it('only lets an observer correct their own report', async () => {
    const f = await fixture();
    const [a, b] = await observers(f, 2);
    const theirs = (await submit(f, a, [100])).data;
    expect((await submit(f, b, [1], { correctsId: theirs.id })).status).toBe(400);
  });

  it.each([
    ['negative', [-1]],
    ['fractional', [1.5]],
  ])('rejects %s vote counts', async (_, votes) => {
    const f = await fixture();
    expect((await submit(f, await observer(f), votes)).status).toBe(400);
  });

  it('rejects a candidate listed twice and candidates from another contest', async () => {
    const f = await fixture();
    const a = await observer(f);
    const twice = await body(f, a, [1]);
    twice.entries.push({ ...twice.entries[0] });
    expect((await a.post('/api/submissions', twice)).status).toBe(400);
    const other = await fixture();
    expect((await submit(f, a, [1], { entries: [{ candidateId: other.candidates[0], votes: 1 }] })).status).toBe(400);
    expect((await submit(f, a, [1], { entries: [{ candidateName: 'Free Text', votes: 1 }] })).status).toBe(400);
  });
});

describe('retries and concurrency', () => {
  it('stores a retried request once', async () => {
    const f = await fixture();
    const a = await observer(f);
    const payload = await body(f, a, [50]);
    const sent = await Promise.all([1, 2, 3, 4].map(() => a.post('/api/submissions', payload)));
    const again = await a.post('/api/submissions', payload);
    expect(new Set([...sent, again].map((r) => r.data.id)).size).toBe(1);
    expect(Object.keys(await statuses(f))).toHaveLength(1);
    expect((await results(f)).total).toBe(50);
  });

  it('never counts simultaneous disagreeing reports', async () => {
    for (let round = 0; round < 12; round++) {
      const f = await fixture();
      const who = await observers(f, 4);
      const payloads = await Promise.all(who.map((o, i) => body(f, o, [10 + i])));
      const sent = await Promise.all(who.map((o, i) => o.post('/api/submissions', payloads[i])));
      expect(sent.map((r) => r.status)).toEqual([201, 201, 201, 201]);
      expect((await results(f)).total).toBe(0);
      expect(Object.values(await statuses(f))).toEqual(['CONFLICT', 'CONFLICT', 'CONFLICT', 'CONFLICT']);
      expect((await openConflict(f)).submissions).toHaveLength(4);
    }
  }, 240_000);

  it('counts simultaneous agreeing reports once', async () => {
    const f = await fixture();
    const who = await observers(f, 5);
    const payloads = await Promise.all(who.map((o) => body(f, o, [77])));
    await Promise.all(who.map((o, i) => o.post('/api/submissions', payloads[i])));
    expect((await results(f)).total).toBe(77);
  });
});
