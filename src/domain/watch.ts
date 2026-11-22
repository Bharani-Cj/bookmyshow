/**
 * Watch vocabulary shared by the engine and the UI.
 */
import type { DateCode } from './bms';

export const WATCH_KINDS = ['BOOKINGS_OPEN', 'DATE_OPEN', 'SEATS_AVAILABLE', 'NEW_AT_VENUE'] as const;
export type WatchKindId = (typeof WATCH_KINDS)[number];

export const WATCH_KIND_INFO: Record<
  WatchKindId,
  { title: string; tagline: string; needsMovie: boolean; needsDates: boolean; needsVenue: boolean }
> = {
  BOOKINGS_OPEN: {
    title: 'Bookings open',
    tagline: "Tickets aren't on sale yet. Ring me the moment the first show is bookable.",
    needsMovie: true,
    needsDates: false,
    needsVenue: false,
  },
  DATE_OPEN: {
    title: 'My day opens',
    tagline: "Bookings are open, but not for the day I want. Ring me when that day opens.",
    needsMovie: true,
    needsDates: true,
    needsVenue: false,
  },
  SEATS_AVAILABLE: {
    title: 'Seats free up',
    tagline: 'The show is sold out or nearly full. Ring me when seats come back.',
    needsMovie: true,
    needsDates: false,
    needsVenue: false,
  },
  NEW_AT_VENUE: {
    title: 'New at the theatre',
    tagline: 'Ring me whenever the theatre adds a new movie, format or day.',
    needsMovie: false,
    needsDates: false,
    needsVenue: true,
  },
};

/** Outcome of one check. Ordered roughly from "nothing yet" to "go book now". */
export const WATCH_STATUSES = [
  'PENDING',
  'NOT_OPEN',
  'DATE_NOT_OPEN',
  'NOT_AT_VENUE',
  'FORMAT_MISSING',
  'SOLD_OUT',
  'AVAILABLE',
  'BASELINE',
  'NO_CHANGE',
  'NEW_SHOWS',
  'EXPIRED',
  'BLOCKED',
  'ERROR',
] as const;
export type WatchStatus = (typeof WATCH_STATUSES)[number];

export type StatusTone = 'neutral' | 'waiting' | 'warn' | 'good' | 'bad';

export const STATUS_INFO: Record<WatchStatus, { label: string; tone: StatusTone }> = {
  PENDING: { label: 'Not checked yet', tone: 'neutral' },
  NOT_OPEN: { label: 'Not open yet', tone: 'waiting' },
  DATE_NOT_OPEN: { label: 'Day not open', tone: 'waiting' },
  NOT_AT_VENUE: { label: 'Not at theatre', tone: 'waiting' },
  FORMAT_MISSING: { label: 'Format missing', tone: 'warn' },
  SOLD_OUT: { label: 'Sold out', tone: 'warn' },
  AVAILABLE: { label: 'Open now', tone: 'good' },
  BASELINE: { label: 'Watching', tone: 'neutral' },
  NO_CHANGE: { label: 'No change', tone: 'neutral' },
  NEW_SHOWS: { label: 'New shows', tone: 'good' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  BLOCKED: { label: 'Blocked by BMS', tone: 'bad' },
  ERROR: { label: 'Check failed', tone: 'bad' },
};

/** What a watch looks for — the engine's view of a Watch row. */
export interface WatchSpec {
  id: string;
  name: string;
  kind: WatchKindId;
  regionSlug: string;
  venue?: { code: string; name: string; slug: string } | null;
  movie?: {
    title: string;
    slug?: string | null;
    groupCode?: string | null;
    eventCode?: string | null;
  } | null;
  eventCodes: string[];
  language?: string | null;
  formats: string[];
  dates: DateCode[];
  timeFrom?: string | null;
  timeTo?: string | null;
  seatCategories: string[];
  minShows: number;
  seenKeys: string[];
  baselineAt?: Date | null;
}

/** One show that satisfied the watch, with enough context to render and link it. */
export interface ShowMatch {
  key: string;
  movieTitle: string;
  groupCode?: string;
  eventCode: string;
  variantName: string;
  language?: string;
  dimension?: string;
  venueCode: string;
  venueName: string;
  dateCode: DateCode;
  time: string;
  timeCode: string;
  attributes: string;
  screenName?: string;
  availability: string;
  bookable: boolean;
  minPrice: number | null;
  maxPrice: number | null;
  categories: { name: string; price: number | null; availability: string }[];
  bookingUrl: string;
}

export interface DateFact {
  dateCode: DateCode;
  /** The scope (theatre, or city for city-wide watches) has bookings open for this day. */
  open: boolean;
  /** Shown on BookMyShow's date strip but greyed out. */
  listed?: boolean;
  /** Number of shows of the watched movie on that day (after language filter). */
  movieShows?: number;
}

export interface Evaluation {
  status: WatchStatus;
  summary: string;
  fire: boolean;
  matches: ShowMatch[];
  /** Replacement for watch.seenKeys after this check (undefined = keep). */
  seenKeys?: string[];
  baseline?: boolean;
  dateFacts: DateFact[];
  expired?: boolean;
  /** Formats / screens seen for the movie (helps explain FORMAT_MISSING). */
  formatsSeen?: string[];
}
