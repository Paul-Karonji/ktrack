import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient, ObservationStatus } from '@prisma/client';
import { calculateObservationHash } from '@votewatch/shared';

describe('Database Immutability Trigger (PostgreSQL)', () => {
  let prisma: PrismaClient;
  let testAdminId: string;
  let testStationId: string;

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();

    const admin = await prisma.user.findUnique({ where: { username: 'admin' } });
    const station = await prisma.pollingStation.findFirst();

    if (!admin || !station) {
      throw new Error('Database must be seeded before running immutability test');
    }

    testAdminId = admin.id;
    testStationId = station.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should enforce immutability: allow status updates, block vote/candidate/timestamp updates, block deletions', async () => {
    const createdAt = new Date('2026-09-22T09:00:00.000Z');
    const hash = calculateObservationHash({
      observerId: testAdminId,
      pollingStationId: testStationId,
      position: 'Presidential',
      candidateName: 'Sarah Jenkins',
      votes: 150,
      photoUrl: 'https://pub-8390983c57874384ac907d4a94c0a972.r2.dev/photos/immutability-test.jpg',
      createdAt,
    });

    const obs = await prisma.observation.create({
      data: {
        submissionGroupId: 'test-group-immutability',
        observerId: testAdminId,
        pollingStationId: testStationId,
        position: 'Presidential',
        candidateName: 'Sarah Jenkins',
        votes: 150,
        photoUrl: 'https://pub-8390983c57874384ac907d4a94c0a972.r2.dev/photos/immutability-test.jpg',
        status: ObservationStatus.VALID,
        createdAt,
        hash,
      },
    });

    expect(obs.id).toBeDefined();
    expect(obs.votes).toBe(150);

    // 1. Updating status should SUCCEED
    const updated = await prisma.observation.update({
      where: { id: obs.id },
      data: { status: ObservationStatus.CONFLICT },
    });
    expect(updated.status).toBe(ObservationStatus.CONFLICT);

    // 2. Updating votes should FAIL with trigger exception
    await expect(
      prisma.observation.update({
        where: { id: obs.id },
        data: { votes: 151 },
      }),
    ).rejects.toThrow(/immutable/i);

    // 3. Updating candidateName should FAIL with trigger exception
    await expect(
      prisma.observation.update({
        where: { id: obs.id },
        data: { candidateName: 'Michael Torres' },
      }),
    ).rejects.toThrow(/immutable/i);

    // 4. Updating position should FAIL with trigger exception
    await expect(
      prisma.observation.update({
        where: { id: obs.id },
        data: { position: 'Governor' },
      }),
    ).rejects.toThrow(/immutable/i);

    // 5. Updating createdAt should FAIL with trigger exception
    await expect(
      prisma.observation.update({
        where: { id: obs.id },
        data: { createdAt: new Date() },
      }),
    ).rejects.toThrow(/immutable/i);

    // 6. Deleting observation should FAIL with trigger exception
    await expect(
      prisma.observation.delete({
        where: { id: obs.id },
      }),
    ).rejects.toThrow(/cannot be deleted/i);

    // Cleanup test record by temporarily disabling trigger for this test row
    await prisma.$executeRawUnsafe('ALTER TABLE "Observation" DISABLE TRIGGER trg_protect_observation;');
    await prisma.observation.delete({ where: { id: obs.id } });
    await prisma.$executeRawUnsafe('ALTER TABLE "Observation" ENABLE TRIGGER trg_protect_observation;');
  });
});
