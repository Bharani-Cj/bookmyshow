import { BmsLinks, type BookableFormat, type MovieInfo } from '@/domain/bms';
import { StateParser, type Json, type ParseContext } from './StateParser';

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

/**
 * Movie page: /movies/{city}/{slug}/{eventCode}
 * → release date, whether "Book tickets" is live, and the event code of every
 * language/format that's bookable in the city (e.g. English · MS - Infinity Vision → ET00526287).
 */
export class SynopsisParser extends StateParser<MovieInfo> {
  readonly slices = ['synopsisMoviesApi'];

  parse(state: Record<string, unknown>, ctx: ParseContext): MovieInfo {
    const dyn = this.query(state, 'synopsisMoviesApi', 'fetchSynopsisInitDynamic-');
    let secondary: Json = null;
    try {
      secondary = this.query(state, 'synopsisMoviesApi', 'fetchSynopsisSecondary-');
    } catch {
      /* optional */
    }

    const ev: Json = StateParser.find(dyn, (o) => typeof o?.eventDefaultCode === 'string') ?? {};
    const cta: Json = StateParser.find(dyn, (o) => o?.ctaType === 'bookTickets' && o?.meta?.options);

    const bookable: BookableFormat[] = [];
    for (const opt of cta?.meta?.options ?? []) {
      for (const f of opt?.formats ?? []) {
        if (!f?.eventCode || f.eventCode === '*') continue;
        bookable.push({
          language: String(f.language ?? opt.language ?? ''),
          dimension: String(f.dimension ?? ''),
          eventCode: String(f.eventCode),
        });
      }
    }

    const iso = SynopsisParser.releaseIso(
      StateParser.find(secondary, (o) => typeof o?.releaseDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(o.releaseDate))
        ?.releaseDate ?? ev.releaseDate,
    );
    const releaseText = StateParser.find(dyn, (o) => typeof o?.primaryInfo === 'string' && /releas/i.test(o.primaryInfo))
      ?.primaryInfo as string | undefined;
    const poster =
      (ev.eventImageCode ? BmsLinks.poster(String(ev.eventImageCode)) : undefined) ??
      StateParser.find(dyn, (o) => typeof o?.bannerImageUrl === 'string')?.bannerImageUrl ??
      StateParser.find(dyn, (o) => typeof o?.imageUrl === 'string' && /portrait|thumbnail/.test(o.imageUrl))?.imageUrl;

    const slug = /\/movies\/[^/]+\/([^/]+)\/ET/i.exec(ctx.finalUrl)?.[1];
    return {
      eventCode: String(ev.eventCode ?? ev.eventDefaultCode ?? ''),
      groupCode: StateParser.str(ev.eventGroupCode),
      title: StateParser.str(ev.eventGroupName) ?? StateParser.str(ev.eventName) ?? '',
      slug,
      censor: StateParser.str(ev.eventCensor),
      genres: String(ev.eventGenre ?? '').split('|').filter(Boolean),
      languages: (ev.eventLanguage ?? []).map((l: string) => SynopsisParser.titleCase(l)),
      dimensions: String(ev.eventDimension ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      releaseDate: iso,
      releaseText,
      bookButton: Boolean(ev.bookButton) && bookable.length > 0,
      bookable,
      posterUrl: poster,
    };
  }

  /** "2026-12-17T00:00:00" | "Dec 17, 2026" → "2026-12-17" */
  private static releaseIso(v: unknown): string | undefined {
    if (typeof v !== 'string' || !v) return undefined;
    const iso = /^(\d{4}-\d{2}-\d{2})/.exec(v);
    if (iso) return iso[1];
    const m = /^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})/.exec(v.trim());
    if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${MONTHS[m[1].toLowerCase()]}-${m[2].padStart(2, '0')}`;
    return undefined;
  }

  private static titleCase(s: string): string {
    return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  }
}
