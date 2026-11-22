import { app } from '@/server/container';
import { DashboardView } from '@/ui/features/dashboard/DashboardView';

export const dynamic = 'force-dynamic';

export default async function Home() {
  return <DashboardView initial={await app().watches.dashboard()} />;
}
