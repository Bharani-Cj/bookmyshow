import { app } from '@/server/container';
import { body, handle, type Params } from '@/server/http/route';

export const dynamic = 'force-dynamic';
export const GET = handle(async (_: Request, { params }: Params) => app().watches.get((await params).id));
export const PUT = handle(async (req: Request, { params }: Params) => app().watches.update((await params).id, await body(req)));
/** { state: "ACTIVE" | "PAUSED" } */
export const PATCH = handle(async (req: Request, { params }: Params) => app().watches.setState((await params).id, await body(req)));
export const DELETE = handle(async (_: Request, { params }: Params) => app().watches.remove((await params).id));
