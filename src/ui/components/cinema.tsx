'use client';

import clsx from 'clsx';
import { BellRing, Clapperboard } from 'lucide-react';
import type { Show } from '@/domain/bms';
import { DateCode } from '@/domain/DateCode';
import { STATUS_INFO, type DateFact, type ShowMatch, type WatchStatus } from '@/domain/watch';
import { AVAIL_VAR, Fmt } from '../format';

const TONE_STYLE: Record<string, string> = {
  neutral: 'bg-ink/8 text-ink-2',
  waiting: 'bg-fast/15 text-fast',
  warn: 'bg-full/15 text-full',
  good: 'bg-avail/15 text-avail',
  bad: 'bg-ring/12 text-ring',
};

export function StatusPill({ status, ringing }: { status: WatchStatus; ringing?: boolean }) {
  if (ringing) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-ring px-2.5 py-0.5 text-[13px] font-semibold text-on-ring">
        <BellRing className="bell-swing size-3.5" aria-hidden /> Ringing
      </span>
    );
  }
  const info = STATUS_INFO[status] ?? STATUS_INFO.PENDING;
  return <span className={clsx('inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-semibold', TONE_STYLE[info.tone])}>{info.label}</span>;
}

/** A showtime the way a lobby board shows it: big condensed time, coloured by seats left. */
export function ShowtimePill({
  time,
  attributes,
  screenName,
  availability,
  bookable,
  href,
  price,
  compact,
}: {
  time: string;
  attributes?: string;
  screenName?: string;
  availability: string;
  bookable: boolean;
  href?: string;
  price?: string;
  compact?: boolean;
}) {
  const t = Fmt.time(time);
  const color = AVAIL_VAR[availability] ?? AVAIL_VAR.UNKNOWN;
  const label = `${time}${attributes ? `, ${attributes}` : ''}${screenName ? `, ${screenName}` : ''}, ${Fmt.availability(availability)}`;
  const content = (
    <>
      <span className="flex items-baseline gap-0.5">
        <span className={clsx('display font-bold', compact ? 'text-[22px]' : 'text-[26px]')} style={{ color: bookable ? color : undefined }}>
          {t.hm}
        </span>
        <span className="text-[11px] font-semibold text-ink-3">{t.ampm}</span>
      </span>
      {!compact && attributes ? (
        <span className="max-w-[9rem] truncate text-[11px] font-medium text-ink-2">{isBrandedScreen(screenName, attributes) ? `${attributes}, ${screenName} screen` : attributes}</span>
      ) : null}
      {!compact && price ? <span className="text-[11px] text-ink-3">{price}</span> : null}
    </>
  );
  const cls = clsx(
    'flex flex-col items-start rounded-lg bg-surface px-2.5 pb-1.5 pt-1 transition-colors',
    bookable ? 'hover:bg-paper' : 'opacity-55',
  );
  const style = { boxShadow: `inset 0 0 0 1.5px ${bookable ? color : 'var(--line)'}` };
  return href && bookable ? (
    <a href={href} target="_blank" rel="noreferrer" aria-label={`${label} — open on BookMyShow`} className={cls} style={style}>
      {content}
    </a>
  ) : (
    <span aria-label={label} className={cls} style={style}>
      {content}
    </span>
  );
}

/** "EPIQ", "IMAX" are worth showing; "SCREEN 3" isn't. */
export function isBrandedScreen(screenName?: string, attributes?: string): screenName is string {
  return Boolean(screenName && screenName !== attributes && !/^(screen|audi|scr)\s*\d+$/i.test(screenName.trim()));
}

export function showPrice(s: Pick<Show, 'minPrice' | 'maxPrice'>): string {
  if (!s.minPrice) return '';
  return s.maxPrice && s.maxPrice !== s.minPrice ? `${Fmt.price(s.minPrice)}–${Fmt.price(s.maxPrice)}` : Fmt.price(s.minPrice);
}

/** Matches grouped by day, as showtime pills. */
export function MatchBoard({ matches, max = 30 }: { matches: ShowMatch[]; max?: number }) {
  const byDay = new Map<string, ShowMatch[]>();
  for (const m of matches.slice(0, max)) byDay.set(m.dateCode, [...(byDay.get(m.dateCode) ?? []), m]);
  return (
    <div className="flex flex-col gap-4">
      {[...byDay].map(([day, list]) => (
        <div key={day} className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-ink">{Fmt.day(day)}</p>
          {[...new Set(list.map((m) => m.venueCode))].map((v) => (
            <div key={v} className="flex flex-col gap-1.5">
              {new Set(list.map((m) => m.venueCode)).size > 1 ? <p className="text-[13px] text-ink-3">{Fmt.venue(list.find((m) => m.venueCode === v)!.venueName)}</p> : null}
              <div className="flex flex-wrap gap-2">
                {list
                  .filter((m) => m.venueCode === v)
                  .map((m) => (
                    <ShowtimePill key={m.key} time={m.time} attributes={m.attributes} screenName={m.screenName} availability={m.availability} bookable={m.bookable} href={m.bookingUrl} price={showPrice(m)} />
                  ))}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function Poster({ src, title, className }: { src?: string | null; title: string; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" className={clsx('aspect-[2/3] shrink-0 rounded-md bg-line object-cover', className)} />
  ) : (
    <span aria-hidden className={clsx('grid aspect-[2/3] shrink-0 place-items-center rounded-md bg-ink/8 text-ink-3', className)} title={title}>
      <Clapperboard className="size-5" />
    </span>
  );
}

/** Days strip: which of the watched days are open (filled), listed but closed (outlined), or unknown. */
export function DayFacts({ facts }: { facts: DateFact[] }) {
  if (!facts.length) return null;
  return (
    <ul className="strip flex gap-1.5 overflow-x-auto pb-1" aria-label="Days">
      {facts.map((f) => (
        <li
          key={f.dateCode}
          title={f.open ? (f.movieShows ? `${f.movieShows} show(s) of this movie` : 'Open') : f.listed ? 'Listed, not open yet' : 'Not open yet'}
          className={clsx(
            'flex min-w-[3.25rem] flex-col items-center rounded-lg px-2 py-1 text-center',
            f.open ? (f.movieShows ? 'bg-avail/15 text-ink' : 'bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--line-strong)]') : 'text-ink-3 shadow-[inset_0_0_0_1px_var(--line)] [background:repeating-linear-gradient(-45deg,transparent_0_5px,var(--line)_5px_6px)]',
          )}
        >
          <span className="text-[11px]">{DateCode.weekday(f.dateCode)}</span>
          <span className="display text-lg font-bold">{f.dateCode.slice(6)}</span>
          <span className="text-[10px]">{f.open ? (f.movieShows ? `${f.movieShows} shows` : 'open') : 'closed'}</span>
        </li>
      ))}
    </ul>
  );
}
