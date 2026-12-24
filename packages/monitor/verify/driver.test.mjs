import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { hash, request, rows, until } from './helpers/runtime.mjs';

const base =
  process.env.MONITOR_VERIFY_ROOT || join(homedir(), '.local/state/holocron-verify/monitor');
const driver = join(import.meta.dirname, 'driver');

function instance(t) {
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, 'test-'));
  const file = join(root, 'instance.json');
  const state = () => JSON.parse(readFileSync(file));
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
  t.after(() => {
    if (existsSync(file) && state().processes.length) run(state().owner, 0, 'cleanup');
  });
  return { original, other, root, file, state };
}

test('scheduled requests survive a slow synchronous command', async (t) => {
  const { original, state } = instance(t);
  original(0, 'launch');
  original(0, 'doctor');
  const { ports } = state();
  const fire = () => request(ports.monitor, '/cdn-cgi/local/scheduled?cron=*+*+*+*+*');
  assert.equal((await fire()).status, 200);
  // Block this client past the listener's idle timeout, as a slow local CLI can.
  assert.equal(spawnSync('sleep', ['7']).status, 0);
  assert.equal((await fire()).status, 200);
  await until(() => rows(state()).probe_results.length === 4, 'two probe minutes');
});

test('a new Worker may take longer than five seconds to answer', async (t) => {
  const server = createServer((_, res) => setTimeout(() => res.end('ready'), 5000));
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  assert.equal((await request(server.address().port, '/')).status, 200);
});

test('a failed drive keeps the Worker log as evidence', (t) => {
  const { original, state } = instance(t);
  original(0, 'launch');
  original(0, 'doctor');
  // An archive that cannot start makes a real recipe fail after the drive has begun.
  unlinkSync(join(state().work, 'bin/holo'));
  original(0, 'doctor');
  const { evidence } = original(1, 'drive', 'door-alerts');
  const { actions, unreachable } = JSON.parse(readFileSync(evidence));
  assert.equal(actions.at(-1).sent, 'console');
  assert.ok(unreachable.some(({ path }) => path === 'door-alerts'));
});

test('the fault is applied to the export even inside another Git repository', (t) => {
  const { original, root, state } = instance(t);
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  const fault = 'refused-alert-is-forgotten';
  original(0, 'launch', '--fault', fault);
  assert.equal(original(0, 'doctor').fault, fault);
  const patch = join(import.meta.dirname, 'faults', `${fault}.patch`);
  const { work, dir } = state();
  const reverse = spawnSync('git', ['apply', '--reverse', '--check', patch], {
    cwd: work,
    env: { PATH: process.env.PATH, GIT_CEILING_DIRECTORIES: dir },
  });
  assert.equal(reverse.status, 0, 'the exported source must contain the patch');
});

test('invalid actions leave the instance and evidence intact', (t) => {
  const { original, state } = instance(t);
  original(0, 'launch');
  original(0, 'doctor');
  original(0, 'act', 'probe');
  const before = state();
  for (const args of [
    ['act', 'page', 'dwon'],
    ['act', 'probe', 'extra'],
    ['observe', 'archive'],
    ['observe', 'rows', 'extra'],
  ]) {
    assert.match(original(1, ...args).error, /Use a documented action/);
    assert.deepEqual(state(), before);
  }
  assert.equal(original(0, 'observe', 'rows').reply.probe_results.length, 2);
  unlinkSync(join(before.work, 'monitor.log'));
  const failure = original(1, 'console');
  assert.deepEqual(state().processes, before.processes);
  assert.match(failure.error, /Error|ENOENT/);
  original(3, 'act', 'probe');
  original(0, 'doctor');
});

test('dry runs validate inputs and preview cleanup without changing state', (t) => {
  const { original, state } = instance(t);
  const launch = original(0, 'launch');
  original(0, 'doctor');
  original(0, 'observe', 'page');
  const before = state();
  const plan = original(0, 'cleanup', '--dry-run');
  assert.deepEqual(plan.stopped, launch.processes);
  assert.equal(plan.evidence_folder, original(0, 'evidence').folder);
  original(1, 'drive', 'nosuch', '--dry-run');
  original(1, 'act', 'page', 'dwon', '--dry-run');
  original(1, 'launch', '--fault', 'nosuch', '--dry-run');
  assert.deepEqual(original(0, 'act', 'status', '--since', '30m', '--dry-run').args, [
    '--since',
    '30m',
  ]);
  assert.deepEqual(state(), before);
});

test('ownership, refused drives and cleanup on a real local monitor', async (t) => {
  const { original, other, state, file } = instance(t);
  const launch = original(0, 'launch');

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
  // Keep the settings hash consistent so only the address check can reject this.
  writeFileSync(file, JSON.stringify({ ...state(), varsHash: hash(readFileSync(vars)) }));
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

  const { path } = JSON.parse(before).actions[0].captures[0];
  const capture = readFileSync(path);
  try {
    writeFileSync(path, '{}');
    other(1, 'evidence');
  } finally {
    writeFileSync(path, capture);
  }
  other(0, 'evidence');
});
