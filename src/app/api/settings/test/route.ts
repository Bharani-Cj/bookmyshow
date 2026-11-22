import { Phone } from '@/domain/phone';
import { app } from '@/server/container';
import { handle } from '@/server/http/route';
import { ValidationError } from '@/server/services/errors';

export const dynamic = 'force-dynamic';
/** Send a test WhatsApp message to { phone } or to every default contact. */
export const POST = handle(async (req: Request) => {
  const input = (await req.json().catch(() => ({}))) as { phone?: string };
  let phone: string | undefined;
  if (input.phone) {
    const { defaultCountryCode } = await app().settings.get();
    phone = Phone.normalize(input.phone, defaultCountryCode) ?? undefined;
    if (!phone) throw new ValidationError({ phone: 'Not a valid phone number' });
  }
  const results = await app().alerts.sendTest(phone);
  if (!results.length) throw new ValidationError({ phone: 'Add a WhatsApp number first' });
  return results.map((r) => ({ to: Phone.mask(r.to), ...r.result }));
});
