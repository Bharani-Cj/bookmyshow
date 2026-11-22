import { splitVenueName } from '@/domain/bms';
import type { Evaluation, ShowMatch, WatchKindId, WatchSpec } from '@/domain/watch';
import { DateCode } from '@/domain/DateCode';
import type { Observation } from '../Observation';
import { WatchCondition } from './WatchCondition';

/**
 * "Ring me when it's bookable": the first time matching, bookable shows appear.
 * With re-arm on, it rings again only for shows it hasn't rung for.
 */
export class BookingsOpenCondition extends WatchCondition {
  readonly kind: WatchKindId = 'BOOKINGS_OPEN';

  evaluate(spec: WatchSpec, obs: Observation): Evaluation {
    if (this.isExpired(spec)) return { ...this.base('EXPIRED', 'Every chosen day is in the past.', spec, obs, []), expired: true };

    const lad = this.ladder(spec, obs);
    if (!lad.ok) return this.base(lad.status, lad.summary, spec, obs, lad.movieShows);

    const bookable = lad.candidates.filter((o) => o.show.bookable);
    if (bookable.length < Math.max(1, spec.minShows)) {
      const status = bookable.length ? 'AVAILABLE' : 'SOLD_OUT';
      const summary = bookable.length
        ? `Only ${bookable.length} matching show(s) — waiting for ${spec.minShows}.`
        : `${lad.candidates.length} matching show(s) are listed but sold out.`;
      return { ...this.base(status, summary, spec, obs, lad.movieShows), matches: this.sortMatches(lad.candidates.map((o) => this.toMatch(o, spec.regionSlug))) };
    }

    const seen = new Set(spec.seenKeys);
    const matches = this.sortMatches(bookable.map((o) => this.toMatch(o, spec.regionSlug)));
    const fresh = matches.filter((m) => !seen.has(m.key));
    return {
      ...this.base('AVAILABLE', this.openSummary(spec, obs, matches), spec, obs, lad.movieShows),
      fire: fresh.length > 0,
      matches: fresh.length ? fresh : matches,
      seenKeys: WatchCondition.capKeys([...spec.seenKeys, ...fresh.map((m) => m.key)]),
    };
  }

  protected openSummary(spec: WatchSpec, obs: Observation, matches: ShowMatch[]): string {
    const days = [...new Set(matches.map((m) => m.dateCode))];
    const first = matches.filter((m) => m.dateCode === days[0]).map((m) => m.time).slice(0, 4).join(', ');
    const fmt = spec.formats.length ? ` ${spec.formats.join('/')}` : '';
    const where = obs.scope === 'venue' ? this.where(spec, obs) : `${new Set(matches.map((m) => m.venueCode)).size} theatre(s)`;
    return `${this.title(spec, obs)}${fmt} is OPEN at ${where}: ${DateCode.label(days[0])} ${first}${days.length > 1 ? ` (+${days.length - 1} more day${days.length > 2 ? 's' : ''})` : ''}.`;
  }
}

/** Same rule, but the user picked specific days that aren't open yet. */
export class DateOpenCondition extends BookingsOpenCondition {
  override readonly kind: WatchKindId = 'DATE_OPEN';
}

/**
 * "Ring me when seats free up": matching shows are listed; ring for each one that turns
 * bookable (optionally in chosen seat categories). A show that sells out again and comes back
 * rings again.
 */
export class SeatsAvailableCondition extends WatchCondition {
  readonly kind: WatchKindId = 'SEATS_AVAILABLE';

  override get stopEarly() {
    return false;
  }

  evaluate(spec: WatchSpec, obs: Observation): Evaluation {
    if (this.isExpired(spec)) return { ...this.base('EXPIRED', 'Every chosen day is in the past.', spec, obs, []), expired: true };
    const lad = this.ladder(spec, obs);
    if (!lad.ok) return this.base(lad.status, lad.summary, spec, obs, lad.movieShows);

    const m = this.matcher(spec);
    const available = lad.candidates.filter((o) => m.seats(o.show));
    const cats = spec.seatCategories.length ? ` in ${spec.seatCategories.join('/')}` : '';
    if (!available.length) {
      return {
        ...this.base('SOLD_OUT', `All ${lad.candidates.length} matching show(s) are sold out${cats}.`, spec, obs, lad.movieShows),
        matches: this.sortMatches(lad.candidates.map((o) => this.toMatch(o, spec.regionSlug))),
        seenKeys: [],
      };
    }
    const seen = new Set(spec.seenKeys);
    const matches = this.sortMatches(available.map((o) => this.toMatch(o, spec.regionSlug)));
    const fresh = matches.filter((x) => !seen.has(x.key));
    return {
      ...this.base('AVAILABLE', `Seats available${cats} for ${matches.length} show(s) at ${this.where(spec, obs)}.`, spec, obs, lad.movieShows),
      fire: fresh.length > 0,
      matches: fresh.length ? fresh : matches,
      // Only remember shows that are available *now*, so sold-out → available rings again.
      seenKeys: WatchCondition.capKeys(matches.map((x) => x.key)),
    };
  }
}

/**
 * "Ring me for anything new at this theatre": the first check records a baseline of
 * (movie variant × day); later checks ring for combinations that weren't there before.
 */
export class NewAtVenueCondition extends WatchCondition {
  readonly kind: WatchKindId = 'NEW_AT_VENUE';

  override get stopEarly() {
    return false;
  }

  evaluate(spec: WatchSpec, obs: Observation): Evaluation {
    const m = this.matcher(spec);
    const where = obs.venue ? splitVenueName(obs.venue.name).name : this.where(spec, obs);
    const shows = obs.shows.filter((o) => m.movie(o) && m.language(o) && m.format(o) && m.time(o));
    const keyOf = (o: (typeof shows)[number]) => `${o.movie.groupCode ?? o.movie.title}|${o.variant.eventCode}|${o.show.dateCode}`;
    const keys = [...new Set(shows.map(keyOf))];
    const facts = this.dateFacts(spec, obs, shows);

    if (!spec.baselineAt) {
      const movies = new Set(shows.map((o) => o.movie.groupCode ?? o.movie.title)).size;
      return {
        status: 'BASELINE',
        summary: `Baseline: ${movies} movie(s) across ${DateCode.summarize(obs.scannedDates)} at ${where}. Anything new will ring.`,
        fire: false,
        matches: [],
        seenKeys: WatchCondition.capKeys(keys),
        baseline: true,
        dateFacts: facts,
      };
    }

    const seen = new Set(spec.seenKeys);
    const fresh = new Set(keys.filter((k) => !seen.has(k)));
    const matches = this.sortMatches(shows.filter((o) => fresh.has(keyOf(o))).map((o) => this.toMatch(o, spec.regionSlug)));
    if (!fresh.size) {
      return { status: 'NO_CHANGE', summary: `Nothing new at ${where} (checked ${DateCode.summarize(obs.scannedDates)}).`, fire: false, matches: [], dateFacts: facts };
    }
    const titles = [...new Set(matches.map((x) => x.movieTitle))];
    return {
      status: 'NEW_SHOWS',
      summary: `New at ${where}: ${titles.slice(0, 3).join(', ')}${titles.length > 3 ? ` +${titles.length - 3}` : ''} — ${DateCode.summarize(matches.map((x) => x.dateCode))}.`,
      fire: true,
      matches,
      seenKeys: WatchCondition.capKeys([...spec.seenKeys, ...fresh]),
      dateFacts: facts,
    };
  }
}

export class ConditionFactory {
  static for(kind: WatchKindId): WatchCondition {
    switch (kind) {
      case 'BOOKINGS_OPEN':
        return new BookingsOpenCondition();
      case 'DATE_OPEN':
        return new DateOpenCondition();
      case 'SEATS_AVAILABLE':
        return new SeatsAvailableCondition();
      case 'NEW_AT_VENUE':
        return new NewAtVenueCondition();
    }
  }
}
