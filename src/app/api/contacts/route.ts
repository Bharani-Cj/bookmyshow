import { app } from '@/server/container';
import { body, handle } from '@/server/http/route';

export const dynamic = 'force-dynamic';
export const GET = handle(async () => app().contacts.list());
export const POST = handle(async (req: Request) => app().contacts.create(await body(req)));
