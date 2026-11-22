import type { DateCode, MovieInfo, Show, VenueRef } from '@/domain/bms';

/** A show plus the movie/variant/theatre it belongs to. */
export interface ObservedShow {
  show: Show;
  movie: { groupCode?: string; title: string };
  variant: { eventCode: string; name: string; language?: string; dimension?: string; slug?: string };
  venue: VenueRef;
}

/** Everything a probe learned from BookMyShow for one check. Conditions turn this into a verdict. */
export interface Observation {
  scope: 'venue' | 'city';
  regionSlug: string;
  venue?: VenueRef;
  shows: ObservedShow[];
  /** Days bookable in scope — theatre: any movie; city: this movie. */
  openDates: DateCode[];
  /** Days on BookMyShow's date strip that are greyed out (city scope only). */
  listedDates: DateCode[];
  /** Days whose shows were actually loaded. */
  scannedDates: DateCode[];
  /** City scope: BookMyShow reports no shows anywhere for the movie. */
  noShowsAnywhere?: boolean;
  movieInfo?: MovieInfo;
  /** Theatres encountered (for the theatre directory). */
  venuesSeen: VenueRef[];
  fetches: number;
}
