import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  Role,
  calculateUserHash,
  calculateStationHash,
  calculateCandidateHash,
} from '@votewatch/shared';

const prisma = new PrismaClient();

export async function seed() {
  console.log('--- Seeding VoteWatch Database ---');

  // 1. Seed Default Admin
  const adminCreatedAt = new Date('2026-09-22T08:00:00.000Z');
  const passwordHash = await bcrypt.hash('AdminSecure123!', 10);
  const adminHash = calculateUserHash({
    username: 'admin',
    role: Role.ADMIN,
    createdAt: adminCreatedAt,
  });

  const admin = await prisma.user.upsert({
    where: { username: 'admin' },
    update: {
      passwordHash,
      role: Role.ADMIN,
      hash: adminHash,
    },
    create: {
      username: 'admin',
      passwordHash,
      role: Role.ADMIN,
      createdAt: adminCreatedAt,
      hash: adminHash,
    },
  });
  console.log(`[Seed] Admin user seeded: ${admin.username} (${admin.id})`);

  // 2. Seed Polling Stations
  const stationsData = [
    {
      name: 'Central Primary Station',
      county: 'Nairobi',
      ward: 'Starehe',
      registeredVoters: 2500,
    },
    {
      name: 'East High School Station',
      county: 'Nairobi',
      ward: 'Kamukunji',
      registeredVoters: 1800,
    },
    {
      name: 'West Community Center',
      county: 'Nairobi',
      ward: 'Westlands',
      registeredVoters: 2200,
    },
  ];

  const stationCreatedAt = new Date('2026-09-22T08:00:00.000Z');
  for (const station of stationsData) {
    const hash = calculateStationHash({
      name: station.name,
      county: station.county,
      ward: station.ward,
      createdById: admin.id,
      createdAt: stationCreatedAt,
    });

    const record = await prisma.pollingStation.upsert({
      where: { name: station.name },
      update: {
        county: station.county,
        ward: station.ward,
        registeredVoters: station.registeredVoters,
        hash,
      },
      create: {
        name: station.name,
        county: station.county,
        ward: station.ward,
        registeredVoters: station.registeredVoters,
        createdById: admin.id,
        createdAt: stationCreatedAt,
        hash,
      },
    });
    console.log(`[Seed] Polling station seeded: ${record.name} (${record.id})`);
  }

  // 3. Seed Candidates
  const candidatesData = [
    { name: 'Sarah Jenkins', position: 'Presidential' },
    { name: 'Michael Torres', position: 'Presidential' },
    { name: 'David Ochieng', position: 'Presidential' },
    { name: 'Amina Hassan', position: 'Presidential' },
  ];

  const candidateCreatedAt = new Date('2026-09-22T08:00:00.000Z');
  for (const candidate of candidatesData) {
    const hash = calculateCandidateHash({
      name: candidate.name,
      position: candidate.position,
      createdAt: candidateCreatedAt,
    });

    const record = await prisma.candidate.upsert({
      where: {
        name_position: {
          name: candidate.name,
          position: candidate.position,
        },
      },
      update: {
        hash,
      },
      create: {
        name: candidate.name,
        position: candidate.position,
        createdAt: candidateCreatedAt,
        hash,
      },
    });
    console.log(`[Seed] Candidate seeded: ${record.name} - ${record.position} (${record.id})`);
  }

  // 4. Install PostgreSQL Immutability Trigger
  const triggerFunctionSql = `
CREATE OR REPLACE FUNCTION enforce_observation_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.votes <> OLD.votes OR
       NEW."candidateName" <> OLD."candidateName" OR
       NEW.position <> OLD.position OR
       NEW."pollingStationId" <> OLD."pollingStationId" OR
       NEW."observerId" <> OLD."observerId" OR
       NEW."photoUrl" <> OLD."photoUrl" OR
       NEW.hash <> OLD.hash OR
       NEW."createdAt" <> OLD."createdAt" OR
       NEW."submissionGroupId" <> OLD."submissionGroupId" OR
       NEW.id <> OLD.id THEN
      RAISE EXCEPTION 'Observation records are immutable. Only status flags can be updated by authorized admins.';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Observations cannot be deleted. Observations must remain in the audit record.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
  `;

  const dropTriggerSql = `DROP TRIGGER IF EXISTS trg_protect_observation ON "Observation";`;
  const createTriggerSql = `
CREATE TRIGGER trg_protect_observation
BEFORE UPDATE OR DELETE ON "Observation"
FOR EACH ROW EXECUTE FUNCTION enforce_observation_immutability();
  `;

  await prisma.$executeRawUnsafe(triggerFunctionSql);
  await prisma.$executeRawUnsafe(dropTriggerSql);
  await prisma.$executeRawUnsafe(createTriggerSql);
  console.log('[Seed] Database immutability trigger trg_protect_observation applied.');

  console.log('--- Seeding Completed Successfully ---');
}

if (require.main === module || !module.parent) {
  seed()
    .then(async () => {
      await prisma.$disconnect();
    })
    .catch(async (e) => {
      console.error('Seeding error:', e);
      await prisma.$disconnect();
      process.exit(1);
    });
}
