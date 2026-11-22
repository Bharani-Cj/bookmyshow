// Shared check: is <FORMAT> listed for <THEATRE> on a BookMyShow showtimes page?
// Used by both the Playwright test (tests/epiq.spec.js) and the alarm watcher (watch.js).

const SHOW_URL =
  process.env.SHOW_URL ||
  'https://in.bookmyshow.com/movies/coimbatore/om-operation-mole/buytickets/ET00504901/20261120?etCodes=ET00504901&language=tamil&refEventCode=ET00504901';
const THEATRE = process.env.THEATRE || 'Broadway Cinemas';
const FORMAT = process.env.FORMAT || 'EPIQ';

const lc = (s) => String(s).toLowerCase();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const DATE_IN_URL = /\/(\d{4})(\d{2})(\d{2})(?:\?|$)/;

function showDate(url) {
  const m = url.match(DATE_IN_URL);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : 'the selected date';
}

// Runs inside the page. Venue rows are found via their cinema link; showtimes are the
// role="button" pills labelled like "10:45 PM, EPIQ". No hashed class names are used.
function readVenues() {
  const main = document.querySelector('main') || document.body;
  const timeRe = /^\d{1,2}:\d{2}\s?[AP]M/i;
  const pillsIn = (el) =>
    [...el.querySelectorAll('[role="button"][aria-label]')].filter((p) => timeRe.test(p.getAttribute('aria-label')));
  const cinemaLinks = (el) => [...el.querySelectorAll('a[href*="/cinemas/"]')];

  const rows = new Set();
  for (const link of cinemaLinks(main)) {
    let el = link.parentElement;
    while (el && el !== main && pillsIn(el).length === 0) el = el.parentElement;
    if (!el || el === main) continue;
    if (new Set(cinemaLinks(el).map((a) => a.href)).size > 1) continue; // swallowed several venues
    rows.add(el);
  }

  const venues = [...rows].map((row) => ({
    name: (
      cinemaLinks(row)[0].getAttribute('alt') ||
      row.innerText.split('\n').find((l) => l.trim()) ||
      ''
    ).trim(),
    shows: pillsIn(row).map((p) => {
      const [time, ...rest] = p.getAttribute('aria-label').split(',');
      return { time: time.trim(), format: rest.join(',').trim(), text: p.innerText.replace(/\s+/g, ' ').trim() };
    }),
  }));
  return { venues, mainText: main.innerText };
}

/**
 * Opens the showtimes page and reports whether FORMAT is listed at THEATRE.
 * status: 'available' | 'format-missing' | 'theatre-missing' | 'layout-changed' | 'blocked'
 */
async function checkShows(page, url = SHOW_URL) {
  const date = showDate(url);
  const label = `${FORMAT} @ ${THEATRE} (${date})`;

  const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const title = await page.title();
  if (resp?.status() === 403 || /attention required|just a moment/i.test(title)) {
    return {
      status: 'blocked',
      message: `${label}: BookMyShow blocked the browser (Cloudflare, HTTP ${resp?.status()}). Run headed, not headless.`,
      venues: [],
    };
  }

  // Showtime pills render after the shell; if there are none the date simply has no shows yet.
  await page
    .waitForFunction(() => document.querySelector('main [role="button"][aria-label]'), null, { timeout: 20_000 })
    .catch(() => {});
  await page.waitForTimeout(1_500);

  const { venues, mainText } = await page.evaluate(readVenues);
  const listed = venues.map((v) => v.name);
  const venue = venues.find((v) => lc(v.name).includes(lc(THEATRE)));

  if (!venue) {
    if (lc(mainText).includes(lc(THEATRE))) {
      return {
        status: 'layout-changed',
        message: `${label}: "${THEATRE}" appears on the page but the venue row could not be parsed. Check manually.`,
        venues,
      };
    }
    return {
      status: 'theatre-missing',
      message:
        `${label}: ${THEATRE} is not listed yet. ` +
        `${venues.length} theatre(s) listed: ${listed.join('; ') || 'none'}.`,
      venues,
    };
  }

  const formatRe = new RegExp(`\\b${escapeRe(FORMAT)}\\b`, 'i');
  const matches = venue.shows.filter((s) => formatRe.test(`${s.format} ${s.text}`));
  if (matches.length === 0) {
    const formats = [...new Set(venue.shows.map((s) => s.format || '(no format label)'))];
    return {
      status: 'format-missing',
      message: `${label}: ${venue.name} is listed but has no ${FORMAT} show. Formats listed: ${formats.join(', ')}.`,
      venues,
      venue,
    };
  }

  return {
    status: 'available',
    message: `${label}: ${FORMAT} is OPEN at ${venue.name} - ${matches.map((s) => s.time).join(', ')}`,
    venues,
    venue,
    matches,
  };
}

// ---- terminal formatting ----

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const ansi = (code) => (s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = ansi('1');
const dim = ansi('2');
const STATUS_COLOR = {
  available: ansi('1;32'),
  'format-missing': ansi('1;33'),
  'theatre-missing': ansi('1;33'),
  'layout-changed': ansi('1;31'),
  blocked: ansi('1;31'),
  error: ansi('1;31'),
};

// "Fri 16 Oct 2026" for the date in the URL, so Thursday vs Friday is obvious at a glance.
function dayLabel(url) {
  const m = url.match(DATE_IN_URL);
  if (!m) return showDate(url);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// "Cosmo Cinemas: NARASIMANAIKEN PALAYAM" -> ['Cosmo Cinemas', 'NARASIMANAIKEN PALAYAM']
function splitVenue(name) {
  const i = name.indexOf(':');
  return i < 0 ? [name.trim(), ''] : [name.slice(0, i).trim(), name.slice(i + 1).trim()];
}

function venueTable(venues) {
  const rows = venues.map((v) => splitVenue(v.name));
  const width = Math.max(...rows.map(([name]) => name.length));
  const idx = String(rows.length).length;
  return rows.map(([name, area], i) => `${String(i + 1).padStart(idx)}. ${name.padEnd(width)}  ${dim(area)}`);
}

/** Multi-line, human-readable rendering of a checkShows() result for the terminal. */
function formatResult(result, url = SHOW_URL) {
  const { status, venue, matches, venues = [] } = result;
  const label = `${FORMAT} @ ${THEATRE} (${showDate(url)})`;
  const paint = STATUS_COLOR[status] || bold;

  let summary;
  if (status === 'available') summary = `${FORMAT} is OPEN at ${venue.name}`;
  else if (status === 'format-missing') summary = `${venue.name} is listed but has no ${FORMAT} show`;
  else if (status === 'theatre-missing') summary = `${THEATRE} is not listed yet`;
  else summary = result.message.replace(`${label}: `, ''); // layout-changed / blocked / error

  const out = [`${bold(dayLabel(url))}  ${FORMAT} @ ${THEATRE}`, `${paint(status.toUpperCase())}  ${summary}`];
  if (status === 'available') out.push(`Shows: ${matches.map((s) => s.time).join(', ')}`);
  if (status === 'format-missing') {
    const formats = [...new Set(venue.shows.map((s) => s.format || '(no format label)'))];
    out.push(`Formats listed: ${formats.join(', ')}`);
  }
  if (status === 'theatre-missing') {
    if (venues.length === 0) out.push('No theatres listed yet.');
    else out.push(`${venues.length} theatre(s) listed:`, ...venueTable(venues).map((l) => `  ${l}`));
  }
  return out.join('\n');
}

module.exports = { SHOW_URL, THEATRE, FORMAT, checkShows, formatResult };
