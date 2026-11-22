import type { Browser, BrowserContext } from 'playwright';
import { Logger } from '../lib/Logger';

export class BmsBlockedError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number,
  ) {
    super(message);
    this.name = 'BmsBlockedError';
  }
}

export class BmsLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BmsLayoutError';
  }
}

export interface PageState {
  url: string;
  finalUrl: string;
  status: number;
  title: string;
  /** Selected slices of window.__INITIAL_STATE__. */
  state: Record<string, unknown>;
}

export interface BmsBrowserOptions {
  headless: boolean;
  /** Minimum gap between two page loads (politeness + Cloudflare). */
  minGapMs: number;
  timeoutMs: number;
  /** Close Firefox after this long without requests. */
  idleCloseMs?: number;
  /** Restart Firefox after this many page loads. */
  recycleAfter?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Reads BookMyShow pages through a real (headless) Firefox.
 *
 * Why a browser: Cloudflare rejects plain HTTP clients (curl, fetch, Playwright's request API)
 * with 403, and flags a browser session after its first page. A *fresh incognito context per
 * page* inside one long-lived Firefox passes reliably, so that's what every fetch does.
 *
 * Why no DOM scraping: every page ships its data as JSON in `window.__INITIAL_STATE__`
 * (server-rendered Redux state). We read that and stop — no rendering, images or scripts needed.
 */
export class BmsBrowser {
  private browser: Browser | null = null;
  private launching: Promise<Browser> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private lastRequestAt = 0;
  private loadsSinceLaunch = 0;
  private idleTimer: NodeJS.Timeout | null = null;
  private readonly log = new Logger('bms');
  private stats = { loads: 0, blocked: 0, errors: 0 };

  constructor(private readonly opts: BmsBrowserOptions) {}

  get counters() {
    return { ...this.stats };
  }

  /** Load `url` and return the requested state slices. Calls are serialised. */
  fetchState(url: string, slices: string[]): Promise<PageState> {
    const run = this.queue.then(() => this.loadWithRetry(url, slices));
    this.queue = run.catch(() => undefined);
    return run;
  }

  async close(): Promise<void> {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    const b = this.browser;
    this.browser = null;
    this.launching = null;
    if (b) await b.close().catch(() => undefined);
  }

  private async loadWithRetry(url: string, slices: string[]): Promise<PageState> {
    const attempts = 3;
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.withWatchdog(this.load(url, slices), url);
      } catch (err) {
        const blocked = err instanceof BmsBlockedError;
        if (blocked) this.stats.blocked++;
        else this.stats.errors++;
        const retriable = blocked || /Timeout|NS_ERROR|net::|Target closed|has been closed/i.test(String(err));
        if (!retriable || attempt >= attempts) throw err;
        const wait = 2000 * attempt + Math.random() * 1500;
        this.log.warn(`${blocked ? 'blocked' : 'load failed'} (attempt ${attempt}), restarting Firefox in ${Math.round(wait)}ms`, err);
        await this.close();
        await sleep(wait);
      }
    }
  }

  /**
   * Playwright calls other than goto() have no timeout of their own; if Firefox wedges (e.g. after
   * the Mac sleeps) a load could hang forever and block every queued request. Bound the whole load
   * and restart Firefox when it's exceeded.
   */
  private async withWatchdog<T>(work: Promise<T>, url: string): Promise<T> {
    const limit = this.opts.timeoutMs + 20_000;
    let timer: NodeJS.Timeout | undefined;
    const watchdog = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        void this.close();
        reject(new Error(`Timeout: loading ${url} took over ${Math.round(limit / 1000)}s — Firefox restarted`));
      }, limit);
    });
    try {
      return await Promise.race([work, watchdog]);
    } finally {
      clearTimeout(timer);
      work.catch(() => undefined);
    }
  }

  private async load(url: string, slices: string[]): Promise<PageState> {
    const gap = this.lastRequestAt + this.opts.minGapMs - Date.now();
    if (gap > 0) await sleep(gap + Math.random() * 400);

    const browser = await this.getBrowser();
    let context: BrowserContext | null = null;
    try {
      context = await browser.newContext({
        locale: 'en-IN',
        timezoneId: 'Asia/Kolkata',
        viewport: { width: 1366, height: 860 },
      });
      const page = await context.newPage();
      // The data is inline in the HTML document; skip every sub-resource.
      await page.route('**/*', (route) =>
        route.request().resourceType() === 'document' ? route.continue() : route.abort(),
      );
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: this.opts.timeoutMs });
      const status = resp?.status() ?? 0;
      const title = await page.title().catch(() => '');
      if (status === 403 || status === 429 || /attention required|just a moment|access denied/i.test(title)) {
        throw new BmsBlockedError(`BookMyShow blocked the request (HTTP ${status}${title ? `, "${title}"` : ''})`, status);
      }
      const state = await page.evaluate((keys: string[]) => {
        const s = (window as unknown as { __INITIAL_STATE__?: Record<string, unknown> }).__INITIAL_STATE__;
        if (!s) return null;
        const out: Record<string, unknown> = {};
        for (const k of keys) out[k] = s[k];
        return out;
      }, slices);
      if (!state) throw new BmsLayoutError(`No page data (__INITIAL_STATE__) at ${url} — HTTP ${status}`);
      this.stats.loads++;
      return { url, finalUrl: page.url(), status, title, state };
    } finally {
      this.lastRequestAt = Date.now();
      await context?.close().catch(() => undefined);
      this.loadsSinceLaunch++;
      if (this.opts.recycleAfter && this.loadsSinceLaunch >= this.opts.recycleAfter) await this.close();
      this.armIdleTimer();
    }
  }

  private async getBrowser(): Promise<Browser> {
    if (this.browser?.isConnected()) return this.browser;
    if (!this.launching) {
      this.launching = (async () => {
        const { firefox } = await import('playwright');
        const b = await firefox.launch({ headless: this.opts.headless });
        b.on('disconnected', () => {
          if (this.browser === b) this.browser = null;
        });
        this.browser = b;
        this.loadsSinceLaunch = 0;
        this.log.info(`Firefox launched (${this.opts.headless ? 'headless' : 'headed'})`);
        return b;
      })().finally(() => {
        this.launching = null;
      });
    }
    return this.launching;
  }

  private armIdleTimer() {
    if (!this.opts.idleCloseMs) return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => void this.close(), this.opts.idleCloseMs);
    this.idleTimer.unref?.();
  }
}
