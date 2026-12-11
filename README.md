# Ticket Bell

WhatsApp alerts for BookMyShow that keep ringing until you answer.

Watches a theatre (Broadway Cinemas, Coimbatore by default) or a whole city, and messages you on
WhatsApp when:

| Alert | Rings when |
|---|---|
| **Bookings open** | the first matching show becomes bookable (e.g. *EPIQ* shows of a new release) |
| **My day opens** | bookings are open, but not for your day yet — rings when that day opens |
| **Seats free up** | a sold-out / nearly full show (optionally a seat category like ELITE) has seats again |
| **New at the theatre** | the theatre adds a new movie, format or day |

Every alert repeats on WhatsApp (every 30 s – 10 min, your choice) until someone replies **OK**,
taps **Got it**, opens the link in the message, or presses the button in the dashboard. It can
also ring the Mac running the worker (sound, voice, dialog).

## Quick start

Requirements: Node 22+, PostgreSQL 14+.

```bash
cp .env.example .env              # set DATABASE_URL (and WhatsApp, see below)
npm install
npx playwright install firefox    # the headless browser that reads BookMyShow
npm run db:deploy                 # create tables
npm run db:seed                   # add Broadway Cinemas + default settings
npm run dev                       # web app on :3000 + background worker
```

Open http://localhost:3000, add your WhatsApp number in **Settings**, then **New alert**.

`npm run dev` starts two processes: the Next.js app and the **worker** (`npm run worker`), which
does all the BookMyShow checking and WhatsApp sending. Nothing is checked while the worker is
stopped — the header shows *Worker offline* when that happens.

### Scripts

| | |
|---|---|
| `npm run dev` | web + worker with hot reload |
| `npm run build && npm start` | production build, web + worker |
| `npm run check` | check every active alert once in the terminal (no messages sent) |
| `npm test` | parser, rule and notification tests (against real captured BookMyShow data) |
| `npm run typecheck` | TypeScript |
| `npm run fixtures` | re-capture BookMyShow pages into `tests/fixtures/` |
| `npm run db:migrate` | create a migration after editing `prisma/schema.prisma` |

### Hosting: website on Vercel, worker on Railway

Vercel can host the website but can't run the worker or the Firefox browser, so the worker runs
as its own always-on service on Railway, against the same database. The website hands it every
BookMyShow lookup (theatre showtimes, movie search, pasted links, theatre refresh) through the
`Lookup` table. This is automatic on Vercel (`BMS_VIA=worker`).

1. **Database.** Give the Vercel project a Postgres database. Each Vercel deploy creates or
   updates the tables (`vercel-build` runs `prisma migrate deploy`). With Supabase, set
   `DATABASE_URL` to the **transaction pooler** (port 6543; the session pooler runs out of
   connections on Vercel) and `DIRECT_DATABASE_URL` to the **session pooler** (port 5432, for
   migrations).
2. **Worker.** On Railway, create a project from this GitHub repo. `railway.json` builds
   `worker.Dockerfile` (Node 22 + Playwright's Firefox) and keeps one copy running, restarted on
   crash and redeployed when worker code changes. Set its variables: `DATABASE_URL` (the same
   transaction pooler URL), `APP_URL=https://<your-project>.vercel.app` (the acknowledge links in
   WhatsApp messages) and the WhatsApp settings.
3. **WhatsApp settings** go in both places: Vercel (settings page, test message, reply webhooks)
   and Railway (the worker sends the alerts).

Run only one worker per database, or every alert is checked and sent twice. The worker can also
run on any computer that stays on (`npm run worker` with the same `.env`).

While the worker is stopped the website still opens, but theatre showtimes and movie search
say *The worker isn't running*.

## WhatsApp setup

Set `WHATSAPP_PROVIDER` in `.env`. Until you do, it runs in **console** mode: messages are printed
in the worker log, which is handy for trying things out.

| Provider | Cost / effort | Replies stop alerts? |
|---|---|---|
| `meta` — WhatsApp Cloud API | free tier, Meta developer app | yes (reply OK or tap **Got it**) |
| `twilio` — Twilio WhatsApp | sandbox is free and quick | yes (reply OK) |
| `callmebot` | free, your own number only | no — use the link in the message |

Settings → WhatsApp shows what's missing, the webhook URL to register, step-by-step setup for each
provider and a **Send test message** button.

Replies arrive by webhook (`/api/webhooks/whatsapp/meta` or `/twilio`), so the app needs a public
URL for them — e.g. `cloudflared tunnel --url http://localhost:3000` — and `APP_URL` set to it.
`APP_URL` is also the base of the "tap to stop" link, so even without webhooks set it to something
your phone can open (your Mac's LAN IP works on home Wi-Fi).

Meta only delivers free-form messages within 24 h of your last message to the business number. For
alerts that always arrive, create a *Utility* template with one body variable `{{1}}` and set
`META_WA_TEMPLATE`.

## How it reads BookMyShow

What we found poking at BookMyShow (Nov 2026):

- **Cloudflare blocks plain HTTP** (curl, `fetch`, Playwright's request API → 403) and flags a
  browser session after its first page. A **fresh incognito context per page inside one headless
  Firefox** passes reliably. `BmsBrowser` does exactly that, one page at a time with a polite gap,
  and blocks every sub-resource — only the HTML document is downloaded.
- **No DOM scraping.** Each page embeds its data as JSON in `window.__INITIAL_STATE__`
  (server-rendered Redux state). The parsers read that:

  | Page | What it gives |
  |---|---|
  | `/cinemas/{city}/{slug}/buytickets/{CODE}/{date}` | every movie at the theatre that day: language/format variants, show times, screen (EPIQ, IMAX…), seat categories, prices, availability; plus all days the theatre has shows |
  | `/movies/{city}/{slug}/buytickets/{ET…}/{date}` | every theatre showing one event that day; the date strip (open days vs listed-but-closed days); "no shows" screen |
  | `/movies/{city}/{slug}/{ET…}` | release date, "Book tickets" state, and the event code of each bookable language/format |
  | `/explore/movies-{city}` | city listing — only rendered server-side some of the time, so it's best-effort and cached |

- **Each language/format is its own event.** *Avengers: Doomsday* is `ET00439706`, but its EPIQ
  release at Broadway is `ET00526287`. Watching the base code misses it. Ticket Bell matches movies
  by **event group** (`EG…`) on the theatre page, so every variant is caught.
- **Unopened days are silently swapped.** Ask for a day that isn't open and BookMyShow serves the
  first open day instead ("Your date has been changed"). The parsers compare the served day with
  the requested one, so another day's shows are never mistaken for yours — this is how
  *My day opens* knows the day is still closed.
- `availStatus`: `0` sold out · `1` almost full · `2` filling fast · `3` available.

## Architecture

UI and application logic are separate; logic lives in classes.

```
src/
  domain/          pure types + rules shared by UI and server (no I/O)
    bms.ts           BookMyShow model: Show, VenueDay, EventDay, MovieInfo, links
    watch.ts         alert kinds, statuses, WatchSpec, Evaluation
    schemas.ts       zod validation (used by the builder form and the API)
    AlertComposer.ts WhatsApp message text (also renders the builder's live preview)
    DateCode.ts      yyyymmdd dates in India time
  server/          application layer (Node only)
    bms/             BmsBrowser (Cloudflare-safe Firefox), BmsClient, parsers/*
    watch/           WatchEngine, probes (VenueProbe, CityProbe), conditions (one class per alert kind), ShowMatcher
    alerts/          AlertService (raise, repeat until acknowledged, replies), AckParser
    notify/          WhatsAppProvider + Meta / Twilio / CallMeBot / Console, DesktopAlarm
    repositories/    Prisma access
    services/        use-cases the API calls: WatchService, CatalogService, ContactService, SettingsService, WebhookService
                     (+ RelayedCatalogService: CatalogService that hands BookMyShow lookups to the worker)
    lookups/         LookupRelay (website side) and LookupProcessor (worker side) of those hand-offs
    worker/Worker.ts the background loops
    container.ts     wires every class together (one instance per process)
  app/             Next.js routes: pages + thin API handlers that call services
  ui/              React: api client, components, features/* (builder logic in AlertDraft class)
worker/index.ts    worker entry point
prisma/            schema, migrations, seed
tests/             vitest + real BookMyShow fixtures
```

A check: `WatchEngine` → `ProbeFactory` picks a probe (theatre or city) → the probe loads the
needed BookMyShow pages through `BmsClient` → a `WatchCondition` turns the observation into a
status + "should ring?" → `AlertService` creates the alert and the worker's alert loop re-sends it
until it's acknowledged.

Adding an alert kind = one `WatchCondition` subclass + an entry in `WATCH_KINDS`.
Adding a messaging channel = one `WhatsAppProvider` subclass.

## Notes

- BookMyShow can change its page data at any time. If parsing fails, checks show *Check failed*
  and you get a one-off WhatsApp notice after 3 failures in a row; `npm run fixtures` + `npm test`
  shows what changed.
- Checks back off automatically when BookMyShow blocks (up to 30 min).
- This reads public showtime pages at a modest rate for personal use. Keep check intervals sensible.
