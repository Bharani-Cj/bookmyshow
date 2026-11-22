import type { AppContainer } from '../container';
import { Logger } from '../lib/Logger';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The background process. Two independent loops so a slow BookMyShow scan never delays a
 * WhatsApp reminder:
 *   • checks  — run due watches against BookMyShow
 *   • alerts  — re-send ringing alerts on schedule (+ heartbeat for the dashboard)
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
    this.loops = [this.loop('checks', () => this.app.engine.runDue()), this.loop('alerts', () => this.alertTick())];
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

  private async loop(name: string, tick: () => Promise<unknown>): Promise<void> {
    const every = this.app.config.workerTickMs;
    while (this.running) {
      const t = Date.now();
      try {
        await tick();
      } catch (err) {
        this.log.error(`${name} tick failed`, err);
      }
      await sleep(Math.max(250, every - (Date.now() - t)));
    }
  }
}
