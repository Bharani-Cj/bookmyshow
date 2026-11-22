import {
  availabilityFromStatus,
  type MovieAtVenue,
  type Show,
  type ShowDate,
  type VenueDay,
  type VenueRef,
} from '@/domain/bms';
import { StateParser, type Json, type ParseContext } from './StateParser';

/**
 * Theatre page: /cinemas/{city}/{venue-slug}/buytickets/{venueCode}/{date}
 * → every movie (grouped by event group, split into language/format variants) with
 * showtimes, screens, seat categories and prices, plus the days the theatre has shows for.
 */
export class VenueShowtimesParser extends StateParser<VenueDay> {
  readonly slices = ['venueShowtimesFunctionalApi'];

  parse(state: Record<string, unknown>, ctx: ParseContext): VenueDay {
    const data = this.query(state, 'venueShowtimesFunctionalApi', 'getShowtimesByVenue-');
    const sd = data?.showDetailsTransformed ?? {};
    const venueBlock: Json = sd.Venues ?? {};

    let showcase: Json = null;
    try {
      showcase = this.query(state, 'venueShowtimesFunctionalApi', 'getVenueShowcaseDetails-')?.data;
    } catch {
      /* optional */
    }

    const fromUrl = StateParser.venueFromUrl(ctx.finalUrl) ?? StateParser.venueFromUrl(ctx.url);
    const venue: VenueRef = {
      code: StateParser.str(venueBlock.VenueCode) ?? fromUrl?.code ?? '',
      name: StateParser.str(venueBlock.VenueName) ?? StateParser.str(showcase?.venueName) ?? '',
      slug: fromUrl?.slug,
      regionSlug: fromUrl?.regionSlug,
      address: StateParser.str(showcase?.venueAddress) ?? StateParser.str(venueBlock.VenueAdd),
      latitude: StateParser.num(showcase?.latitude ?? venueBlock.VenueLat) ?? undefined,
      longitude: StateParser.num(showcase?.longitude ?? venueBlock.VenueLong) ?? undefined,
    };

    const showDates: ShowDate[] = (data?.ShowDatesArray ?? []).map((d: Json) => ({
      dateCode: String(d.DateCode),
      label: String(d.DispDate ?? d.DateCode),
      open: !d.isDisabled,
    }));

    const servedDate = StateParser.str(sd.Date) ?? ctx.requestedDate ?? '';
    const requestedDate = ctx.requestedDate ?? servedDate;
    const dateOpen =
      servedDate === requestedDate && showDates.some((d) => d.dateCode === requestedDate && d.open);

    const movies: MovieAtVenue[] = (sd.Event ?? []).map((ev: Json) => ({
      groupCode: StateParser.str(ev.EventGroup),
      title: StateParser.str(ev.EventTitle) ?? '',
      censor: StateParser.str(ev.EventCensor),
      genre: StateParser.str(ev.EventGenre),
      variants: (ev.ChildEvents ?? []).map((c: Json) => ({
        eventCode: String(c.EventCode),
        name: StateParser.str(c.EventName) ?? '',
        language: StateParser.str(c.EventLanguage),
        dimension: StateParser.str(c.EventDimension),
        slug: StateParser.str(c.EventUrl),
        imageCode: StateParser.str(c.EventImageCode),
        shows: (c.ShowTimes ?? []).map((s: Json) => VenueShowtimesParser.show(s)),
      })),
    }));

    return { venue, requestedDate, servedDate, dateOpen, showDates, movies, url: ctx.url, finalUrl: ctx.finalUrl };
  }

  private static show(s: Json): Show {
    const availability = availabilityFromStatus(s.AvailStatus);
    return {
      sessionId: String(s.SessionId),
      dateCode: String(s.ShowDateCode),
      time: String(s.ShowTime ?? ''),
      timeCode: String(s.ShowTimeCode ?? ''),
      attributes: StateParser.str(s.Attributes) ?? '',
      screenName: StateParser.str(s.ScreenName),
      availability,
      bookable: availability !== 'SOLD_OUT' && availability !== 'UNKNOWN',
      minPrice: StateParser.num(s.MinPrice),
      maxPrice: StateParser.num(s.MaxPrice),
      categories: (s.Categories ?? []).map((c: Json) => ({
        name: StateParser.str(c.PriceDesc) ?? '',
        price: StateParser.num(c.CurPrice),
        availability: availabilityFromStatus(c.AvailStatus),
      })),
    };
  }
}
