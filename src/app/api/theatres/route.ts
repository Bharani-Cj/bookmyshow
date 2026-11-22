import { app } from '@/server/container';
import { handle } from '@/server/http/route';

export const dynamic = 'force-dynamic';
export const GET = handle(async () => app().catalog.listVenues());
/** Discover theatres in the city from popular movies' showtime pages (~6 page loads). */
export const POST = handle(async () => app().catalog.refreshDirectory());
