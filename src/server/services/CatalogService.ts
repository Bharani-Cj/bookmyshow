import { BmsLinks, type MovieCard, type MovieInfo, type VenueDay } from '@/domain/bms';
import type { MovieSearchDTO, ResolvedMovieDTO, TheatreDTO, VenueDTO } from '@/domain/dto';
import { parseBmsMovieUrl, parseBmsVenueUrl } from '@/domain/schemas';
import type { BmsClient } from '../bms/BmsClient';
import { DateCode } from '@/domain/DateCode';
import { Logger } from '../lib/Logger';
import { VenueRepository, type KeyValueRepository } from '../repositories/DirectoryRepository';
import { NotFoundError, ValidationError } from './errors';
import type { SettingsService } from './SettingsService';

const THEATRE_TTL = 3 * 60_000;
const MOVIES_AT_VENUE_TTL = 15 * 60_000;
const LISTINGS_TTL = 30 * 60_000;
const LISTINGS_STALE_OK = 3 * 24 * 3600_000;

/**
 * Browsing BookMyShow: theatre showtimes, movies at a theatre, city listings, and turning a
 * pasted BookMyShow link into a movie or theatre. Results are cached in Postgres so the UI
 * stays snappy and BookMyShow isn't hammered.
 */
export class CatalogService {
  private readonly log = new Logger('catalog');

  constructor(
    private readonly bms: BmsClient,
    private readonly venues: VenueRepository,
    private readonly kv: KeyValueRepository,
    private readonly settings: SettingsService,
  ) {}

  async listVenues(regionSlug?: string): Promise<VenueDTO[]> {
    const region = regionSlug ?? (await this.settings.get()).regionSlug;
    return (await this.venues.list(region)).map(VenueRepository.toDTO);
  }

  async setFavorite(code: string, isFavorite: boolean): Promise<VenueDTO> {
    return VenueRepository.toDTO(await this.venues.setFavorite(code, isFavorite));
  }

  /** All shows at a theatre on a day (BookMyShow may serve another day — see day.servedDate). */
  async theatreDay(code: string, date?: string, opts: { fresh?: boolean } = {}): Promise<TheatreDTO> {
    const venue = await this.venues.find(code);
    if (!venue) throw new NotFoundError(`Theatre ${code}`);
    const want = date && DateCode.isValid(date) ? date : DateCode.today();
    const key = `theatre:${code}:${want}`;
    const cached = opts.fresh ? null : await this.kv.getCache<VenueDay>(key, THEATRE_TTL);
    if (cached) return { venue: VenueRepository.toDTO(venue), day: cached.data, fetchedAt: cached.fetchedAt.toISOString() };

    const day = await this.bms.venueDay({ code, slug: venue.slug, regionSlug: venue.regionSlug }, want, { fresh: opts.fresh });
    await this.kv.setCache(key, day as unknown as object);
    if (day.servedDate !== want) await this.kv.setCache(`theatre:${code}:${day.servedDate}`, { ...day, requestedDate: day.servedDate, dateOpen: true } as unknown as object);
    await this.venues.upsertMany([day.venue], venue.regionSlug);
    const fresh = await this.venues.find(code);
    return { venue: fresh ? VenueRepository.toDTO(fresh) : null, day, fetchedAt: new Date().toISOString() };
  }

  /** Every movie at a theatre across its next open days (for the movie picker). */
  async moviesAtVenue(code: string, maxDays = 6): Promise<MovieSearchDTO['atVenue']> {
    const key = `movies-at:${code}`;
    const cached = await this.kv.getCache<MovieSearchDTO['atVenue']>(key, MOVIES_AT_VENUE_TTL);
    if (cached) return cached.data;

    const first = (await this.theatreDay(code)).day;
    const days: VenueDay[] = [first];
    for (const d of first.showDates.filter((x) => x.open && x.dateCode !== first.servedDate).slice(0, maxDays - 1)) {
      try {
        days.push((await this.theatreDay(code, d.dateCode)).day);
      } catch (err) {
        this.log.warn(`skipping ${code} ${d.dateCode}`, err);
      }
    }
    const byGroup = new Map<string, MovieSearchDTO['atVenue'][number]>();
    for (const day of days) {
      for (const m of day.movies) {
        const k = m.groupCode ?? m.title;
        const img = m.variants.find((v) => v.imageCode)?.imageCode;
        const entry = byGroup.get(k) ?? { groupCode: m.groupCode, title: m.title, censor: m.censor, posterUrl: img ? BmsLinks.poster(img) : undefined, variants: [], dates: [], formats: [] };
        for (const v of m.variants) {
          if (!entry.variants.some((x) => x.eventCode === v.eventCode)) {
            entry.variants.push({ eventCode: v.eventCode, name: v.name, language: v.language, dimension: v.dimension, slug: v.slug });
          }
          for (const s of v.shows) {
            if (!entry.dates.includes(s.dateCode)) entry.dates.push(s.dateCode);
            for (const f of [s.attributes, s.screenName]) if (f && !entry.formats.includes(f)) entry.formats.push(f);
          }
        }
        byGroup.set(k, entry);
      }
    }
    const list = [...byGroup.values()].map((e) => ({ ...e, dates: e.dates.sort() })).sort((a, b) => a.title.localeCompare(b.title));
    await this.kv.setCache(key, list as unknown as object);
    return list;
  }

  /**
   * City listings (now showing + upcoming). BookMyShow only sometimes renders these server-side,
   * so we keep the last good copy and fall back to it.
   */
  async listings(regionSlug?: string): Promise<{ cards: MovieCard[]; fetchedAt: string | null }> {
    const region = regionSlug ?? (await this.settings.get()).regionSlug;
    const key = `listings:${region}`;
    const fresh = await this.kv.getCache<MovieCard[]>(key, LISTINGS_TTL);
    if (fresh) return { cards: fresh.data, fetchedAt: fresh.fetchedAt.toISOString() };

    const got: MovieCard[] = [];
    for (const load of [() => this.bms.nowShowing(region), () => this.bms.upcoming(region)]) {
      try {
        got.push(...(await load()));
      } catch (err) {
        this.log.debug('listing not rendered', err);
      }
    }
    if (got.length) {
      const uniq = [...new Map(got.map((c) => [c.eventCode, c])).values()];
      await this.kv.setCache(key, uniq as unknown as object);
      return { cards: uniq, fetchedAt: new Date().toISOString() };
    }
    const stale = await this.kv.getCache<MovieCard[]>(key, LISTINGS_STALE_OK);
    return { cards: stale?.data ?? [], fetchedAt: stale?.fetchedAt.toISOString() ?? null };
  }

  async movieSearch(venueCode?: string | null): Promise<MovieSearchDTO> {
    const [atVenue, listings] = await Promise.all([
      venueCode ? this.moviesAtVenue(venueCode).catch(() => []) : Promise.resolve([]),
      this.listings().catch(() => ({ cards: [], fetchedAt: null })),
    ]);
    return { atVenue, listings: listings.cards, listingsFetchedAt: listings.fetchedAt };
  }

  async movieInfo(regionSlug: string, slug: string, eventCode: string): Promise<ResolvedMovieDTO> {
    const key = `movie:${eventCode}`;
    const cached = await this.kv.getCache<MovieInfo>(key, 10 * 60_000);
    const info = cached?.data ?? (await this.bms.movieInfo({ code: eventCode, slug, regionSlug }));
    if (!cached) await this.kv.setCache(key, info as unknown as object);
    return { ...info, slug: info.slug ?? slug, regionSlug };
  }

  /** Paste a BookMyShow link → a movie (to watch) or a theatre (added to the directory). */
  async resolveLink(url: string): Promise<{ type: 'movie'; movie: ResolvedMovieDTO } | { type: 'venue'; venue: VenueDTO }> {
    const venue = parseBmsVenueUrl(url);
    if (venue) {
      await this.venues.upsertMany([{ code: venue.code, name: venue.code, slug: venue.slug, regionSlug: venue.regionSlug }], venue.regionSlug);
      const t = await this.theatreDay(venue.code, undefined, { fresh: true });
      return { type: 'venue', venue: t.venue! };
    }
    const movie = parseBmsMovieUrl(url);
    if (movie) return { type: 'movie', movie: await this.movieInfo(movie.regionSlug, movie.slug, movie.eventCode) };
    throw new ValidationError({ url: 'That is not a BookMyShow movie or theatre link' });
  }

  /**
   * Discover theatres in the city: every movie's showtimes page lists all theatres showing it,
   * so a handful of popular movies covers nearly every theatre.
   */
  async refreshDirectory(maxMovies = 6): Promise<VenueDTO[]> {
    const { regionSlug, defaultVenueCode } = await this.settings.get();
    const events = new Map<string, { code: string; slug: string }>();
    if (defaultVenueCode && (await this.venues.find(defaultVenueCode))) {
      const day = (await this.theatreDay(defaultVenueCode)).day;
      for (const m of day.movies) {
        const v = m.variants.find((x) => x.slug);
        if (v?.slug) events.set(m.groupCode ?? m.title, { code: v.eventCode, slug: v.slug });
      }
    }
    for (const c of (await this.listings(regionSlug)).cards.filter((c) => c.section === 'now')) {
      if (!events.has(c.groupCode ?? c.title)) events.set(c.groupCode ?? c.title, { code: c.eventCode, slug: c.slug });
    }
    for (const e of [...events.values()].slice(0, maxMovies)) {
      try {
        const day = await this.bms.eventDay({ code: e.code, slug: e.slug, regionSlug }, DateCode.today());
        await this.venues.upsertMany(day.venues.map((v) => v.venue), regionSlug);
      } catch (err) {
        this.log.warn(`directory: ${e.slug} failed`, err);
      }
    }
    return this.listVenues(regionSlug);
  }
}
