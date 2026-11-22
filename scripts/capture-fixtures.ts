/**
 * Captures real BookMyShow page state into tests/fixtures/ for parser tests.
 *
 *   npm run fixtures
 *
 * Scenarios are hard-coded against live data from Nov 2026; edit the list when re-capturing.
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BmsLinks } from '../src/domain/bms';
import { BmsBrowser } from '../src/server/bms/BmsBrowser';

const OUT = join(process.cwd(), 'tests', 'fixtures');
const DROP_KEYS = new Set(['styles', 'showtimeStyles', 'layouts', 'uuid', 'analytics', 'coachmarks', 'coachmarksState', 'styleId']);

const venue = { region: 'coimbatore', slug: 'broadway-cinemas-coimbatore', code: 'BWCB' };
const scenarios: { name: string; url: string; date?: string; slices: string[] }[] = [
  { name: 'event-open', date: '20261122', url: BmsLinks.eventShowtimes('coimbatore', 'om-operation-mole', 'ET00504901', '20261122'), slices: ['showtimesFunctionalApi'] },
  { name: 'event-date-fallback', date: '20261127', url: BmsLinks.eventShowtimes('coimbatore', 'om-operation-mole', 'ET00504901', '20261127'), slices: ['showtimesFunctionalApi'] },
  { name: 'event-no-shows', date: '20261218', url: BmsLinks.eventShowtimes('coimbatore', 'avengers-doomsday', 'ET00439706', '20261218'), slices: ['showtimesFunctionalApi'] },
  { name: 'event-format-variant', date: '20261218', url: BmsLinks.eventShowtimes('coimbatore', 'avengers-doomsday', 'ET00526287', '20261218'), slices: ['showtimesFunctionalApi'] },
  { name: 'venue-today', date: '20261122', url: BmsLinks.venueShowtimes(venue.region, venue.slug, venue.code, '20261122'), slices: ['venueShowtimesFunctionalApi'] },
  { name: 'venue-advance', date: '20261218', url: BmsLinks.venueShowtimes(venue.region, venue.slug, venue.code, '20261218'), slices: ['venueShowtimesFunctionalApi'] },
  { name: 'venue-redirect', date: '20261126', url: BmsLinks.venueShowtimes(venue.region, venue.slug, venue.code, '20261126'), slices: ['venueShowtimesFunctionalApi'] },
  { name: 'synopsis', url: BmsLinks.movie('coimbatore', 'avengers-doomsday', 'ET00439706'), slices: ['synopsisMoviesApi'] },
  { name: 'explore-now', url: BmsLinks.nowShowing('coimbatore'), slices: ['exploreApi'] },
  { name: 'explore-upcoming', url: BmsLinks.upcoming('coimbatore'), slices: ['exploreApi'] },
];

function trim(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(trim);
  if (!v || typeof v !== 'object') return v;
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v)) {
    if (DROP_KEYS.has(k) || k === 'fetchStaticShowtimes') continue;
    out[k] = trim(val);
  }
  return out;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = new BmsBrowser({ headless: true, minGapMs: 1500, timeoutMs: 45_000 });
  try {
    for (const s of scenarios) {
      const t = Date.now();
      const page = await browser.fetchState(s.url, s.slices);
      // Explore listings are only server-rendered some of the time — don't overwrite a good fixture.
      const queries = Object.values((page.state[s.slices[0]] as { queries?: Record<string, { status?: string }> })?.queries ?? {});
      if (!queries.some((q) => q?.status === 'fulfilled')) {
        console.log(`${s.name.padEnd(22)} skipped (not rendered server-side this time)`);
        continue;
      }
      const file = join(OUT, `${s.name}.json`);
      const body = JSON.stringify({ url: page.url, finalUrl: page.finalUrl, requestedDate: s.date, state: trim(page.state) });
      writeFileSync(file, body);
      console.log(`${s.name.padEnd(22)} ${page.status} ${(body.length / 1024).toFixed(0).padStart(5)} KB  ${Date.now() - t}ms  ${page.finalUrl === page.url ? '' : '→ ' + page.finalUrl}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
