'use client';

import clsx from 'clsx';
import { Star } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { splitVenueName } from '@/domain/bms';
import type { SettingsDTO, VenueDTO } from '@/domain/dto';
import { api } from '../../api';
import { Button, Input, Notice } from '../../components/ui';
import { Fmt } from '../../format';
import { useAction } from '../../hooks';

export function TheatreDirectory({ initial, settings }: { initial: VenueDTO[]; settings: SettingsDTO }) {
  const [venues, setVenues] = useState(initial);
  const [link, setLink] = useState('');
  const [q, setQ] = useState('');
  const { pending, run, error } = useAction();
  const city = settings.regionSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const needle = q.trim().toLowerCase();
  const list = venues.filter((v) => !needle || v.name.toLowerCase().includes(needle));

  const find = () => run('find', async () => setVenues(await api.findTheatres()));
  const add = () =>
    run('add', async () => {
      const r = await api.resolve(link);
      if (r.type !== 'venue') throw new Error('That is a movie link. Paste a theatre link (…/cinemas/…/buytickets/CODE/…).');
      setVenues((vs) => [...vs.filter((v) => v.code !== r.venue.code), r.venue]);
      setLink('');
    });
  const fav = async (v: VenueDTO) => {
    const next = await api.favoriteTheatre(v.code, !v.isFavorite);
    setVenues((vs) => vs.map((x) => (x.code === v.code ? next : x)));
  };

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="display text-[44px] font-extrabold sm:text-[60px]">Theatres in {city}</h1>
        <p className="max-w-prose text-ink-2">
          Theatres are added as Ticket Bell sees them on BookMyShow. Star the ones you go to; starred theatres come first when you build an alert.
        </p>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <Button variant="primary" busy={pending === 'find'} onClick={find}>
          Find theatres in {city}
        </Button>
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (link.trim()) void add();
          }}
        >
          <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Or paste a theatre link from BookMyShow" aria-label="Theatre link" />
          <Button type="submit" busy={pending === 'add'}>
            Add
          </Button>
        </form>
      </div>
      {pending === 'find' ? <p className="text-sm text-ink-3">Reading a few popular movies&apos; showtimes to collect every theatre. This takes about 15 seconds.</p> : null}
      {error ? <Notice tone="bad">{error}</Notice> : null}

      {venues.length > 8 ? <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter theatres" aria-label="Filter theatres" className="max-w-sm" /> : null}

      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((v) => {
          const n = splitVenueName(v.name);
          return (
            <li key={v.code} className="flex items-center gap-2 rounded-xl bg-surface p-1 shadow-[inset_0_0_0_1px_var(--line)]">
              <Link href={`/theatres/${v.code}`} className="flex min-w-0 flex-1 flex-col rounded-lg px-3 py-2 hover:bg-paper">
                <span className="truncate font-semibold">
                  {n.name}
                  {settings.defaultVenueCode === v.code ? <span className="ml-2 text-[12px] font-medium text-ink-3">your theatre</span> : null}
                </span>
                <span className="truncate text-[13px] text-ink-3" suppressHydrationWarning>{n.area || v.code}. Seen {Fmt.ago(v.lastSeenAt)}.</span>
              </Link>
              <button type="button" onClick={() => fav(v)} aria-pressed={v.isFavorite} aria-label={v.isFavorite ? `Unstar ${n.name}` : `Star ${n.name}`} className="grid size-10 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-paper hover:text-ink">
                <Star className={clsx('size-4', v.isFavorite && 'fill-current text-fast')} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
