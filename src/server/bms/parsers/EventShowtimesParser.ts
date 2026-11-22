import {
  availabilityFromStatus,
  type Availability,
  type EventDay,
  type SeatCategory,
  type Show,
  type ShowDate,
  type VenueShows,
} from '@/domain/bms';
import { StateParser, type Json, type ParseContext } from './StateParser';

const SEAT_LAYOUT_AVAIL: Record<string, Availability> = {
  'seat-category-type-sold-out': 'SOLD_OUT',
  'seat-category-type-almost-full': 'ALMOST_FULL',
  'seat-category-type-filling-fast': 'FILLING_FAST',
  'seat-category-type-available': 'AVAILABLE',
};

/**
 * Movie showtimes page: /movies/{city}/{slug}/buytickets/{eventCode}/{date}
 * → which days are open (date strip), and every theatre's shows for the served day.
 *
 * Gotcha handled here: if the requested day isn't open, BookMyShow serves the first open day
 * instead (with a "Your date has been changed" toast). `servedDate` / `dateChanged` expose that,
 * so callers never mistake another day's shows for the one they asked about.
 */
export class EventShowtimesParser extends StateParser<EventDay> {
  readonly slices = ['showtimesFunctionalApi'];

  parse(state: Record<string, unknown>, ctx: ParseContext): EventDay {
    const root = this.query(state, 'showtimesFunctionalApi', 'fetchPrimaryDynamic-');
    const d: Json = root?.data ?? {};
    const add: Json = d.additionalData ?? {};
    const eventCode = String(add.eventCode ?? '');
    const servedDate = String(add.dateCode ?? ctx.requestedDate ?? '');
    const requestedDate = ctx.requestedDate ?? servedDate;

    const dates: ShowDate[] = [];
    let formatLabel: string | undefined;
    for (const w of d.topStickyWidgets ?? []) {
      for (const item of w?.data ?? []) {
        if (typeof item?.id === 'string' && /^\d{8}$/.test(item.id)) {
          dates.push({
            dateCode: item.id,
            label: (item.data ?? []).map((t: Json) => t?.text).filter(Boolean).join(' '),
            open: item.cta?.type === 'dateSelector',
          });
        }
      }
      if (w?.type === 'horizontal-text-list') {
        const txt = w.data?.[0]?.leftText?.data?.[0]?.components?.[0]?.text;
        if (txt) formatLabel = String(txt).replace(/\s+/g, ' ').trim();
      }
    }

    const widgets: Json[] = d.showtimeWidgets ?? [];
    const err = widgets.find((w) => w?.type === 'errorScreen')?.data?.[0];
    const noShows = err
      ? { title: String(err.title ?? ''), message: String(err.message ?? ''), code: StateParser.str(err.errorCode) }
      : undefined;

    const venues: VenueShows[] = [];
    for (const w of widgets) {
      for (const group of w?.data ?? []) {
        for (const card of group?.data ?? []) {
          const code = card?.additionalData?.venueCode;
          if (!code) continue;
          venues.push(EventShowtimesParser.venue(card));
        }
      }
    }

    return {
      eventCode,
      title: StateParser.str(d.header?.title?.text) ?? '',
      formatLabel,
      requestedDate,
      servedDate,
      dateChanged: servedDate !== requestedDate || Boolean(d.toast?.title),
      dates,
      noShows,
      venues,
      url: ctx.url,
      finalUrl: ctx.finalUrl,
    };
  }

  private static venue(card: Json): VenueShows {
    const ad = card.additionalData ?? {};
    const link = StateParser.find(card.header, (o) => typeof o?.redirectionUrl === 'string')?.redirectionUrl;
    const fromUrl = StateParser.venueFromUrl(link);
    const shows: Show[] = [];
    for (const section of card.showtimesSections ?? []) {
      for (const t of section?.showtimes ?? []) shows.push(EventShowtimesParser.show(t));
    }
    return {
      venue: { code: String(ad.venueCode), name: String(ad.venueName ?? ''), slug: fromUrl?.slug, regionSlug: fromUrl?.regionSlug },
      shows,
    };
  }

  private static show(t: Json): Show {
    const ad = t.additionalData ?? {};
    const availability = availabilityFromStatus(ad.availStatus);
    const widgets: Json[] = t.customGestureCTA?.additionalData?.bottomSheetData?.widgets ?? [];
    const categories: SeatCategory[] = widgets
      .filter((w) => typeof w?.layoutId === 'string' && w.layoutId.startsWith('seat-category-type-'))
      .map((w) => ({
        name: StateParser.str(w.variableData?.seatType) ?? '',
        price: StateParser.num(w.variableData?.seatCost),
        availability: SEAT_LAYOUT_AVAIL[w.layoutId] ?? 'UNKNOWN',
      }));
    const prices = categories.map((c) => c.price).filter((p): p is number => p !== null);
    return {
      sessionId: String(ad.sessionId ?? ''),
      dateCode: String(ad.showDateCode ?? ''),
      time: String(ad.showTime ?? t.title ?? ''),
      timeCode: String(ad.showTimeCode ?? ''),
      attributes: StateParser.str(t.screenAttr) ?? StateParser.str(ad.attributes) ?? '',
      availability,
      bookable: t.cta?.type === 'showTimeRedirect' && availability !== 'SOLD_OUT',
      minPrice: prices.length ? Math.min(...prices) : null,
      maxPrice: prices.length ? Math.max(...prices) : null,
      categories,
    };
  }
}
