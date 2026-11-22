import type { Evaluation } from '@/domain/watch';
import type { Prisma } from '@/generated/prisma/client';
import type { AlertComposer } from '@/domain/AlertComposer';
import type { AlertService } from '../alerts/AlertService';
import { BmsBlockedError } from '../bms/BmsBrowser';
import { Logger } from '../lib/Logger';
import type { AlertRepository } from '../repositories/AlertRepository';
import type { VenueRepository } from '../repositories/DirectoryRepository';
import { WatchRepository, type WatchRow } from '../repositories/WatchRepository';
import { ConditionFactory } from './conditions/ShowtimeConditions';
import type { ProbeFactory } from './probes/ProbeFactory';

const LEASE_MS = 10 * 60_000;
const BLIND_NOTICE_AFTER = 3;
const MAX_BACKOFF_SEC = 30 * 60;
const MAX_MATCHES_STORED = 40;

export interface CheckOutcome {
  watchId: string;
  evaluation: Evaluation;
  fetches: number;
  durationMs: number;
  alerted: boolean;
}

/**
 * Runs due watches: probe BookMyShow → evaluate → record → raise an alert if it's time.
 * Also handles back-off when BookMyShow blocks us and the "watcher is blind" notice.
 */
export class WatchEngine {
  private readonly log = new Logger('engine');

  constructor(
    private readonly watches: WatchRepository,
    private readonly alertsRepo: AlertRepository,
    private readonly venues: VenueRepository,
    private readonly probes: ProbeFactory,
    private readonly alerts: AlertService,
    private readonly composer: AlertComposer,
  ) {}

  async runDue(limit = 5): Promise<number> {
    const due = await this.watches.due(limit);
    let ran = 0;
    for (const row of due) {
      if (!(await this.watches.claim(row, LEASE_MS))) continue;
      await this.runCheck(row);
      ran++;
    }
    return ran;
  }

  /** Check one watch now. `dryRun` evaluates without saving or alerting (CLI). */
  async runCheck(row: WatchRow, opts: { dryRun?: boolean } = {}): Promise<CheckOutcome> {
    const started = Date.now();
    const spec = WatchRepository.toSpec(row);
    const condition = ConditionFactory.for(spec.kind);
    let evaluation: Evaluation;
    let fetches = 0;
    let failed = false;

    try {
      const probe = this.probes.for(spec, condition);
      const obs = await probe.collect(spec);
      fetches = obs.fetches;
      evaluation = condition.evaluate(spec, obs);
      if (!opts.dryRun) await this.venues.upsertMany(obs.venuesSeen, row.regionSlug).catch(() => undefined);
    } catch (err) {
      failed = true;
      const blocked = err instanceof BmsBlockedError;
      evaluation = {
        status: blocked ? 'BLOCKED' : 'ERROR',
        summary: blocked ? `${(err as Error).message}. Retrying with back-off.` : `Check failed: ${String((err as Error)?.message ?? err).split('\n')[0]}`,
        fire: false,
        matches: [],
        dateFacts: [],
      };
    }
    const durationMs = Date.now() - started;
    const outcome: CheckOutcome = { watchId: row.id, evaluation, fetches, durationMs, alerted: false };
    if (opts.dryRun) return outcome;

    // ── persist ──
    const streak = failed ? row.failureStreak + 1 : 0;
    const every = Math.max(60, row.checkEverySec);
    const delaySec = failed ? Math.min(MAX_BACKOFF_SEC, every * 2 ** Math.min(streak - 1, 4)) : every;
    const jitter = Math.random() * Math.min(20, every * 0.1);
    const patch: Prisma.WatchUncheckedUpdateInput = {
      lastStatus: evaluation.status,
      lastSummary: evaluation.summary,
      lastCheckedAt: new Date(),
      nextCheckAt: new Date(Date.now() + (delaySec + jitter) * 1000),
      failureStreak: streak,
    };
    if (evaluation.seenKeys) patch.seenKeys = evaluation.seenKeys;
    if (evaluation.baseline) patch.baselineAt = new Date();
    if (evaluation.expired) patch.state = 'EXPIRED';

    await this.watches.recordCheck({
      watchId: row.id,
      status: evaluation.status,
      summary: evaluation.summary,
      details: { matches: evaluation.matches.slice(0, MAX_MATCHES_STORED), dateFacts: evaluation.dateFacts, formatsSeen: evaluation.formatsSeen ?? [] } as unknown as Prisma.InputJsonValue,
      fetches,
      durationMs,
    });

    // ── alert ──
    if (evaluation.fire) {
      const ringing = await this.alertsRepo.ringingForWatch(row.id);
      if (!ringing) {
        await this.alerts.raise(row, evaluation);
        outcome.alerted = true;
        if (!row.rearm && row.kind !== 'NEW_AT_VENUE') patch.state = 'TRIGGERED';
      } else {
        delete patch.seenKeys; // ring for these once the current alert is dealt with
      }
    }
    await this.watches.patch(row.id, patch);
    if (Math.random() < 0.05) await this.watches.pruneChecks(row.id).catch(() => undefined);

    if (failed && streak === BLIND_NOTICE_AFTER) {
      await this.alerts.notice(row, this.composer.blindNotice(row.name, evaluation.summary)).catch(() => undefined);
    }
    this.log.info(`${row.name} → ${evaluation.status} (${fetches} page${fetches === 1 ? '' : 's'}, ${(durationMs / 1000).toFixed(1)}s): ${evaluation.summary}`);
    return outcome;
  }
}
