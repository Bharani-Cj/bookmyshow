import { createHmac, timingSafeEqual } from 'node:crypto';
import { Phone } from '@/domain/phone';
import type { AppConfig } from '../../config/AppConfig';
import { Logger } from '../../lib/Logger';
import { WhatsAppProvider, type InboundReply, type OutboundMessage, type SendResult } from './WhatsAppProvider';

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Meta WhatsApp Cloud API (official).
 * - Within 24h of the user messaging the business number: interactive message with a
 *   "✅ Got it" reply button (tap = acknowledge).
 * - Otherwise WhatsApp requires an approved template: set META_WA_TEMPLATE (one {{1}} body variable).
 */
export class MetaCloudProvider extends WhatsAppProvider {
  readonly id = 'meta' as const;
  readonly label = 'WhatsApp Cloud API (Meta)';
  override readonly supportsReplies = true;
  override readonly webhookPath = '/api/webhooks/whatsapp/meta';

  constructor(private readonly cfg: AppConfig['meta']) {
    super();
  }

  missingConfig(): string[] {
    const m: string[] = [];
    if (!this.cfg.token) m.push('META_WA_TOKEN');
    if (!this.cfg.phoneNumberId) m.push('META_WA_PHONE_NUMBER_ID');
    return m;
  }

  override notes(): string[] {
    return [
      this.cfg.template
        ? `Sends template "${this.cfg.template}" (${this.cfg.templateLang}) — works any time.`
        : 'No template set: messages only deliver within 24h of your last message to the business number. Send it "hi" once a day, or set META_WA_TEMPLATE.',
      this.cfg.verifyToken ? 'Webhook verify token set.' : 'Set META_WA_VERIFY_TOKEN to receive replies.',
    ];
  }

  protected async deliver(msg: OutboundMessage): Promise<SendResult> {
    const url = `https://graph.facebook.com/${this.cfg.apiVersion}/${this.cfg.phoneNumberId}/messages`;
    const to = Phone.digits(msg.to);
    let payload: Record<string, unknown>;
    if (this.cfg.template) {
      // Template variables can't contain newlines/tabs or long space runs.
      const flat = msg.text.replace(/\s*\n+\s*/g, ' · ').replace(/\s{4,}/g, '   ').slice(0, 1000);
      payload = {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: this.cfg.template,
          language: { code: this.cfg.templateLang },
          components: [{ type: 'body', parameters: [{ type: 'text', text: flat }] }],
        },
      };
    } else if (msg.ackCode && msg.text.length <= 1024) {
      payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: msg.text },
          action: { buttons: [{ type: 'reply', reply: { id: `ack:${msg.ackCode}`, title: '✅ Got it' } }] },
        },
      };
    } else {
      payload = { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { preview_url: false, body: msg.text.slice(0, 4096) } };
    }
    const res = await this.request(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const j = res.json as any;
    if (res.status >= 200 && res.status < 300 && j?.messages?.[0]?.id) return { ok: true, messageId: j.messages[0].id };
    return { ok: false, error: j?.error ? `${j.error.code ?? ''} ${j.error.message ?? ''}`.trim() : `HTTP ${res.status}: ${res.body.slice(0, 200)}` };
  }

  verifySubscription(params: URLSearchParams): string | null {
    const ok = params.get('hub.mode') === 'subscribe' && this.cfg.verifyToken && params.get('hub.verify_token') === this.cfg.verifyToken;
    return ok ? params.get('hub.challenge') : null;
  }

  verifySignature(rawBody: string, header: string | null): boolean {
    if (!this.cfg.appSecret) return true; // optional
    if (!header?.startsWith('sha256=')) return false;
    const expected = createHmac('sha256', this.cfg.appSecret).update(rawBody).digest('hex');
    const a = Buffer.from(header.slice(7));
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  parseWebhook(body: any): InboundReply[] {
    const out: InboundReply[] = [];
    for (const entry of body?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        for (const m of change?.value?.messages ?? []) {
          const text =
            m?.text?.body ??
            m?.interactive?.button_reply?.id ??
            m?.interactive?.button_reply?.title ??
            m?.button?.payload ??
            m?.button?.text ??
            '';
          const from = Phone.normalize(String(m?.from ?? ''), '');
          if (from && text) out.push({ from, text: String(text) });
        }
      }
    }
    return out;
  }
}

/** Twilio WhatsApp (works with the free sandbox). Replies arrive on /api/webhooks/whatsapp/twilio. */
export class TwilioProvider extends WhatsAppProvider {
  readonly id = 'twilio' as const;
  readonly label = 'Twilio WhatsApp';
  override readonly supportsReplies = true;
  override readonly webhookPath = '/api/webhooks/whatsapp/twilio';

  constructor(private readonly cfg: AppConfig['twilio']) {
    super();
  }

  missingConfig(): string[] {
    const m: string[] = [];
    if (!this.cfg.accountSid) m.push('TWILIO_ACCOUNT_SID');
    if (!this.cfg.authToken) m.push('TWILIO_AUTH_TOKEN');
    if (!this.cfg.from) m.push('TWILIO_WHATSAPP_FROM');
    return m;
  }

  override notes(): string[] {
    return [`Sending from ${this.cfg.from}. In the sandbox, each recipient must first send the join code to that number.`];
  }

  protected async deliver(msg: OutboundMessage): Promise<SendResult> {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${this.cfg.accountSid}/Messages.json`;
    const from = this.cfg.from.startsWith('whatsapp:') ? this.cfg.from : `whatsapp:${this.cfg.from}`;
    const form = new URLSearchParams({ From: from, To: `whatsapp:${msg.to}`, Body: msg.text.slice(0, 1600) });
    const res = await this.request(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.cfg.accountSid}:${this.cfg.authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });
    const j = res.json as any;
    if (res.status >= 200 && res.status < 300 && j?.sid) return { ok: true, messageId: j.sid };
    return { ok: false, error: j?.message ? `${j.code ?? ''} ${j.message}`.trim() : `HTTP ${res.status}` };
  }

  /** X-Twilio-Signature = base64(HMAC-SHA1(authToken, url + sorted(key+value))). */
  verifySignature(publicUrl: string, params: Record<string, string>, header: string | null): boolean {
    if (!header) return false;
    const data = publicUrl + Object.keys(params).sort().map((k) => k + params[k]).join('');
    const expected = createHmac('sha1', this.cfg.authToken).update(data).digest('base64');
    const a = Buffer.from(header);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  parseWebhook(params: Record<string, string>): InboundReply[] {
    const from = Phone.normalize(params.From ?? '', '');
    const text = params.ButtonPayload || params.Body || '';
    return from && text ? [{ from, text }] : [];
  }
}

/**
 * CallMeBot — free, zero-setup, but can only message the number that registered the API key,
 * and can't receive replies (acknowledge with the link or the dashboard).
 * CALLMEBOT_APIKEY="123456" for one number, or "+9198…:123456,+9199…:654321" for several.
 */
export class CallMeBotProvider extends WhatsAppProvider {
  readonly id = 'callmebot' as const;
  readonly label = 'CallMeBot';
  private readonly keys: Map<string, string>;
  private readonly fallbackKey?: string;

  constructor(cfg: AppConfig['callmebot']) {
    super();
    this.keys = new Map();
    for (const part of cfg.apiKey.split(',').map((s) => s.trim()).filter(Boolean)) {
      const i = part.lastIndexOf(':');
      if (i > 0) {
        const phone = Phone.normalize(part.slice(0, i));
        if (phone) this.keys.set(phone, part.slice(i + 1));
      } else this.fallbackKey = part;
    }
  }

  missingConfig(): string[] {
    return this.keys.size || this.fallbackKey ? [] : ['CALLMEBOT_APIKEY'];
  }

  override notes(): string[] {
    return ['Only messages numbers that activated CallMeBot. Replies are not received — acknowledge with the link in the message.'];
  }

  protected async deliver(msg: OutboundMessage): Promise<SendResult> {
    const key = this.keys.get(msg.to) ?? this.fallbackKey;
    if (!key) return { ok: false, error: `No CallMeBot API key for ${Phone.mask(msg.to)}` };
    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(msg.to)}&text=${encodeURIComponent(msg.text)}&apikey=${encodeURIComponent(key)}`;
    const res = await this.request(url, { method: 'GET' });
    if (res.status === 200 && /queued|sent/i.test(res.body)) return { ok: true, messageId: `callmebot-${Date.now()}` };
    return { ok: false, error: `HTTP ${res.status}: ${res.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)}` };
  }
}

/** Development stand-in: prints the message in the worker log. */
export class ConsoleProvider extends WhatsAppProvider {
  readonly id = 'console' as const;
  readonly label = 'Console (dry run)';
  private readonly log = new Logger('whatsapp');

  missingConfig(): string[] {
    return [];
  }

  override notes(): string[] {
    return ['Messages are printed to the worker log instead of being sent. Set WHATSAPP_PROVIDER in .env to go live.'];
  }

  protected async deliver(msg: OutboundMessage): Promise<SendResult> {
    const bar = '─'.repeat(56);
    this.log.info(`→ ${Phone.mask(msg.to)}\n${bar}\n${msg.text}\n${bar}`);
    return { ok: true, messageId: `console-${Date.now()}` };
  }
}

export class WhatsAppProviderFactory {
  static create(config: AppConfig): WhatsAppProvider {
    switch (config.whatsappProvider) {
      case 'meta':
        return new MetaCloudProvider(config.meta);
      case 'twilio':
        return new TwilioProvider(config.twilio);
      case 'callmebot':
        return new CallMeBotProvider(config.callmebot);
      default:
        return new ConsoleProvider();
    }
  }
}
