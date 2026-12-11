import { ResolveLinkSchema } from '@/domain/schemas';
import { app } from '@/server/container';
import { body, handle } from '@/server/http/route';

export const dynamic = 'force-dynamic';
// BookMyShow lookups can be handed to the worker (BMS_VIA=worker), which may take a while.
export const maxDuration = 60;
/** { url } — a pasted BookMyShow movie or theatre link. */
export const POST = handle(async (req: Request) => app().catalog.resolveLink(ResolveLinkSchema.parse(await body(req)).url));
