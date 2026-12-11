import { app } from '@/server/container';
import { handle } from '@/server/http/route';

export const dynamic = 'force-dynamic';
// BookMyShow lookups can be handed to the worker (BMS_VIA=worker), which may take a while.
export const maxDuration = 60;
/** Movies at ?venue=CODE across its open days, plus city listings. */
export const GET = handle(async (req: Request) => app().catalog.movieSearch(new URL(req.url).searchParams.get('venue')));
