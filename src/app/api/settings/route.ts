import { app } from '@/server/container';
import { body, handle } from '@/server/http/route';

export const dynamic = 'force-dynamic';
export const GET = handle(async () => {
  const s = app().settings;
  return { settings: await s.get(), provider: s.provider(), worker: await s.worker(), appUrl: s.appUrl };
});
export const PUT = handle(async (req: Request) => app().settings.update(await body(req)));
