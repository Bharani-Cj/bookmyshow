/**
 * BookMyShow domain model, normalised from the server-rendered page state.
 * Pure types + tiny helpers: safe to import from UI and server code.
 */

export type DateCode = string; // yyyymmdd (India time)

/** Seat availability as BookMyShow colours it: grey / orange / yellow / green. */
export type Availability = 'SOLD_OUT' | 'ALMOST_FULL' | 'FILLING_FAST' | 'AVAILABLE' | 'UNKNOWN';

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  SOLD_OUT: 'Sold out',
  ALMOST_FULL: 'Almost full',
  FILLING_FAST: 'Filling fast',
  AVAILABLE: 'Available',
  UNKNOWN: 'Unknown',
};

/** BookMyShow `availStatus`: "0" sold out · "1" almost full · "2" filling fast · "3" available. */
export function availabilityFromStatus(status: string | number | null | undefined): Availability {
  switch (String(status ?? '')) {
    case '0':
      return 'SOLD_OUT';
    case '1':
      return 'ALMOST_FULL';
    case '2':
      return 'FILLING_FAST';
    case '3':
      return 'AVAILABLE';
    default:
      return 'UNKNOWN';
  }
}

export interface SeatCategory {
  name: string; // "ELITE"
  price: number | null;
  availability: Availability;
}

export interface Show {
  sessionId: string;
  dateCode: DateCode;
  time: string; // "07:55 PM"
  timeCode: string; // "1955"
  /** Format / screen attributes: "EPIQ", "4K DOLBY ATMOS", "IMAX Laser 12.1". */
  attributes: string;
  screenName?: string;
  availability: Availability;
  /** BookMyShow would let you open the seat layout right now. */
  bookable: boolean;
  minPrice: number | null;
  maxPrice: number | null;
  categories: SeatCategory[];
}

export interface VenueRef {
  code: string; // BWCB
  name: string;
  slug?: string;
  regionSlug?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
}

/** One language/format of a movie. Each has its own event code (ET…). */
export interface MovieVariant {
  eventCode: string;
  name: string; // "Avengers: Doomsday (MS - Infinity Vision 2D) - English"
  language?: string;
  dimension?: string; // "2D", "IMAX 2D", "MS - Infinity Vision"
  slug?: string;
  imageCode?: string;
  shows: Show[];
}

export interface MovieAtVenue {
  groupCode?: string; // EG…
  title: string;
  censor?: string;
  genre?: string;
  variants: MovieVariant[];
}

export interface ShowDate {
  dateCode: DateCode;
  label: string;
  /** Listed on the date strip but greyed out = not open for booking yet. */
  open: boolean;
}

/** Everything showing at one theatre on one day. */
export interface VenueDay {
  venue: VenueRef;
  requestedDate: DateCode;
  /** BookMyShow silently serves the first open date when the requested one isn't open. */
  servedDate: DateCode;
  /** The requested date itself is open at this venue. */
  dateOpen: boolean;
  /** Days this venue has shows for (any movie). */
  showDates: ShowDate[];
  movies: MovieAtVenue[];
  url: string;
  finalUrl: string;
}

export interface VenueShows {
  venue: VenueRef;
  shows: Show[];
}

/** Every theatre showing one event (language/format) on one day. */
export interface EventDay {
  eventCode: string;
  title: string;
  formatLabel?: string; // "English • MS - Infinity Vision"
  requestedDate: DateCode;
  servedDate: DateCode;
  /** BookMyShow replaced the requested date ("Your date has been changed"). */
  dateChanged: boolean;
  dates: ShowDate[];
  /** No shows at all for this event in the city (the "Uh-oh!" screen). */
  noShows?: { title: string; message: string; code?: string };
  venues: VenueShows[];
  url: string;
  finalUrl: string;
}

export interface BookableFormat {
  language: string;
  dimension: string;
  eventCode: string;
}

/** Synopsis page facts. */
export interface MovieInfo {
  eventCode: string;
  groupCode?: string;
  title: string;
  slug?: string;
  censor?: string;
  genres: string[];
  languages: string[];
  dimensions: string[];
  releaseDate?: string; // yyyy-mm-dd
  releaseText?: string; // "Releasing on 17 Dec, 2026"
  /** "Book tickets" button is enabled. */
  bookButton: boolean;
  /** Language/format combinations bookable in this city right now. */
  bookable: BookableFormat[];
  posterUrl?: string;
}

export interface MovieCard {
  groupCode?: string;
  eventCode: string;
  slug: string;
  title: string;
  censor?: string;
  languages: string[];
  posterUrl?: string;
  section: 'now' | 'upcoming';
}

export const BMS_BASE = 'https://in.bookmyshow.com';

export const BmsLinks = {
  eventShowtimes: (regionSlug: string, movieSlug: string, eventCode: string, date: DateCode) =>
    `${BMS_BASE}/movies/${regionSlug}/${movieSlug}/buytickets/${eventCode}/${date}`,
  venueShowtimes: (regionSlug: string, venueSlug: string, venueCode: string, date: DateCode) =>
    `${BMS_BASE}/cinemas/${regionSlug}/${venueSlug}/buytickets/${venueCode}/${date}`,
  movie: (regionSlug: string, movieSlug: string, eventCode: string) =>
    `${BMS_BASE}/movies/${regionSlug}/${movieSlug}/${eventCode}`,
  seatLayout: (regionSlug: string, eventCode: string, venueCode: string, sessionId: string, date: DateCode) =>
    `${BMS_BASE}/movies/${regionSlug}/seat-layout/${eventCode}/${venueCode}/${sessionId}/${date}`,
  nowShowing: (regionSlug: string) => `${BMS_BASE}/explore/movies-${regionSlug}`,
  upcoming: (regionSlug: string) => `${BMS_BASE}/explore/upcoming-movies-${regionSlug}`,
  /** Portrait thumbnail from an EventImageCode, e.g. "jailer-2-et00518674-1793799981". */
  poster: (imageCode: string) => `https://assets-in.bmscdn.com/iedb/movies/images/mobile/thumbnail/xlarge/${imageCode}.jpg`,
};

/** "Broadway Cinemas: Coimbatore" → { name: "Broadway Cinemas", area: "Coimbatore" } */
export function splitVenueName(name: string): { name: string; area: string } {
  const i = name.indexOf(':');
  return i < 0 ? { name: name.trim(), area: '' } : { name: name.slice(0, i).trim(), area: name.slice(i + 1).trim() };
}
