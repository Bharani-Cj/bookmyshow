import { app } from '@/server/container';
import { handle, type Params } from '@/server/http/route';
import { NotFoundError } from '@/server/services/errors';

export const dynamic = 'force-dynamic';
export const POST = handle(async (_: Request, { params }: Params) => {
  const a = await app().alerts.acknowledge({ id: (await params).id }, 'dashboard');
  if (!a) throw new NotFoundError('Alert');
  return a;
});
