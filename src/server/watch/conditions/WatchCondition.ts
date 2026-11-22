import { AVAILABILITY_LABEL, BmsLinks, splitVenueName } from '@/domain/bms';
import type { DateFact, Evaluation, ShowMatch, WatchKindId, WatchSpec, WatchStatus } from '@/domain/watch';
import { DateCode } from '@/domain/DateCode';
import type { Observation, ObservedShow } from '../Observation';
import { ShowMatcher } from '../ShowMatcher';

export type Ladder =
  | { ok: true; candidates: ObservedShow[]; movieShows: ObservedShow[] }
  | { ok: false; status: WatchStatus; summary: string; movieShows: ObservedShow[] };

const MAX_SEEN_KEYS = 3000;

/**
 * Turns an Observation into a verdict for one kind of watch.
 *
 * Subclasses only decide what "worth ringing for" means; the shared ladder below explains
 * *why* nothing matched yet (not open → day not open → not at theatre → format → time).
 */
export abstract class WatchCondition {
  abstract readonly kind: WatchKindId;

  abstract evaluate(spec: WatchSpec, obs: Observation): Evaluation;

  /** Probe tuning for this kind of watch. */
  get stopEarly(): boolean {
    return true;
  }

  protected matcher(spec: WatchSpec) {
    return new ShowMatcher(spec);
  }

  protected targetDates(spec: WatchSpec): string[] {
    const today = DateCode.today();
    return [...new Set(spec.dates)].filter((d) => d >= today).sort();
  }

  protected isExpired(spec: WatchSpec): boolean {
    return spec.dates.length > 0 && this.targetDates(spec).length === 0;
  }

  protected where(spec: WatchSpec, obs: Observation): string {
    const name = obs.venue?.name ?? spec.venue?.name;
    return name ? splitVenueName(name).name : WatchCondition.cityName(spec.regionSlug);
  }

  protected title(spec: WatchSpec, obs: Observation): string {
    return spec.movie?.title || obs.movieInfo?.title || 'the movie';
  }

  /** Movie + language + day + format + time, explaining the first filter that leaves nothing. */
  protected ladder(spec: WatchSpec, obs: Observation): Ladder {
    const m = this.matcher(spec);
    const targets = this.targetDates(spec);
    const title = this.title(spec, obs);
    const where = this.where(spec, obs);
    const movieShows = obs.shows.filter((o) => m.movie(o) && m.language(o));
    const lang = spec.language ? ` (${spec.language})` : '';

    if (!movieShows.length && obs.scope === 'city' && obs.noShowsAnywhere) {
      const rel = obs.movieInfo?.releaseDate ? ` Releases ${DateCode.label(DateCode.fromIso(obs.movieInfo.releaseDate))}.` : '';
      return { ok: false, status: 'NOT_OPEN', summary: `Bookings for ${title}${lang} haven't opened in ${where} yet.${rel}`, movieShows };
    }
    // None of the chosen days is open in scope at all (theatre: for any movie; city: for this movie).
    if (targets.length && !targets.some((d) => obs.openDates.includes(d))) {
      const subject = obs.scope === 'venue' ? where : `${title} in ${where}`;
      return {
        ok: false,
        status: 'DATE_NOT_OPEN',
        summary: `${subject} hasn't opened ${DateCode.summarize(targets)} yet. Open days: ${DateCode.summarize(obs.openDates)}.`,
        movieShows,
      };
    }
    if (!movieShows.length) {
      const rel = obs.movieInfo?.releaseDate ? ` (releases ${DateCode.short(DateCode.fromIso(obs.movieInfo.releaseDate))})` : '';
      return obs.scope === 'venue'
        ? { ok: false, status: 'NOT_AT_VENUE', summary: `${title}${lang} isn't listed at ${where} yet${rel}. Checked ${DateCode.summarize(obs.scannedDates)}.`, movieShows }
        : { ok: false, status: 'NOT_OPEN', summary: `${title}${lang} has no shows in ${where} for ${DateCode.summarize(targets)} yet.`, movieShows };
    }

    const onDays = movieShows.filter((o) => m.date(o, targets));
    if (!onDays.length) {
      const movieDays = [...new Set(movieShows.map((o) => o.show.dateCode))];
      return {
        ok: false,
        status: 'DATE_NOT_OPEN',
        summary: `${title} is open at ${where} for ${DateCode.summarize(movieDays)} — not ${DateCode.summarize(targets)} yet.`,
        movieShows,
      };
    }

    const inFormat = onDays.filter((o) => m.format(o));
    if (!inFormat.length) {
      return {
        ok: false,
        status: 'FORMAT_MISSING',
        summary: `${title} at ${where} has only ${WatchCondition.formatsOf(onDays).join(', ')} — no ${spec.formats.join(' / ')} yet.`,
        movieShows,
      };
    }

    const inTime = inFormat.filter((o) => m.time(o));
    if (!inTime.length) {
      const times = [...new Set(inFormat.map((o) => o.show.time))].slice(0, 6).join(', ');
      return {
        ok: false,
        status: 'FORMAT_MISSING',
        summary: `No ${spec.formats.join('/') || ''} shows between ${spec.timeFrom ?? '00:00'}–${spec.timeTo ?? '23:59'} (shows at ${times}).`,
        movieShows,
      };
    }
    return { ok: true, candidates: inTime, movieShows };
  }

  protected dateFacts(spec: WatchSpec, obs: Observation, movieShows: ObservedShow[]): DateFact[] {
    const targets = this.targetDates(spec);
    const days = (targets.length ? targets : obs.openDates).slice(0, 14);
    const scanned = new Set(obs.scannedDates);
    return days.map((d) => ({
      dateCode: d,
      open: obs.openDates.includes(d),
      listed: obs.listedDates.includes(d) || undefined,
      // only claim a count for days whose shows were actually loaded
      movieShows: scanned.has(d) ? movieShows.filter((o) => o.show.dateCode === d).length : undefined,
    }));
  }

  protected toMatch(o: ObservedShow, regionSlug: string): ShowMatch {
    const s = o.show;
    return {
      key: WatchCondition.sessionKey(o),
      movieTitle: o.movie.title,
      groupCode: o.movie.groupCode,
      eventCode: o.variant.eventCode,
      variantName: o.variant.name,
      language: o.variant.language,
      dimension: o.variant.dimension,
      venueCode: o.venue.code,
      venueName: o.venue.name,
      dateCode: s.dateCode,
      time: s.time,
      timeCode: s.timeCode,
      attributes: s.attributes,
      screenName: s.screenName,
      availability: s.availability,
      bookable: s.bookable,
      minPrice: s.minPrice,
      maxPrice: s.maxPrice,
      categories: s.categories.map((c) => ({ name: c.name, price: c.price, availability: c.availability })),
      bookingUrl: BmsLinks.eventShowtimes(regionSlug, o.variant.slug ?? 'movie', o.variant.eventCode, s.dateCode),
    };
  }

  protected sortMatches(list: ShowMatch[]): ShowMatch[] {
    return list.sort((a, b) => (a.dateCode + a.timeCode).localeCompare(b.dateCode + b.timeCode));
  }

  protected base(status: WatchStatus, summary: string, spec: WatchSpec, obs: Observation, movieShows: ObservedShow[]): Evaluation {
    return {
      status,
      summary,
      fire: false,
      matches: [],
      dateFacts: this.dateFacts(spec, obs, movieShows),
      formatsSeen: WatchCondition.formatsOf(movieShows),
    };
  }

  protected static capKeys(keys: string[]): string[] {
    const today = DateCode.today();
    // keys end with ":yyyymmdd" — forget days that are over
    const live = [...new Set(keys)].filter((k) => (k.slice(-8) >= today) || !/\d{8}$/.test(k));
    return live.slice(-MAX_SEEN_KEYS);
  }

  static sessionKey(o: ObservedShow): string {
    return `${o.venue.code}:${o.show.sessionId}:${o.show.dateCode}`;
  }

  static formatsOf(shows: ObservedShow[]): string[] {
    return [...new Set(shows.map((o) => o.show.screenName && o.show.screenName !== o.show.attributes ? `${o.show.attributes} (${o.show.screenName})` : o.show.attributes).filter(Boolean))];
  }

  static cityName(slug: string): string {
    return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  static availabilityText(a: string): string {
    return AVAILABILITY_LABEL[a as keyof typeof AVAILABILITY_LABEL] ?? a;
  }
}
