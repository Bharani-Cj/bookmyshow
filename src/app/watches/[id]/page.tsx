import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { app } from '@/server/container';
import { NotFoundError } from '@/server/services/errors';
import { WatchDetailView } from '@/ui/features/watch/WatchDetailView';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const w = await app().watches.get((await params).id).catch(() => null);
  return { title: w?.name ?? 'Alert' };
}

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const watch = await app().watches.get(id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  return <WatchDetailView initial={watch} />;
}
