import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// One env file for the whole repo. Variables already set in the process win.
if (process.env.VOTEWATCH_SKIP_DOTENV !== '1') {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
}

const optional = z.preprocess((v) => (v === '' ? undefined : v), z.string().optional());
const count = (fallback: number) => z.coerce.number().int().min(0).default(fallback);

const EnvSchema = z
  .object({
    NODE_ENV: z.string().default('development'),
    PORT: count(4000),
    DATABASE_URL: z.string().min(1, 'is required'),
    JWT_SECRET: z
      .string({ required_error: 'is required' })
      .min(32, 'must be at least 32 characters')
      .refine((v) => !/replace-with|changeme|votewatch-jwt-secret/i.test(v), 'is a placeholder; generate a random one'),
    WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
    COOKIE_SECURE: optional,
    TRUST_PROXY: count(0),
    RATE_LIMIT_PER_MINUTE: count(3000),
    AUTH_RATE_LIMIT_PER_MINUTE: count(20),
    UPLOAD_RATE_LIMIT_PER_MINUTE: count(30),
    UPLOADS_PER_DAY: count(200),
    SIGNUPS_PER_HOUR: count(20),
    LOGINS_PER_ADDRESS_PER_MINUTE: count(60),
    STORAGE_DRIVER: z.enum(['r2', 'local']).default('r2'),
    LOCAL_STORAGE_DIR: z.string().default('.local-storage'),
    R2_ENDPOINT: optional,
    R2_ACCESS_KEY_ID: optional,
    R2_SECRET_ACCESS_KEY: optional,
    R2_BUCKET_NAME: optional,
    R2_PUBLIC_URL: optional,
  })
  .superRefine((env, ctx) => {
    const fail = (key: string, message: string) => ctx.addIssue({ code: 'custom', path: [key], message });
    if (env.STORAGE_DRIVER === 'r2') {
      for (const key of ['R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME', 'R2_PUBLIC_URL'] as const) {
        if (!env[key]) fail(key, 'is required when STORAGE_DRIVER is r2');
      }
    }
    if (env.NODE_ENV === 'production') {
      if (env.STORAGE_DRIVER === 'local') fail('STORAGE_DRIVER', 'must be r2 in production');
      if (!env.WEB_ORIGIN.startsWith('https://')) fail('WEB_ORIGIN', 'must be https in production');
      if (env.COOKIE_SECURE === 'false') fail('COOKIE_SECURE', 'cannot be false in production');
      if (env.TRUST_PROXY < 1) fail('TRUST_PROXY', 'must be 1 in production, behind apps/web/server.js');
    }
  });

export type Config = z.infer<typeof EnvSchema> & { cookieSecure: boolean };

export function parseConfig(source: NodeJS.ProcessEnv): Config {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    // Names and reasons only. Values are never printed.
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  const env = parsed.data;
  const cookieSecure = env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production';
  return { ...env, cookieSecure };
}

export const config = parseConfig(process.env);
