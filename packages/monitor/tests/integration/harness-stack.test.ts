/**
 * MON-002 — a run-scoped stack of real Workers a test can build, drive and
 * tear down.
 *
 * This is the root of the sprint's evidence. Every later monitor flow
 * (FLOW-ARCH05-health-alert-pages, FLOW-ARCH05-wrong-content-alert,
 * MON-DOOR-ONLY-ALERT, the heartbeat proof, J-OPERATE) needs three things
 * nobody has ever had inside a test:
 *
 * 1. a page whose answer the test can flip, so "the canary noticed the page
 *    stopped serving" is a real observation rather than a rehearsed one;
 * 2. a sink that records the monitor's alert POSTs, so "it alerted" is read
 *    back from what was actually POSTed and never from a canned list;
 * 3. a door to break, so a probe that only works from inside the account
 *    cannot pass.
 *
 * Everything here is a real Worker on the operator's Cloudflare account with a
 * run-scoped name (`hm-e2e-<run>-…`), driven over its real `workers.dev` HTTP
 * address, and removed again by `teardown()`. Nothing is stubbed, nothing is
 * simulated by Miniflare, and no cron is fired by hand: the production canary
 * cannot be broken from a test and the real cron is what the flows wait for.
 *
 * Fail closed, never skip: a green case from a machine that could not deploy a
 * Worker would be a lie, so an unauthenticated `wrangler` fails this case
 * outright.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { askHolo, askWrangler, type MonitorStack, openMonitorStack } from './harness/monitor-stack';

/** The marker the canary page carries, restated here from the page's own contract. */
const MARKER = 'holocron-canary-serving';

/** The title the monitor sends on an alert before the sink echoes it back. */
const ALERT_TITLE = 'holocron: PAGES';

/** The one case in this file owns the whole stack, so it owns the whole budget. */
const CASE_TIMEOUT_MS = 900_000;

/** The stack this case builds; `afterAll` disposes it even when an assertion throws. */
let stack: MonitorStack | undefined;

afterAll(async () => {
  await stack?.teardown();
});

describe('MON-002 — a run-scoped monitor stack of real Workers', () => {
  it(
    'MON-STACK-ROUND-TRIP — flips a throwaway page, reads a real alert POST back and tears everything down',
    async () => {
      // Fail closed, never skip. `wrangler whoami` reads the stored OAuth token
      // and the account it belongs to, so this is the same credential every
      // deploy below uses.
      const who = askWrangler(['whoami']);
      expect(
        who.exit,
        `wrangler must be logged in for this case to mean anything:\n${who.stdout}${who.stderr}`
      ).toBe(0);
      const account = /│\s*([0-9a-f]{32})\s*│/.exec(who.stdout);
      expect(account, `wrangler whoami named no account:\n${who.stdout}`).not.toBeNull();

      stack = await openMonitorStack({ monitor: false, door: true });
      const built = stack;

      // The fixture: one target in mode `ok`, one sink holding no messages, and
      // one run-scoped door. Every name carries the run prefix.
      expect(built.target.name.startsWith(`hm-e2e-${built.runId}`)).toBe(true);
      expect(built.sink.name.startsWith(`hm-e2e-${built.runId}`)).toBe(true);
      const door = built.door;
      expect(door, 'door: true must build a door Worker').toBeDefined();
      if (door === undefined) throw new Error('door: true must build a door Worker');
      expect(door.name.startsWith(`hm-e2e-${built.runId}`)).toBe(true);

      // ---- TC-1: mode `ok` serves the page the canary looks for -------------
      const ok = await fetch(new URL('/d/canary', built.target.url));
      const okBody = await ok.text();
      expect(ok.status).toBe(200);
      expect(okBody).toContain(MARKER);

      // ---- TC-2: `wrong` and `down`, driven through the real control route --
      await built.setTargetMode('wrong');
      const wrong = await fetch(new URL('/d/canary', built.target.url));
      const wrongBody = await wrong.text();
      expect(wrong.status).toBe(200);
      expect(wrongBody).not.toContain(MARKER);

      await built.setTargetMode('down');
      const down = await fetch(new URL('/d/canary', built.target.url));
      expect(down.status).toBe(503);

      // ---- TC-3: the sink returns what was POSTed --------------------------
      // The negative control first: with nothing POSTed the ledger is EMPTY, so
      // a read-back that later returns one message cannot be a canned answer.
      const beforePost = await built.messages();
      expect(beforePost).toHaveLength(0);

      const body = `monitor alert body for run ${built.runId}`;
      const posted = await fetch(built.sink.url, {
        method: 'POST',
        headers: { title: ALERT_TITLE, 'content-type': 'text/plain' },
        body,
      });
      expect(posted.status).toBe(200);

      const afterPost = await built.messages();
      expect(afterPost).toHaveLength(1);
      expect(afterPost[0]?.title).toBe(ALERT_TITLE);
      expect(afterPost[0]?.body).toBe(body);
      expect(afterPost[0]?.outcome).toBe('accepted');

      // The sink's control route makes the next POST answer 500, and the sink
      // records that POST as refused rather than losing it.
      const armed = await fetch(new URL('/__refuse-next', built.sink.url), { method: 'POST' });
      expect(armed.status).toBe(200);

      const refused = await fetch(built.sink.url, {
        method: 'POST',
        headers: { title: ALERT_TITLE, 'content-type': 'text/plain' },
        body: `${body} (refused)`,
      });
      expect(refused.status).toBe(500);

      const afterRefusal = await built.messages();
      expect(afterRefusal).toHaveLength(2);
      expect(afterRefusal[1]?.outcome).toBe('refused');

      // ---- TC-4: an unkeyed POST to the door is refused --------------------
      const unkeyed = await fetch(new URL('/mcp', door.url), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      const unkeyedBody = await unkeyed.text();
      expect(unkeyed.status).toBe(401);
      expect(unkeyedBody).toContain('KEY_UNKNOWN');

      // The run-scoped client exists on the preview stack before teardown.
      const clientsBefore = askHolo(['clients', 'list', '--env', 'preview']);
      expect(
        clientsBefore.exit,
        `holo clients list --env preview exited ${String(clientsBefore.exit)}\n${clientsBefore.stdout}${clientsBefore.stderr}`
      ).toBe(0);
      const clientBefore = clientRow(clientsBefore.stdout, door.client.name);
      expect(clientBefore, `door client ${door.client.name} must be listed`).not.toBeNull();
      expect(clientBefore?.revoked).toBeUndefined();

      // ---- teardown, then ask wrangler what is left ------------------------
      const names = [built.target.name, built.sink.name, door.name];
      const database = built.monitor.database;
      await built.teardown();

      const remaining = names.map((name) => {
        const listed = askWrangler(['deployments', 'list', '--name', name]);
        return { name, exit: listed.exit, output: `${listed.stdout}${listed.stderr}` };
      });
      const leftBehind = remaining.filter((worker) => worker.exit === 0);
      expect(
        leftBehind.map((worker) => worker.name),
        `teardown left Workers on the account:\n${leftBehind.map((worker) => worker.output).join('\n')}`
      ).toEqual([]);
      for (const worker of remaining) {
        expect(worker.output).toContain('This Worker does not exist on your account');
      }

      const databases = askWrangler(['d1', 'list', '--json']);
      expect(databases.exit).toBe(0);
      const databaseNames = parseJsonArray<{ name: string }>(databases.stdout).map(
        (row) => row.name
      );
      expect(databaseNames, `teardown left the run-scoped database ${database}`).not.toContain(
        database
      );

      const clientsAfter = askHolo(['clients', 'list', '--env', 'preview']);
      expect(clientsAfter.exit).toBe(0);
      const clientAfter = clientRow(clientsAfter.stdout, door.client.name);
      expect(
        clientAfter,
        `the door client ${door.client.name} must still be listed`
      ).not.toBeNull();
      expect(clientAfter?.revoked, 'teardown must revoke the door client').toBeDefined();

      // The run's stdout is its evidence: every value below was read back from
      // the deployed Workers, wrangler or the operator CLI. No secret, key,
      // webhook address or token is printed — the per-run mode secret and the
      // issued client key never leave the harness's memory.
      console.info(
        [
          'MON-STACK-ROUND-TRIP observations:',
          `  run=${built.runId}`,
          `  target.name=${built.target.name}`,
          `  target.mode=ok status=${ok.status} marker=${String(okBody.includes(MARKER))}`,
          `  target.mode=wrong status=${wrong.status} marker=${String(wrongBody.includes(MARKER))}`,
          `  target.mode=down status=${down.status}`,
          `  sink.name=${built.sink.name}`,
          `  sink.messages_before_post=${beforePost.length}`,
          `  sink.post status=${posted.status} messages=${afterPost.length} title=${String(afterPost[0]?.title)} outcome=${String(afterPost[0]?.outcome)}`,
          `  sink.post_refused status=${refused.status} messages=${afterRefusal.length} outcome=${String(afterRefusal[1]?.outcome)}`,
          `  door.name=${door.name}`,
          `  door.unkeyed status=${unkeyed.status} code=${unkeyedBody.includes('KEY_UNKNOWN') ? 'KEY_UNKNOWN' : 'unexpected'}`,
          `  door.client=${door.client.name} listed=${String(clientBefore !== null)} revoked_before=${String(clientBefore?.revoked)}`,
          `  teardown.workers=${JSON.stringify(names)} still_present=${JSON.stringify(leftBehind.map((worker) => worker.name))}`,
          `  teardown.workers_exit=${JSON.stringify(remaining.map((worker) => worker.exit))}`,
          `  teardown.database=${database} still_present=${String(databaseNames.includes(database))}`,
          `  teardown.door_client_revoked=${String(clientAfter?.revoked !== undefined)}`,
        ].join('\n')
      );
    },
    CASE_TIMEOUT_MS
  );
});

/** One `holo clients list` row, as the CLI prints it. */
function clientRow(
  stdout: string,
  name: string
): { readonly name: string; readonly key: string; readonly revoked?: string } | null {
  for (const line of stdout.split('\n')) {
    const cells = line.split(/\s{2,}/).map((cell) => cell.trim());
    if (cells[0] !== name) continue;
    return {
      name: cells[0],
      key: cells[3] ?? '',
      revoked: cells[4] === undefined ? undefined : cells[4],
    };
  }
  return null;
}

/**
 * `wrangler … --json` prints one JSON document, sometimes behind a banner line.
 * Read from the first `[` and fail loudly rather than returning [].
 */
function parseJsonArray<T>(stdout: string): T[] {
  const start = stdout.indexOf('[');
  if (start < 0) throw new Error(`no JSON array in wrangler output:\n${stdout}`);
  return JSON.parse(stdout.slice(start)) as T[];
}
