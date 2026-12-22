import { describe, expect, it } from 'vitest';
import { fixture, observers, openConflict, resolve, results, statuses, submit } from '../helpers';

async function disputed() {
  const f = await fixture();
  const [a, b, c, d] = await observers(f, 4);
  const first = (await submit(f, a, [100, 50])).data;
  const second = (await submit(f, b, [90, 50])).data;
  const third = (await submit(f, c, [100, 50])).data;
  return { f, first, second, third, late: d };
}

describe('conflict resolution', () => {
  it('decides every report at once, closes the conflict and records it', async () => {
    const { f, first, second, third } = await disputed();
    const conflict = await openConflict(f);
    const res = await resolve(f, first.id, 'Matches the signed sheet');
    expect(res.status).toBe(200);
    expect(await statuses(f)).toEqual({ [first.id]: 'VALID', [second.id]: 'INVALID', [third.id]: 'VALID' });
    expect(await openConflict(f)).toBeUndefined();
    const r = await results(f);
    expect(r.total).toBe(150);
    expect(r.station).toMatchObject({ confidence: 'VERIFIED', observers: 2 });
    const log = (await f.admin.get('/api/admin/audit?pageSize=1')).data.items[0];
    expect(log).toMatchObject({ action: 'CONFLICT_RESOLVED', targetId: conflict.id });
    const again = await f.admin.post(`/api/admin/conflicts/${conflict.id}/resolve`, {
      acceptedSubmissionId: second.id,
      comment: 'Second thoughts',
      seenSubmissionIds: [second.id],
    });
    expect(again.status).toBe(409);
  });

  it('refuses a decision about reports the administrator has not seen', async () => {
    const { f, first, late } = await disputed();
    const shown = await openConflict(f);
    await submit(f, late, [1, 1]);
    const res = await f.admin.post(`/api/admin/conflicts/${shown.id}/resolve`, {
      acceptedSubmissionId: first.id,
      comment: 'Checked',
      seenSubmissionIds: shown.submissions.map((r: any) => r.id),
    });
    expect(res.status).toBe(409);
  });

  it('can resolve a conflict that started after one report was already accepted', async () => {
    const f = await fixture();
    const [a, b, c] = await observers(f, 3);
    const first = (await submit(f, a, [10])).data;
    const second = (await submit(f, b, [10])).data;
    await f.admin.patch(`/api/admin/submissions/${first.id}/review`, { status: 'VALID', comment: 'Checked' });
    const third = (await submit(f, c, [11])).data;
    expect((await openConflict(f)).submissions.map((r: any) => r.id).sort()).toEqual([first.id, second.id, third.id].sort());
    expect((await resolve(f, first.id)).status).toBe(200);
    expect(await statuses(f)).toMatchObject({ [second.id]: 'VALID', [third.id]: 'INVALID' });
  });

  it('does not bring back an original when an already replaced correction is rejected', async () => {
    const f = await fixture();
    const [a] = await observers(f, 1);
    const first = (await submit(f, a, [1])).data;
    const second = (await submit(f, a, [2], { correctsId: first.id })).data;
    const third = (await submit(f, a, [3], { correctsId: second.id })).data;
    await f.admin.patch(`/api/admin/submissions/${second.id}/review`, { status: 'INVALID', comment: 'Old screen' });
    expect(await statuses(f)).toEqual({ [first.id]: 'SUPERSEDED', [second.id]: 'INVALID', [third.id]: 'VALID' });
    expect((await results(f)).total).toBe(3);
  });

  it('does not let a replaced report be re-accepted while its correction counts', async () => {
    const f = await fixture();
    const [a] = await observers(f, 1);
    const first = (await submit(f, a, [1])).data;
    await submit(f, a, [2], { correctsId: first.id });
    const review = (status: string) => f.admin.patch(`/api/admin/submissions/${first.id}/review`, { status, comment: 'Takedown' });
    expect((await review('INVALID')).status).toBe(200);
    expect((await review('VALID')).status).toBe(409);
    expect((await results(f)).total).toBe(2);
  });

  it('can reject every report', async () => {
    const { f } = await disputed();
    await resolve(f, null, 'Photos unreadable');
    expect(new Set(Object.values(await statuses(f)))).toEqual(new Set(['INVALID']));
    expect((await results(f)).total).toBe(0);
  });

  it('keeps the decision when a new differing report arrives', async () => {
    const { f, first, second, late } = await disputed();
    await resolve(f, first.id);
    const newer = (await submit(f, late, [1, 1])).data;
    expect(newer.status).toBe('CONFLICT');
    expect(await statuses(f)).toMatchObject({ [first.id]: 'VALID', [second.id]: 'INVALID' });
    expect((await results(f)).total).toBe(150);
    expect(await openConflict(f)).toBeDefined();
  });

  it('does not let a rejected report be revived by automation', async () => {
    const f = await fixture();
    const [a, b] = await observers(f, 2);
    const bad = (await submit(f, a, [999])).data;
    await f.admin.patch(`/api/admin/submissions/${bad.id}/review`, { status: 'INVALID', comment: 'Wrong station sheet' });
    const good = (await submit(f, b, [100])).data;
    expect(good.status).toBe('VALID');
    expect(await statuses(f)).toMatchObject({ [bad.id]: 'INVALID' });
    expect((await results(f)).total).toBe(100);
  });

  it('refuses to approve two different sets of figures', async () => {
    const { f, first, second } = await disputed();
    await f.admin.patch(`/api/admin/submissions/${first.id}/review`, { status: 'VALID', comment: 'Checked' });
    const res = await f.admin.patch(`/api/admin/submissions/${second.id}/review`, { status: 'VALID', comment: 'Also fine' });
    expect(res.status).toBe(409);
  });

  it('requires a comment', async () => {
    const { f, first } = await disputed();
    expect((await f.admin.patch(`/api/admin/submissions/${first.id}/review`, { status: 'INVALID', comment: ' ' })).status).toBe(400);
  });
});

describe('administration', () => {
  it('manages contests, candidates and stations, rejecting duplicates', async () => {
    const f = await fixture();
    const name = `Dup ${f.contestId}`;
    expect((await f.admin.post('/api/admin/contests', { name })).status).toBe(201);
    expect((await f.admin.post('/api/admin/contests', { name })).status).toBe(409);
    expect((await f.admin.post('/api/admin/candidates', { contestId: f.contestId, name: 'Akinyi' })).status).toBe(409);
    await f.admin.patch(`/api/admin/candidates/${f.candidates[0]}`, { active: false });
    const [a] = await observers(f, 1);
    expect((await submit(f, a, [5])).status).toBe(400);
  });

  it('paginates lists', async () => {
    const f = await fixture();
    for (const o of await observers(f, 3)) await submit(f, o, [5]);
    const res = (await f.admin.get(`/api/admin/submissions?stationId=${f.stationId}&page=2&pageSize=2`)).data;
    expect(res).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(res.items).toHaveLength(1);
    expect((await f.admin.get('/api/admin/submissions?pageSize=1000')).status).toBe(400);
  });
});
