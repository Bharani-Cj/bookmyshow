import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EventShowtimesParser } from '@/server/bms/parsers/EventShowtimesParser';
import { ExploreParser } from '@/server/bms/parsers/ExploreParser';
import { SynopsisParser } from '@/server/bms/parsers/SynopsisParser';
import { VenueShowtimesParser } from '@/server/bms/parsers/VenueShowtimesParser';

type Fixture = { url: string; finalUrl: string; requestedDate?: string; state: Record<string, unknown> };
const load = (name: string): Fixture => JSON.parse(readFileSync(join(__dirname, 'fixtures', `${name}.json`), 'utf8'));
const ctx = (f: Fixture) => ({ url: f.url, finalUrl: f.finalUrl, requestedDate: f.requestedDate });

describe('EventShowtimesParser', () => {
  const parser = new EventShowtimesParser();

  it('reads venues, shows and the date strip for an open day', () => {
    const f = load('event-open');
    const day = parser.parse(f.state, ctx(f));
    expect(day.eventCode).toBe('ET00504901');
    expect(day.servedDate).toBe('20261122');
    expect(day.dateChanged).toBe(false);
    expect(day.venues.length).toBeGreaterThan(10);
    const broadway = day.venues.find((v) => v.venue.code === 'BWCB')!;
    expect(broadway.venue.slug).toBe('broadway-cinemas-coimbatore');
    const epiq = broadway.shows.filter((s) => s.attributes === 'EPIQ');
    expect(epiq.map((s) => s.time)).toContain('07:55 PM');
    expect(epiq[0].categories[0]).toMatchObject({ name: 'ELITE', price: 300 });
    expect(day.dates.filter((d) => d.open).map((d) => d.dateCode)).toContain('20261122');
  });

  it('detects that BookMyShow swapped an unopened day for the first open one', () => {
    const f = load('event-date-fallback');
    const day = parser.parse(f.state, ctx(f));
    expect(day.requestedDate).toBe('20261127');
    expect(day.servedDate).toBe('20261122');
    expect(day.dateChanged).toBe(true);
    const nov27 = day.dates.find((d) => d.dateCode === '20261127');
    expect(nov27).toMatchObject({ open: false });
    // every show on the page belongs to the served day, not the requested one
    expect(day.venues.flatMap((v) => v.shows).every((s) => s.dateCode === '20261122')).toBe(true);
  });

  it('recognises an event with no bookings at all', () => {
    const f = load('event-no-shows');
    const day = parser.parse(f.state, ctx(f));
    expect(day.noShows?.code).toBe('1a.6b.1103');
    expect(day.venues).toHaveLength(0);
    expect(day.dates.every((d) => !d.open)).toBe(true);
  });

  it('reads a format-specific event (EPIQ variant has its own event code)', () => {
    const f = load('event-format-variant');
    const day = parser.parse(f.state, ctx(f));
    expect(day.eventCode).toBe('ET00526287');
    expect(day.formatLabel).toContain('Infinity Vision');
    expect(day.venues.map((v) => v.venue.code)).toEqual(['BWCB']);
  });
});

describe('VenueShowtimesParser', () => {
  const parser = new VenueShowtimesParser();

  it('lists every movie, variant and show at the theatre', () => {
    const f = load('venue-today');
    const day = parser.parse(f.state, ctx(f));
    expect(day.venue).toMatchObject({ code: 'BWCB', name: 'Broadway Cinemas: Coimbatore', slug: 'broadway-cinemas-coimbatore' });
    expect(day.venue.address).toMatch(/Avinashi/);
    expect(day.dateOpen).toBe(true);
    const mole = day.movies.find((m) => m.groupCode === 'EG00501898')!;
    expect(mole.title).toBe('O.M Operation Mole');
    const shows = mole.variants.flatMap((v) => v.shows);
    expect(shows.some((s) => s.attributes === 'EPIQ')).toBe(true);
    expect(shows[0].categories.length).toBeGreaterThan(0);
    expect(day.showDates.length).toBeGreaterThan(3);
  });

  it('groups format variants under one event group', () => {
    const f = load('venue-advance');
    const day = parser.parse(f.state, ctx(f));
    expect(day.servedDate).toBe('20261218');
    const avengers = day.movies.find((m) => /Avengers/.test(m.title))!;
    expect(avengers.groupCode).toBe('EG00437704');
    const v = avengers.variants.find((x) => x.eventCode === 'ET00526287')!;
    expect(v.shows.every((s) => s.screenName === 'EPIQ')).toBe(true);
  });

  it('marks a redirected (no-shows) day as not open', () => {
    const f = load('venue-redirect');
    const day = parser.parse(f.state, ctx(f));
    expect(day.requestedDate).toBe('20261126');
    expect(day.servedDate).toBe('20261122');
    expect(day.dateOpen).toBe(false);
  });
});

describe('SynopsisParser', () => {
  it('reads release date, group and bookable formats', () => {
    const f = load('synopsis');
    const info = new SynopsisParser().parse(f.state, ctx(f));
    expect(info).toMatchObject({ eventCode: 'ET00439706', groupCode: 'EG00437704', title: 'Avengers: Doomsday', releaseDate: '2026-12-17', slug: 'avengers-doomsday' });
    expect(info.bookable.map((b) => b.eventCode)).toContain('ET00526287');
    expect(info.languages).toContain('English');
  });
});

describe('ExploreParser', () => {
  it('reads now-showing cards', () => {
    const f = load('explore-now');
    const cards = new ExploreParser('now').parse(f.state, ctx(f));
    const mole = cards.find((c) => c.eventCode === 'ET00504901')!;
    expect(mole).toMatchObject({ slug: 'om-operation-mole', section: 'now' });
    expect(cards.length).toBeGreaterThan(10);
    expect(cards.find((c) => c.title === 'Ramayana')?.groupCode).toBe('EG00449671');
  });

  it('reads upcoming cards', () => {
    const f = load('explore-upcoming');
    const cards = new ExploreParser('upcoming').parse(f.state, ctx(f));
    expect(cards.length).toBeGreaterThan(3);
    expect(cards.every((c) => /^ET\d+$/.test(c.eventCode))).toBe(true);
  });
});
