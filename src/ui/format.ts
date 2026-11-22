import { AVAILABILITY_LABEL, splitVenueName, type Availability } from '@/domain/bms';
import { DateCode } from '@/domain/DateCode';
import { WATCH_KIND_INFO, type WatchKindId } from '@/domain/watch';

/** Display formatting for the UI (no business rules here). */
export class Fmt {
  static ago(iso?: string | null, now = Date.now()): string {
    if (!iso) return 'never';
    const s = Math.round((now - new Date(iso).getTime()) / 1000);
    if (s < 10) return 'just now';
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  static until(iso?: string | null, now = Date.now()): string {
    if (!iso) return '—';
    const s = Math.round((new Date(iso).getTime() - now) / 1000);
    if (s <= 5) return 'now';
    if (s < 60) return `in ${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `in ${m}:${String(s % 60).padStart(2, '0')}`;
    return `in ${Math.floor(m / 60)} h ${m % 60} min`;
  }

  static every(sec: number): string {
    if (sec < 60) return `${sec} seconds`;
    if (sec % 3600 === 0) return sec === 3600 ? 'hour' : `${sec / 3600} hours`;
    const m = Math.round(sec / 60);
    return m === 1 ? 'minute' : `${m} minutes`;
  }

  static clock(iso: string): string {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  }

  static stamp(iso: string): string {
    return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  }

  static day = (code: string) => DateCode.label(code);
  static dayShort = (code: string) => DateCode.short(code);
  static days = (codes: string[]) => DateCode.summarize(codes);

  static venue(name?: string | null): string {
    return name ? splitVenueName(name).name : 'Any theatre';
  }

  static availability(a: string): string {
    return AVAILABILITY_LABEL[a as Availability] ?? a;
  }

  static kind(k: WatchKindId): string {
    return WATCH_KIND_INFO[k].title;
  }

  /** "07:55 PM" → { hm: "7:55", ampm: "PM" } */
  static time(t: string): { hm: string; ampm: string } {
    const m = /^0?(\d{1,2}:\d{2})\s*([AP]M)?/i.exec(t.trim());
    return m ? { hm: m[1], ampm: (m[2] ?? '').toUpperCase() } : { hm: t, ampm: '' };
  }

  static price(n?: number | null): string {
    return n ? `₹${Math.round(n)}` : '';
  }
}

export const STUB_VAR: Record<WatchKindId, string> = {
  BOOKINGS_OPEN: 'var(--stub-open)',
  DATE_OPEN: 'var(--stub-date)',
  SEATS_AVAILABLE: 'var(--stub-seats)',
  NEW_AT_VENUE: 'var(--stub-new)',
};

export const AVAIL_VAR: Record<string, string> = {
  AVAILABLE: 'var(--avail)',
  FILLING_FAST: 'var(--fast)',
  ALMOST_FULL: 'var(--full)',
  SOLD_OUT: 'var(--sold)',
  UNKNOWN: 'var(--ink-3)',
};
