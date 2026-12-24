import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const base =
  process.env.MONITOR_VERIFY_ROOT || join(homedir(), '.local/state/holocron-verify/monitor');
const driver = join(import.meta.dirname, 'driver');

test('ownership, refused drives and cleanup on a real local monitor', async (t) => {
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, 'test-'));
  const state = () => JSON.parse(readFileSync(join(root, 'instance.json')));
  function run(owner, code, ...args) {
    const result = spawnSync(driver, args, {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        HOME: homedir(),
        MONITOR_VERIFY_ROOT: root,
        MONITOR_VERIFY_OWNER: owner,
      },
    });
    assert.ifError(result.error);
    assert.equal(result.status, code, `${args.join(' ')}\n${result.stderr}`);
    if (code === 3 || (code === 1 && args[0] === 'doctor'))
      assert.match(result.stderr, /^repair: /m);
    return JSON.parse(result.stdout);
  }
  const original = (code, ...args) => run('original', code, ...args);
  const other = (code, ...args) => run('other', code, ...args);
  const launch = original(0, 'launch');
  t.after(() => {
    if (state().processes.length) run(state().owner, 0, 'cleanup');
  });

  // Independently read all three tables and both listeners, even before doctor.
  async function snapshot() {
    const { ports, db } = state();
    const connection = new DatabaseSync(db, { readOnly: true });
    try {
      const rows = ['probe_results', 'incidents', 'heartbeats'].map((name) =>
        connection.prepare(`SELECT * FROM ${name} ORDER BY id`).all()
      );
      const get = async (port) => (await fetch(`http://127.0.0.1:${port}/state`)).json();
      return {
        rows,
        page: await get(ports.page),
        receiver: await get(ports.receiver),
        instance: state(),
      };
    } finally {
      connection.close();
    }
  }
  const fresh = await snapshot();
  original(3, 'drive', 'heartbeat');
  other(3, 'launch');
  assert.deepEqual(await snapshot(), fresh, 'no-silent-attach, refused-drive-product-unchanged');
  assert.deepEqual(other(0, 'launch', '--attach').processes, launch.processes);
  other(0, 'doctor');
  assert.equal(other(0, 'find', 'probe').found, true);
  assert.equal(other(0, 'goto', 'page').status, 200);
  assert.equal(other(0, 'settle', '--timeout', '2000').settled, true);
  other(0, 'act', 'probe');
  assert.ok(other(0, 'console').lines >= 2);
  assert.equal(other(0, 'observe', 'rows').read_back.probe_results.length, 2);
  const live = await snapshot();
  assert.equal(live.rows[0].length, 2);
  assert.equal(live.rows[0][0].class, 'ok');
  const { index } = other(0, 'evidence');
  const before = readFileSync(index);
  original(3, 'launch', '--attach');
  original(3, 'doctor');
  original(3, 'drive', 'heartbeat');
  original(3, 'act', 'page', 'down');
  original(3, 'cleanup');
  other(0, 'drive', 'heartbeat', '--dry-run');
  other(0, 'cleanup', '--dry-run');
  assert.deepEqual(await snapshot(), live, 'single-active-driver');
  assert.equal(other(1, 'doctor', '--candidate', 'HEAD^').build, 'not-candidate');
  const stale = await snapshot();
  other(3, 'drive', 'heartbeat');
  other(3, 'act', 'probe');
  assert.deepEqual(await snapshot(), stale);
  assert.deepEqual(readFileSync(index), before);

  other(0, 'doctor');
  const vars = join(state().work, 'packages/monitor/.dev.vars');
  writeFileSync(vars, 'CANARY_URL=http://192.0.2.1/\n');
  other(1, 'doctor');
  other(3, 'drive', 'heartbeat');
  // Leave workerd alive behind a failed launcher. Only the recorded group
  // belongs to cleanup, even after the leader is gone.
  const worker = launch.processes.find((p) => p.name === 'monitor');
  process.kill(worker.pid, 'SIGKILL');
  assert.equal(other(0, 'cleanup').evidence_preserved, true);
  assert.throws(() => process.kill(worker.listener.pid, 0), { code: 'ESRCH' });
  assert.deepEqual(readFileSync(index), before);
  assert.deepEqual(other(0, 'cleanup').stopped, []);
});
