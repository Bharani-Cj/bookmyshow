import { app } from '@/server/container';
import { body, handle, type Params } from '@/server/http/route';

export const dynamic = 'force-dynamic';
// BookMyShow lookups can be handed to the worker (BMS_VIA=worker), which may take a while.
export const maxDuration = 60;
export const GET = handle(async (req: Request, { params }: Params<'code'>) => {
  const url = new URL(req.url);
  return app().catalog.theatreDay((await params).code, url.searchParams.get('date') ?? undefined, { fresh: url.searchParams.get('fresh') === '1' });
});
/** { isFavorite: boolean } */
export const PATCH = handle(async (req: Request, { params }: Params<'code'>) => {
  const b = (await body(req)) as { isFavorite?: boolean };
  return app().catalog.setFavorite((await params).code, Boolean(b.isFavorite));
});
