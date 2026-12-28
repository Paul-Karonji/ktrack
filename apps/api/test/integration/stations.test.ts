import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkList, parseCsv } from '../../src/station-list';
import { Client, admin, body, observer } from '../helpers';
import { formPhoto } from '../form-photo';
import { apiDir, migrateAndSeed, startApi, testEnv } from '../server';

const HEAD = 'code,name,ward,constituency,county,registered_voters';
const BOMU1 = '001001000100101,Bomu Primary School,Port Reitz,Changamwe,Mombasa,673';
const BOMU2 = '001001000100102,Bomu Primary School,Port Reitz,Changamwe,Mombasa,672';
const KITUI = '015071035200101,"St. Mary\'s, Migwani",Migwani,Mwingi West,Kitui,400';
const LIST = [HEAD, BOMU1, BOMU2, KITUI].join('\n');
const TOTALS = 'area,stations,voters\nall,3,"1,745"\n001,2,1345\n015,,400\n0150710352,1,400';

describe('station list checks', () => {
  it('reads quoted values, a byte order mark and Windows line endings', () => {
    expect(parseCsv('\uFEFFa,"b, ""c"""\r\n\r\n1,2')).toEqual([['a', 'b, "c"'], ['1', '2']]);
  });

  it('accepts a list that matches the official totals and names the streams', () => {
    const { stations, problems } = checkList(LIST, TOTALS);
    expect(problems).toEqual([]);
    expect(stations.map((s) => s.name)).toEqual(['Bomu Primary School, stream 1', 'Bomu Primary School, stream 2', "St. Mary's, Migwani"]);
  });

  it.each([
    ['a lost leading zero', LIST.replace('001001000100101', '1001000100101'), 'not a 15-digit code'],
    ['a repeated code', `${LIST}\n${BOMU1}`, 'listed twice'],
    ['a name in the voters column', LIST.replace(',673', ',SCHOOL'), 'not a number of voters'],
    ['a place that contradicts its code', LIST.replace('Mombasa,672', 'Kwale,672'), 'county 001 is "Kwale" here but "Mombasa"'],
    ['a missing station', LIST.replace(`\n${BOMU2}`, ''), '2 stations in the list, 3 in the official totals'],
    ['a wrong voter count', LIST.replace(',673', ',763'), 'Area 001: 1435 voters in the list, 1345'],
  ])('reports %s', (_, list, message) => {
    expect(checkList(list, TOTALS).problems.join('\n')).toContain(message);
  });

  it('refuses shifted cells, and totals that leave out a county', () => {
    expect(() => checkList(LIST.replace(',673', ',,673'), TOTALS)).toThrow('row 2: 7 values under 6 headings');
    expect(checkList(LIST, TOTALS.replace('\n015,,400', '')).problems).toEqual(['The totals file has no row for county 015']);
  });
});

describe('station import', () => {
  // Importing closes every other station, so this uses a schema of its own.
  const url = new URL(process.env.TEST_DB_URL!);
  url.searchParams.set('schema', 'station_import');
  const env = testEnv(url.toString());
  const dir = mkdtempSync(path.join(process.env.VOTEWATCH_TEST_DIR!, 'lists-'));
  let db: PrismaClient;
  let api: Awaited<ReturnType<typeof startApi>>;

  const run = (list: string, totals: string, ...flags: string[]) => {
    writeFileSync(path.join(dir, 'list.csv'), list);
    writeFileSync(path.join(dir, 'totals.csv'), totals);
    const args = ['dist/import-stations.js', path.join(dir, 'list.csv'), path.join(dir, 'totals.csv'), '--source', 'IEBC 2027', ...flags];
    const { status, stdout, stderr } = spawnSync(process.execPath, args, { cwd: apiDir, env, encoding: 'utf8' });
    return { status, text: stdout + stderr };
  };
  const open = () => db.pollingStation.findMany({ where: { active: true }, orderBy: { code: 'asc' } });

  beforeAll(async () => {
    db = new PrismaClient({ datasourceUrl: url.toString() });
    await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS station_import CASCADE');
    migrateAndSeed(env);
    api = await startApi(env);
  });
  afterAll(async () => {
    api?.process.kill();
    await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS station_import CASCADE');
    await db.$disconnect();
  });

  it('changes nothing for a bad list or without --apply', async () => {
    const bad = run(LIST.replace(',673', ',763'), TOTALS, '--apply');
    expect(bad).toMatchObject({ status: 1, text: expect.stringContaining('Nothing was imported') });
    const trial = run(LIST, TOTALS);
    expect(trial).toMatchObject({ status: 0, text: expect.stringContaining('3 new, 0 updated, 3 closed') });
    expect((await open()).every((s) => s.code === null)).toBe(true);
    expect(await db.auditLog.count({ where: { action: 'STATIONS_IMPORTED' } })).toBe(0);
  });

  it('imports, closes the sample stations and can be repeated and searched', async () => {
    expect(run(LIST, TOTALS, '--apply').text).toContain('3 new, 0 updated, 3 closed');
    expect(run(LIST, TOTALS, '--apply').text).toContain('0 new, 3 updated, 0 closed');
    expect((await open()).map((s) => [s.code, s.registeredVoters, s.source])).toEqual([
      ['001001000100101', 673, 'IEBC 2027'],
      ['001001000100102', 672, 'IEBC 2027'],
      ['015071035200101', 400, 'IEBC 2027'],
    ]);
    const boss = await admin(api.url);
    expect((await boss.get('/api/admin/audit/verify')).data.valid).toBe(true);
    const names = async (q: string) => (await new Client(api.url).get(`/api/stations?q=${q}`)).data.items.map((s: any) => s.name);
    expect(await names('changamwe')).toHaveLength(2);
    expect(await names('0150710352')).toEqual(["St. Mary's, Migwani"]);
    // A reseed must not reopen the samples.
    execFileSync('pnpm exec tsx prisma/seed.ts', { cwd: apiDir, env, shell: true, stdio: 'pipe' });
    expect(await open()).toHaveLength(3);
  });

  it('refuses to change a station that already has a report', async () => {
    const boss = await admin(api.url);
    const contest = (await boss.get('/api/admin/contests')).data[0];
    const station = (await open())[0];
    const f = { admin: boss, contestId: contest.id, stationId: station.id, candidates: contest.candidates.map((c: any) => c.id) };
    const reporter = await observer(f, api.url);
    expect((await reporter.post('/api/submissions', await body(f, reporter, [10]))).status).toBe(201);

    const moved = run(LIST.replace(',673', ',600'), TOTALS.replace('1,745', '1,672').replace('1345', '1272'), '--apply');
    expect(moved).toMatchObject({ status: 1, text: expect.stringContaining('1 stations that already have reports') });
    expect((await open())[0].registeredVoters).toBe(673);
    expect(run(LIST, TOTALS, '--apply').status).toBe(0);
  });

  it('does not count a form whose QR code names another station', async () => {
    const boss = await admin(api.url);
    const contest = (await boss.get('/api/admin/contests')).data[1];
    const [stream1, stream2] = await open();
    const f = { admin: boss, contestId: contest.id, stationId: stream1.id, candidates: contest.candidates.map((c: any) => c.id) };
    const total = async () => (await boss.get(`/api/results?contestId=${contest.id}`)).data.totalVotes;
    const send = async (who: Client, codes: string[], extra = {}) => {
      const photoId = (await who.upload(await formPhoto(codes))).data.id;
      return (await who.post('/api/submissions', { ...(await body(f, who, [10])), photoId, ...extra })).data;
    };
    const [a, b, c] = [await observer(f, api.url), await observer(f, api.url), await observer(f, api.url)];

    const wrong = await send(a, [`${stream2.code}37`]);
    expect(wrong).toMatchObject({ status: 'SUSPICIOUS', formCheck: 'DIFFERENT', statusReason: expect.stringContaining('Bomu Primary School, stream 2, Port Reitz') });
    expect(await total()).toBe(0);
    // The observer can put it right alone.
    expect(await send(a, [`${stream1.code}37`], { correctsId: wrong.id })).toMatchObject({ status: 'VALID', formCheck: 'MATCH' });
    expect(await total()).toBe(10);

    // Neither a poor photo nor a station missing from the list blocks a report.
    expect(await send(b, [])).toMatchObject({ status: 'VALID', formCheck: 'UNREAD' });
    expect(await send(c, ['04729099990990137'])).toMatchObject({ status: 'VALID', formCheck: 'DIFFERENT' });

    // A wrong form in a correction leaves the counted figures alone.
    const mine = (await b.get('/api/me/submissions')).data.items[0];
    expect((await send(b, [`${stream2.code}37`], { correctsId: mine.id })).status).toBe('SUSPICIOUS');
    expect((await boss.get(`/api/results?contestId=${contest.id}`)).data.stations.confirmed).toBe(1);
  });

  it('keeps names unique only for stations added by hand', async () => {
    const boss = await admin(api.url);
    expect((await boss.post('/api/admin/stations', { name: "St. Mary's, Migwani" })).status).toBe(201);
    expect((await boss.post('/api/admin/stations', { name: "St. Mary's, Migwani" })).status).toBe(409);
  });
});
