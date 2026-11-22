/**
 * Shapes the API returns to the UI. Plain JSON (dates as ISO strings) so the UI never
 * depends on Prisma or server classes.
 */
import type { MovieCard, MovieInfo, VenueDay } from './bms';
import type { DateFact, ShowMatch, WatchKindId, WatchStatus } from './watch';

export type WatchStateId = 'ACTIVE' | 'PAUSED' | 'TRIGGERED' | 'EXPIRED';
export type AlertStatusId = 'RINGING' | 'ACKNOWLEDGED' | 'EXHAUSTED' | 'CANCELLED';

export interface ContactDTO {
  id: string;
  name: string;
  phone: string;
  isDefault: boolean;
}

export interface VenueDTO {
  code: string;
  name: string;
  slug: string;
  regionSlug: string;
  address?: string | null;
  isFavorite: boolean;
  lastSeenAt: string;
}

export interface AlertDTO {
  id: string;
  watchId: string;
  watchName: string;
  status: AlertStatusId;
  title: string;
  body: string;
  bookingUrl?: string | null;
  ackCode: string;
  attempts: number;
  maxRepeats: number;
  repeatEverySec: number;
  nextSendAt?: string | null;
  lastSentAt?: string | null;
  acknowledgedAt?: string | null;
  acknowledgedVia?: string | null;
  createdAt: string;
  deliveries?: DeliveryDTO[];
}

export interface DeliveryDTO {
  id: string;
  phone?: string | null;
  contactName?: string | null;
  channel: string;
  provider: string;
  attempt: number;
  ok: boolean;
  error?: string | null;
  createdAt: string;
}

export interface CheckDTO {
  id: string;
  status: WatchStatus;
  summary: string;
  fetches: number;
  durationMs: number;
  createdAt: string;
  matches?: ShowMatch[];
  dateFacts?: DateFact[];
}

export interface WatchDTO {
  id: string;
  name: string;
  kind: WatchKindId;
  state: WatchStateId;
  regionSlug: string;
  venue?: { code: string; name: string; slug: string } | null;
  movieTitle?: string | null;
  movieSlug?: string | null;
  movieEventCode?: string | null;
  movieGroupCode?: string | null;
  eventCodes: string[];
  posterUrl?: string | null;
  language?: string | null;
  formats: string[];
  dates: string[];
  timeFrom?: string | null;
  timeTo?: string | null;
  seatCategories: string[];
  minShows: number;
  checkEverySec: number;
  repeatEverySec: number;
  maxRepeats: number;
  rearm: boolean;
  desktopAlarm: boolean;
  note?: string | null;
  lastStatus: WatchStatus;
  lastSummary?: string | null;
  lastCheckedAt?: string | null;
  nextCheckAt: string;
  failureStreak: number;
  recipients: ContactDTO[];
  ringing?: AlertDTO | null;
  lastMatches?: ShowMatch[];
  lastDateFacts?: DateFact[];
  createdAt: string;
}

export interface WatchDetailDTO extends WatchDTO {
  checks: CheckDTO[];
  alerts: AlertDTO[];
}

export interface WorkerStatusDTO {
  online: boolean;
  lastBeatAt?: string | null;
  pid?: number;
  startedAt?: string;
  bms?: { loads: number; blocked: number; errors: number };
}

export interface ProviderStatusDTO {
  id: string;
  label: string;
  configured: boolean;
  missing: string[];
  supportsReplies: boolean;
  webhookUrl?: string;
  notes: string[];
}

export interface SettingsDTO {
  regionSlug: string;
  defaultVenueCode: string | null;
  defaultCountryCode: string;
  defaults: { checkEverySec: number; repeatEverySec: number; maxRepeats: number };
}

export interface DashboardDTO {
  worker: WorkerStatusDTO;
  provider: ProviderStatusDTO;
  settings: SettingsDTO;
  watches: WatchDTO[];
  ringing: AlertDTO[];
  recentAlerts: AlertDTO[];
  contacts: ContactDTO[];
  appUrl: string;
}

export interface TheatreDTO {
  venue: VenueDTO | null;
  day: VenueDay;
  fetchedAt: string;
}

export interface MovieSearchDTO {
  atVenue: { groupCode?: string; title: string; censor?: string; posterUrl?: string; variants: { eventCode: string; name: string; language?: string; dimension?: string; slug?: string }[]; dates: string[]; formats: string[] }[];
  listings: MovieCard[];
  listingsFetchedAt?: string | null;
}

export type ResolvedMovieDTO = MovieInfo & { regionSlug: string };
