/**
 * Replaces the open polling stations with an official list. Checks only, unless
 * given --apply. See deploy/README.md for the file formats.
 *
 *   node dist/import-stations.js <stations.csv> <totals.csv> --source "IEBC 2027" [--apply]
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import dotenv from 'dotenv';
import { Audit } from './common/audit';
import { Db } from './common/prisma';
import { ListedStation, checkList } from './station-list';

const BATCH = 5000;
const SHOWN = 20;

/** Thrown to undo a trial run. */
class DryRun extends Error {}

async function replaceStations(db: Db, stations: ListedStation[], source: string, sha256: string, apply: boolean) {
  const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  const admin = await db.user.findUnique({ where: { username } });
  if (admin?.role !== 'ADMIN') throw new Error(`There is no administrator called "${username}". Set ADMIN_USERNAME`);

  let counts = { listed: stations.length, added: 0, closed: 0 };
  const work = db.$transaction(
    async (tx) => {
      // No report may be filed against a station while it is being changed.
      await tx.$executeRaw`LOCK TABLE "Submission" IN SHARE MODE`;
      const before = await tx.pollingStation.count();

      // A report was judged against its station's details, so those must stand.
      const listed = new Map(stations.map((s) => [s.code, s]));
      const reported = await tx.pollingStation.findMany({ where: { submissions: { some: {} } } });
      const changed = reported.filter((old) => {
        const now = old.code ? listed.get(old.code) : undefined;
        return !now || (['name', 'ward', 'constituency', 'county', 'registeredVoters'] as const).some((k) => now[k] !== old[k]);
      });
      if (changed.length) {
        const names = changed.slice(0, SHOWN).map((s) => `  ${s.code ?? 'no code'} ${s.name}`);
        throw new Error(
          `${changed.length} stations that already have reports would be closed or changed. Use a new database for a new election:\n${names.join('\n')}`,
        );
      }

      const wasOpen = await tx.pollingStation.findMany({ where: { active: true }, select: { code: true } });
      counts.closed = wasOpen.filter((s) => !s.code || !listed.has(s.code)).length;
      await tx.pollingStation.updateMany({ data: { active: false } });
      for (let i = 0; i < stations.length; i += BATCH) {
        const rows = JSON.stringify(stations.slice(i, i + BATCH));
        await tx.$executeRaw`
          INSERT INTO "PollingStation" ("id", "code", "name", "ward", "constituency", "county", "registeredVoters", "source", "active", "createdById")
          SELECT gen_random_uuid()::text, r."code", r."name", r."ward", r."constituency", r."county", r."registeredVoters", ${source}, true, ${admin.id}
          FROM jsonb_to_recordset(${rows}::jsonb)
            AS r("code" text, "name" text, "ward" text, "constituency" text, "county" text, "registeredVoters" int)
          ON CONFLICT ("code") DO UPDATE SET
            "name" = EXCLUDED."name", "ward" = EXCLUDED."ward", "constituency" = EXCLUDED."constituency", "county" = EXCLUDED."county",
            "registeredVoters" = EXCLUDED."registeredVoters", "source" = EXCLUDED."source", "active" = true`;
      }
      counts = { ...counts, added: (await tx.pollingStation.count()) - before };
      if (!apply) throw new DryRun();
      await new Audit(db).append(tx, {
        actorId: admin.id,
        action: 'STATIONS_IMPORTED',
        targetType: 'PollingStation',
        targetId: source,
        details: { ...counts, sha256 },
      });
    },
    { maxWait: 15_000, timeout: 600_000 },
  );
  await work.catch((error: unknown) => {
    if (!(error instanceof DryRun)) throw error;
  });
  return counts;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { source: { type: 'string' }, apply: { type: 'boolean', default: false } },
  });
  const [listFile, totalsFile] = positionals;
  const source = values.source?.trim();
  if (!listFile || !totalsFile || !source) {
    throw new Error('Usage: import-stations <stations.csv> <totals.csv> --source "IEBC 2027" [--apply]');
  }
  // pnpm runs scripts from the package folder; paths are the caller's.
  const read = (file: string) => readFileSync(path.resolve(process.env.INIT_CWD ?? process.cwd(), file));
  const list = read(listFile);
  const { stations, problems } = checkList(list.toString('utf8'), read(totalsFile).toString('utf8'));
  if (problems.length) {
    const more = problems.length > SHOWN ? `\n  and ${problems.length - SHOWN} more` : '';
    throw new Error(`Nothing was imported. ${problems.length} problems:\n  ${problems.slice(0, SHOWN).join('\n  ')}${more}`);
  }

  if (process.env.VOTEWATCH_SKIP_DOTENV !== '1') {
    dotenv.config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
  }
  const db = new Db();
  try {
    const sha256 = createHash('sha256').update(list).digest('hex');
    const { listed, added, closed } = await replaceStations(db, stations, source, sha256, values.apply);
    console.log(`"${source}": ${listed} stations match the official totals. ${added} new, ${listed - added} updated, ${closed} closed.`);
    console.log(values.apply ? 'Imported.' : 'Checked only, nothing changed. Add --apply to import.');
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
