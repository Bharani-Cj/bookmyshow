import type { Metadata } from 'next';
import { app } from '@/server/container';
import { SettingsView } from '@/ui/features/settings/SettingsView';

export const metadata: Metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const c = app();
  const [settings, contacts, worker] = await Promise.all([c.settings.get(), c.contacts.list(), c.settings.worker()]);
  return <SettingsView settings={settings} contacts={contacts} worker={worker} provider={c.settings.provider()} appUrl={c.settings.appUrl} />;
}
