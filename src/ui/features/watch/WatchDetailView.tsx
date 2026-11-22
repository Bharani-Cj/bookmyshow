'use client';

import clsx from 'clsx';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AlertDTO, WatchDetailDTO } from '@/domain/dto';
import { Phone } from '@/domain/phone';
import { BmsLinks } from '@/domain/bms';
import { DateCode } from '@/domain/DateCode';
import { api } from '../../api';
import { DayFacts, MatchBoard, Poster, StatusPill } from '../../components/cinema';
import { RingingBand } from '../../components/RingingBand';
import { Button, LinkButton, Notice } from '../../components/ui';
import { STUB_VAR, Fmt } from '../../format';
import { useAction, useNow, usePoll } from '../../hooks';

export function WatchDetailView({ initial }: { initial: WatchDetailDTO }) {
  const router = useRouter();
  const now = useNow();
  const { data: w, refresh } = usePoll(() => api.watch(initial.id), 5000, initial);
  const { pending, run, error } = useAction();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ringing = w.alerts.filter((a) => a.status === 'RINGING');

  const act = async (key: string, fn: () => Promise<unknown>) => {
    await run(key, fn);
    await refresh();
  };

  const where = Fmt.venue(w.venue?.name);
  const what = w.movieTitle ?? (w.kind === 'NEW_AT_VENUE' ? 'Anything new' : w.name);
  const details = [
    w.formats.length ? w.formats.join(' or ') : 'any format',
    w.language ?? null,
    w.dates.length ? Fmt.days(w.dates) : 'any day',
    w.timeFrom || w.timeTo ? `${w.timeFrom ?? '00:00'} to ${w.timeTo ?? '23:59'}` : null,
    w.seatCategories.length ? `${w.seatCategories.join('/')} seats` : null,
  ].filter(Boolean);
  const venueLink = w.venue ? BmsLinks.venueShowtimes(w.regionSlug, w.venue.slug, w.venue.code, w.dates.find((d) => !DateCode.isPast(d)) ?? DateCode.today()) : null;

  return (
    <>
      <RingingBand alerts={ringing} onAck={(id) => act(id, () => api.ackAlert(id))} pendingId={pending} />
      <main className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6">
        <Link href="/" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden /> All alerts
        </Link>

        <header className="flex flex-col gap-6 rounded-2xl p-5 sm:flex-row sm:p-6" style={{ background: STUB_VAR[w.kind] }}>
          <Poster src={w.posterUrl} title={what} className="w-24 self-start" />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={w.lastStatus} ringing={ringing.length > 0} />
              <span className="text-sm font-medium text-ink-2">{Fmt.kind(w.kind)}</span>
              {w.state !== 'ACTIVE' ? <span className="rounded-full bg-ink/10 px-2.5 py-0.5 text-[13px] font-semibold">{w.state === 'PAUSED' ? 'Paused' : w.state === 'TRIGGERED' ? 'Rang, not watching' : 'Expired'}</span> : null}
            </div>
            <h1 className="display text-[40px] font-extrabold sm:text-[54px]">{what}</h1>
            <p className="text-ink-2">
              <span className="font-semibold text-ink">{where}</span>, {details.join(', ')}.
            </p>
            {w.lastSummary ? <p className="max-w-prose text-[15px] text-ink">{w.lastSummary}</p> : <p className="text-ink-2">Waiting for the first check…</p>}
            <p className="text-[13px] text-ink-2" suppressHydrationWarning>
              Checked {Fmt.ago(w.lastCheckedAt, now)}. {w.state === 'ACTIVE' ? <>Next check {Fmt.until(w.nextCheckAt, now)}.</> : null}
              {w.failureStreak ? <> {w.failureStreak} failed check(s) in a row, retrying with back-off.</> : null}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="primary" busy={pending === 'check'} onClick={() => act('check', () => api.checkNow(w.id))} disabled={w.state === 'PAUSED'}>
                Check now
              </Button>
              {w.state === 'PAUSED' ? (
                <Button busy={pending === 'state'} onClick={() => act('state', () => api.setWatchState(w.id, 'ACTIVE'))}>
                  Resume
                </Button>
              ) : w.state === 'ACTIVE' ? (
                <Button busy={pending === 'state'} onClick={() => act('state', () => api.setWatchState(w.id, 'PAUSED'))}>
                  Pause
                </Button>
              ) : (
                <Button busy={pending === 'state'} onClick={() => act('state', () => api.setWatchState(w.id, 'ACTIVE'))}>
                  Watch again
                </Button>
              )}
              <LinkButton href={`/watches/${w.id}/edit`}>Edit</LinkButton>
              {venueLink ? (
                <LinkButton href={venueLink} external variant="ghost">
                  Open on BookMyShow
                </LinkButton>
              ) : null}
              {confirmDelete ? (
                <span className="flex items-center gap-2">
                  <Button variant="danger" busy={pending === 'delete'} onClick={async () => {
                    await run('delete', () => api.deleteWatch(w.id));
                    router.push('/');
                    router.refresh();
                  }}>
                    Delete for good
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                    Keep
                  </Button>
                </span>
              ) : (
                <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                  Delete
                </Button>
              )}
            </div>
            {error ? <Notice tone="bad">{error}</Notice> : null}
          </div>
        </header>

        {w.lastDateFacts?.length ? (
          <section className="flex flex-col gap-3">
            <h2 className="display text-[28px] font-bold">Days</h2>
            <DayFacts facts={w.lastDateFacts} />
          </section>
        ) : null}

        {w.lastMatches?.length ? (
          <section className="flex flex-col gap-3">
            <h2 className="display text-[28px] font-bold">Matching shows</h2>
            <p className="text-[13px] text-ink-3">From the last check. Tap a time to open it on BookMyShow.</p>
            <MatchBoard matches={w.lastMatches} />
          </section>
        ) : null}

        <div className="grid gap-10 lg:grid-cols-2">
          <section className="flex flex-col gap-3">
            <h2 className="display text-[28px] font-bold">Checks</h2>
            {w.checks.length ? (
              <ol className="flex flex-col divide-y divide-line">
                {w.checks.slice(0, 25).map((c) => (
                  <li key={c.id} className="flex flex-col gap-1 py-3">
                    <div className="flex items-center gap-2">
                      <StatusPill status={c.status} />
                      <span className="text-[13px] text-ink-3" suppressHydrationWarning>
                        {Fmt.stamp(c.createdAt)}. {c.fetches} page{c.fetches === 1 ? '' : 's'} in {(c.durationMs / 1000).toFixed(1)} s.
                      </span>
                    </div>
                    <p className="text-sm text-ink-2">{c.summary}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-ink-3">No checks yet. The worker checks within a few seconds of creating an alert.</p>
            )}
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="display text-[28px] font-bold">Rings</h2>
            <RingSettings w={w} />
            {w.alerts.length ? (
              <ol className="flex flex-col divide-y divide-line">
                {w.alerts.map((a) => (
                  <AlertRow key={a.id} a={a} onCancel={() => act(`cancel-${a.id}`, () => api.cancelAlert(a.id))} cancelling={pending === `cancel-${a.id}`} />
                ))}
              </ol>
            ) : (
              <p className="text-sm text-ink-3">Hasn&apos;t rung yet.</p>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

function RingSettings({ w }: { w: WatchDetailDTO }) {
  const to = w.recipients.length ? w.recipients.map((r) => `${r.name} (${Phone.mask(r.phone)})`).join(', ') : 'your default numbers';
  return (
    <p className="text-sm text-ink-2">
      Checks every {Fmt.every(w.checkEverySec)}. Messages {to} and repeats every {Fmt.every(w.repeatEverySec)}
      {w.maxRepeats ? `, up to ${w.maxRepeats} reminders` : ' until someone replies OK'}.{w.desktopAlarm ? ' Also rings the Mac.' : ''}
      {w.rearm ? ' Keeps watching after it rings.' : ''}
      {w.note ? ` Note: “${w.note}”.` : ''}
    </p>
  );
}

function AlertRow({ a, onCancel, cancelling }: { a: AlertDTO; onCancel: () => void; cancelling: boolean }) {
  const [open, setOpen] = useState(false);
  const failed = a.deliveries?.filter((d) => !d.ok) ?? [];
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{a.title}</p>
        <span
          className={clsx(
            'rounded-full px-2.5 py-0.5 text-[13px] font-semibold',
            a.status === 'RINGING' && 'bg-ring text-on-ring',
            a.status === 'ACKNOWLEDGED' && 'bg-avail/15 text-avail',
            a.status === 'EXHAUSTED' && 'bg-full/15 text-full',
            a.status === 'CANCELLED' && 'bg-ink/8 text-ink-2',
          )}
        >
          {a.status === 'RINGING' ? 'Ringing' : a.status === 'ACKNOWLEDGED' ? 'Stopped' : a.status === 'EXHAUSTED' ? 'No answer' : 'Cancelled'}
        </span>
      </div>
      <p className="text-[13px] text-ink-3" suppressHydrationWarning>
        {Fmt.stamp(a.createdAt)}. Sent {a.attempts} time{a.attempts === 1 ? '' : 's'}.
        {a.acknowledgedAt ? ` Stopped ${Fmt.stamp(a.acknowledgedAt)} via ${a.acknowledgedVia}.` : ''}
        {failed.length ? ` ${failed.length} delivery error(s).` : ''}
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Hide message' : 'Show message'}
        </Button>
        {a.status === 'RINGING' ? (
          <Button size="sm" variant="danger" busy={cancelling} onClick={onCancel}>
            Cancel quietly
          </Button>
        ) : null}
      </div>
      {open ? (
        <div className="flex flex-col gap-2">
          <pre className="whitespace-pre-wrap rounded-xl bg-surface p-3 font-sans text-[13px] shadow-[inset_0_0_0_1px_var(--line)]">{a.body}</pre>
          {a.deliveries?.length ? (
            <ul className="flex flex-col gap-1 text-[13px] text-ink-2">
              {a.deliveries.map((d) => (
                <li key={d.id}>
                  #{d.attempt} {d.channel === 'desktop' ? 'Mac alarm' : `${d.contactName ?? ''} ${d.phone ? Phone.mask(d.phone) : ''}`} at {Fmt.clock(d.createdAt)}:{' '}
                  {d.ok ? <span className="text-avail">sent</span> : <span className="text-ring">{d.error ?? 'failed'}</span>}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
