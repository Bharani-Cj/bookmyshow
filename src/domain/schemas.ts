/** Input validation shared by the alert builder (client) and the API (server). */
import { z } from 'zod';
import { WATCH_KINDS, WATCH_KIND_INFO } from './watch';

const dateCode = z.string().regex(/^\d{8}$/, 'Use yyyymmdd');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');
const trimmed = z.string().trim();

export const WatchInputSchema = z
  .object({
    name: trimmed.min(1, 'Give the alert a name').max(120),
    kind: z.enum(WATCH_KINDS),
    regionSlug: trimmed.min(2).max(60).default('coimbatore'),
    venueCode: trimmed.max(12).nullish(),
    movieTitle: trimmed.max(200).nullish(),
    movieSlug: trimmed.max(200).nullish(),
    movieEventCode: z.string().regex(/^ET\d+$/).nullish(),
    movieGroupCode: z.string().regex(/^EG\d+$/).nullish(),
    eventCodes: z.array(z.string().regex(/^ET\d+$/)).max(20).default([]),
    posterUrl: z.string().url().nullish(),
    language: trimmed.max(40).nullish(),
    formats: z.array(trimmed.min(1).max(40)).max(10).default([]),
    dates: z.array(dateCode).max(31).default([]),
    timeFrom: hhmm.nullish(),
    timeTo: hhmm.nullish(),
    seatCategories: z.array(trimmed.min(1).max(40)).max(10).default([]),
    minShows: z.number().int().min(1).max(20).default(1),
    checkEverySec: z.number().int().min(60, 'Check at most once a minute').max(86_400).default(300),
    repeatEverySec: z.number().int().min(30, 'Repeat at most every 30 seconds').max(86_400).default(120),
    maxRepeats: z.number().int().min(0).max(1000).default(0),
    rearm: z.boolean().default(false),
    desktopAlarm: z.boolean().default(false),
    note: trimmed.max(300).nullish(),
    recipientIds: z.array(z.string()).max(20).default([]),
  })
  .superRefine((v, ctx) => {
    const info = WATCH_KIND_INFO[v.kind];
    const hasMovie = Boolean(v.movieTitle || v.movieGroupCode || v.movieEventCode);
    if (info.needsMovie && !hasMovie) ctx.addIssue({ code: 'custom', path: ['movieTitle'], message: 'Pick a movie' });
    if (info.needsDates && !v.dates.length) ctx.addIssue({ code: 'custom', path: ['dates'], message: 'Pick at least one day' });
    if (info.needsVenue && !v.venueCode) ctx.addIssue({ code: 'custom', path: ['venueCode'], message: 'Pick a theatre' });
    if (!v.venueCode && !hasMovie) ctx.addIssue({ code: 'custom', path: ['venueCode'], message: 'Pick a theatre or a movie' });
    if (!v.venueCode && hasMovie && !(v.movieSlug && v.movieEventCode) && !v.eventCodes.length)
      ctx.addIssue({ code: 'custom', path: ['movieTitle'], message: 'City-wide alerts need the movie picked from BookMyShow (paste its link)' });
    if (v.timeFrom && v.timeTo && v.timeFrom > v.timeTo) ctx.addIssue({ code: 'custom', path: ['timeTo'], message: 'End time is before start time' });
  });

export type WatchInput = z.input<typeof WatchInputSchema>;
export type WatchInputParsed = z.output<typeof WatchInputSchema>;

export const WatchPatchSchema = z.object({ state: z.enum(['ACTIVE', 'PAUSED']) });

export const ContactInputSchema = z.object({
  name: trimmed.min(1, 'Name required').max(80),
  phone: trimmed.min(6, 'Phone required').max(30),
  isDefault: z.boolean().default(true),
});

export const SettingsInputSchema = z.object({
  regionSlug: trimmed.min(2).max(60).regex(/^[a-z0-9-]+$/, 'Use the city slug from BookMyShow URLs, e.g. coimbatore').optional(),
  defaultVenueCode: trimmed.max(12).nullable().optional(),
  defaultCountryCode: z.string().regex(/^\d{1,3}$/).optional(),
  defaults: z
    .object({
      checkEverySec: z.number().int().min(60).max(86_400),
      repeatEverySec: z.number().int().min(30).max(86_400),
      maxRepeats: z.number().int().min(0).max(1000),
    })
    .partial()
    .optional(),
});

export const ResolveLinkSchema = z.object({ url: trimmed.min(10).max(2000) });

/** Parse any BookMyShow movie link: /movies/{city}/{slug}/{ET…} or …/buytickets/{ET…}/{date}. */
export function parseBmsMovieUrl(input: string): { regionSlug: string; slug: string; eventCode: string; dateCode?: string } | null {
  const m = /bookmyshow\.com\/(?:[a-z-]+\/)?movies\/([^/?#]+)\/([^/?#]+)\/(?:buytickets\/)?(ET\d+)(?:\/(\d{8}))?/i.exec(input);
  return m ? { regionSlug: m[1].toLowerCase(), slug: m[2].toLowerCase(), eventCode: m[3].toUpperCase(), dateCode: m[4] } : null;
}

/** Parse a theatre link: /cinemas/{city}/{slug}/buytickets/{CODE}/… */
export function parseBmsVenueUrl(input: string): { regionSlug: string; slug: string; code: string } | null {
  const m = /bookmyshow\.com\/cinemas\/([^/?#]+)\/([^/?#]+)\/buytickets\/([A-Z0-9]+)/i.exec(input);
  return m ? { regionSlug: m[1].toLowerCase(), slug: m[2].toLowerCase(), code: m[3].toUpperCase() } : null;
}
