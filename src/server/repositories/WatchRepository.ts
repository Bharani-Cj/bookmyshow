import type { AlertDTO, CheckDTO, ContactDTO, WatchDTO } from '@/domain/dto';
import type { DateFact, ShowMatch, WatchSpec, WatchStatus } from '@/domain/watch';
import type { Alert, CheckRun, Contact, Prisma, Venue, Watch } from '@/generated/prisma/client';
import type { Db } from '../db';

export type WatchRow = Watch & {
  venue: Venue | null;
  recipients: { contact: Contact }[];
};

const withRelations = { venue: true, recipients: { include: { contact: true } } } as const;

/** Persistence for watches and their check history. */
export class WatchRepository {
  constructor(private readonly db: Db) {}

  findById(id: string): Promise<WatchRow | null> {
    return this.db.watch.findUnique({ where: { id }, include: withRelations });
  }

  list(): Promise<WatchRow[]> {
    return this.db.watch.findMany({ include: withRelations, orderBy: [{ state: 'asc' }, { createdAt: 'desc' }] });
  }

  /** Active watches whose next check is due. */
  due(limit: number, now = new Date()): Promise<WatchRow[]> {
    return this.db.watch.findMany({
      where: { state: 'ACTIVE', nextCheckAt: { lte: now } },
      include: withRelations,
      orderBy: { nextCheckAt: 'asc' },
      take: limit,
    });
  }

  /** Atomically take a due watch so two workers never check it at once. */
  async claim(row: WatchRow, leaseMs: number): Promise<boolean> {
    const res = await this.db.watch.updateMany({
      where: { id: row.id, state: 'ACTIVE', nextCheckAt: row.nextCheckAt },
      data: { nextCheckAt: new Date(Date.now() + leaseMs) },
    });
    return res.count === 1;
  }

  create(data: Prisma.WatchUncheckedCreateInput, contactIds: string[]): Promise<WatchRow> {
    return this.db.watch.create({
      data: { ...data, recipients: { create: contactIds.map((contactId) => ({ contactId })) } },
      include: withRelations,
    });
  }

  async update(id: string, data: Prisma.WatchUncheckedUpdateInput, contactIds?: string[]): Promise<WatchRow> {
    return this.db.$transaction(async (tx) => {
      if (contactIds) {
        await tx.watchRecipient.deleteMany({ where: { watchId: id } });
        if (contactIds.length) await tx.watchRecipient.createMany({ data: contactIds.map((contactId) => ({ watchId: id, contactId })) });
      }
      return tx.watch.update({ where: { id }, data, include: withRelations });
    });
  }

  patch(id: string, data: Prisma.WatchUncheckedUpdateInput) {
    return this.db.watch.update({ where: { id }, data });
  }

  delete(id: string) {
    return this.db.watch.delete({ where: { id } });
  }

  recordCheck(data: { watchId: string; status: string; summary: string; details: Prisma.InputJsonValue; fetches: number; durationMs: number }) {
    return this.db.checkRun.create({ data });
  }

  checks(watchId: string, take = 40): Promise<CheckRun[]> {
    return this.db.checkRun.findMany({ where: { watchId }, orderBy: { createdAt: 'desc' }, take });
  }

  lastChecks(watchIds: string[]): Promise<CheckRun[]> {
    if (!watchIds.length) return Promise.resolve([]);
    return this.db.checkRun.findMany({
      where: { watchId: { in: watchIds } },
      orderBy: { createdAt: 'desc' },
      distinct: ['watchId'],
    });
  }

  /** Keep the history table small: drop all but the newest N checks per watch. */
  async pruneChecks(watchId: string, keep = 200) {
    const cutoff = await this.db.checkRun.findMany({ where: { watchId }, orderBy: { createdAt: 'desc' }, skip: keep, take: 1, select: { createdAt: true } });
    if (cutoff[0]) await this.db.checkRun.deleteMany({ where: { watchId, createdAt: { lte: cutoff[0].createdAt } } });
  }

  // ── mapping ──────────────────────────────────────────────────────────────

  static toSpec(w: WatchRow): WatchSpec {
    return {
      id: w.id,
      name: w.name,
      kind: w.kind,
      regionSlug: w.regionSlug,
      venue: w.venue ? { code: w.venue.code, name: w.venue.name, slug: w.venue.slug } : null,
      movie: w.movieTitle || w.movieGroupCode || w.movieEventCode
        ? { title: w.movieTitle ?? '', slug: w.movieSlug, groupCode: w.movieGroupCode, eventCode: w.movieEventCode }
        : null,
      eventCodes: w.eventCodes,
      language: w.language,
      formats: w.formats,
      dates: w.dates,
      timeFrom: w.timeFrom,
      timeTo: w.timeTo,
      seatCategories: w.seatCategories,
      minShows: w.minShows,
      seenKeys: w.seenKeys,
      baselineAt: w.baselineAt,
    };
  }

  static contactDTO(c: Contact): ContactDTO {
    return { id: c.id, name: c.name, phone: c.phone, isDefault: c.isDefault };
  }

  static checkDTO(c: CheckRun): CheckDTO {
    const d = (c.details ?? {}) as { matches?: ShowMatch[]; dateFacts?: DateFact[] };
    return {
      id: c.id,
      status: c.status as WatchStatus,
      summary: c.summary,
      fetches: c.fetches,
      durationMs: c.durationMs,
      createdAt: c.createdAt.toISOString(),
      matches: d.matches,
      dateFacts: d.dateFacts,
    };
  }

  static toDTO(w: WatchRow, extra: { ringing?: AlertDTO | null; lastCheck?: CheckRun | null } = {}): WatchDTO {
    const last = extra.lastCheck ? WatchRepository.checkDTO(extra.lastCheck) : null;
    return {
      id: w.id,
      name: w.name,
      kind: w.kind,
      state: w.state,
      regionSlug: w.regionSlug,
      venue: w.venue ? { code: w.venue.code, name: w.venue.name, slug: w.venue.slug } : null,
      movieTitle: w.movieTitle,
      movieSlug: w.movieSlug,
      movieEventCode: w.movieEventCode,
      movieGroupCode: w.movieGroupCode,
      eventCodes: w.eventCodes,
      posterUrl: w.posterUrl,
      language: w.language,
      formats: w.formats,
      dates: w.dates,
      timeFrom: w.timeFrom,
      timeTo: w.timeTo,
      seatCategories: w.seatCategories,
      minShows: w.minShows,
      checkEverySec: w.checkEverySec,
      repeatEverySec: w.repeatEverySec,
      maxRepeats: w.maxRepeats,
      rearm: w.rearm,
      desktopAlarm: w.desktopAlarm,
      note: w.note,
      lastStatus: (w.lastStatus as WatchStatus) ?? 'PENDING',
      lastSummary: w.lastSummary,
      lastCheckedAt: w.lastCheckedAt?.toISOString() ?? null,
      nextCheckAt: w.nextCheckAt.toISOString(),
      failureStreak: w.failureStreak,
      recipients: w.recipients.map((r) => WatchRepository.contactDTO(r.contact)),
      ringing: extra.ringing ?? null,
      lastMatches: last?.matches,
      lastDateFacts: last?.dateFacts,
      createdAt: w.createdAt.toISOString(),
    };
  }
}

export type { Alert };
