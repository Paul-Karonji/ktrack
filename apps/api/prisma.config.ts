import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig } from 'prisma/config';

// One env file for the whole repo. Variables already set win.
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

export default defineConfig({
  schema: path.join('prisma', 'schema.prisma'),
  migrations: { path: path.join('prisma', 'migrations'), seed: 'tsx prisma/seed.ts' },
});
