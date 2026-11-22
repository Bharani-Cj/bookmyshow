import type { Metadata } from 'next';
import { AlertRepository } from '@/server/repositories/AlertRepository';
import { app } from '@/server/container';
import { AckView } from '@/ui/features/ack/AckView';

export const metadata: Metadata = { title: 'Stop alert', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Opened from the link in a WhatsApp alert. Viewing never acknowledges — the button does (POST). */
export default async function AckPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await app().repos.alerts.findByToken(token);
  return <AckView token={token} alert={row ? AlertRepository.toDTO(row) : null} />;
}
