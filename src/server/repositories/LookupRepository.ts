import type { Lookup, Prisma } from '@/generated/prisma/client';
import type { Db } from '../db';

export type { Lookup };

/** The website ↔ worker mailbox for BookMyShow lookups (see lookups/LookupRelay). */
export class LookupRepository {
  constructor(private readonly db: Db) {}

  create(op: string, args: Prisma.InputJsonValue, key: string): Promise<Lookup> {
    return this.db.lookup.create({ data: { op, args, key } });
  }

  find(id: string): Promise<Lookup | null> {
    return this.db.lookup.findUnique({ where: { id } });
  }

  /** A lookup for the same thing that is still waiting or running, made after `since`. */
  findActive(key: string, since: Date): Promise<Lookup | null> {
    return this.db.lookup.findFirst({
      where: { key, status: { in: ['PENDING', 'RUNNING'] }, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** The oldest waiting lookup, marked RUNNING so it's taken once. */
  async claimNext(): Promise<Lookup | null> {
    for (;;) {
      const next = await this.db.lookup.findFirst({ where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' } });
      if (!next) return null;
      const { count } = await this.db.lookup.updateMany({ where: { id: next.id, status: 'PENDING' }, data: { status: 'RUNNING', startedAt: new Date() } });
      if (count) return next;
    }
  }

  succeed(id: string, result: Prisma.InputJsonValue) {
    return this.db.lookup.update({ where: { id }, data: { status: 'DONE', result, finishedAt: new Date() } });
  }

  fail(id: string, error: Prisma.InputJsonValue) {
    return this.db.lookup.update({ where: { id }, data: { status: 'FAILED', error, finishedAt: new Date() } });
  }

  /** Fails lookups in the given states made before `before` (nobody is waiting for them any more). */
  failStale(statuses: ('PENDING' | 'RUNNING')[], before: Date, error: Prisma.InputJsonValue) {
    return this.db.lookup.updateMany({
      where: { status: { in: statuses }, createdAt: { lt: before } },
      data: { status: 'FAILED', error, finishedAt: new Date() },
    });
  }

  /** Deletes finished lookups made before `before`. */
  purge(before: Date) {
    return this.db.lookup.deleteMany({ where: { status: { in: ['DONE', 'FAILED'] }, createdAt: { lt: before } } });
  }
}
