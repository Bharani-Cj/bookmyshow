'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { DashboardDTO, TheatreDTO, WatchDTO } from '@/domain/dto';
import { Phone } from '@/domain/phone';
import { api } from '../../api';
import { ShowtimePill, showPrice } from '../../components/cinema';
import { RingingBand } from '../../components/RingingBand';
import { TicketStub } from '../../components/TicketStub';
import { LinkButton, Notice, Section } from '../../components/ui';
import { Fmt } from '../../format';
import { useAction, usePoll } from '../../hooks';

const ORDER: Record<WatchDTO['state'], number> = { ACTIVE: 0, PAUSED: 1, TRIGGERED: 2, EXPIRED: 3 };

export function DashboardView({ initial }: { initial: DashboardDTO }) {
  const { data, refresh } = usePoll(api.dashboard, 5000, initial);
  const { pending, run, error } = useAction();
  const ack = async (id: string) => {
    await run(id, () => api.ackAlert(id));
    await refresh();
  };

  const watches = [...data.watches].sort((a, b) => Number(Boolean(b.ringing)) - Number(Boolean(a.ringing)) || ORDER[a.state] - ORDER[b.state]);
  const venue = data.settings.defaultVenueCode;

  return (
    <>
      <RingingBand alerts={data.ringing} onAck={ack} pendingId={pending} />
      <main className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6">
        <SetupNotices data={data} />
        {error ? <Notice tone="bad">{error}</Notice> : null}

        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Section
            title="Your alerts"
            aside={
              <LinkButton href="/watches/new" variant="primary">
                <Plus className="size-4" aria-hidden /> New alert
              </LinkButton>
            }
          >
            {watches.length ? (
              <div className="flex flex-col gap-3">
                {watches.map((w) => (
                  <TicketStub key={w.id} watch={w} onAck={ack} acking={pending === w.ringing?.id} />
                ))}
              </div>
            ) : (
              <EmptyAlerts venueCode={venue} />
            )}
          </Section>

          <aside className="flex flex-col gap-10">
            {venue ? <TheatreToday code={venue} /> : null}
            <RecentAlerts data={data} />
          </aside>
        </div>
      </main>
    </>
  );
}

function SetupNotices({ data }: { data: DashboardDTO }) {
  const items = [];
  if (!data.worker.online)
    items.push(
      <Notice key="worker" tone="bad">
        <strong>The worker isn&apos;t running</strong>, so nothing is being checked. Start everything with <code className="rounded bg-ink/8 px-1">npm run dev</code>, or just the worker with{' '}
        <code className="rounded bg-ink/8 px-1">npm run worker</code>.
      </Notice>,
    );
  if (!data.contacts.length)
    items.push(
      <Notice key="contacts" tone="warn" action={<LinkButton href="/settings#recipients" size="sm" variant="primary">Add number</LinkButton>}>
        <strong>Add your WhatsApp number</strong> so alerts have somewhere to go.
      </Notice>,
    );
  if (data.provider.id === 'console')
    items.push(
      <Notice key="provider" tone="info" action={<LinkButton href="/settings#whatsapp" size="sm">Set up WhatsApp</LinkButton>}>
        WhatsApp is in <strong>dry-run mode</strong>: messages are printed in the worker log instead of being sent.
      </Notice>,
    );
  else if (!data.provider.configured)
    items.push(
      <Notice key="provider" tone="bad" action={<LinkButton href="/settings#whatsapp" size="sm">Fix</LinkButton>}>
        {data.provider.label} is missing {data.provider.missing.join(', ')} in <code>.env</code>.
      </Notice>,
    );
  return items.length ? <div className="flex flex-col gap-2">{items}</div> : null;
}

function EmptyAlerts({ venueCode }: { venueCode: string | null }) {
  const v = venueCode ? `&venue=${venueCode}` : '';
  const presets = [
    { href: `/watches/new?kind=BOOKINGS_OPEN&format=EPIQ${v}`, title: 'EPIQ tickets open', body: 'Ring me the moment an EPIQ show is bookable.' },
    { href: `/watches/new?kind=DATE_OPEN${v}`, title: 'My day opens', body: "Bookings are open, but not for Friday yet." },
    { href: `/watches/new?kind=NEW_AT_VENUE${v}`, title: 'Anything new', body: 'Ring me when the theatre adds a movie or a day.' },
  ];
  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-surface p-6 shadow-[0_0_0_1px_var(--line)]">
      <p className="text-ink-2">No alerts yet. Pick a starting point — you can change everything on the next screen.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {presets.map((p) => (
          <Link key={p.href} href={p.href} className="flex flex-col gap-1 rounded-xl bg-paper p-4 hover:shadow-[inset_0_0_0_1.5px_var(--ink)]">
            <span className="display text-[22px] font-bold">{p.title}</span>
            <span className="text-[13px] text-ink-2">{p.body}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

/** "At Broadway today": proof the theatre can be read, and a shortcut to the full board. */
function TheatreToday({ code }: { code: string }) {
  const [t, setT] = useState<TheatreDTO | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.theatre(code).then(setT, (e) => setErr(e.message));
  }, [code]);

  const name = t?.venue?.name ?? t?.day.venue.name;
  const movies = t?.day.movies.slice(0, 5) ?? [];
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-end justify-between">
        <h2 className="display text-[28px] font-bold">{name ? Fmt.venue(name) : 'Your theatre'}</h2>
        <Link href={`/theatres/${code}`} className="text-sm font-medium text-ink-2 hover:text-ink">
          All shows
        </Link>
      </div>
      {err ? <p className="text-sm text-ring">{err}</p> : null}
      {!t && !err ? <p className="text-sm text-ink-3">Reading today&apos;s shows from BookMyShow…</p> : null}
      {t ? (
        <>
          <p className="text-[13px] text-ink-3">
            {t.day.servedDate === t.day.requestedDate ? 'Today' : Fmt.day(t.day.servedDate)}, {t.day.movies.length} movies. Updated {Fmt.ago(t.fetchedAt)}.
          </p>
          <ul className="flex flex-col divide-y divide-line">
            {movies.map((m) => {
              const shows = m.variants.flatMap((v) => v.shows).filter((s) => s.bookable).slice(0, 3);
              return (
                <li key={m.groupCode ?? m.title} className="flex flex-col gap-2 py-3">
                  <p className="font-semibold">{m.title}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {shows.length ? (
                      shows.map((s) => <ShowtimePill key={s.sessionId} compact time={s.time} availability={s.availability} bookable={s.bookable} attributes={s.attributes} price={showPrice(s)} />)
                    ) : (
                      <span className="text-[13px] text-ink-3">No bookable shows left today</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </section>
  );
}

function RecentAlerts({ data }: { data: DashboardDTO }) {
  const list = data.recentAlerts.filter((a) => a.status !== 'RINGING').slice(0, 6);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="display text-[28px] font-bold">Recent rings</h2>
      {list.length ? (
        <ul className="flex flex-col divide-y divide-line">
          {list.map((a) => (
            <li key={a.id} className="flex flex-col gap-0.5 py-3">
              <Link href={`/watches/${a.watchId}`} className="font-medium hover:underline">
                {a.title}
              </Link>
              <p className="text-[13px] text-ink-3" suppressHydrationWarning>
                {Fmt.stamp(a.createdAt)}. {a.status === 'ACKNOWLEDGED' ? `Stopped via ${a.acknowledgedVia ?? 'dashboard'}` : a.status === 'EXHAUSTED' ? `No answer after ${a.attempts} sends` : 'Cancelled'}.
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-3">
          Nothing has rung yet.{' '}
          {data.contacts.length ? `Alerts go to ${data.contacts.map((c) => Phone.mask(c.phone)).join(', ')}.` : ''}
        </p>
      )}
    </section>
  );
}
