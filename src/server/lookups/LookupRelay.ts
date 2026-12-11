import type { LookupRepository } from '../repositories/LookupRepository';
import { WorkerOfflineError, WorkerTimeoutError } from '../services/errors';
import type { SettingsService } from '../services/SettingsService';
import { LookupCodec, type CatalogLookup, type LookupArgs, type LookupResult } from './CatalogLookups';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface RelayTiming {
  /** Longest wait for the worker's answer. Keep under the host's request limit (maxDuration). */
  waitMs: number;
  /** How often to look for the answer. */
  pollMs: number;
  /**
   * Join an identical lookup made within this long, instead of asking again. Best effort: two
   * requests in the same instant can both ask, which only costs the worker a cached repeat.
   */
  shareMs: number;
}

/**
 * Website side of a lookup: hands a CatalogService call to the worker through the database and
 * waits for the answer. Used where the website can't run a browser (Vercel); the worker runs the
 * call with LookupProcessor.
 */
export class LookupRelay {
  constructor(
    private readonly lookups: LookupRepository,
    private readonly settings: Pick<SettingsService, 'worker'>,
    private readonly timing: RelayTiming = { waitMs: 50_000, pollMs: 500, shareMs: 30_000 },
  ) {}

  async run<K extends CatalogLookup>(op: K, args: LookupArgs<K>): Promise<LookupResult<K>> {
    if (!(await this.settings.worker()).online) throw new WorkerOfflineError();

    const json = LookupCodec.args(args);
    const key = LookupCodec.key(op, json);
    const since = new Date(Date.now() - this.timing.shareMs);
    const lookup = (await this.lookups.findActive(key, since)) ?? (await this.lookups.create(op, json, key));

    const deadline = Date.now() + this.timing.waitMs;
    while (Date.now() < deadline) {
      await sleep(this.timing.pollMs);
      const row = await this.lookups.find(lookup.id);
      if (!row) break;
      if (row.status === 'DONE') return LookupCodec.parseResult(row.result) as LookupResult<K>;
      if (row.status === 'FAILED') throw LookupCodec.parseError(row.error);
    }
    throw new WorkerTimeoutError();
  }
}
