import { AVAILABILITY_LABEL, splitVenueName, type Availability } from './bms';
import type { Evaluation, ShowMatch, WatchKindId } from './watch';
import { DateCode } from './DateCode';

export interface ComposeInput {
  kind: WatchKindId;
  name: string;
  movieTitle?: string | null;
  formats: string[];
  venueName?: string | null;
  regionSlug: string;
  note?: string | null;
}

export interface ComposedAlert {
  title: string;
  body: string;
  bookingUrl?: string;
  spoken: string;
}

const HEADLINE: Record<WatchKindId, string> = {
  BOOKINGS_OPEN: '🎟️ *Tickets are OPEN!*',
  DATE_OPEN: '📅 *Your day just opened!*',
  SEATS_AVAILABLE: '💺 *Seats are back!*',
  NEW_AT_VENUE: '🆕 *New shows added*',
};

const MAX_DAYS = 4;
const MAX_TIMES = 6;

/** Writes WhatsApp-formatted alert messages (WhatsApp uses *bold* and _italics_). */
export class AlertComposer {
  constructor(private readonly appUrl: string) {}

  ackLink(token: string): string {
    return `${this.appUrl}/ack/${token}`;
  }

  compose(w: ComposeInput, ev: Evaluation): ComposedAlert {
    const matches = ev.matches;
    const venue = w.venueName ? splitVenueName(w.venueName) : null;
    const fmt = w.formats.length ? w.formats.join(' / ') : '';
    const lines: string[] = [HEADLINE[w.kind]];

    if (w.kind === 'NEW_AT_VENUE') {
      lines.push(`📍 ${venue ? `${venue.name}${venue.area ? `, ${venue.area}` : ''}` : w.name}`, '');
      const byMovie = this.group(matches, (m) => `${m.movieTitle}|${m.dimension ?? ''}|${m.language ?? ''}`);
      for (const [key, list] of [...byMovie].slice(0, 6)) {
        const [title, dim, lang] = key.split('|');
        const tag = [lang, dim].filter(Boolean).join(' · ');
        lines.push(`• *${title}*${tag ? ` (${tag})` : ''} — ${DateCode.summarize(list.map((m) => m.dateCode))}`);
      }
      if (byMovie.size > 6) lines.push(`…and ${byMovie.size - 6} more`);
    } else {
      lines.push(`*${w.movieTitle ?? w.name}*${fmt ? ` · ${fmt}` : ''}`);
      if (venue) lines.push(`📍 ${venue.name}${venue.area ? `, ${venue.area}` : ''}`);
      const byDay = this.group(matches, (m) => m.dateCode);
      for (const [day, list] of [...byDay].slice(0, MAX_DAYS)) {
        lines.push('', `📅 *${DateCode.label(day)}*`);
        const byVenue = this.group(list, (m) => m.venueCode);
        for (const vList of byVenue.values()) {
          if (!venue) lines.push(`   _${splitVenueName(vList[0].venueName).name}_`);
          for (const m of vList.slice(0, MAX_TIMES)) lines.push(`   • ${m.time} — ${this.showLine(m)}`);
          if (vList.length > MAX_TIMES) lines.push(`   • +${vList.length - MAX_TIMES} more`);
        }
      }
      if (byDay.size > MAX_DAYS) lines.push('', `…plus ${byDay.size - MAX_DAYS} more day(s)`);
    }

    const bookingUrl = matches[0]?.bookingUrl;
    if (bookingUrl) lines.push('', `👉 Book: ${bookingUrl}`);
    if (w.note) lines.push(`📝 ${w.note}`);

    const city = w.regionSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const where = venue ? `at ${venue.name}` : `in ${city}`;
    const firstDay = matches[0]?.dateCode ? `, ${DateCode.label(matches[0].dateCode)}` : '';
    const title =
      w.kind === 'NEW_AT_VENUE'
        ? `New at ${venue?.name ?? 'the theatre'}: ${[...new Set(matches.map((m) => m.movieTitle))].slice(0, 2).join(', ')}`
        : `${w.movieTitle ?? w.name}${fmt ? ` ${fmt}` : ''} ${w.kind === 'SEATS_AVAILABLE' ? 'seats are back' : 'is open'} ${where}${firstDay}`;
    const spoken =
      w.kind === 'NEW_AT_VENUE'
        ? `New shows at ${venue?.name ?? 'the theatre'}`
        : `${w.movieTitle ?? 'Your movie'} ${fmt} tickets are open ${where}`;

    return { title, body: lines.join('\n'), bookingUrl, spoken };
  }

  /** Final text for one send: body + reminder header + how to stop. */
  render(a: { body: string; ackCode: string; token: string; maxRepeats: number }, attempt: number, canReply: boolean): string {
    const head = attempt > 1 ? `🔁 *Reminder ${attempt - 1}${a.maxRepeats ? ` of ${a.maxRepeats}` : ''}* — not acknowledged yet\n\n` : '';
    const stop = canReply
      ? `Reply *OK* to stop these alerts (or *OK ${a.ackCode}*).\nOr tap: ${this.ackLink(a.token)}`
      : `Tap to stop these alerts: ${this.ackLink(a.token)}`;
    return `${head}${a.body}\n\n${stop}`;
  }

  confirmation(title: string, via: string): string {
    return `✅ Got it — alerts stopped for _${title}_ (${via}). Good luck with the booking! 🍿`;
  }

  blindNotice(name: string, summary: string): string {
    return `⚠️ *Watcher can't read BookMyShow*\n_${name}_\n${summary}\n\nIt will keep retrying with back-off.`;
  }

  private showLine(m: ShowMatch): string {
    const parts = [m.screenName && m.screenName !== m.attributes ? `${m.attributes} · ${m.screenName}` : m.attributes];
    parts.push(AVAILABILITY_LABEL[m.availability as Availability] ?? m.availability);
    const prices = m.categories.length
      ? m.categories.filter((c) => c.price).slice(0, 3).map((c) => `${c.name} ₹${Math.round(c.price!)}`).join(', ')
      : m.minPrice ? `from ₹${Math.round(m.minPrice)}` : '';
    if (prices) parts.push(prices);
    return parts.filter(Boolean).join(' · ');
  }

  private group<T>(list: T[], key: (x: T) => string): Map<string, T[]> {
    const map = new Map<string, T[]>();
    for (const x of list) {
      const k = key(x);
      const arr = map.get(k);
      if (arr) arr.push(x);
      else map.set(k, [x]);
    }
    return map;
  }
}
