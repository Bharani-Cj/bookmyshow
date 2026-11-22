import type { VenueDay } from '@/domain/bms';
import type { WatchSpec } from '@/domain/watch';
import { DateCode } from '@/domain/DateCode';
import type { Observation, ObservedShow } from '../Observation';
import { ShowMatcher } from '../ShowMatcher';
import { WatchProbe } from './WatchProbe';

/**
 * Theatre-scoped watch (e.g. Broadway Cinemas). Reads the theatre's own showtimes page,
 * which lists *every* movie and format there — so a format that BookMyShow publishes under a
 * separate event code (EPIQ, IMAX…) is still caught.
 *
 * 1. Load the first target day (or today) → also yields the list of days the theatre has shows.
 * 2. Load each remaining target day that the theatre has opened (skipping days it hasn't —
 *    nothing to see there yet), and stop early once something bookable matches.
 */
export class VenueProbe extends WatchProbe {
  async collect(spec: WatchSpec): Promise<Observation> {
    const venue = spec.venue!;
    const key = { code: venue.code, slug: venue.slug, regionSlug: spec.regionSlug };
    const targets = this.targetDates(spec);
    const before = this.bms.loadCount;
    const matcher = new ShowMatcher(spec);

    const first = await this.bms.venueDay(key, targets[0] ?? DateCode.today(), { fresh: true });
    const openDates = first.showDates.filter((d) => d.open).map((d) => d.dateCode);
    const days = new Map<string, VenueDay>([[first.servedDate, first]]);

    // Don't bother loading days before the movie's release (minus a day for previews).
    const info = spec.movie && !targets.length ? await this.movieInfo(spec) : undefined;
    const earliest = info?.releaseDate ? DateCode.addDays(DateCode.fromIso(info.releaseDate), -1) : '';

    const queue = (targets.length ? targets : openDates).filter((d) => openDates.includes(d) && d >= earliest);
    const hit = (day: VenueDay) =>
      this.opts.stopEarly &&
      VenueProbe.showsOf(day).some((o) => matcher.movie(o) && matcher.language(o) && matcher.format(o) && matcher.time(o) && o.show.bookable);

    if (!(hit(first) && (!targets.length || targets.includes(first.servedDate)))) {
      let loaded = 0;
      for (const d of queue) {
        if (days.has(d)) continue;
        if (loaded++ >= this.opts.maxDays) break;
        const day = await this.bms.venueDay(key, d, { fresh: true });
        days.set(day.servedDate, day);
        if (hit(day)) break;
      }
    }

    const scanned = [...days.values()];
    return {
      scope: 'venue',
      regionSlug: spec.regionSlug,
      venue: { ...first.venue, slug: first.venue.slug ?? venue.slug },
      shows: scanned.flatMap((d) => VenueProbe.showsOf(d)),
      openDates,
      listedDates: [],
      scannedDates: scanned.map((d) => d.servedDate).sort(),
      movieInfo: info,
      venuesSeen: [first.venue],
      fetches: this.bms.loadCount - before,
    };
  }

  static showsOf(day: VenueDay): ObservedShow[] {
    const out: ObservedShow[] = [];
    for (const movie of day.movies) {
      for (const v of movie.variants) {
        for (const show of v.shows) {
          out.push({
            show,
            movie: { groupCode: movie.groupCode, title: movie.title },
            variant: { eventCode: v.eventCode, name: v.name, language: v.language, dimension: v.dimension, slug: v.slug },
            venue: day.venue,
          });
        }
      }
    }
    return out;
  }
}
