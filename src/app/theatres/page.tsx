import type { Metadata } from 'next';
import { app } from '@/server/container';
import { TheatreDirectory } from '@/ui/features/theatres/TheatreDirectory';

export const metadata: Metadata = { title: 'Theatres' };
export const dynamic = 'force-dynamic';

export default async function TheatresPage() {
  const c = app();
  const [venues, settings] = await Promise.all([c.catalog.listVenues(), c.settings.get()]);
  return <TheatreDirectory initial={venues} settings={settings} />;
}
