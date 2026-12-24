// Keep only the monitor's completion signals. Wrangler's other output can
// contain bindings. Nothing from the archive or the command line goes to disk.
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const [log, wrangler, ...args] = process.argv.slice(2);
const child = spawn(wrangler, args, { stdio: ['ignore', 'pipe', 'ignore'] });
for await (const line of createInterface({ input: child.stdout })) {
  if (
    /^monitor: (pages class=|door class=|heartbeat probes_24h=)/.test(line) &&
    !/holo_|https?:|cookie|password|bearer/i.test(line)
  ) {
    appendFileSync(log, `${line}\n`);
  }
}
