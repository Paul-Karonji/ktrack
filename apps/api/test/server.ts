/** Starts a throwaway PostgreSQL and the built API. Never touches a real database. */
import { ChildProcess, execSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export const apiDir = path.resolve(__dirname, '..');

/**
 * Photo folders for every test server go under one directory per run, which
 * stopping the database removes. Test workers inherit it from the environment.
 */
function runDir(): string {
  process.env.VOTEWATCH_TEST_DIR ??= mkdtempSync(path.join(os.tmpdir(), 'vw-run-'));
  return process.env.VOTEWATCH_TEST_DIR;
}

function removeRunDir(): void {
  if (process.env.VOTEWATCH_TEST_DIR) rmSync(process.env.VOTEWATCH_TEST_DIR, { recursive: true, force: true });
  delete process.env.VOTEWATCH_TEST_DIR;
}

export function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = net.createServer().listen(0, () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

/**
 * embedded-postgres installs a shutdown hook that calls process.exit(0), which
 * would report a failed test run as a success. Never let an exit lower the code.
 */
function keepFailureExitCode(): void {
  const exit = process.exit.bind(process);
  process.exit = ((code?: number) => exit(process.exitCode || code)) as typeof process.exit;
}

export async function startDatabase(): Promise<{ url: string; stop: () => Promise<void> }> {
  const external = process.env.TEST_DATABASE_URL;
  if (external) {
    const host = new URL(external).hostname;
    if (!['localhost', '127.0.0.1', 'postgres'].includes(host)) {
      throw new Error(`TEST_DATABASE_URL must be a local throwaway database, not ${host}`);
    }
    runDir();
    return { url: external, stop: async () => removeRunDir() };
  }
  runDir();
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  keepFailureExitCode();
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vw-pg-'));
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: 'vw',
    password: 'vw',
    port,
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('votewatch_test');
  return {
    url: `postgresql://vw:vw@127.0.0.1:${port}/votewatch_test?connection_limit=20`,
    stop: async () => {
      await pg.stop();
      rmSync(dir, { recursive: true, force: true });
      removeRunDir();
    },
  };
}

export function testEnv(databaseUrl: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    VOTEWATCH_SKIP_DOTENV: '1',
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    JWT_SECRET: randomBytes(32).toString('hex'),
    STORAGE_DRIVER: 'local',
    LOCAL_STORAGE_DIR: mkdtempSync(path.join(runDir(), 'photos-')),
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: 'test-admin-password-1',
    WEB_ORIGIN: 'http://localhost:3000',
    COOKIE_SECURE: 'false',
    TRUST_PROXY: '0',
    RATE_LIMIT_PER_MINUTE: '1000000',
    AUTH_RATE_LIMIT_PER_MINUTE: '1000000',
    UPLOAD_RATE_LIMIT_PER_MINUTE: '1000000',
    UPLOADS_PER_DAY: '1000000',
    SIGNUPS_PER_HOUR: '1000000',
    LOGINS_PER_ADDRESS_PER_MINUTE: '1000000',
  };
}

/** prisma.config.ts would load the real .env, but existing variables win. */
export function migrateAndSeed(env: NodeJS.ProcessEnv): void {
  execSync('pnpm exec prisma migrate deploy', { cwd: apiDir, env, stdio: 'pipe' });
  execSync('pnpm exec tsx prisma/seed.ts', { cwd: apiDir, env, stdio: 'pipe' });
}

export async function startApi(env: NodeJS.ProcessEnv): Promise<{ url: string; process: ChildProcess; output: () => string }> {
  const port = await freePort();
  const child = spawn(process.execPath, ['dist/main.js'], { cwd: apiDir, env: { ...env, PORT: String(port) } });
  let output = '';
  child.stdout?.on('data', (d) => (output += d));
  child.stderr?.on('data', (d) => (output += d));
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) break;
    try {
      if ((await fetch(`${url}/api/health`)).ok) return { url, process: child, output: () => output };
    } catch {
      /* not listening yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  child.kill();
  throw new Error(`API did not start:\n${output.slice(-3000)}`);
}
