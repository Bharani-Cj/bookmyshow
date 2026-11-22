import type { DashboardDTO, WatchDetailDTO, WatchDTO } from '@/domain/dto';
import { WatchInputSchema, WatchPatchSchema, type WatchInputParsed } from '@/domain/schemas';
import type { Prisma } from '@/generated/prisma/client';
import { AlertRepository } from '../repositories/AlertRepository';
import { ContactRepository, type VenueRepository } from '../repositories/DirectoryRepository';
import { WatchRepository } from '../repositories/WatchRepository';
import { NotFoundError, ValidationError } from './errors';
import type { SettingsService } from './SettingsService';

/** Use-cases for watches (the alerts you configure). */
export class WatchService {
  constructor(
    private readonly watches: WatchRepository,
    private readonly alerts: AlertRepository,
    private readonly venues: VenueRepository,
    private readonly contacts: ContactRepository,
    private readonly settings: SettingsService,
  ) {}

  async list(): Promise<WatchDTO[]> {
    const rows = await this.watches.list();
    const [ringing, lastChecks] = await Promise.all([this.alerts.ringing(), this.watches.lastChecks(rows.map((r) => r.id))]);
    return rows.map((r) =>
      WatchRepository.toDTO(r, {
        ringing: ringing.find((a) => a.watchId === r.id) ? AlertRepository.toDTO(ringing.find((a) => a.watchId === r.id)!) : null,
        lastCheck: lastChecks.find((c) => c.watchId === r.id) ?? null,
      }),
    );
  }

  async get(id: string): Promise<WatchDetailDTO> {
    const row = await this.watches.findById(id);
    if (!row) throw new NotFoundError('Alert');
    const [checks, alerts] = await Promise.all([this.watches.checks(id), this.alerts.recent(15, id)]);
    const deliveries = await this.alerts.deliveries(alerts.map((a) => a.id));
    const ringing = alerts.find((a) => a.status === 'RINGING');
    return {
      ...WatchRepository.toDTO(row, { ringing: ringing ? AlertRepository.toDTO(ringing) : null, lastCheck: checks[0] ?? null }),
      checks: checks.map(WatchRepository.checkDTO),
      alerts: alerts.map((a) => AlertRepository.toDTO(a, deliveries)),
    };
  }

  async create(input: unknown): Promise<WatchDTO> {
    const v = await this.validate(input);
    const row = await this.watches.create(this.toData(v), v.recipientIds);
    return WatchRepository.toDTO(row);
  }

  async update(id: string, input: unknown): Promise<WatchDTO> {
    if (!(await this.watches.findById(id))) throw new NotFoundError('Alert');
    const v = await this.validate(input);
    // Filters may have changed: start fresh.
    const row = await this.watches.update(
      id,
      { ...this.toData(v), state: 'ACTIVE', seenKeys: [], baselineAt: null, lastStatus: null, lastSummary: null, failureStreak: 0, nextCheckAt: new Date() },
      v.recipientIds,
    );
    return WatchRepository.toDTO(row);
  }

  async setState(id: string, input: unknown): Promise<WatchDTO> {
    const { state } = WatchPatchSchema.parse(input);
    const row = await this.watches.findById(id);
    if (!row) throw new NotFoundError('Alert');
    await this.watches.patch(id, { state, ...(state === 'ACTIVE' ? { nextCheckAt: new Date(), failureStreak: 0 } : {}) });
    return WatchRepository.toDTO((await this.watches.findById(id))!);
  }

  /** Ask the worker to check this watch on its next tick (within a few seconds). */
  async checkNow(id: string): Promise<WatchDTO> {
    const row = await this.watches.findById(id);
    if (!row) throw new NotFoundError('Alert');
    await this.watches.patch(id, { nextCheckAt: new Date(), ...(row.state !== 'PAUSED' ? { state: 'ACTIVE' } : {}) });
    return WatchRepository.toDTO((await this.watches.findById(id))!);
  }

  async remove(id: string): Promise<void> {
    await this.watches.delete(id);
  }

  async dashboard(): Promise<DashboardDTO> {
    const [watches, ringing, recent, contacts, settings, worker] = await Promise.all([
      this.list(),
      this.alerts.ringing(),
      this.alerts.recent(12),
      this.contacts.list(),
      this.settings.get(),
      this.settings.worker(),
    ]);
    return {
      worker,
      provider: this.settings.provider(),
      settings,
      watches,
      ringing: ringing.map((a) => AlertRepository.toDTO(a)),
      recentAlerts: recent.map((a) => AlertRepository.toDTO(a)),
      contacts: contacts.map(ContactRepository.toDTO),
      appUrl: this.settings.appUrl,
    };
  }

  private async validate(input: unknown): Promise<WatchInputParsed> {
    const parsed = WatchInputSchema.safeParse(input);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? 'form')] ??= issue.message;
      throw new ValidationError(fields);
    }
    const v = parsed.data;
    if (v.venueCode && !(await this.venues.find(v.venueCode))) {
      throw new ValidationError({ venueCode: `Unknown theatre ${v.venueCode} — open it on the Theatres page first` });
    }
    return v;
  }

  private toData(v: WatchInputParsed): Prisma.WatchUncheckedCreateInput {
    const uniq = (xs: string[]) => [...new Set(xs)];
    return {
      name: v.name,
      kind: v.kind,
      regionSlug: v.regionSlug,
      venueCode: v.venueCode || null,
      movieTitle: v.movieTitle || null,
      movieSlug: v.movieSlug || null,
      movieEventCode: v.movieEventCode || null,
      movieGroupCode: v.movieGroupCode || null,
      eventCodes: uniq(v.eventCodes),
      posterUrl: v.posterUrl || null,
      language: v.language || null,
      formats: uniq(v.formats),
      dates: uniq(v.dates).sort(),
      timeFrom: v.timeFrom || null,
      timeTo: v.timeTo || null,
      seatCategories: uniq(v.seatCategories),
      minShows: v.minShows,
      checkEverySec: v.checkEverySec,
      repeatEverySec: v.repeatEverySec,
      maxRepeats: v.maxRepeats,
      rearm: v.kind === 'NEW_AT_VENUE' ? true : v.rearm,
      desktopAlarm: v.desktopAlarm,
      note: v.note || null,
      nextCheckAt: new Date(),
    };
  }
}
