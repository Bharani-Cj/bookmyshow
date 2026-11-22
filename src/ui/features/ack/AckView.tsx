'use client';

import { BellOff, BellRing } from 'lucide-react';
import { useState } from 'react';
import type { AlertDTO } from '@/domain/dto';
import { api } from '../../api';
import { Button, LinkButton } from '../../components/ui';
import { Fmt } from '../../format';

export function AckView({ token, alert }: { token: string; alert: AlertDTO | null }) {
  const [a, setA] = useState(alert);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!a) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 py-16">
        <h1 className="display text-[40px] font-extrabold">Link not found</h1>
        <p className="text-ink-2">This alert link doesn&apos;t exist anymore. The alert may have been deleted.</p>
      </main>
    );
  }
  const ringing = a.status === 'RINGING';
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <div className={ringing ? 'ringing-band -mx-4 flex flex-col gap-3 px-6 py-8 sm:rounded-2xl' : 'flex flex-col gap-3'}>
        {ringing ? <BellRing className="bell-swing size-10" aria-hidden /> : <BellOff className="size-10 text-avail" aria-hidden />}
        <h1 className="display text-[40px] font-extrabold leading-none">{a.title}</h1>
        <p className={ringing ? 'text-on-ring/90' : 'text-ink-2'} suppressHydrationWarning>
          {ringing
            ? `Sent ${a.attempts} time${a.attempts === 1 ? '' : 's'}. It keeps ringing until you stop it.`
            : a.status === 'ACKNOWLEDGED'
              ? `Stopped ${a.acknowledgedAt ? Fmt.stamp(a.acknowledgedAt) : ''} via ${a.acknowledgedVia}.`
              : a.status === 'EXHAUSTED'
                ? 'This alert already stopped after its last reminder.'
                : 'This alert was cancelled.'}
        </p>
      </div>
      {ringing ? (
        <Button
          variant="primary"
          size="lg"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              setA(await api.ackToken(token));
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Got it, stop alerts
        </Button>
      ) : null}
      {error ? <p className="text-sm text-ring">{error}</p> : null}
      {a.bookingUrl ? (
        <LinkButton href={a.bookingUrl} external size="lg">
          Book on BookMyShow
        </LinkButton>
      ) : null}
    </main>
  );
}
