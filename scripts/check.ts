/**
 * Check watches once from the terminal, without saving or alerting.
 *
 *   npm run check                 # every active watch
 *   npm run check -- <watchId>    # one watch
 */
import 'dotenv/config';
import { STATUS_INFO } from '../src/domain/watch';
import { AppContainer } from '../src/server/container';
import { DateCode } from '../src/domain/DateCode';

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: string, s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const TONE: Record<string, string> = { good: '1;32', waiting: '1;33', warn: '1;33', bad: '1;31', neutral: '1;36' };

async function main() {
  const app = AppContainer.get();
  try {
    const id = process.argv[2];
    const rows = id ? [await app.repos.watches.findById(id)].filter((r) => r !== null) : (await app.repos.watches.list()).filter((w) => w.state === 'ACTIVE');
    if (!rows.length) {
      console.log(id ? `No watch ${id}` : 'No active watches. Create one in the web app (npm run dev).');
      return;
    }
    for (const row of rows) {
      const out = await app.engine.runCheck(row, { dryRun: true });
      const ev = out.evaluation;
      const info = STATUS_INFO[ev.status];
      console.log(`\n${paint('1', row.name)}  ${paint('2', `(${row.kind}, ${out.fetches} page loads, ${(out.durationMs / 1000).toFixed(1)}s)`)}`);
      console.log(`${paint(TONE[info.tone], info.label.toUpperCase())}  ${ev.summary}`);
      for (const m of ev.matches.slice(0, 12)) {
        console.log(`  ${DateCode.label(m.dateCode)}  ${m.time.padEnd(8)}  ${m.attributes}${m.screenName && m.screenName !== m.attributes ? ` / ${m.screenName}` : ''}  ${paint('2', m.availability)}`);
      }
      if (ev.fire) console.log(paint('1;32', '  → would ring now'));
    }
  } finally {
    await app.dispose();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
