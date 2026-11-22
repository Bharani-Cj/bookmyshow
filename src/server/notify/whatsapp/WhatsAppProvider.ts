import type { WhatsAppProviderId } from '../../config/AppConfig';

export interface SendResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

export interface OutboundMessage {
  /** E.164, e.g. +919876543210 */
  to: string;
  text: string;
  /** Short code a reply button can carry back (Meta interactive buttons). */
  ackCode?: string;
}

/** An inbound reply normalised from a provider webhook. */
export interface InboundReply {
  from: string; // E.164
  text: string;
}

export interface ProviderStatus {
  id: WhatsAppProviderId;
  label: string;
  configured: boolean;
  missing: string[];
  supportsReplies: boolean;
  webhookPath?: string;
  notes: string[];
}

/**
 * Sends WhatsApp messages through one service. Subclasses map the common message shape onto
 * each provider's HTTP API, and (if they support replies) parse that provider's webhook.
 */
export abstract class WhatsAppProvider {
  abstract readonly id: WhatsAppProviderId;
  abstract readonly label: string;
  readonly supportsReplies: boolean = false;
  readonly webhookPath?: string;

  abstract missingConfig(): string[];
  protected abstract deliver(msg: OutboundMessage): Promise<SendResult>;

  isConfigured(): boolean {
    return this.missingConfig().length === 0;
  }

  notes(): string[] {
    return [];
  }

  status(): ProviderStatus {
    return {
      id: this.id,
      label: this.label,
      configured: this.isConfigured(),
      missing: this.missingConfig(),
      supportsReplies: this.supportsReplies,
      webhookPath: this.webhookPath,
      notes: this.notes(),
    };
  }

  async send(msg: OutboundMessage): Promise<SendResult> {
    if (!this.isConfigured()) return { ok: false, error: `${this.label} is not configured (missing ${this.missingConfig().join(', ')})` };
    try {
      return await this.deliver(msg);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  protected async request(url: string, init: RequestInit): Promise<{ status: number; body: string; json: unknown }> {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
    const body = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(body);
    } catch {
      /* not json */
    }
    return { status: res.status, body, json };
  }
}
