/**
 * Idempotent: creates what is missing and never changes existing rows,
 * so a reseed cannot reset an administrator's password.
 */
import path from 'node:path';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

if (process.env.VOTEWATCH_SKIP_DOTENV !== '1') {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
}

const prisma = new PrismaClient();

const contests = {
  Presidential: ['Sarah Jenkins', 'Michael Torres', 'David Ochieng', 'Amina Hassan'],
  Gubernatorial: ['Grace Wanjiru', 'Peter Kiprotich', 'Fatuma Ali'],
};

const stations = [
  { name: 'Central Primary Station', county: 'Nairobi', ward: 'Starehe', registeredVoters: 2500 },
  { name: 'East High School Station', county: 'Nairobi', ward: 'Kamukunji', registeredVoters: 1800 },
  { name: 'West Community Center', county: 'Nairobi', ward: 'Westlands', registeredVoters: 2200 },
];

async function main() {
  const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  let admin = await prisma.user.findUnique({ where: { username } });
  if (!admin) {
    const password = process.env.ADMIN_PASSWORD ?? '';
    if (password.length < 12) throw new Error('Set ADMIN_PASSWORD (12 characters or more) before the first seed');
    admin = await prisma.user.create({
      data: { username, passwordHash: await bcrypt.hash(password, 12), role: 'ADMIN', status: 'APPROVED' },
    });
    console.log(`Created administrator "${username}"`);
  } else if (admin.role !== 'ADMIN') {
    throw new Error(`"${username}" exists and is not an administrator. Choose another ADMIN_USERNAME`);
  }

  for (const [name, candidates] of Object.entries(contests)) {
    const contest = await prisma.contest.upsert({ where: { name }, update: {}, create: { name } });
    await prisma.candidate.createMany({ data: candidates.map((c) => ({ contestId: contest.id, name: c })), skipDuplicates: true });
  }
  await prisma.pollingStation.createMany({ data: stations.map((s) => ({ ...s, createdById: admin.id })), skipDuplicates: true });
  console.log('Seed complete');
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
