import { app } from '@/server/container';
import { handle } from '@/server/http/route';

export const dynamic = 'force-dynamic';
export const GET = handle(async () => app().watches.dashboard());
