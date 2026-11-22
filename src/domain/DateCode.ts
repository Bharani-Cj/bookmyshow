/**
 * BookMyShow identifies days with "date codes" (yyyymmdd) in India time.
 * All helpers here work in Asia/Kolkata regardless of the server's timezone.
 */
export type DateCodeString = string;

const IST_OFFSET_MIN = 5.5 * 60;
const DATE_CODE_RE = /^(\d{4})(\d{2})(\d{2})$/;

export class DateCode {
  static isValid(code: string): boolean {
    const m = DATE_CODE_RE.exec(code);
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }

  /** Today in India, e.g. "20261122". */
  static today(now: Date = new Date()): DateCodeString {
    return DateCode.fromDate(new Date(now.getTime() + IST_OFFSET_MIN * 60_000), true);
  }

  /** `shifted` = the date has already been moved into IST wall-clock (read UTC fields). */
  static fromDate(d: Date, shifted = false): DateCodeString {
    const y = shifted ? d.getUTCFullYear() : d.getFullYear();
    const m = (shifted ? d.getUTCMonth() : d.getMonth()) + 1;
    const day = shifted ? d.getUTCDate() : d.getDate();
    return `${y}${String(m).padStart(2, '0')}${String(day).padStart(2, '0')}`;
  }

  /** "2026-11-22" → "20261122" (also accepts a date code). */
  static fromIso(iso: string): DateCodeString {
    return iso.replaceAll('-', '').slice(0, 8);
  }

  static toIso(code: DateCodeString): string {
    return `${code.slice(0, 4)}-${code.slice(4, 6)}-${code.slice(6, 8)}`;
  }

  static addDays(code: DateCodeString, days: number): DateCodeString {
    const d = DateCode.toUtcDate(code);
    d.setUTCDate(d.getUTCDate() + days);
    return DateCode.fromDate(d, true);
  }

  static toUtcDate(code: DateCodeString): Date {
    return new Date(Date.UTC(+code.slice(0, 4), +code.slice(4, 6) - 1, +code.slice(6, 8)));
  }

  static isPast(code: DateCodeString, now: Date = new Date()): boolean {
    return code < DateCode.today(now);
  }

  /** "Sun, 22 Nov" */
  static label(code: DateCodeString, opts: { year?: boolean } = {}): string {
    if (!DateCode.isValid(code)) return code;
    return DateCode.toUtcDate(code).toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(opts.year ? { year: 'numeric' } : {}),
      timeZone: 'UTC',
    });
  }

  /** "Sun" */
  static weekday(code: DateCodeString): string {
    return DateCode.toUtcDate(code).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
  }

  /** "Nov" */
  static month(code: DateCodeString): string {
    return DateCode.toUtcDate(code).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  }

  /** "22 Nov" */
  static short(code: DateCodeString): string {
    if (!DateCode.isValid(code)) return code;
    return DateCode.toUtcDate(code).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  }

  /** Compact human list: "22–26 Nov, 16 Dec". */
  static summarize(codes: DateCodeString[]): string {
    const sorted = [...new Set(codes)].filter(DateCode.isValid).sort();
    if (!sorted.length) return 'none';
    const runs: DateCodeString[][] = [];
    for (const c of sorted) {
      const last = runs.at(-1);
      if (last && DateCode.addDays(last.at(-1)!, 1) === c) last.push(c);
      else runs.push([c]);
    }
    return runs
      .map((r) => {
        if (r.length === 1) return DateCode.short(r[0]);
        const a = r[0];
        const b = r.at(-1)!;
        return a.slice(0, 6) === b.slice(0, 6)
          ? `${+a.slice(6)}–${DateCode.short(b)}`
          : `${DateCode.short(a)} – ${DateCode.short(b)}`;
      })
      .join(', ');
  }
}

/** "1955" or "19:55" → minutes after midnight. */
export function timeToMinutes(t: string): number | null {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(t.trim());
  if (!m) return null;
  return +m[1] * 60 + +m[2];
}
