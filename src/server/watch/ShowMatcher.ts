import type { SeatCategory, Show } from '@/domain/bms';
import type { WatchSpec } from '@/domain/watch';
import { timeToMinutes } from '@/domain/DateCode';
import type { ObservedShow } from './Observation';

/** "4K Dolby-Atmos" → "4KDOLBYATMOS" so user-typed formats match BookMyShow's spelling. */
export const normalize = (s: string | null | undefined) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Applies a watch's filters (movie, language, format, date, time, seat category) to shows.
 * Each predicate is separate so conditions can explain *which* filter failed.
 */
export class ShowMatcher {
  private readonly title: string;
  private readonly formats: string[];
  private readonly seatCats: string[];
  private readonly from: number | null;
  private readonly to: number | null;

  constructor(private readonly spec: WatchSpec) {
    this.title = normalize(spec.movie?.title);
    this.formats = spec.formats.map(normalize).filter(Boolean);
    this.seatCats = spec.seatCategories.map(normalize).filter(Boolean);
    this.from = spec.timeFrom ? timeToMinutes(spec.timeFrom) : null;
    this.to = spec.timeTo ? timeToMinutes(spec.timeTo) : null;
  }

  movie(o: ObservedShow): boolean {
    const m = this.spec.movie;
    if (!m) return true;
    if (this.spec.eventCodes.includes(o.variant.eventCode)) return true;
    if (m.eventCode && m.eventCode === o.variant.eventCode) return true;
    if (m.groupCode && o.movie.groupCode) return m.groupCode === o.movie.groupCode;
    // No group code on one side — fall back to the title.
    const t = normalize(o.movie.title);
    return Boolean(this.title) && (t === this.title || t.startsWith(this.title) || this.title.startsWith(t));
  }

  language(o: ObservedShow): boolean {
    if (!this.spec.language) return true;
    const want = normalize(this.spec.language);
    return normalize(o.variant.language) === want || normalize(o.variant.name).includes(want);
  }

  /** Any of the wanted formats appears in the show's attributes, screen, or the variant's format. */
  format(o: ObservedShow): boolean {
    if (!this.formats.length) return true;
    const hay = normalize(`${o.show.attributes} ${o.show.screenName ?? ''} ${o.variant.dimension ?? ''} ${o.variant.name}`);
    return this.formats.some((f) => hay.includes(f));
  }

  date(o: ObservedShow, targetDates: string[]): boolean {
    return !targetDates.length || targetDates.includes(o.show.dateCode);
  }

  time(o: ObservedShow): boolean {
    if (this.from === null && this.to === null) return true;
    const t = timeToMinutes(o.show.timeCode);
    if (t === null) return true;
    if (this.from !== null && t < this.from) return false;
    if (this.to !== null && t > this.to) return false;
    return true;
  }

  /** Show is bookable and (if categories were chosen) one of them still has seats. */
  seats(show: Show): boolean {
    if (!show.bookable) return false;
    if (!this.seatCats.length || !show.categories.length) return true;
    return show.categories.some((c: SeatCategory) => this.seatCategory(c.name) && c.availability !== 'SOLD_OUT');
  }

  seatCategory(name: string): boolean {
    const n = normalize(name);
    return !this.seatCats.length || this.seatCats.some((c) => n.includes(c));
  }

  get hasTimeWindow(): boolean {
    return this.from !== null || this.to !== null;
  }
}
