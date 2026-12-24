// Keep only monitor completions and failures. Wrangler's other output can
// contain bindings. Nothing from the archive or the command line goes to disk.
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { stripVTControlCharacters } from 'node:util';

const [log, wrangler, ...args] = process.argv.slice(2);
const child = spawn(wrangler, args, { stdio: ['ignore', 'pipe', 'pipe'] });
const completion = /^monitor: (pages class=|door class=|heartbeat probes_24h=)/;
const failure =
  /^monitor: the (pages|door) target failed|^monitor: the (heartbeat|probe minute) failed/;
for (const input of [child.stdout, child.stderr]) {
  createInterface({ input }).on('line', (raw) => {
    const line = stripVTControlCharacters(raw).replace(/^✘ \[ERROR\]\s+/, '');
    if (
      (completion.test(line) || failure.test(line)) &&
      !/holo_|https?:|cookie|password|bearer/i.test(line)
    ) {
      appendFileSync(log, `${line}\n`);
    }
  });
}
