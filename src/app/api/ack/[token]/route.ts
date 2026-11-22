import { app } from '@/server/container';
import { handle, type Params } from '@/server/http/route';
import { NotFoundError } from '@/server/services/errors';

export const dynamic = 'force-dynamic';
/** POST only — link previews (WhatsApp fetches URLs) must never acknowledge an alert. */
export const POST = handle(async (_: Request, { params }: Params<'token'>) => {
  const a = await app().alerts.acknowledge({ token: (await params).token }, 'acknowledge link');
  if (!a) throw new NotFoundError('Alert');
  return a;
});
