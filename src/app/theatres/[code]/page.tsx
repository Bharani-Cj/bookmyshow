import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { app } from '@/server/container';
import { TheatreBoard } from '@/ui/features/theatres/TheatreBoard';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const v = await app().repos.venues.find((await params).code);
  return { title: v?.name ?? 'Theatre' };
}

export default async function TheatrePage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ date?: string }> }) {
  const { code } = await params;
  const { date } = await searchParams;
  const c = app();
  const venue = await c.repos.venues.find(code);
  if (!venue) notFound();
  const settings = await c.settings.get();
  return <TheatreBoard code={code} name={venue.name} date={date} regionSlug={venue.regionSlug} defaultVenueCode={settings.defaultVenueCode} />;
}
