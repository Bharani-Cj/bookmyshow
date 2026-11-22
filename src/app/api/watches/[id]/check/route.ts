import { app } from '@/server/container';
import { handle, type Params } from '@/server/http/route';

export const dynamic = 'force-dynamic';
/** Queue an immediate check; the worker picks it up within a few seconds. */
export const POST = handle(async (_: Request, { params }: Params) => app().watches.checkNow((await params).id));
