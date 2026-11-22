'use client';

import { BellRing } from 'lucide-react';
import type { AlertDTO } from '@/domain/dto';
import { Fmt } from '../format';
import { useNow } from '../hooks';
import { Button, LinkButton } from './ui';

/** The loud part: shown across the top while any alert is ringing. */
export function RingingBand({ alerts, onAck, pendingId }: { alerts: AlertDTO[]; onAck: (id: string) => void; pendingId?: string | null }) {
  const now = useNow();
  if (!alerts.length) return null;
  return (
    <div className="ringing-band" role="alert" aria-live="assertive">
      <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6">
        {alerts.map((a) => (
          <div key={a.id} className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <BellRing className="bell-swing mt-1 size-8 shrink-0" aria-hidden />
              <div className="min-w-0">
                <p className="display text-[34px] font-extrabold leading-none sm:text-[44px]">{a.title}</p>
                <p className="mt-2 text-sm text-on-ring/90" suppressHydrationWarning>
                  Sent {a.attempts} time{a.attempts === 1 ? '' : 's'} on WhatsApp.
                  {a.nextSendAt ? <> Next reminder {Fmt.until(a.nextSendAt, now)}.</> : null}
                  {a.maxRepeats ? <> Stops after {a.maxRepeats} reminders.</> : <> Keeps going until you stop it.</>}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button variant="onRing" size="lg" busy={pendingId === a.id} onClick={() => onAck(a.id)}>
                Got it, stop alerts
              </Button>
              {a.bookingUrl ? (
                <LinkButton href={a.bookingUrl} external size="lg" variant="ghost" className="!text-on-ring shadow-[inset_0_0_0_2px_rgba(255,255,255,.75)] hover:!bg-white/10">
                  Book on BookMyShow
                </LinkButton>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
