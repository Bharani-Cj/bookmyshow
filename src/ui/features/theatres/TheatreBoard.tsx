'use client';

import clsx from 'clsx';
import { ArrowLeft, RefreshCw, Star } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BmsLinks, splitVenueName, type MovieAtVenue } from '@/domain/bms';
import { DateCode } from '@/domain/DateCode';
import type { TheatreDTO } from '@/domain/dto';
import { api } from '../../api';
import { isBrandedScreen, Poster, ShowtimePill, showPrice } from '../../components/cinema';
import { Button, Chip, LinkButton, Notice, Spinner } from '../../components/ui';
import { Fmt } from '../../format';

export function TheatreBoard({ code, name: initialName, date, regionSlug, defaultVenueCode }: { code: string; name?: string; date?: string; regionSlug: string; defaultVenueCode: string | null }) {
  const [day, setDay] = useState(date ?? DateCode.today());
  const [t, setT] = useState<TheatreDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [format, setFormat] = useState<string | null>(null);
  const [isDefault, setIsDefault] = useState(defaultVenueCode === code);

  const load = useCallback(
    async (d: string, fresh = false) => {
      setLoading(true);
      setError(null);
      try {
        setT(await api.theatre(code, d, fresh));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [code],
  );

  useEffect(() => {
    void load(day);
    const u = new URL(window.location.href);
    u.searchParams.set('date', day);
    window.history.replaceState(null, '', u);
  }, [day, load]);

  const venue = t?.venue;
  const name = venue?.name ?? t?.day.venue.name ?? (initialName && initialName !== code ? initialName : code);
  const n = splitVenueName(name);
  const served = t?.day.servedDate;
  const swapped = t && served !== t.day.requestedDate;

  const formats = useMemo(() => [...new Set(t?.day.movies.flatMap((m) => m.variants.flatMap((v) => v.shows.flatMap((s) => [s.attributes, isBrandedScreen(s.screenName, s.attributes) ? s.screenName : ''])))?.filter(Boolean) ?? [])].sort(), [t]);
  const movies = useMemo(() => {
    const all = t?.day.movies ?? [];
    if (!format) return all;
    return all
      .map((m) => ({ ...m, variants: m.variants.map((v) => ({ ...v, shows: v.shows.filter((s) => s.attributes === format || s.screenName === format) })).filter((v) => v.shows.length) }))
      .filter((m) => m.variants.length);
  }, [t, format]);

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6">
      <Link href="/theatres" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Theatres
      </Link>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="display text-[44px] font-extrabold sm:text-[60px]">{n.name}</h1>
          <p className="text-ink-2">{venue?.address ?? n.area}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={isDefault ? 'secondary' : 'ghost'}
            onClick={async () => {
              await api.saveSettings({ defaultVenueCode: code });
              setIsDefault(true);
            }}
            disabled={isDefault}
          >
            <Star className={clsx('size-4', isDefault && 'fill-current')} aria-hidden /> {isDefault ? 'Your theatre' : 'Make my theatre'}
          </Button>
          <Button onClick={() => load(day, true)} busy={loading} aria-label="Reload from BookMyShow">
            {!loading ? <RefreshCw className="size-4" aria-hidden /> : null} Reload
          </Button>
          <LinkButton href={`/watches/new?kind=NEW_AT_VENUE&venue=${code}`} variant="primary">
            Ring me for anything new here
          </LinkButton>
        </div>
      </header>

      {t?.day.showDates.length ? (
        <nav aria-label="Days" className="strip flex gap-1.5 overflow-x-auto pb-2">
          {t.day.showDates.map((d) => {
            const on = d.dateCode === served;
            return (
              <button
                key={d.dateCode}
                type="button"
                aria-current={on ? 'date' : undefined}
                onClick={() => setDay(d.dateCode)}
                disabled={!d.open}
                className={clsx('flex w-14 shrink-0 flex-col items-center rounded-lg py-1.5', on ? 'bg-ink text-paper' : 'bg-surface shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1.5px_var(--line-strong)]', !d.open && 'opacity-40')}
              >
                <span className="text-[11px]">{DateCode.weekday(d.dateCode)}</span>
                <span className="display text-[22px] font-bold">{+d.dateCode.slice(6)}</span>
                <span className="text-[11px]">{DateCode.month(d.dateCode)}</span>
              </button>
            );
          })}
        </nav>
      ) : null}

      {swapped ? (
        <Notice tone="warn">
          {n.name} hasn&apos;t opened {Fmt.day(t!.day.requestedDate)} yet, so BookMyShow shows {Fmt.day(served!)} instead.{' '}
          <Link className="font-semibold underline" href={`/watches/new?kind=DATE_OPEN&venue=${code}&date=${t!.day.requestedDate}`}>
            Ring me when {Fmt.dayShort(t!.day.requestedDate)} opens
          </Link>
        </Notice>
      ) : null}
      {error ? <Notice tone="bad">{error}</Notice> : null}

      {formats.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-ink-2">Screen</span>
          <Chip on={!format} onClick={() => setFormat(null)}>
            All
          </Chip>
          {formats.map((f) => (
            <Chip key={f} on={format === f} onClick={() => setFormat(format === f ? null : f)}>
              {f}
            </Chip>
          ))}
        </div>
      ) : null}

      {loading && !t ? (
        <p className="flex items-center gap-2 text-ink-3">
          <Spinner /> Reading {n.name} from BookMyShow…
        </p>
      ) : null}

      <ul className="flex flex-col divide-y divide-line">
        {movies.map((m) => (
          <MovieShows key={m.groupCode ?? m.title} m={m} code={code} regionSlug={regionSlug} format={format} />
        ))}
      </ul>
      {t && !movies.length ? <p className="text-ink-3">No shows {format ? `in ${format} ` : ''}on this day.</p> : null}
      {t ? <p className="text-[13px] text-ink-3">Read from BookMyShow {Fmt.ago(t.fetchedAt)}. Tap a time to open it there.</p> : null}
    </main>
  );
}

function MovieShows({ m, code, regionSlug, format }: { m: MovieAtVenue; code: string; regionSlug: string; format: string | null }) {
  const img = m.variants.find((v) => v.imageCode)?.imageCode;
  const poster = img ? BmsLinks.poster(img) : undefined;
  const v0 = m.variants.find((v) => v.slug) ?? m.variants[0];
  const ring = new URLSearchParams({
    kind: 'BOOKINGS_OPEN',
    venue: code,
    title: m.title,
    ...(m.groupCode ? { group: m.groupCode } : {}),
    ...(v0?.slug ? { slug: v0.slug } : {}),
    ...(v0?.eventCode ? { event: v0.eventCode } : {}),
    ...(poster ? { poster } : {}),
    ...(format ? { format } : {}),
  });
  return (
    <li className="flex flex-col gap-4 py-6 sm:flex-row">
      <Poster src={poster} title={m.title} className="w-20 self-start" />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="display text-[30px] font-bold">{m.title}</h2>
            <p className="text-[13px] text-ink-3">{[m.censor, m.genre?.replace(/,/g, ', ')].filter(Boolean).join('. ')}</p>
          </div>
          <LinkButton href={`/watches/new?${ring}`} size="sm">
            Ring me for this
          </LinkButton>
        </div>
        {m.variants.map((v) => (
          <div key={v.eventCode} className="flex flex-col gap-2">
            <p className="text-sm font-medium text-ink-2">{[v.language, v.dimension].filter(Boolean).join(', ')}</p>
            <div className="flex flex-wrap gap-2">
              {v.shows.map((s) => (
                <ShowtimePill
                  key={s.sessionId}
                  time={s.time}
                  attributes={s.attributes}
                  screenName={s.screenName}
                  availability={s.availability}
                  bookable={s.bookable}
                  price={showPrice(s)}
                  href={BmsLinks.eventShowtimes(regionSlug, v.slug ?? 'movie', v.eventCode, s.dateCode)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </li>
  );
}
