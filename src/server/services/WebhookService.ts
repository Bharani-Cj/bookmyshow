import type { AlertService } from '../alerts/AlertService';
import type { AppConfig } from '../config/AppConfig';
import { Logger } from '../lib/Logger';
import { MetaCloudProvider, TwilioProvider } from '../notify/whatsapp/providers';
import type { WhatsAppProvider } from '../notify/whatsapp/WhatsAppProvider';

/** Turns provider webhooks (WhatsApp replies) into acknowledgements. */
export class WebhookService {
  private readonly log = new Logger('webhook');

  constructor(
    private readonly provider: WhatsAppProvider,
    private readonly alerts: AlertService,
    private readonly config: AppConfig,
  ) {}

  /** Meta's GET subscription handshake. Returns the challenge, or null to reject. */
  metaVerify(params: URLSearchParams): string | null {
    const meta = this.provider instanceof MetaCloudProvider ? this.provider : new MetaCloudProvider(this.config.meta);
    return meta.verifySubscription(params);
  }

  async meta(rawBody: string, signature: string | null): Promise<{ status: number; acked: number }> {
    const meta = this.provider instanceof MetaCloudProvider ? this.provider : new MetaCloudProvider(this.config.meta);
    if (!meta.verifySignature(rawBody, signature)) {
      this.log.warn('Meta webhook signature mismatch — ignored');
      return { status: 401, acked: 0 };
    }
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return { status: 400, acked: 0 };
    }
    let acked = 0;
    for (const reply of meta.parseWebhook(body)) acked += (await this.alerts.acknowledgeFromReply('meta', reply.from, reply.text)).length;
    return { status: 200, acked };
  }

  async twilio(params: Record<string, string>, signature: string | null, path: string): Promise<{ status: number; acked: number }> {
    const twilio = this.provider instanceof TwilioProvider ? this.provider : new TwilioProvider(this.config.twilio);
    const publicUrl = `${this.config.appUrl}${path}`;
    const isLocal = /localhost|127\.0\.0\.1/.test(this.config.appUrl);
    // Twilio signs the public URL it called; only enforce when APP_URL is that public URL.
    if (this.config.twilio.authToken && !isLocal && !twilio.verifySignature(publicUrl, params, signature)) {
      this.log.warn('Twilio webhook signature mismatch — ignored (is APP_URL your public URL?)');
      return { status: 401, acked: 0 };
    }
    let acked = 0;
    for (const reply of twilio.parseWebhook(params)) acked += (await this.alerts.acknowledgeFromReply('twilio', reply.from, reply.text)).length;
    return { status: 200, acked };
  }
}
