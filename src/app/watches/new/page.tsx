import type { Metadata } from 'next';
import { app } from '@/server/container';
import { BuilderEntry, type Prefill } from '@/ui/features/builder/BuilderEntry';

export const metadata: Metadata = { title: 'New alert' };
export const dynamic = 'force-dynamic';

export default async function NewAlertPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : undefined);
  const prefill: Prefill = { kind: one('kind'), venue: one('venue'), format: one('format'), date: one('date'), title: one('title'), group: one('group'), slug: one('slug'), event: one('event'), poster: one('poster') };
  const c = app();
  const [settings, venues, contacts] = await Promise.all([c.settings.get(), c.catalog.listVenues(), c.contacts.list()]);
  const provider = c.settings.provider();
  return <BuilderEntry settings={settings} venues={venues} contacts={contacts} appUrl={c.settings.appUrl} canReply={provider.supportsReplies} prefill={prefill} />;
}
