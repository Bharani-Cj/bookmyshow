import { BmsLinks, type DateCode, type EventDay, type MovieCard, type MovieInfo, type VenueDay } from '@/domain/bms';
import { DateCode as DC } from '@/domain/DateCode';
import { BmsBrowser } from './BmsBrowser';
import { EventShowtimesParser } from './parsers/EventShowtimesParser';
import { ExploreParser } from './parsers/ExploreParser';
import { SynopsisParser } from './parsers/SynopsisParser';
import type { StateParser } from './parsers/StateParser';
import { VenueShowtimesParser } from './parsers/VenueShowtimesParser';

export interface VenueKey {
  code: string;
  slug: string;
  regionSlug: string;
}

export interface EventKey {
  code: string;
  slug: string;
  regionSlug: string;
}

/** Tiny TTL cache so watches sharing a theatre/day within a tick share one page load. */
class TtlCache {
  private readonly map = new Map<string, { at: number; value: Promise<unknown> }>();
  constructor(private readonly ttlMs: number) {}

  get<T>(key: string, load: () => Promise<T>, ttlMs = this.ttlMs): Promise<T> {
    const hit = this.map.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
    const value = load();
    this.map.set(key, { at: Date.now(), value });
    value.catch(() => this.map.delete(key));
    if (this.map.size > 500) this.map.delete(this.map.keys().next().value!);
    return value;
  }
}

/**
 * High-level read API over BookMyShow. Every method = one page load (cached briefly).
 */
export class BmsClient {
  private readonly venueParser = new VenueShowtimesParser();
  private readonly eventParser = new EventShowtimesParser();
  private readonly synopsisParser = new SynopsisParser();
  private readonly cache: TtlCache;
  private loads = 0;

  constructor(
    private readonly browser: BmsBrowser,
    opts: { cacheTtlMs?: number } = {},
  ) {
    this.cache = new TtlCache(opts.cacheTtlMs ?? 45_000);
  }

  /** Page loads made through this client (cache hits excluded). */
  get loadCount(): number {
    return this.loads;
  }

  venueDay(venue: VenueKey, date: DateCode = DC.today(), opts: { fresh?: boolean } = {}): Promise<VenueDay> {
    const url = BmsLinks.venueShowtimes(venue.regionSlug, venue.slug, venue.code, date);
    return this.cache.get(`venue:${venue.code}:${date}`, () => this.load(url, this.venueParser, date), opts.fresh ? 0 : undefined);
  }

  eventDay(event: EventKey, date: DateCode = DC.today(), opts: { fresh?: boolean } = {}): Promise<EventDay> {
    const url = BmsLinks.eventShowtimes(event.regionSlug, event.slug, event.code, date);
    return this.cache.get(`event:${event.code}:${date}`, () => this.load(url, this.eventParser, date), opts.fresh ? 0 : undefined);
  }

  movieInfo(event: EventKey, opts: { fresh?: boolean } = {}): Promise<MovieInfo> {
    const url = BmsLinks.movie(event.regionSlug, event.slug, event.code);
    return this.cache.get(`movie:${event.code}`, () => this.load(url, this.synopsisParser), opts.fresh ? 30_000 : 10 * 60_000);
  }

  nowShowing(regionSlug: string): Promise<MovieCard[]> {
    return this.cache.get(`now:${regionSlug}`, () => this.load(BmsLinks.nowShowing(regionSlug), new ExploreParser('now')), 15 * 60_000);
  }

  upcoming(regionSlug: string): Promise<MovieCard[]> {
    return this.cache.get(`up:${regionSlug}`, () => this.load(BmsLinks.upcoming(regionSlug), new ExploreParser('upcoming')), 15 * 60_000);
  }

  private async load<T>(url: string, parser: StateParser<T>, requestedDate?: DateCode): Promise<T> {
    const page = await this.browser.fetchState(url, parser.slices);
    this.loads++;
    return parser.parse(page.state, { url, finalUrl: page.finalUrl, requestedDate });
  }
}
