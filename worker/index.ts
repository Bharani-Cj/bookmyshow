/**
 * Background worker: checks BookMyShow and sends WhatsApp alerts.
 *   npm run worker        (or `npm run dev`, which starts it next to the web app)
 */
import 'dotenv/config';
import { AppContainer } from '../src/server/container';
import { Worker } from '../src/server/worker/Worker';

const app = AppContainer.get();
const worker = new Worker(app);

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`\n${signal} received`);
  await worker.stop();
  await app.dispose();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

worker.start().catch(async (err) => {
  console.error(err);
  await app.dispose();
  process.exit(1);
});
