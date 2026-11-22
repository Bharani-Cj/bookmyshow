// Polls BookMyShow until FORMAT shows up at THEATRE, then rings an alarm on this Mac
// (looping sound + speech + a dialog) until you click "Stop alarm".
//
//   npm run watch            # poll every 10 min (INTERVAL_MIN=30 npm run watch to change)
//   npm run check            # single check, alarm only if it is open
//   npm run test-alarm       # ring for ~30s to verify sound / banner / dialog (TEST_ALARM_SEC=60 to change)

const { chromium, firefox } = require('@playwright/test');
const { spawn, execFile } = require('node:child_process');
const { SHOW_URL, THEATRE, FORMAT, checkShows, formatResult } = require('./lib/check');

const BROWSER = (process.env.BROWSER || 'firefox').toLowerCase(); // 'firefox' | 'chrome'
const INTERVAL_MIN = Number(process.env.INTERVAL_MIN || 10);
const RENOTIFY_SEC = Number(process.env.RENOTIFY_SEC || 20); // re-post the banner this often while the alarm rings
const TEST_ALARM_SEC = Number(process.env.TEST_ALARM_SEC || 30); // how long --test-alarm rings
const BLOCKED_NOTICE_AFTER = 3; // consecutive failed checks before a one-off "watcher is blind" notification

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toLocaleTimeString('en-IN', { hourCycle: 'h23' });
const log = (msg) => {
  const t = stamp();
  console.log(`[${t}] ${String(msg).replace(/\n/g, `\n${' '.repeat(t.length + 3)}`)}`); // indent continuation lines under the text
};
const clean = (s) => String(s).replace(/[\\"]/g, '');
const run = (cmd, args) =>
  new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: 'ignore' });
    p.on('error', resolve);
    p.on('exit', resolve);
  });

// Sleeps for `ms` while showing a live "Next check in mm:ss" line (one line, redrawn every second).
// When output isn't a terminal (log file, pipe) it just prints when the next check is due.
async function countdown(ms) {
  const end = Date.now() + ms;
  const due = new Date(end).toLocaleTimeString('en-IN', { hourCycle: 'h23' });
  if (!process.stdout.isTTY) {
    log(`Next check at ${due}`);
    return sleep(ms);
  }
  for (let left = ms; left > 0; left = end - Date.now()) {
    const s = Math.ceil(left / 1000);
    const mmss = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    process.stdout.write(`\r\x1b[2K  Next check in ${mmss}  (at ${due})`);
    await sleep(Math.min(1000, left));
  }
  process.stdout.write('\r\x1b[2K');
}

function notify(message, sound = 'Glass') {
  execFile('osascript', [
    '-e',
    `display notification "${clean(message)}" with title "BookMyShow" sound name "${sound}"`,
  ]);
}

// Rings (and re-posts the banner every RENOTIFY_SEC) until the dialog is dismissed.
// `giveUpAfter` (seconds) auto-closes it, used by --test-alarm.
function alarm(message, giveUpAfter) {
  const text = clean(message);
  const spoken = text.split(' - ')[0].split(': ').slice(1).join(': ') || text;
  return new Promise((resolve) => {
    let ringing = true;
    const gaveUp = giveUpAfter ? ` giving up after ${giveUpAfter}` : '';
    const dialog = spawn(
      'osascript',
      ['-e', `display dialog "${text}" with title "BookMyShow alarm" buttons {"Stop alarm"} default button 1 with icon caution${gaveUp}`],
      { stdio: 'ignore' },
    );
    dialog.on('error', () => (ringing = false));
    dialog.on('exit', () => (ringing = false));

    (async () => {
      let lastBanner = Date.now();
      while (ringing) {
        await run('afplay', ['/System/Library/Sounds/Sosumi.aiff']);
        if (ringing) await run('say', [spoken]);
        if (ringing && Date.now() - lastBanner >= RENOTIFY_SEC * 1000) {
          notify(message);
          lastBanner = Date.now();
        }
      }
      resolve();
    })();
  });
}

async function main() {
  if (process.argv.includes('--test-alarm')) {
    log(`Test alarm: ringing for ~${TEST_ALARM_SEC} seconds (click "Stop alarm" to end it sooner)`);
    notify(`TEST: ${FORMAT} @ ${THEATRE} - alarm check`);
    await alarm(`TEST: ${FORMAT} @ ${THEATRE} - alarm check`, TEST_ALARM_SEC);
    return;
  }

  const once = process.argv.includes('--once');
  log(`Watching for ${FORMAT} at "${THEATRE}"${once ? '' : `, every ${INTERVAL_MIN} min`} (${BROWSER})`);
  log(SHOW_URL);

  // A fresh browser for every check, closed straight after. Cloudflare tends to 403 a long-lived session
  // from the 2nd/3rd poll on, and a window closed by hand can no longer leave the watcher blind.
  const checkOnce = async () => {
    const browser =
      BROWSER === 'firefox'
        ? await firefox.launch({ headless: false })
        : await chromium.launch({ channel: 'chrome', headless: false });
    try {
      const context = await browser.newContext({
        locale: 'en-IN',
        timezoneId: 'Asia/Kolkata',
        viewport: { width: 1440, height: 900 },
      });
      return await checkShows(await context.newPage());
    } finally {
      await browser.close().catch(() => {});
    }
  };

  let failures = 0;
  for (;;) {
    let result;
    try {
      result = await checkOnce();
    } catch (err) {
      result = { status: 'error', message: `Check failed: ${err.message.split('\n')[0]}` };
    }
    log(formatResult(result));

    if (result.status === 'available' || result.status === 'layout-changed') {
      execFile('open', [SHOW_URL]); // open the booking page in your default browser
      notify(result.message);
      await alarm(result.message);
      return;
    }

    failures = result.status === 'blocked' || result.status === 'error' ? failures + 1 : 0;
    if (failures === BLOCKED_NOTICE_AFTER) {
      notify(`Watcher can't read BookMyShow (${result.status}). It will keep retrying.`, 'Basso');
    }

    if (once) return;
    await countdown(INTERVAL_MIN * 60_000 + Math.random() * 15_000);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
