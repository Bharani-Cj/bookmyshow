/**
 * Typed access to environment configuration. Secrets (WhatsApp credentials) live only in
 * the environment; non-secret preferences live in the Setting table (see SettingsService).
 */
export type WhatsAppProviderId = 'meta' | 'twilio' | 'callmebot' | 'console';

export class AppConfig {
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  private str(key: string, fallback = ''): string {
    const v = this.env[key];
    return v === undefined || v === '' ? fallback : v;
  }

  private num(key: string, fallback: number): number {
    const n = Number(this.env[key]);
    return Number.isFinite(n) && this.env[key] !== '' ? n : fallback;
  }

  get databaseUrl(): string {
    return this.str('DATABASE_URL');
  }

  /**
   * Base URL used for links inside WhatsApp messages (acknowledge page). On Vercel it defaults to
   * the project's production address.
   */
  get appUrl(): string {
    const vercel = this.str('VERCEL_PROJECT_PRODUCTION_URL');
    return this.str('APP_URL', vercel ? `https://${vercel}` : 'http://localhost:3000').replace(/\/+$/, '');
  }

  /**
   * Who loads BookMyShow pages for the website:
   *   browser — this process runs Firefox itself (your Mac, a server)
   *   worker  — hand each lookup to the worker through the database (hosts that can't run a
   *             browser; the default on Vercel)
   */
  get bmsVia(): 'browser' | 'worker' {
    const fallback = this.str('VERCEL') ? 'worker' : 'browser';
    return this.str('BMS_VIA', fallback).toLowerCase() === 'worker' ? 'worker' : 'browser';
  }

  get whatsappProvider(): WhatsAppProviderId {
    const v = this.str('WHATSAPP_PROVIDER', 'console').toLowerCase();
    return (['meta', 'twilio', 'callmebot', 'console'] as const).includes(v as WhatsAppProviderId)
      ? (v as WhatsAppProviderId)
      : 'console';
  }

  get meta() {
    return {
      token: this.str('META_WA_TOKEN'),
      phoneNumberId: this.str('META_WA_PHONE_NUMBER_ID'),
      verifyToken: this.str('META_WA_VERIFY_TOKEN'),
      appSecret: this.str('META_WA_APP_SECRET'),
      apiVersion: this.str('META_WA_API_VERSION', 'v24.0'),
      template: this.str('META_WA_TEMPLATE'),
      templateLang: this.str('META_WA_TEMPLATE_LANG', 'en'),
    };
  }

  get twilio() {
    return {
      accountSid: this.str('TWILIO_ACCOUNT_SID'),
      authToken: this.str('TWILIO_AUTH_TOKEN'),
      from: this.str('TWILIO_WHATSAPP_FROM', 'whatsapp:+14155238886'),
    };
  }

  get callmebot() {
    return { apiKey: this.str('CALLMEBOT_APIKEY') };
  }

  get bms() {
    return {
      headless: this.str('BMS_HEADLESS', 'true') !== 'false',
      minGapMs: this.num('BMS_MIN_GAP_MS', 1500),
      timeoutMs: this.num('BMS_TIMEOUT_MS', 45_000),
    };
  }

  get workerTickMs(): number {
    return this.num('WORKER_TICK_MS', 5000);
  }
}
