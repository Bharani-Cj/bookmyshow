import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { app } from '@/server/container';
import { NotFoundError } from '@/server/services/errors';
import { BuilderEntry } from '@/ui/features/builder/BuilderEntry';

export const metadata: Metadata = { title: 'Edit alert' };
export const dynamic = 'force-dynamic';

export default async function EditAlertPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = app();
  const watch = await c.watches.get(id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const [settings, venues, contacts] = await Promise.all([c.settings.get(), c.catalog.listVenues(), c.contacts.list()]);
  return <BuilderEntry settings={settings} venues={venues} contacts={contacts} appUrl={c.settings.appUrl} canReply={c.settings.provider().supportsReplies} watch={watch} />;
}
