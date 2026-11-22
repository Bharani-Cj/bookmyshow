type Level = 'debug' | 'info' | 'warn' | 'error';

const COLORS: Record<Level, string> = { debug: '2', info: '36', warn: '33', error: '31' };

/** Tiny scoped logger: `[12:04:55] [engine] message`. */
export class Logger {
  private static readonly color = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

  constructor(private readonly scope: string) {}

  child(scope: string): Logger {
    return new Logger(`${this.scope}:${scope}`);
  }

  debug(msg: string, extra?: unknown) {
    if (process.env.DEBUG) this.write('debug', msg, extra);
  }
  info(msg: string, extra?: unknown) {
    this.write('info', msg, extra);
  }
  warn(msg: string, extra?: unknown) {
    this.write('warn', msg, extra);
  }
  error(msg: string, extra?: unknown) {
    this.write('error', msg, extra);
  }

  private write(level: Level, msg: string, extra?: unknown) {
    const time = new Date().toLocaleTimeString('en-IN', { hourCycle: 'h23', timeZone: 'Asia/Kolkata' });
    const tag = Logger.color ? `\x1b[${COLORS[level]}m[${this.scope}]\x1b[0m` : `[${this.scope}]`;
    const line = `[${time}] ${tag} ${msg}`;
    const out = level === 'error' || level === 'warn' ? console.error : console.log;
    if (extra === undefined) out(line);
    else out(line, extra instanceof Error ? extra.message : extra);
  }
}
