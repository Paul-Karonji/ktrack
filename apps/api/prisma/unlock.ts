/** Clears an account lock from the server: pnpm --filter @votewatch/api run db:unlock <username> */
import path from 'node:path';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

if (process.env.VOTEWATCH_SKIP_DOTENV !== '1') {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
}

const prisma = new PrismaClient();
const username = process.argv[2]?.toLowerCase();

async function main() {
  if (!username) throw new Error('Give the username to unlock');
  const { count } = await prisma.user.updateMany({ where: { username }, data: { failedLogins: 0, lockedUntil: null } });
  console.log(count ? `Unlocked "${username}". Restart the API to clear per-address locks` : 'No such user');
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
