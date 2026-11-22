import type { EventDay, VenueRef } from '@/domain/bms';
import type { WatchSpec } from '@/domain/watch';
import { DateCode } from '@/domain/DateCode';
import type { Observation, ObservedShow } from '../Observation';
import { normalize } from '../ShowMatcher';
import { WatchProbe } from './WatchProbe';

const MAX_EVENTS = 4;

/**
 * City-wide watch (any theatre). Each language/format of a movie is its own BookMyShow event,
 * so we first ask the movie page which ones are bookable, then read each event's showtimes.
 */
export class CityProbe extends WatchProbe {
  async collect(spec: WatchSpec): Promise<Observation> {
    const before = this.bms.loadCount;
    const targets = this.targetDates(spec);
    const info = await this.movieInfo(spec, true);

    const codes = new Set(spec.eventCodes);
    if (!codes.size) {
      const lang = normalize(spec.language);
      for (const b of info?.bookable ?? []) if (!lang || normalize(b.language) === lang) codes.add(b.eventCode);
    }
    // Movie page unavailable or lists nothing: fall back to the movie's own code.
    if (!codes.size && spec.movie?.eventCode && !info) codes.add(spec.movie.eventCode);

    const base: Omit<Observation, 'shows' | 'openDates' | 'listedDates' | 'scannedDates' | 'fetches'> = {
      scope: 'city',
      regionSlug: spec.regionSlug,
      movieInfo: info,
      venuesSeen: [],
    };
    if (!codes.size) {
      return { ...base, shows: [], openDates: [], listedDates: [], scannedDates: [], noShowsAnywhere: true, fetches: this.bms.loadCount - before };
    }

    const slug = spec.movie?.slug ?? info?.slug ?? 'movie';
    const days: EventDay[] = [];
    const open = new Set<string>();
    const listed = new Set<string>();
    let anyShows = false;

    for (const code of [...codes].slice(0, MAX_EVENTS)) {
      const key = { code, slug, regionSlug: spec.regionSlug };
      const first = await this.bms.eventDay(key, targets[0] ?? DateCode.today(), { fresh: true });
      const seen = new Map<string, EventDay>([[first.servedDate, first]]);
      for (const d of first.dates) (d.open ? open : listed).add(d.dateCode);
      if (first.noShows) continue;
      anyShows = true;
      if (!first.dateChanged) days.push(first);
      else if (!targets.length) days.push(first); // served day is a real open day; useful when any date will do

      let loaded = 0;
      for (const d of targets) {
        if (seen.has(d) || !first.dates.some((x) => x.dateCode === d && x.open)) continue;
        if (loaded++ >= this.opts.maxDays) break;
        const day = await this.bms.eventDay(key, d, { fresh: true });
        seen.set(day.servedDate, day);
        if (!day.dateChanged) days.push(day);
      }
    }

    const venues = new Map<string, VenueRef>();
    const shows: ObservedShow[] = [];
    for (const day of days) {
      // "English  •  MS - Infinity Vision" → language + format of this event
      const [language, dimension] = (day.formatLabel ?? '').split('•').map((s) => s.trim());
      for (const vs of day.venues) {
        venues.set(vs.venue.code, vs.venue);
        for (const show of vs.shows) {
          shows.push({
            show,
            movie: { groupCode: info?.groupCode ?? spec.movie?.groupCode ?? undefined, title: info?.title || spec.movie?.title || day.title },
            variant: { eventCode: day.eventCode, name: `${day.title} (${day.formatLabel ?? ''})`, language: language || undefined, dimension: dimension || undefined, slug },
            venue: vs.venue,
          });
        }
      }
    }
    return {
      ...base,
      shows,
      openDates: [...open].sort(),
      listedDates: [...listed].filter((d) => !open.has(d)).sort(),
      scannedDates: [...new Set(days.map((d) => d.servedDate))].sort(),
      noShowsAnywhere: !anyShows,
      venuesSeen: [...venues.values()],
      fetches: this.bms.loadCount - before,
    };
  }
}
