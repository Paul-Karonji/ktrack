/** Throwaway PostgreSQL, the built API and a production build of the web app. */
import { execSync, spawn } from 'node:child_process';
import path from 'node:path';
import { apiDir, migrateAndSeed, startDatabase, testEnv } from '../apps/api/test/server';

const API_PORT = 4600;
const WEB_PORT = 3600;
const webDir = path.resolve(__dirname, '../apps/web');

async function waitFor(url: string) {
  for (let i = 0; i < 300; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Nothing answered at ${url}`);
}

export default async function stack() {
  const db = await startDatabase();
  const env = {
    ...testEnv(db.url),
    PORT: String(API_PORT),
    TRUST_PROXY: '1',
    WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
  };
  migrateAndSeed(env);
  const api = spawn(process.execPath, ['dist/main.js'], { cwd: apiDir, env, stdio: 'ignore' });

  // The proxy target is fixed at build time, so build for this stack's port.
  const webEnv = { ...process.env, NODE_ENV: 'production' as const, API_URL: `http://127.0.0.1:${API_PORT}` };
  if (!process.env.E2E_SKIP_BUILD) execSync('pnpm exec next build', { cwd: webDir, env: webEnv, stdio: 'pipe' });
  const next = path.join(webDir, 'node_modules/next/dist/bin/next');
  const web = spawn(process.execPath, [next, 'start', '-p', String(WEB_PORT)], { cwd: webDir, env: webEnv, stdio: 'ignore' });

  await waitFor(`http://127.0.0.1:${API_PORT}/api/health`);
  await waitFor(`http://localhost:${WEB_PORT}/api/health`);
  process.env.E2E_DB_URL = db.url;

  return async () => {
    web.kill();
    api.kill();
    await db.stop();
  };
}
