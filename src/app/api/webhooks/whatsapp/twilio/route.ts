import { app } from '@/server/container';

export const dynamic = 'force-dynamic';

/** Incoming WhatsApp messages from Twilio (form-encoded). Replies with empty TwiML. */
export async function POST(req: Request) {
  const form = await req.formData();
  const params: Record<string, string> = {};
  for (const [k, v] of form.entries()) params[k] = String(v);
  const res = await app().webhooks.twilio(params, req.headers.get('x-twilio-signature'), new URL(req.url).pathname);
  return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', {
    status: res.status,
    headers: { 'Content-Type': 'text/xml' },
  });
}
