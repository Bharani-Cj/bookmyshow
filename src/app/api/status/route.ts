import { app } from '@/server/container';
import { handle } from '@/server/http/route';

export const dynamic = 'force-dynamic';
/** Lightweight poll for the header: worker liveness + how many alerts are ringing. */
export const GET = handle(async () => {
  const c = app();
  const [worker, ringing] = await Promise.all([c.settings.worker(), c.repos.alerts.ringing()]);
  return { worker, ringing: ringing.length };
});
