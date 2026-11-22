import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { VenueDay } from '@/domain/bms';
import type { WatchSpec } from '@/domain/watch';
import { VenueShowtimesParser } from '@/server/bms/parsers/VenueShowtimesParser';
import { ConditionFactory } from '@/server/watch/conditions/ShowtimeConditions';
import type { Observation } from '@/server/watch/Observation';
import { VenueProbe } from '@/server/watch/probes/VenueProbe';

const venueDay = (name: string): VenueDay => {
  const f = JSON.parse(readFileSync(join(__dirname, 'fixtures', `${name}.json`), 'utf8'));
  return new VenueShowtimesParser().parse(f.state, { url: f.url, finalUrl: f.finalUrl, requestedDate: f.requestedDate });
};

const observe = (...days: VenueDay[]): Observation => ({
  scope: 'venue',
  regionSlug: 'coimbatore',
  venue: days[0].venue,
  shows: days.flatMap((d) => VenueProbe.showsOf(d)),
  openDates: days[0].showDates.filter((d) => d.open).map((d) => d.dateCode),
  listedDates: [],
  scannedDates: days.map((d) => d.servedDate),
  venuesSeen: [days[0].venue],
  fetches: days.length,
});

const spec = (over: Partial<WatchSpec>): WatchSpec => ({
  id: 'w1',
  name: 'test',
  kind: 'BOOKINGS_OPEN',
  regionSlug: 'coimbatore',
  venue: { code: 'BWCB', name: 'Broadway Cinemas: Coimbatore', slug: 'broadway-cinemas-coimbatore' },
  movie: null,
  eventCodes: [],
  formats: [],
  dates: [],
  seatCategories: [],
  minShows: 1,
  seenKeys: [],
  ...over,
});

const mole = { title: 'O.M Operation Mole', slug: 'om-operation-mole', groupCode: 'EG00501898', eventCode: 'ET00504901' };
const avengers = { title: 'Avengers: Doomsday', slug: 'avengers-doomsday', groupCode: 'EG00437704', eventCode: 'ET00439706' };

// Fixtures were captured on 22 Nov 2026 (IST); freeze "today" there.
beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-22T06:00:00Z'));
});
afterAll(() => vi.useRealTimers());

describe('BOOKINGS_OPEN at Broadway', () => {
  it('fires for EPIQ shows of a movie that is open', () => {
    const ev = ConditionFactory.for('BOOKINGS_OPEN').evaluate(spec({ movie: mole, formats: ['EPIQ'] }), observe(venueDay('venue-today')));
    expect(ev.status).toBe('AVAILABLE');
    expect(ev.fire).toBe(true);
    expect(ev.matches.every((m) => m.attributes === 'EPIQ' && m.venueCode === 'BWCB')).toBe(true);
    expect(ev.summary).toMatch(/EPIQ is OPEN at Broadway Cinemas/);
    expect(ev.seenKeys?.length).toBe(ev.matches.length);
  });

  it('does not re-fire for shows it already rang for', () => {
    const c = ConditionFactory.for('BOOKINGS_OPEN');
    const obs = observe(venueDay('venue-today'));
    const first = c.evaluate(spec({ movie: mole, formats: ['EPIQ'] }), obs);
    const again = c.evaluate(spec({ movie: mole, formats: ['EPIQ'], seenKeys: first.seenKeys! }), obs);
    expect(again.status).toBe('AVAILABLE');
    expect(again.fire).toBe(false);
  });

  it('explains a missing format', () => {
    const ev = ConditionFactory.for('BOOKINGS_OPEN').evaluate(spec({ movie: mole, formats: ['IMAX'] }), observe(venueDay('venue-today')));
    expect(ev.status).toBe('FORMAT_MISSING');
    expect(ev.fire).toBe(false);
    expect(ev.summary).toMatch(/no IMAX yet/);
  });

  it('catches the EPIQ variant that has its own event code, via the event group', () => {
    const ev = ConditionFactory.for('BOOKINGS_OPEN').evaluate(
      spec({ movie: avengers, formats: ['EPIQ'] }),
      observe(venueDay('venue-today'), venueDay('venue-advance')),
    );
    expect(ev.status).toBe('AVAILABLE');
    expect(ev.matches[0]).toMatchObject({ eventCode: 'ET00526287', dateCode: '20261218', screenName: 'EPIQ' });
  });

  it('reports a movie that is not at the theatre', () => {
    const ev = ConditionFactory.for('BOOKINGS_OPEN').evaluate(
      spec({ movie: { title: 'Some Other Film', groupCode: 'EG00000001' } }),
      observe(venueDay('venue-today')),
    );
    expect(ev.status).toBe('NOT_AT_VENUE');
  });
});

describe('DATE_OPEN', () => {
  it('waits while the chosen day is not open at the theatre', () => {
    const ev = ConditionFactory.for('DATE_OPEN').evaluate(
      spec({ kind: 'DATE_OPEN', movie: mole, formats: ['EPIQ'], dates: ['20261127'] }),
      observe(venueDay('venue-redirect')),
    );
    expect(ev.status).toBe('DATE_NOT_OPEN');
    expect(ev.fire).toBe(false);
    expect(ev.summary).toMatch(/hasn't opened 27 Nov yet/);
    expect(ev.dateFacts).toEqual([expect.objectContaining({ dateCode: '20261127', open: false })]);
  });

  it('fires when the chosen day has shows', () => {
    const ev = ConditionFactory.for('DATE_OPEN').evaluate(
      spec({ kind: 'DATE_OPEN', movie: avengers, formats: ['EPIQ'], dates: ['20261218'] }),
      observe(venueDay('venue-advance')),
    );
    expect(ev.status).toBe('AVAILABLE');
    expect(ev.fire).toBe(true);
    expect(ev.matches.every((m) => m.dateCode === '20261218')).toBe(true);
  });

  it('expires once every chosen day is past', () => {
    const ev = ConditionFactory.for('DATE_OPEN').evaluate(spec({ kind: 'DATE_OPEN', movie: mole, dates: ['20261120'] }), observe(venueDay('venue-today')));
    expect(ev.status).toBe('EXPIRED');
    expect(ev.expired).toBe(true);
  });
});

describe('NEW_AT_VENUE', () => {
  it('records a baseline first, then rings only for new movie/day combos', () => {
    const c = ConditionFactory.for('NEW_AT_VENUE');
    const base = c.evaluate(spec({ kind: 'NEW_AT_VENUE' }), observe(venueDay('venue-today')));
    expect(base.status).toBe('BASELINE');
    expect(base.fire).toBe(false);

    const later = c.evaluate(
      spec({ kind: 'NEW_AT_VENUE', seenKeys: base.seenKeys!, baselineAt: new Date() }),
      observe(venueDay('venue-today'), venueDay('venue-advance')),
    );
    expect(later.status).toBe('NEW_SHOWS');
    expect(later.fire).toBe(true);
    expect(later.matches.every((m) => m.dateCode === '20261218')).toBe(true);
  });
});

describe('SEATS_AVAILABLE', () => {
  it('rings for bookable shows in the chosen seat category', () => {
    const ev = ConditionFactory.for('SEATS_AVAILABLE').evaluate(
      spec({ kind: 'SEATS_AVAILABLE', movie: mole, formats: ['EPIQ'], seatCategories: ['ELITE'] }),
      observe(venueDay('venue-today')),
    );
    expect(['AVAILABLE', 'SOLD_OUT']).toContain(ev.status);
    if (ev.status === 'AVAILABLE') expect(ev.fire).toBe(true);
  });
});
