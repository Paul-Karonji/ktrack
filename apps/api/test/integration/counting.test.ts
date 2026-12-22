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

  it('refuses a partial ballot', async () => {
    const f = await fixture();
    const a = await observer(f);
    const partial = await body(f, a, [10]);
    partial.entries = partial.entries.slice(0, 1);
    expect((await a.post('/api/submissions', partial)).status).toBe(400);
  });

  it('treats candidate lists that differ after a ballot change as a conflict', async () => {
    const f = await fixture();
    const [a, b] = await observers(f, 2);
    await submit(f, a, [10, 5]);
    const added = await f.admin.post('/api/admin/candidates', { contestId: f.contestId, name: 'Late Entry' });
    const later = await body(f, b, [10, 5]);
    later.entries.push({ candidateId: added.data.id, votes: 0 });
    expect((await b.post('/api/submissions', later)).data.status).toBe('CONFLICT');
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

describe('corrections', () => {
  const correct = async (f: any, who: any, votes: number[], previous: any) => {
    const next = await body(f, who, votes, { correctsId: previous.id });
    next.photoId = previous.photo.id;
    return who.post('/api/submissions', next);
  };

  it('can be corrected again while keeping the same photo', async () => {
    const f = await fixture();
    const a = await observer(f);
    const first = (await submit(f, a, [1])).data;
    const second = await correct(f, a, [2], first);
    const third = await correct(f, a, [3], second.data);
    expect(third.status).toBe(201);
    expect(third.data.status).toBe('VALID');
    expect((await results(f)).total).toBe(3);
  });

  it('recovers from a correction that was over the limit', async () => {
    const f = await fixture(1000);
    const a = await observer(f);
    const first = (await submit(f, a, [10])).data;
    const typo = (await submit(f, a, [5000], { correctsId: first.id })).data;
    expect(typo.status).toBe('INVALID');
    const fixed = (await submit(f, a, [50], { correctsId: typo.id })).data;
    expect(fixed.status).toBe('VALID');
    expect(await statuses(f)).toMatchObject({ [first.id]: 'SUPERSEDED' });
    expect((await results(f)).total).toBe(50);
  });

  it('gives back the original when the correction is rejected', async () => {
    const f = await fixture();
    const a = await observer(f);
    const first = (await submit(f, a, [10])).data;
    const wrong = (await submit(f, a, [99], { correctsId: first.id })).data;
    await f.admin.patch(`/api/admin/submissions/${wrong.id}/review`, { status: 'INVALID', comment: 'Not what the sheet says' });
    expect(await statuses(f)).toEqual({ [first.id]: 'VALID', [wrong.id]: 'INVALID' });
    expect((await results(f)).total).toBe(10);
  });

  it('never brings back an over-limit or duplicate report when its correction is rejected', async () => {
    const f = await fixture(1000);
    const a = await observer(f);
    const tooMany = (await submit(f, a, [5000])).data;
    expect(tooMany.status).toBe('INVALID');
    const plausible = (await submit(f, a, [900], { correctsId: tooMany.id })).data;
    await f.admin.patch(`/api/admin/submissions/${plausible.id}/review`, { status: 'INVALID', comment: 'Invented' });
    expect(await statuses(f)).toEqual({ [tooMany.id]: 'INVALID', [plausible.id]: 'INVALID' });
    expect((await results(f)).total).toBe(0);
  });

  it('restores the last good figures when a chain of corrections is rejected', async () => {
    const f = await fixture(1000);
    const a = await observer(f);
    const good = (await submit(f, a, [10])).data;
    const typo = (await submit(f, a, [5000], { correctsId: good.id })).data;
    const later = (await submit(f, a, [77], { correctsId: typo.id })).data;
    await f.admin.patch(`/api/admin/submissions/${later.id}/review`, { status: 'INVALID', comment: 'Wrong sheet' });
    expect(await statuses(f)).toEqual({ [good.id]: 'VALID', [typo.id]: 'INVALID', [later.id]: 'INVALID' });
    expect((await results(f)).total).toBe(10);
  });

  it('cannot be used to get past a rejection', async () => {
    const f = await fixture();
    const a = await observer(f);
    const first = (await submit(f, a, [900])).data;
    await f.admin.patch(`/api/admin/submissions/${first.id}/review`, { status: 'INVALID', comment: 'Invented figures' });
    for (const extra of [{}, { correctsId: first.id }]) {
      expect((await submit(f, a, [900], extra)).data.status).toBe('SUSPICIOUS');
    }
    expect((await results(f)).total).toBe(0);
  });
});

describe('suspension', () => {
  it('removes a suspended observer’s unreviewed reports from the count, and restores them', async () => {
    const f = await fixture();
    const [a, b] = await observers(f, 2);
    await submit(f, a, [100]);
    await submit(f, b, [999]);
    expect((await results(f)).total).toBe(0);
    await f.admin.patch(`/api/admin/observers/${b.id}/status`, { status: 'SUSPENDED' });
    expect((await results(f)).total).toBe(100);
    expect(await openConflict(f)).toBeUndefined();
    await f.admin.patch(`/api/admin/observers/${b.id}/status`, { status: 'APPROVED' });
    expect((await results(f)).total).toBe(0);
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
