import { spawn, type ChildProcess } from 'node:child_process';
import { Logger } from '../lib/Logger';

const clean = (s: string) => s.replace(/[\\"]/g, '').replace(/\n+/g, ' — ');
const run = (cmd: string, args: string[]) =>
  new Promise<void>((resolve) => {
    const p = spawn(cmd, args, { stdio: 'ignore' });
    p.on('error', () => resolve());
    p.on('exit', () => resolve());
  });

/**
 * The old watcher's Mac alarm, as an optional extra channel: banner + sound + spoken line on
 * every reminder, and a dialog whose "Got it" button acknowledges the alert.
 * Only works when the worker runs on macOS.
 */
export class DesktopAlarm {
  private readonly dialogs = new Map<string, ChildProcess>();
  private readonly log = new Logger('desktop');

  get supported(): boolean {
    return process.platform === 'darwin';
  }

  async ring(alertId: string, title: string, spoken: string, onAck: () => void): Promise<void> {
    if (!this.supported) return;
    const t = clean(title);
    spawn('osascript', ['-e', `display notification "${t}" with title "BookMyShow alert" sound name "Glass"`], { stdio: 'ignore' }).on('error', () => undefined);
    if (!this.dialogs.has(alertId)) this.openDialog(alertId, t, onAck);
    await run('afplay', ['/System/Library/Sounds/Sosumi.aiff']);
    await run('say', [clean(spoken)]);
  }

  /** Close dialogs for alerts that stopped ringing (acknowledged elsewhere). */
  reconcile(ringingIds: Set<string>) {
    for (const id of this.dialogs.keys()) if (!ringingIds.has(id)) this.stop(id);
  }

  stop(alertId: string) {
    const p = this.dialogs.get(alertId);
    this.dialogs.delete(alertId);
    p?.kill();
  }

  stopAll() {
    for (const id of [...this.dialogs.keys()]) this.stop(id);
  }

  private openDialog(alertId: string, text: string, onAck: () => void) {
    const p = spawn(
      'osascript',
      ['-e', `display dialog "${text}" with title "BookMyShow alert" buttons {"Got it"} default button 1 with icon caution`],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    );
    let out = '';
    p.stdout?.on('data', (d) => (out += String(d)));
    p.on('error', () => this.dialogs.delete(alertId));
    p.on('exit', () => {
      const wasOpen = this.dialogs.get(alertId) === p;
      this.dialogs.delete(alertId);
      if (wasOpen && /Got it/.test(out)) {
        this.log.info(`alert ${alertId} acknowledged from the desktop dialog`);
        onAck();
      }
    });
    this.dialogs.set(alertId, p);
  }
}
