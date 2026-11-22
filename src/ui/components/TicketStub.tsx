'use client';

import clsx from 'clsx';
import Link from 'next/link';
import type { WatchDTO } from '@/domain/dto';
import { STUB_VAR, Fmt } from '../format';
import { useNow } from '../hooks';
import { Poster, StatusPill } from './cinema';

/** One alert as a ticket: details on the left, the status stub on the right. */
export function TicketStub({ watch, onAck, acking }: { watch: WatchDTO; onAck?: (alertId: string) => void; acking?: boolean }) {
  const now = useNow();
  const w = watch;
  const ringing = w.ringing?.status === 'RINGING' ? w.ringing : null;
  const what = w.kind === 'NEW_AT_VENUE' && !w.movieTitle ? 'Anything new' : w.movieTitle ?? w.name;
  const fmt = w.formats.length ? w.formats.join(' or ') : null;
  const extra = [
    w.language,
    w.dates.length ? Fmt.days(w.dates) : w.kind === 'NEW_AT_VENUE' ? 'every day' : 'any day',
    w.timeFrom || w.timeTo ? `${w.timeFrom ?? '00:00'} to ${w.timeTo ?? '23:59'}` : null,
  ].filter(Boolean);

  return (
    <article className={clsx('ticket', ringing && 'shadow-[0_0_0_2px_var(--ring)]')} style={{ ['--stub' as string]: STUB_VAR[w.kind] }}>
      <Link href={`/watches/${w.id}`} className="flex min-w-0 gap-4 rounded-l-[14px] p-4 hover:bg-paper/60 max-sm:rounded-t-[14px] max-sm:rounded-bl-none">
        <Poster src={w.posterUrl} title={what} className="w-14" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-[13px] font-medium text-ink-3">{Fmt.kind(w.kind)}</p>
          <h3 className="display truncate text-[26px] font-bold text-ink">{what}</h3>
          <p className="text-sm text-ink-2">
            {fmt ? <span className="font-medium text-ink">{fmt} at </span> : null}
            <span className="font-medium text-ink">{fmt ? Fmt.venue(w.venue?.name).replace(/^Any/, 'any') : Fmt.venue(w.venue?.name)}</span>
            <span>, {extra.join(', ')}</span>
          </p>
          {w.lastSummary ? <p className="line-clamp-2 text-[13px] text-ink-3">{w.lastSummary}</p> : null}
        </div>
      </Link>
      <div className="ticket-stub flex flex-col justify-between gap-3 p-4 pl-6 max-sm:pl-4 max-sm:pt-5">
        <div className="flex flex-col items-start gap-2">
          <StatusPill status={w.lastStatus} ringing={Boolean(ringing)} />
          {w.state !== 'ACTIVE' ? <span className="text-[13px] font-medium text-ink-2">{w.state === 'PAUSED' ? 'Paused' : w.state === 'TRIGGERED' ? 'Rang, no longer watching' : 'Expired'}</span> : null}
        </div>
        {ringing && onAck ? (
          <button
            type="button"
            onClick={() => onAck(ringing.id)}
            disabled={acking}
            className="h-9 rounded-full bg-ring px-3 text-[13px] font-semibold text-on-ring hover:bg-ring-deep disabled:opacity-60"
          >
            Got it, stop alerts
          </button>
        ) : (
          <p className="text-[13px] leading-snug text-ink-2" suppressHydrationWarning>
            {w.state === 'ACTIVE' ? (
              <>
                Next check <span className="font-semibold text-ink" suppressHydrationWarning>{Fmt.until(w.nextCheckAt, now)}</span>
                <br />
                Checked {Fmt.ago(w.lastCheckedAt, now)}
              </>
            ) : (
              <>Checked {Fmt.ago(w.lastCheckedAt, now)}</>
            )}
          </p>
        )}
      </div>
    </article>
  );
}
