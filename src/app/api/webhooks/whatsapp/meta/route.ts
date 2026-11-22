import { app } from '@/server/container';

export const dynamic = 'force-dynamic';

/** Meta webhook verification handshake. */
export async function GET(req: Request) {
  const challenge = app().webhooks.metaVerify(new URL(req.url).searchParams);
  return challenge ? new Response(challenge, { status: 200 }) : new Response('Forbidden', { status: 403 });
}

/** Incoming WhatsApp messages / button taps. */
export async function POST(req: Request) {
  const raw = await req.text();
  const res = await app().webhooks.meta(raw, req.headers.get('x-hub-signature-256'));
  return Response.json({ acknowledged: res.acked }, { status: res.status });
}
