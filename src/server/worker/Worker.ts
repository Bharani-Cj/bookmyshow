import type { AppContainer } from '../container';
import { Logger } from '../lib/Logger';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** How often to look for website lookups: quickly while someone is browsing, slower otherwise. */
const LOOKUP_POLL_BUSY_MS = 500;
const LOOKUP_POLL_IDLE_MS = 2000;

/**
 * The background process. Independent loops so a slow BookMyShow scan never delays a WhatsApp
 * reminder:
 *   • checks  — run due watches against BookMyShow
 *   • alerts  — re-send ringing alerts on schedule (+ heartbeat for the dashboard)
 *   • lookups — answer BookMyShow lookups the website handed over (when it can't run a browser)
 */
export class Worker {
  private running = false;
  private readonly log = new Logger('worker');
  private readonly startedAt = new Date().toISOString();
  private loops: Promise<void>[] = [];

  constructor(private readonly app: AppContainer) {}

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const p = this.app.whatsapp.status();
    this.log.info(`started (pid ${process.pid}) · WhatsApp: ${p.label}${p.configured ? '' : ` — NOT CONFIGURED (${p.missing.join(', ')})`}`);
    await this.app.settings.beat({ pid: process.pid, startedAt: this.startedAt });
    const lookups = this.app.lookupProcessor;
    this.loops = [
      this.loop('checks', () => this.app.engine.runDue()),
      this.loop('alerts', () => this.alertTick()),
      this.loop('lookups', () => lookups.drain(), () => (lookups.busy ? LOOKUP_POLL_BUSY_MS : LOOKUP_POLL_IDLE_MS)),
    ];
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    this.log.info('stopping…');
    await Promise.race([Promise.all(this.loops), sleep(15_000)]);
  }

  private async alertTick(): Promise<void> {
    await this.app.alerts.dispatchDue((id) => this.app.repos.watches.findById(id));
    await this.app.settings.beat({ pid: process.pid, startedAt: this.startedAt, bms: this.app.browser.counters });
  }

  private async loop(name: string, tick: () => Promise<unknown>, every: () => number = () => this.app.config.workerTickMs): Promise<void> {
    while (this.running) {
      const t = Date.now();
      try {
        await tick();
      } catch (err) {
        this.log.error(`${name} tick failed`, err);
      }
      const interval = every();
      await sleep(Math.max(Math.min(250, interval), interval - (Date.now() - t)));
    }
  }
}
