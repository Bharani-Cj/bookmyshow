import { ResolveLinkSchema } from '@/domain/schemas';
import { app } from '@/server/container';
import { body, handle } from '@/server/http/route';

export const dynamic = 'force-dynamic';
/** { url } — a pasted BookMyShow movie or theatre link. */
export const POST = handle(async (req: Request) => app().catalog.resolveLink(ResolveLinkSchema.parse(await body(req)).url));
