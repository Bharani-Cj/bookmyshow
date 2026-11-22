import { app } from '@/server/container';
import { body, handle, type Params } from '@/server/http/route';

export const dynamic = 'force-dynamic';
export const PATCH = handle(async (req: Request, { params }: Params) => app().contacts.update((await params).id, await body(req)));
export const DELETE = handle(async (_: Request, { params }: Params) => app().contacts.remove((await params).id));
