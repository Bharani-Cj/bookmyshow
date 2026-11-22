import { app } from '@/server/container';
import { body, handle } from '@/server/http/route';

export const dynamic = 'force-dynamic';
export const GET = handle(async () => app().watches.list());
export const POST = handle(async (req: Request) => app().watches.create(await body(req)));
