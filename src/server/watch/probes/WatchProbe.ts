import type { MovieInfo } from '@/domain/bms';
import type { WatchSpec } from '@/domain/watch';
import type { BmsClient } from '../../bms/BmsClient';
import { DateCode } from '@/domain/DateCode';
import type { Observation } from '../Observation';

export interface ProbeOptions {
  /** Stop scanning days once a matching bookable show is found. */
  stopEarly: boolean;
  /** Upper bound on day pages loaded per check. */
  maxDays: number;
}

/**
 * A probe decides *which* BookMyShow pages to load for a watch and gathers the results
 * into an Observation. It doesn't judge — conditions do that.
 */
export abstract class WatchProbe {
  constructor(
    protected readonly bms: BmsClient,
    protected readonly opts: ProbeOptions,
  ) {}

  abstract collect(spec: WatchSpec): Promise<Observation>;

  /** Future target days, sorted. */
  protected targetDates(spec: WatchSpec): string[] {
    const today = DateCode.today();
    return [...new Set(spec.dates)].filter((d) => d >= today).sort();
  }

  /** Synopsis facts (release date, bookable formats). Best effort — never fails the check. */
  protected async movieInfo(spec: WatchSpec, fresh = false): Promise<MovieInfo | undefined> {
    const m = spec.movie;
    if (!m?.eventCode || !m.slug) return undefined;
    try {
      return await this.bms.movieInfo({ code: m.eventCode, slug: m.slug, regionSlug: spec.regionSlug }, { fresh });
    } catch {
      return undefined;
    }
  }
}
