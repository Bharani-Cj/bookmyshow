'use client';

import clsx from 'clsx';
import { Check, Link2, Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { splitVenueName, type ShowDate } from '@/domain/bms';
import { DateCode } from '@/domain/DateCode';
import type { ContactDTO, MovieSearchDTO, SettingsDTO, VenueDTO } from '@/domain/dto';
import { Phone } from '@/domain/phone';
import { WATCH_KIND_INFO, WATCH_KINDS, type WatchKindId } from '@/domain/watch';
import { api, ApiError } from '../../api';
import { Poster } from '../../components/cinema';
import { Button, Chip, Field, Input, Notice, Segmented, Spinner, Toggle } from '../../components/ui';
import { STUB_VAR } from '../../format';
import { AlertDraft, type DraftMovie, type DraftVenue } from './AlertDraft';

export interface BuilderProps {
  settings: SettingsDTO;
  venues: VenueDTO[];
  contacts: ContactDTO[];
  appUrl: string;
  canReply: boolean;
  editId?: string;
  initial: AlertDraft;
}

const COMMON_FORMATS = ['EPIQ', 'IMAX', '4DX', 'Dolby Atmos', 'Laser', '3D', 'GOLD', 'Recliner'];
const COMMON_SEATS = ['ELITE', 'PREMIUM', 'EXECUTIVE', 'GOLD', 'RECLINER', 'PLATINUM'];
const TIME_PRESETS: { id: string; label: string; from: string | null; to: string | null }[] = [
  { id: 'any', label: 'Any time', from: null, to: null },
  { id: 'morning', label: 'Morning', from: null, to: '11:59' },
  { id: 'afternoon', label: 'Afternoon', from: '12:00', to: '15:59' },
  { id: 'evening', label: 'Evening', from: '16:00', to: '18:59' },
  { id: 'night', label: 'Night', from: '19:00', to: '23:59' },
];

export function AlertBuilder(props: BuilderProps) {
  const router = useRouter();
  const [draft, setDraft] = useState(props.initial);
  const [contacts, setContacts] = useState(props.contacts);
  const [venues, setVenues] = useState(props.venues);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const errors = touched ? { ...draft.errors(), ...serverErrors } : serverErrors;
  const d = draft.v;

  const update = (next: AlertDraft) => {
    setDraft(next);
    setServerErrors({});
  };

  const submit = async () => {
    setTouched(true);
    if (Object.keys(draft.errors()).length) return;
    setSaving(true);
    setFormError(null);
    try {
      const w = props.editId ? await api.updateWatch(props.editId, draft.toInput()) : await api.createWatch(draft.toInput());
      router.push(`/watches/${w.id}`);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError) {
        setServerErrors(e.fields);
        setFormError(e.message);
      } else setFormError(String(e));
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto grid max-w-6xl gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="flex min-w-0 flex-col gap-10">
        <header className="flex flex-col gap-2">
          <h1 className="display text-[44px] font-extrabold sm:text-[56px]">{props.editId ? 'Edit alert' : 'New alert'}</h1>
          <p className="max-w-prose text-ink-2">Tell Ticket Bell what to wait for. It checks BookMyShow on a schedule and keeps messaging you on WhatsApp until you answer.</p>
        </header>

        <Step n={1} title="What should ring?">
          <div className="grid gap-3 sm:grid-cols-2">
            {WATCH_KINDS.map((k) => (
              <KindTile key={k} kind={k} selected={d.kind === k} onSelect={() => update(draft.with({ kind: k }))} />
            ))}
          </div>
        </Step>

        <Step n={2} title="Where?">
          <TheatrePicker
            venues={venues}
            value={d.venue}
            allowCity={d.kind !== 'NEW_AT_VENUE'}
            cityName={draft.cityName}
            error={errors.venueCode}
            onChange={(venue) => update(draft.with({ venue }))}
          />
        </Step>

        <Step n={3} title={draft.movieOptional ? 'Which movie? (optional)' : 'Which movie?'}>
          <MoviePicker
            venue={d.venue}
            regionSlug={d.regionSlug}
            value={d.movie}
            error={errors.movieTitle}
            optional={draft.movieOptional}
            needsMoviePage={!d.venue}
            onChange={(movie) => update(draft.with({ movie }))}
            onVenueFound={(v) => {
              setVenues((vs) => (vs.some((x) => x.code === v.code) ? vs : [...vs, v]));
              update(draft.with({ venue: { code: v.code, name: v.name, slug: v.slug } }));
            }}
          />
        </Step>

        <Step n={4} title="Format and day">
          <div className="flex flex-col gap-7">
            <FormatPicker
              suggestions={[...new Set([...(d.movie?.formats ?? []), ...COMMON_FORMATS])]}
              value={d.formats}
              onToggle={(f) => update(draft.toggle('formats', f))}
            />
            {d.movie && d.movie.languages.length > 1 ? (
              <Field label="Language">
                <Segmented
                  label="Language"
                  value={d.language ?? ''}
                  options={[{ value: '', label: 'Any' }, ...d.movie.languages.map((l) => ({ value: l, label: l }))]}
                  onChange={(language) => update(draft.with({ language: language || null }))}
                />
              </Field>
            ) : null}
            <DayPicker
              venueCode={d.venue?.code ?? null}
              movieDates={d.movie?.dates ?? []}
              value={d.dates}
              required={draft.info.needsDates}
              error={errors.dates}
              onToggle={(day) => update(draft.toggle('dates', day))}
              onClear={() => update(draft.with({ dates: [] }))}
            />
            <TimeWindow from={d.timeFrom} to={d.timeTo} error={errors.timeTo} onChange={(timeFrom, timeTo) => update(draft.with({ timeFrom, timeTo }))} />
            {d.kind === 'SEATS_AVAILABLE' ? (
              <Field label="Seat category" hint="Ring only when one of these has seats. Leave empty for any seat.">
                <div className="flex flex-wrap gap-2">
                  {COMMON_SEATS.map((c) => (
                    <Chip key={c} on={d.seatCategories.includes(c)} onClick={() => update(draft.toggle('seatCategories', c))}>
                      {c}
                    </Chip>
                  ))}
                </div>
              </Field>
            ) : null}
          </div>
        </Step>

        <Step n={5} title="How should it ring?">
          <RingPolicy draft={draft} contacts={contacts} setContacts={setContacts} errors={errors} onChange={update} />
        </Step>
      </div>

      <aside className="lg:sticky lg:top-6 lg:self-start">
        <div className="flex flex-col gap-5">
          <WhatsAppPreview text={draft.preview(props.appUrl, props.canReply)} />
          <p className="text-sm leading-relaxed text-ink-2">{draft.sentence(contacts)}</p>
          <Field label="Alert name" htmlFor="alert-name" error={errors.name}>
            <Input id="alert-name" value={d.customName ?? ''} placeholder={draft.autoName} onChange={(e) => update(draft.with({ customName: e.target.value || null }))} />
          </Field>
          {touched && Object.keys(errors).length ? (
            <Notice tone="bad">
              <ul className="list-inside list-disc">
                {Object.entries(errors).map(([k, v]) => (
                  <li key={k}>{v}</li>
                ))}
              </ul>
            </Notice>
          ) : formError ? (
            <Notice tone="bad">{formError}</Notice>
          ) : null}
          <div className="flex gap-2">
            <Button variant="primary" size="lg" className="flex-1" busy={saving} onClick={submit}>
              {props.editId ? 'Save alert' : 'Create alert'}
            </Button>
            <Button variant="ghost" size="lg" onClick={() => router.back()}>
              Cancel
            </Button>
          </div>
        </div>
      </aside>
    </main>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4" aria-labelledby={`step-${n}`}>
      <h2 id={`step-${n}`} className="flex items-baseline gap-3">
        <span className="display text-[22px] font-bold text-ink-3" aria-hidden>
          {n}
        </span>
        <span className="display text-[30px] font-bold">{title}</span>
      </h2>
      {children}
    </section>
  );
}

function KindTile({ kind, selected, onSelect }: { kind: WatchKindId; selected: boolean; onSelect: () => void }) {
  const info = WATCH_KIND_INFO[kind];
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={clsx('flex flex-col items-start gap-1 rounded-xl p-4 text-left transition-shadow', selected ? 'shadow-[inset_0_0_0_2px_var(--ink)]' : 'shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1.5px_var(--line-strong)]')}
      style={{ background: selected ? STUB_VAR[kind] : 'var(--surface)' }}
    >
      <span className="flex w-full items-center justify-between">
        <span className="display text-[24px] font-bold">{info.title}</span>
        {selected ? <Check className="size-5" aria-hidden /> : <span className="size-3 rounded-full" style={{ background: STUB_VAR[kind] }} aria-hidden />}
      </span>
      <span className="text-[13px] text-ink-2">{info.tagline}</span>
    </button>
  );
}

function TheatrePicker({
  venues,
  value,
  allowCity,
  cityName,
  error,
  onChange,
}: {
  venues: VenueDTO[];
  value: DraftVenue | null;
  allowCity: boolean;
  cityName: string;
  error?: string;
  onChange: (v: DraftVenue | null) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const favs = venues.filter((v) => v.isFavorite || v.code === value?.code);
  const list = showAll ? venues : favs.length ? favs : venues.slice(0, 4);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {list.map((v) => {
          const n = splitVenueName(v.name);
          const on = value?.code === v.code;
          return (
            <button
              key={v.code}
              type="button"
              aria-pressed={on}
              onClick={() => onChange({ code: v.code, name: v.name, slug: v.slug })}
              className={clsx('flex flex-col items-start rounded-xl bg-surface px-4 py-3 text-left', on ? 'shadow-[inset_0_0_0_2px_var(--ink)]' : 'shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1.5px_var(--line-strong)]')}
            >
              <span className="font-semibold">{n.name}</span>
              <span className="text-[13px] text-ink-3">{n.area || v.code}</span>
            </button>
          );
        })}
        {allowCity ? (
          <button
            type="button"
            aria-pressed={!value}
            onClick={() => onChange(null)}
            className={clsx('flex flex-col items-start rounded-xl bg-surface px-4 py-3 text-left', !value ? 'shadow-[inset_0_0_0_2px_var(--ink)]' : 'shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1.5px_var(--line-strong)]')}
          >
            <span className="font-semibold">Any theatre</span>
            <span className="text-[13px] text-ink-3">Anywhere in {cityName}</span>
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {venues.length > list.length || showAll ? (
          <button type="button" className="font-medium text-ink-2 hover:text-ink" onClick={() => setShowAll((s) => !s)}>
            {showAll ? 'Show fewer theatres' : `Show all ${venues.length} theatres`}
          </button>
        ) : null}
        <span className="text-ink-3">Missing one? Paste its BookMyShow link in the movie step, or find theatres on the Theatres page.</span>
      </div>
      {error ? <p className="text-[13px] text-ring">{error}</p> : null}
    </div>
  );
}

type MovieTab = 'venue' | 'city' | 'link';

function MoviePicker({
  venue,
  regionSlug,
  value,
  error,
  optional,
  needsMoviePage,
  onChange,
  onVenueFound,
}: {
  venue: DraftVenue | null;
  regionSlug: string;
  value: DraftMovie | null;
  error?: string;
  optional: boolean;
  needsMoviePage: boolean;
  onChange: (m: DraftMovie | null) => void;
  onVenueFound: (v: VenueDTO) => void;
}) {
  const [tab, setTab] = useState<MovieTab>(venue ? 'venue' : 'link');
  const [data, setData] = useState<MovieSearchDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [link, setLink] = useState('');
  const [resolving, setResolving] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setSearchError(null);
    api
      .movies(venue?.code)
      .then((r) => live && setData(r))
      .catch((e: unknown) => {
        if (!live) return;
        setData({ atVenue: [], listings: [] });
        setSearchError(e instanceof Error ? e.message : 'Could not load movies from BookMyShow.');
      })
      .finally(() => live && setLoading(false));
    if (!venue) setTab((t) => (t === 'venue' ? 'link' : t));
    return () => {
      live = false;
    };
  }, [venue?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const resolve = async (url: string) => {
    setResolving(true);
    setLinkError(null);
    try {
      const r = await api.resolve(url);
      if (r.type === 'venue') {
        onVenueFound(r.venue);
        setLink('');
        return;
      }
      const m = r.movie;
      onChange({
        title: m.title,
        slug: m.slug,
        eventCode: m.eventCode,
        groupCode: m.groupCode,
        posterUrl: m.posterUrl,
        censor: m.censor,
        releaseDate: m.releaseDate,
        languages: m.languages,
        variants: m.bookable.map((b) => ({ eventCode: b.eventCode, language: b.language, dimension: b.dimension })),
        dates: value && value.groupCode === m.groupCode ? value.dates : [],
        formats: [...new Set(m.bookable.map((b) => b.dimension).filter(Boolean))],
        hasMoviePage: true,
      });
      setLink('');
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : String(e));
    } finally {
      setResolving(false);
    }
  };

  const needle = q.trim().toLowerCase();
  const atVenue = (data?.atVenue ?? []).filter((m) => !needle || m.title.toLowerCase().includes(needle));
  const listings = (data?.listings ?? []).filter((m) => !needle || m.title.toLowerCase().includes(needle));

  if (value) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-4 rounded-xl bg-surface p-3 shadow-[inset_0_0_0_2px_var(--ink)]">
          <Poster src={value.posterUrl} title={value.title} className="w-12" />
          <div className="min-w-0 flex-1">
            <p className="display truncate text-[24px] font-bold">{value.title}</p>
            <p className="text-[13px] text-ink-2">
              {[value.censor, value.languages.join(', '), value.releaseDate ? `Releases ${DateCode.label(DateCode.fromIso(value.releaseDate))}` : null, value.dates.length && venue ? `At ${splitVenueName(venue.name).name} on ${DateCode.summarize(value.dates)}` : null]
                .filter(Boolean)
                .join('. ')}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => onChange(null)} aria-label="Change movie">
            <X className="size-4" aria-hidden /> Change
          </Button>
        </div>
        {needsMoviePage && !value.hasMoviePage ? (
          <p className="text-[13px] text-ring">For “any theatre”, paste this movie&apos;s BookMyShow link so its page can be checked.</p>
        ) : null}
      </div>
    );
  }

  const tabs: { id: MovieTab; label: string; show: boolean }[] = [
    { id: 'venue', label: venue ? `At ${splitVenueName(venue.name).name}` : 'At the theatre', show: Boolean(venue) },
    { id: 'city', label: 'City listings', show: true },
    { id: 'link', label: 'Paste a link', show: true },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Find a movie" value={tab} options={tabs.filter((t) => t.show).map((t) => ({ value: t.id, label: t.label }))} onChange={setTab} />
        {optional ? <span className="text-[13px] text-ink-3">Skip this to hear about any new movie.</span> : null}
      </div>

      {tab === 'link' ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (link.trim()) void resolve(link.trim());
          }}
        >
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
              <Input className="pl-9" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://in.bookmyshow.com/movies/coimbatore/…/ET00…" aria-label="BookMyShow link" />
            </div>
            <Button type="submit" variant="primary" busy={resolving}>
              Find
            </Button>
          </div>
          <p className="text-[13px] text-ink-3">Works for movies that aren&apos;t bookable yet. Copy the link from the BookMyShow app or website (a theatre link adds that theatre).</p>
          {linkError ? <p className="text-[13px] text-ring">{linkError}</p> : null}
        </form>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by title" aria-label="Filter movies" />
          </div>
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-ink-3">
              <Spinner /> Reading {tab === 'venue' && venue ? splitVenueName(venue.name).name : 'BookMyShow'}… (a few seconds the first time)
            </p>
          ) : null}
          {!loading && searchError ? <Notice tone="bad">{searchError}</Notice> : null}
          {!loading && !searchError && tab === 'venue' ? (
            atVenue.length ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {atVenue.map((m) => (
                  <li key={m.groupCode ?? m.title}>
                    <MovieRow
                      title={m.title}
                      poster={m.posterUrl}
                      meta={`${[...new Set(m.variants.map((v) => [v.language, v.dimension].filter(Boolean).join(' ')))].slice(0, 3).join(', ')}. ${DateCode.summarize(m.dates)}`}
                      onPick={() =>
                        onChange({
                          title: m.title,
                          groupCode: m.groupCode,
                          posterUrl: m.posterUrl,
                          censor: m.censor,
                          slug: m.variants.find((v) => v.slug)?.slug,
                          eventCode: m.variants[0]?.eventCode,
                          languages: [...new Set(m.variants.map((v) => v.language).filter((x): x is string => Boolean(x)))],
                          variants: m.variants,
                          dates: m.dates,
                          formats: m.formats,
                          hasMoviePage: Boolean(m.variants.find((v) => v.slug)),
                        })
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-3">{needle ? 'No movie at this theatre matches.' : 'No shows listed at this theatre right now.'} Not showing here yet? Use “Paste a link”.</p>
            )
          ) : null}
          {!loading && !searchError && tab === 'city' ? (
            listings.length ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {listings.slice(0, 40).map((m) => (
                  <li key={m.eventCode}>
                    <MovieRow
                      title={m.title}
                      poster={m.posterUrl}
                      meta={`${m.section === 'upcoming' ? 'Coming soon' : 'Now showing'}. ${m.languages.slice(0, 3).join(', ')}`}
                      onPick={() => void resolve(`https://in.bookmyshow.com/movies/${regionSlug}/${m.slug}/${m.eventCode}`)}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-3">
                BookMyShow didn&apos;t send its city listing this time{data?.listingsFetchedAt ? '' : ' (it only renders it some of the time)'}. Use “Paste a link” instead.
              </p>
            )
          ) : null}
          {resolving ? (
            <p className="flex items-center gap-2 text-sm text-ink-3">
              <Spinner /> Opening the movie page…
            </p>
          ) : null}
          {linkError ? <p className="text-[13px] text-ring">{linkError}</p> : null}
        </>
      )}
      {error ? <p className="text-[13px] text-ring">{error}</p> : null}
    </div>
  );
}

function MovieRow({ title, poster, meta, onPick }: { title: string; poster?: string; meta: string; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} className="flex w-full items-center gap-3 rounded-xl bg-surface p-2.5 text-left shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1.5px_var(--ink)]">
      <Poster src={poster} title={title} className="w-10" />
      <span className="min-w-0">
        <span className="block truncate font-semibold">{title}</span>
        <span className="line-clamp-2 text-[12px] text-ink-3">{meta}</span>
      </span>
    </button>
  );
}

function FormatPicker({ suggestions, value, onToggle }: { suggestions: string[]; value: string[]; onToggle: (f: string) => void }) {
  const [custom, setCustom] = useState('');
  const all = [...new Set([...value, ...suggestions])].slice(0, 16);
  return (
    <Field label="Format or screen" hint="Rings only for shows that mention one of these (EPIQ matches the EPIQ screen). Leave empty for any format.">
      <div className="flex flex-wrap gap-2">
        {all.map((f) => (
          <Chip key={f} on={value.includes(f)} onClick={() => onToggle(f)}>
            {f}
          </Chip>
        ))}
        <form
          className="flex"
          onSubmit={(e) => {
            e.preventDefault();
            const f = custom.trim();
            if (f && !value.includes(f)) onToggle(f);
            setCustom('');
          }}
        >
          <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Other…" aria-label="Add another format" className="h-9 w-28 rounded-full" />
        </form>
      </div>
    </Field>
  );
}

function DayPicker({
  venueCode,
  movieDates,
  value,
  required,
  error,
  onToggle,
  onClear,
}: {
  venueCode: string | null;
  movieDates: string[];
  value: string[];
  required: boolean;
  error?: string;
  onToggle: (d: string) => void;
  onClear: () => void;
}) {
  const [showDates, setShowDates] = useState<ShowDate[] | null>(null);
  useEffect(() => {
    if (!venueCode) return setShowDates(null);
    let live = true;
    api.theatre(venueCode).then((t) => live && setShowDates(t.day.showDates), () => live && setShowDates(null));
    return () => {
      live = false;
    };
  }, [venueCode]);

  const today = DateCode.today();
  const days = useMemo(() => {
    const extra = [...movieDates, ...value].filter((x) => x >= today);
    const last = [DateCode.addDays(today, 34), ...extra].sort().at(-1)!;
    const out: string[] = [];
    for (let x = today; x <= last && out.length < 60; x = DateCode.addDays(x, 1)) out.push(x);
    return out;
  }, [today, movieDates, value]);
  const open = new Set(showDates?.filter((s) => s.open).map((s) => s.dateCode) ?? []);
  const movie = new Set(movieDates);

  return (
    <Field
      label={required ? 'Which day?' : 'Which days? (optional)'}
      error={error}
      hint={
        <>
          {required ? 'Ring when any chosen day opens. ' : 'Leave empty for any day. '}
          <span className="inline-flex items-center gap-1">
            <span className="inline-block size-2 rounded-full bg-avail" /> movie showing
          </span>{' '}
          {venueCode ? (
            <span className="inline-flex items-center gap-1">
              <span className="inline-block size-2 rounded-full shadow-[inset_0_0_0_1.5px_var(--ink-2)]" /> theatre open, no show of this movie yet
            </span>
          ) : null}
        </>
      }
    >
      <div className="flex items-center gap-2">
        <ul className="strip flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-2">
          {days.map((x) => {
            const on = value.includes(x);
            const label = DateCode.label(x);
            const first = x.slice(6) === '01' || x === today;
            return (
              <li key={x} className="flex flex-col items-start gap-1">
                <span className={clsx('h-4 text-[11px] font-semibold text-ink-3', !first && 'invisible')}>{DateCode.month(x)}</span>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${label}${movie.has(x) ? ', movie showing' : open.has(x) ? ', theatre open' : ''}`}
                  onClick={() => onToggle(x)}
                  className={clsx('flex w-12 flex-col items-center rounded-lg py-1.5', on ? 'bg-ink text-paper' : 'bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1.5px_var(--line-strong)]')}
                >
                  <span className="text-[11px]">{DateCode.weekday(x)}</span>
                  <span className="display text-[20px] font-bold">{+x.slice(6)}</span>
                  <span
                    className={clsx('mt-0.5 size-1.5 rounded-full', movie.has(x) ? 'bg-avail' : open.has(x) ? 'shadow-[inset_0_0_0_1.5px_currentColor]' : 'opacity-0')}
                    aria-hidden
                  />
                </button>
              </li>
            );
          })}
        </ul>
        {value.length ? (
          <Button variant="ghost" size="sm" onClick={onClear}>
            Clear
          </Button>
        ) : null}
      </div>
    </Field>
  );
}

function TimeWindow({ from, to, error, onChange }: { from: string | null; to: string | null; error?: string; onChange: (from: string | null, to: string | null) => void }) {
  const preset = TIME_PRESETS.find((p) => p.from === from && p.to === to)?.id ?? 'custom';
  return (
    <Field label="Show time" error={error}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Show time"
          value={preset}
          options={[...TIME_PRESETS.map((p) => ({ value: p.id, label: p.label })), { value: 'custom', label: 'Custom' }]}
          onChange={(id) => {
            const p = TIME_PRESETS.find((x) => x.id === id);
            if (p) onChange(p.from, p.to);
            else onChange(from ?? '18:00', to ?? '23:59');
          }}
        />
        {preset === 'custom' ? (
          <span className="flex items-center gap-2 text-sm">
            <Input type="time" className="w-32" value={from ?? ''} onChange={(e) => onChange(e.target.value || null, to)} aria-label="From" />
            to
            <Input type="time" className="w-32" value={to ?? ''} onChange={(e) => onChange(from, e.target.value || null)} aria-label="To" />
          </span>
        ) : null}
      </div>
    </Field>
  );
}

function RingPolicy({
  draft,
  contacts,
  setContacts,
  errors,
  onChange,
}: {
  draft: AlertDraft;
  contacts: ContactDTO[];
  setContacts: (c: ContactDTO[]) => void;
  errors: Record<string, string>;
  onChange: (d: AlertDraft) => void;
}) {
  const d = draft.v;
  const [adding, setAdding] = useState(contacts.length === 0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    setAddError(null);
    try {
      const c = await api.addContact({ name: name.trim() || 'Me', phone, isDefault: true });
      setContacts([...contacts, c]);
      onChange(draft.with({ recipientIds: [...d.recipientIds, c.id] }));
      setName('');
      setPhone('');
      setAdding(false);
    } catch (e) {
      setAddError(e instanceof ApiError ? (e.fields.phone ?? e.message) : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-7">
      <Field label="WhatsApp to" hint={contacts.length ? 'Nobody ticked = your default numbers.' : undefined}>
        <div className="flex flex-wrap gap-2">
          {contacts.map((c) => (
            <Chip key={c.id} on={d.recipientIds.includes(c.id)} onClick={() => onChange(draft.toggle('recipientIds', c.id))} title={Phone.pretty(c.phone)}>
              {c.name} <span className="opacity-70">{Phone.mask(c.phone)}</span>
            </Chip>
          ))}
          {!adding ? (
            <Button size="sm" variant="ghost" className="h-9" onClick={() => setAdding(true)}>
              Add number
            </Button>
          ) : null}
        </div>
        {adding ? (
          <form
            className="mt-2 flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (e.g. Me)" aria-label="Name" className="sm:w-40" />
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="WhatsApp number, e.g. 98765 43210" aria-label="WhatsApp number" inputMode="tel" required />
            <Button type="submit" variant="primary" busy={busy}>
              Add
            </Button>
          </form>
        ) : null}
        {addError ? <p className="text-[13px] text-ring">{addError}</p> : null}
      </Field>

      <div className="grid gap-7">
        <Field label="Check BookMyShow every" error={errors.checkEverySec}>
          <Segmented
            label="Check every"
            value={d.checkEverySec}
            options={[60, 120, 300, 600, 900, 1800].map((s) => ({ value: s, label: s < 3600 ? `${s / 60} min` : '1 h' }))}
            onChange={(checkEverySec) => onChange(draft.with({ checkEverySec }))}
          />
        </Field>
        <Field label="Repeat the WhatsApp every" error={errors.repeatEverySec}>
          <Segmented
            label="Repeat every"
            value={d.repeatEverySec}
            options={[30, 60, 120, 300, 600].map((s) => ({ value: s, label: s < 60 ? `${s} s` : `${s / 60} min` }))}
            onChange={(repeatEverySec) => onChange(draft.with({ repeatEverySec }))}
          />
        </Field>
      </div>

      <Field label="Keep repeating" error={errors.maxRepeats}>
        <Segmented
          label="Keep repeating"
          value={d.maxRepeats}
          options={[
            { value: 0, label: 'Until I reply OK' },
            { value: 5, label: '5 times' },
            { value: 15, label: '15 times' },
            { value: 30, label: '30 times' },
          ]}
          onChange={(maxRepeats) => onChange(draft.with({ maxRepeats }))}
        />
      </Field>

      <div className="flex flex-col gap-4">
        <Toggle checked={d.desktopAlarm} onChange={(desktopAlarm) => onChange(draft.with({ desktopAlarm }))} label="Also ring this Mac" hint="Sound, spoken alert and a dialog on the computer running the worker." />
        {d.kind !== 'NEW_AT_VENUE' ? (
          <Toggle checked={d.rearm} onChange={(rearm) => onChange(draft.with({ rearm }))} label="Keep watching after it rings" hint="Rings again for shows it hasn't told you about. Off = stops after the first ring." />
        ) : null}
      </div>

      <Field label="Note in the message" hint="Shown at the bottom of every WhatsApp, e.g. “Middle rows, book 4”.">
        <Input value={d.note} maxLength={300} onChange={(e) => onChange(draft.with({ note: e.target.value }))} placeholder="Optional" />
      </Field>
    </div>
  );
}

/** WhatsApp-style bubble; renders *bold* and _italic_ like WhatsApp does. */
export function WhatsAppPreview({ text }: { text: string }) {
  const html = useMemo(
    () =>
      text
        .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
        .replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')
        .replace(/(^|[\s(])_([^_\n]+)_/g, '$1<em>$2</em>'),
    [text],
  );
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium text-ink-2">WhatsApp preview (showtimes are examples)</figcaption>
      <div className="rounded-2xl bg-[#e7dfd4] p-3 dark:bg-[#0b141a]">
        <div className="relative max-h-[26rem] overflow-y-auto rounded-xl rounded-tl-sm bg-white px-3 py-2 text-[13.5px] leading-[1.45] text-[#111b21] shadow-sm dark:bg-[#202c33] dark:text-[#e9edef]">
          <p className="whitespace-pre-wrap break-words" dangerouslySetInnerHTML={{ __html: html }} />
          <p className="mt-1 text-right text-[11px] text-[#667781]">now</p>
        </div>
      </div>
    </figure>
  );
}

