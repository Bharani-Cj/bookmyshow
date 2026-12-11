import { Logger } from '../lib/Logger';
import type { Lookup, LookupRepository } from '../repositories/LookupRepository';
import type { CatalogService } from '../services/CatalogService';
import { WorkerTimeoutError } from '../services/errors';
import { isCatalogLookup, LookupCodec } from './CatalogLookups';

/** After a lookup, keep checking for the next one quickly for this long: someone is browsing. */
const BUSY_MS = 2 * 60_000;
/** The website stops waiting after ~50 s; a lookup still waiting after this has nobody to answer. */
const PENDING_MAX_MS = 60_000;
/** A lookup running this long belonged to a worker that stopped mid-way. */
const RUNNING_MAX_MS = 5 * 60_000;
const KEEP_MS = 60 * 60_000;
const SWEEP_EVERY_MS = 60_000;

/**
 * Worker side of a lookup: runs the CatalogService calls the website handed over (the worker has
 * the browser) and stores each answer for the website to pick up. See LookupRelay.
 */
export class LookupProcessor {
  private readonly log = new Logger('lookups');
  private lastRunAt = 0;
  private lastSweepAt = 0;

  constructor(
    private readonly lookups: LookupRepository,
    private readonly catalog: CatalogService,
  ) {}

  /** True for a while after a lookup ran, so the worker can look for the next one sooner. */
  get busy(): boolean {
    return Date.now() - this.lastRunAt < BUSY_MS;
  }

  /** Runs every waiting lookup, oldest first. Returns how many ran. */
  async drain(): Promise<number> {
    await this.sweep();
    let ran = 0;
    for (let next = await this.lookups.claimNext(); next; next = await this.lookups.claimNext()) {
      await this.runOne(next);
      ran++;
    }
    if (ran) this.lastRunAt = Date.now();
    return ran;
  }

  private async runOne(lookup: Lookup): Promise<void> {
    const started = Date.now();
    try {
      if (!isCatalogLookup(lookup.op)) throw new Error(`Unknown lookup "${lookup.op}"`);
      const method = this.catalog[lookup.op] as (...args: unknown[]) => Promise<unknown>;
      const value = await method.apply(this.catalog, LookupCodec.parseArgs(lookup.args));
      await this.lookups.succeed(lookup.id, LookupCodec.result(value));
      this.log.info(`${lookup.op} answered in ${Date.now() - started} ms`);
    } catch (err) {
      await this.lookups.fail(lookup.id, LookupCodec.error(err));
      this.log.warn(`${lookup.op} failed`, err);
    }
  }

  /** Once a minute: give up on lookups nobody waits for any more, and delete old ones. */
  private async sweep(): Promise<void> {
    if (Date.now() - this.lastSweepAt < SWEEP_EVERY_MS) return;
    this.lastSweepAt = Date.now();
    const now = Date.now();
    const gaveUp = LookupCodec.error(new WorkerTimeoutError());
    await this.lookups.failStale(['PENDING'], new Date(now - PENDING_MAX_MS), gaveUp);
    await this.lookups.failStale(['RUNNING'], new Date(now - RUNNING_MAX_MS), gaveUp);
    await this.lookups.purge(new Date(now - KEEP_MS));
  }
}
