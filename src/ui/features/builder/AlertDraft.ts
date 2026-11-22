import { AlertComposer } from '@/domain/AlertComposer';
import { splitVenueName } from '@/domain/bms';
import { DateCode } from '@/domain/DateCode';
import type { ContactDTO, SettingsDTO, WatchDTO } from '@/domain/dto';
import { Phone } from '@/domain/phone';
import { WatchInputSchema, type WatchInput } from '@/domain/schemas';
import { WATCH_KIND_INFO, type ShowMatch, type WatchKindId } from '@/domain/watch';
import { Fmt } from '../../format';

export interface DraftVenue {
  code: string;
  name: string;
  slug: string;
}

export interface DraftMovie {
  title: string;
  slug?: string;
  eventCode?: string;
  groupCode?: string;
  posterUrl?: string;
  censor?: string;
  releaseDate?: string;
  languages: string[];
  variants: { eventCode: string; language?: string; dimension?: string; name?: string; slug?: string }[];
  /** Days with shows at the chosen theatre (when picked from the theatre). */
  dates: string[];
  formats: string[];
  /** City-wide checks need the BookMyShow movie page (slug + code). */
  hasMoviePage: boolean;
}

interface Values {
  kind: WatchKindId;
  regionSlug: string;
  venue: DraftVenue | null;
  movie: DraftMovie | null;
  language: string | null;
  formats: string[];
  dates: string[];
  timeFrom: string | null;
  timeTo: string | null;
  seatCategories: string[];
  checkEverySec: number;
  repeatEverySec: number;
  maxRepeats: number;
  rearm: boolean;
  desktopAlarm: boolean;
  note: string;
  recipientIds: string[];
  customName: string | null;
}

type ListKey = 'formats' | 'dates' | 'seatCategories' | 'recipientIds';

const SAMPLE_TIMES = [
  { time: '07:55 PM', code: '1955', availability: 'ALMOST_FULL' },
  { time: '11:30 PM', code: '2330', availability: 'AVAILABLE' },
];

/**
 * The alert builder's state and rules, kept out of React: immutable, so every edit returns a
 * new draft. Components render it; this class decides names, summaries, validation and the
 * WhatsApp preview.
 */
export class AlertDraft {
  private constructor(readonly v: Values) {}

  static blank(settings: SettingsDTO, venue: DraftVenue | null, contacts: ContactDTO[]): AlertDraft {
    return new AlertDraft({
      kind: 'BOOKINGS_OPEN',
      regionSlug: settings.regionSlug,
      venue,
      movie: null,
      language: null,
      formats: [],
      dates: [],
      timeFrom: null,
      timeTo: null,
      seatCategories: [],
      checkEverySec: settings.defaults.checkEverySec,
      repeatEverySec: settings.defaults.repeatEverySec,
      maxRepeats: settings.defaults.maxRepeats,
      rearm: false,
      desktopAlarm: false,
      note: '',
      recipientIds: contacts.filter((c) => c.isDefault).map((c) => c.id),
      customName: null,
    });
  }

  static fromWatch(w: WatchDTO): AlertDraft {
    return new AlertDraft({
      kind: w.kind,
      regionSlug: w.regionSlug,
      venue: w.venue ?? null,
      movie: w.movieTitle
        ? {
            title: w.movieTitle,
            slug: w.movieSlug ?? undefined,
            eventCode: w.movieEventCode ?? undefined,
            groupCode: w.movieGroupCode ?? undefined,
            posterUrl: w.posterUrl ?? undefined,
            languages: w.language ? [w.language] : [],
            variants: w.eventCodes.map((eventCode) => ({ eventCode })),
            dates: [],
            formats: [],
            hasMoviePage: Boolean(w.movieSlug && w.movieEventCode),
          }
        : null,
      language: w.language ?? null,
      formats: w.formats,
      dates: w.dates.filter((d) => !DateCode.isPast(d)),
      timeFrom: w.timeFrom ?? null,
      timeTo: w.timeTo ?? null,
      seatCategories: w.seatCategories,
      checkEverySec: w.checkEverySec,
      repeatEverySec: w.repeatEverySec,
      maxRepeats: w.maxRepeats,
      rearm: w.rearm,
      desktopAlarm: w.desktopAlarm,
      note: w.note ?? '',
      recipientIds: w.recipients.map((r) => r.id),
      customName: w.name,
    });
  }

  with(patch: Partial<Values>): AlertDraft {
    const next = { ...this.v, ...patch };
    // Changing the movie resets filters that only made sense for the old one.
    if (patch.movie !== undefined && patch.movie?.title !== this.v.movie?.title) {
      next.language = patch.movie?.languages.length === 1 ? patch.movie.languages[0] : null;
    }
    if (patch.kind === 'NEW_AT_VENUE') next.rearm = true;
    return new AlertDraft(next);
  }

  toggle(key: ListKey, value: string): AlertDraft {
    const list = this.v[key];
    const next = list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
    return this.with({ [key]: key === 'dates' ? next.sort() : next } as Partial<Values>);
  }

  get info() {
    return WATCH_KIND_INFO[this.v.kind];
  }

  /** Movie step is required for movie alerts, optional for "new at theatre". */
  get movieOptional(): boolean {
    return !this.info.needsMovie;
  }

  get cityName(): string {
    return this.v.regionSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  get whereLabel(): string {
    return this.v.venue ? splitVenueName(this.v.venue.name).name : `any theatre in ${this.cityName}`;
  }

  get autoName(): string {
    const fmt = this.v.formats.length ? `${this.v.formats.join('/')} ` : '';
    const where = this.v.venue ? splitVenueName(this.v.venue.name).name : this.cityName;
    const day = this.v.dates.length ? ` on ${DateCode.summarize(this.v.dates)}` : '';
    if (this.v.kind === 'NEW_AT_VENUE') return `${this.v.movie ? `${this.v.movie.title} ` : 'Anything '}${fmt}new at ${where}`;
    const what = this.v.movie?.title ?? 'Movie';
    const lead = this.v.kind === 'SEATS_AVAILABLE' ? 'Seats for ' : '';
    return `${lead}${what} ${fmt}at ${where}${day}`.replace(/\s+/g, ' ').trim();
  }

  get name(): string {
    return this.v.customName?.trim() || this.autoName;
  }

  toInput(): WatchInput {
    const m = this.v.movie;
    return {
      name: this.name,
      kind: this.v.kind,
      regionSlug: this.v.regionSlug,
      venueCode: this.v.venue?.code ?? null,
      movieTitle: m?.title ?? null,
      movieSlug: m?.slug ?? null,
      movieEventCode: m?.eventCode ?? null,
      movieGroupCode: m?.groupCode ?? null,
      eventCodes: [],
      posterUrl: m?.posterUrl ?? null,
      language: this.v.language,
      formats: this.v.formats,
      dates: this.v.dates,
      timeFrom: this.v.timeFrom,
      timeTo: this.v.timeTo,
      seatCategories: this.v.kind === 'SEATS_AVAILABLE' ? this.v.seatCategories : [],
      checkEverySec: this.v.checkEverySec,
      repeatEverySec: this.v.repeatEverySec,
      maxRepeats: this.v.maxRepeats,
      rearm: this.v.rearm,
      desktopAlarm: this.v.desktopAlarm,
      note: this.v.note.trim() || null,
      recipientIds: this.v.recipientIds,
    };
  }

  errors(): Record<string, string> {
    const r = WatchInputSchema.safeParse(this.toInput());
    const out: Record<string, string> = {};
    if (!r.success) for (const i of r.error.issues) out[String(i.path[0] ?? 'form')] ??= i.message;
    return out;
  }

  /** Plain-English summary of what will happen. */
  sentence(contacts: ContactDTO[]): string {
    const who = contacts.filter((c) => this.v.recipientIds.includes(c.id));
    const to = who.length ? who.map((c) => c.name || Phone.mask(c.phone)).join(' and ') : 'your default numbers';
    const fmt = this.v.formats.length ? ` in ${this.v.formats.join(' or ')}` : '';
    const lang = this.v.language ? ` (${this.v.language})` : '';
    const days = this.v.dates.length ? ` on ${DateCode.summarize(this.v.dates)}` : '';
    const time = this.v.timeFrom || this.v.timeTo ? `, between ${this.v.timeFrom ?? '00:00'} and ${this.v.timeTo ?? '23:59'}` : '';
    const movie = this.v.movie?.title ?? 'your movie';
    const trigger = {
      BOOKINGS_OPEN: `${movie}${lang}${fmt} becomes bookable at ${this.whereLabel}${days}${time}`,
      DATE_OPEN: `${this.whereLabel} opens ${this.v.dates.length ? DateCode.summarize(this.v.dates) : 'your day'} for ${movie}${lang}${fmt}${time}`,
      SEATS_AVAILABLE: `seats${this.v.seatCategories.length ? ` in ${this.v.seatCategories.join('/')}` : ''} free up for ${movie}${fmt} at ${this.whereLabel}${days}${time}`,
      NEW_AT_VENUE: `${this.whereLabel} adds ${this.v.movie ? `new days for ${movie}` : 'a new movie, format or day'}${fmt}`,
    }[this.v.kind];
    const stop = this.v.maxRepeats ? `for up to ${this.v.maxRepeats} reminders` : 'until someone replies OK';
    return `Checks BookMyShow every ${Fmt.every(this.v.checkEverySec)}. When ${trigger}, it messages ${to} on WhatsApp and repeats every ${Fmt.every(this.v.repeatEverySec)} ${stop}.`;
  }

  /** The exact message layout, with example showtimes. */
  preview(appUrl: string, canReply: boolean): string {
    const composer = new AlertComposer(appUrl);
    const day = this.v.dates[0] ?? this.v.movie?.dates[0] ?? DateCode.addDays(DateCode.today(), 5);
    const fmt = this.v.formats[0] ?? this.v.movie?.formats[0] ?? '4K DOLBY ATMOS';
    const venueName = this.v.venue?.name ?? `Sample Cinemas: ${this.cityName}`;
    const matches: ShowMatch[] = SAMPLE_TIMES.map((t, i) => ({
      key: `sample-${i}`,
      movieTitle: this.v.movie?.title ?? 'New movie',
      eventCode: 'ET00000000',
      variantName: '',
      venueCode: this.v.venue?.code ?? 'SAMPLE',
      venueName,
      dateCode: day,
      time: t.time,
      timeCode: t.code,
      attributes: fmt,
      availability: t.availability,
      bookable: true,
      minPrice: 300,
      maxPrice: 300,
      categories: [{ name: this.v.seatCategories[0] ?? 'ELITE', price: 300, availability: t.availability }],
      bookingUrl: `https://in.bookmyshow.com/movies/${this.v.regionSlug}/${this.v.movie?.slug ?? 'movie'}/buytickets/…/${day}`,
    }));
    const c = composer.compose(
      { kind: this.v.kind, name: this.name, movieTitle: this.v.movie?.title, formats: this.v.formats, venueName: this.v.venue?.name ?? null, regionSlug: this.v.regionSlug, note: this.v.note || null },
      { status: 'AVAILABLE', summary: '', fire: true, matches, dateFacts: [] },
    );
    return composer.render({ body: c.body, ackCode: '4821', token: 'xxxxxxxx', maxRepeats: this.v.maxRepeats }, 1, canReply);
  }
}
