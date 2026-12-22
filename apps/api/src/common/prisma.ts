import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

export type Tx = Prisma.TransactionClient;

/** Advisory lock namespaces. Always take a group lock before the audit lock. */
export const LOCK_GROUP = 1;
export const LOCK_AUDIT = 2;
export const LOCK_USER = 3;

@Injectable()
export class Db extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /** Interactive transaction with timeouts that tolerate a distant database. */
  tx<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.$transaction(work, { maxWait: 15_000, timeout: 30_000 });
  }
}

/** Held until the transaction ends. */
export async function lock(tx: Tx, namespace: number, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${namespace}::int, hashtext(${key}))`;
}

export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
