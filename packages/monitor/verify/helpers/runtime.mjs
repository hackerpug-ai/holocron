import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as poll } from 'node:timers/promises';
import { parseEnv } from 'node:util';

const verify = resolve(import.meta.dirname, '..');
const repo = resolve(verify, '../../..');
export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const root = resolve(
  process.env.MONITOR_VERIFY_ROOT ||
    join(homedir(), '.local/state/holocron-verify/monitor', hash(repo).slice(0, 16))
);
export const owner = process.env.MONITOR_VERIFY_OWNER || repo;
export const file = join(root, 'instance.json');
export const read = (path) => readFileSync(path, 'utf8');
export function save(path, value) {
  writeFileSync(`${path}.new`, JSON.stringify(value));
  renameSync(`${path}.new`, path);
}

function memory() {
  if (Number(read('/proc/meminfo').match(/MemAvailable:\s+(\d+)/)?.[1] || 0) < 3 * 1024 * 1024)
    throw Error('Wait for 3 GiB MemAvailable before retrying.');
}

const env = {
  PATH: process.env.PATH,
  CI: '1',
  WRANGLER_SEND_METRICS: 'false',
  WRANGLER_SEND_ERROR_REPORTS: 'false',
  CLOUDFLARE_CF_FETCH_ENABLED: 'false',
  WRANGLER_HIDE_BANNER: 'true',
  WRANGLER_CI_DISABLE_CONFIG_WATCHING: 'true',
  WRANGLER_WRITE_LOGS: 'false',
  npm_config_registry: 'http://127.0.0.1:1/',
  GIT_ALLOW_PROTOCOL: 'file',
};

function command(cwd, bin, args, environment = env) {
  const result = spawnSync(bin, args, { cwd, env: environment, encoding: 'utf8', timeout: 60000 });
  if (result.status !== 0)
    throw Error(
      `Check ${bin.split('/').at(-1)} ${args[0]} and local prerequisites, then retry launch.`
    );
  return result.stdout.trim();
}

export function revision(candidate = 'HEAD') {
  return command(repo, 'git', [
    'rev-parse',
    '--verify',
    '--end-of-options',
    `${candidate}^{commit}`,
  ]);
}

export async function until(check, what, timeout = 30000) {
  const end = Date.now() + timeout;
  do {
    const result = await check();
    if (result) return result;
    await poll(80);
  } while (Date.now() < end);
  throw Error(`Timed out waiting for ${what}. Run cleanup and launch again.`);
}

async function port() {
  const listener = createServer().listen(0, '127.0.0.1');
  await new Promise((ready, fail) => listener.once('listening', ready).on('error', fail));
  const value = listener.address().port;
  await new Promise((done) => listener.close(done));
  return value;
}

export async function create(commit, fault) {
  memory();
  const dir = mkdtempSync(join(root, 'run-'));
  const work = join(dir, 'work');
  mkdirSync(work);
  const ports = {};
  for (const name of ['page', 'receiver', 'monitor', 'archive']) {
    let n;
    do {
      n = await port();
    } while ([8791, 8788, 4111, 5432, ...Object.values(ports)].includes(n));
    ports[name] = n;
  }
  return { dir, work, ports, commit, fault, owner, processes: [], held: false, passed: false };
}

const address = (port) => `http://127.0.0.1:${port}`;
export async function request(port, path, method = 'GET') {
  const res = await fetch(address(port) + path, {
    method,
    headers: { connection: 'close' },
    redirect: 'error',
    // Wrangler opens the port before a new Worker can answer.
    signal: AbortSignal.timeout(30000),
  });
  return { status: res.status, body: await res.text() };
}

// Bind a listener to its recorded process group and start time, even if a
// different process has since acquired its port or reused its pid.
function identity(pid) {
  try {
    const stat = read(`/proc/${pid}/stat`).split(') ').at(-1).split(' ');
    return stat[0] === 'Z' ? null : { group: Number(stat[2]), start: stat[19] };
  } catch {
    return null;
  }
}
const alive = ({ pid, start }) => identity(pid)?.start === start;
function group(pid) {
  return readdirSync('/proc').filter((id) => /^\d+$/.test(id) && identity(id)?.group === pid);
}
function listening(process, port) {
  if (!alive(process)) return false;
  const socket = read('/proc/net/tcp')
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .find(
      (cols) =>
        cols[1] === `0100007F:${port.toString(16).toUpperCase().padStart(4, '0')}` &&
        cols[3] === '0A'
    );
  if (!socket) return false;
  for (const pid of group(process.pid)) {
    try {
      for (const fd of readdirSync(`/proc/${pid}/fd`)) {
        if (readlinkSync(`/proc/${pid}/fd/${fd}`) === `socket:[${socket[9]}]`) return Number(pid);
      }
    } catch {
      /* A transient descriptor can close during inspection. */
    }
  }
  return false;
}

function database(path, queries) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return queries.map((sql) => db.prepare(sql).all());
  } finally {
    db.close();
  }
}
export function rows(state) {
  const [probe_results, incidents, heartbeats] = database(state.db, [
    'SELECT * FROM probe_results ORDER BY id',
    'SELECT * FROM incidents ORDER BY id',
    'SELECT * FROM heartbeats ORDER BY id',
  ]);
  return { probe_results, incidents, heartbeats };
}

const pkg = (s, name) => join(s.work, 'packages', name);
const variables = (s) => join(pkg(s, 'monitor'), '.dev.vars');
const config = (s, name) => join(pkg(s, name), 'wrangler.jsonc');
const wrangler = (s) => join(s.work, 'node_modules/.bin/wrangler');
const local = (s, name) => ['--local', '--persist-to', join(s.work, name)];
const environment = (s) => ({
  ...env,
  HOME: s.work,
  WRANGLER_REGISTRY_PATH: join(s.work, 'registry'),
  HOLO_ARCHIVE_PERSIST_TO: join(s.work, 'archive'),
});

function migrate(s, name) {
  memory();
  command(
    pkg(s, name),
    wrangler(s),
    ['d1', 'migrations', 'apply', 'DB', ...local(s, name)],
    environment(s)
  );
  const folder = join(s.work, name, 'v3/d1');
  const path = readdirSync(folder, { recursive: true }).find((p) =>
    /[a-f0-9]{64}\.sqlite$/.test(p)
  );
  if (!path) throw Error('Check local D1 migration and retry launch.');
  return join(folder, path);
}

async function start(s, name, cwd, bin, args) {
  memory();
  const child = spawn(bin, args, { cwd, env: environment(s), detached: true, stdio: 'ignore' });
  await new Promise((ready, fail) => child.once('spawn', ready).once('error', fail));
  child.unref();
  const entry = { name, pid: child.pid, start: identity(child.pid).start };
  s.processes.push(entry);
  save(file, s);
  const pid = await until(() => {
    if (!alive(entry)) throw Error(`Check local ${name} startup and run launch again.`);
    return listening(entry, s.ports[name]);
  }, name);
  // Keep a second identity in case a Wrangler launcher exits before workerd.
  entry.listener = { pid, start: identity(pid).start };
  save(file, s);
}

export async function stop(s, name) {
  const entry = s.processes.find((p) => p.name === name);
  if (!entry) return;
  if (alive(entry) || (entry.listener && alive(entry.listener))) {
    process.kill(-entry.pid, 'SIGTERM');
    await until(() => !group(entry.pid).length, `${name} to exit`, 5000);
  }
  s.processes = s.processes.filter((p) => p !== entry);
  save(file, s);
  return entry;
}

export async function cleanup(s) {
  const stopped = [];
  for (const proc of [...s.processes].reverse()) stopped.push(await stop(s, proc.name));
  rmSync(s.work, { recursive: true, force: true });
  s.passed = false;
  save(file, s);
  return stopped;
}

function fingerprint(s) {
  const digest = createHash('sha256')
    .update(s.commit)
    .update(s.fault || '');
  for (const name of ['monitor', 'archive']) {
    for (const folder of ['src', ...(name === 'monitor' ? ['scripts'] : [])]) {
      const base = join(pkg(s, name), folder);
      for (const item of readdirSync(base, { withFileTypes: true, recursive: true })) {
        if (item.isFile())
          digest.update(item.name).update(readFileSync(join(item.parentPath, item.name)));
      }
    }
    digest.update(read(config(s, name)));
  }
  return digest.digest('hex');
}

export async function launch(s) {
  const tar = join(s.work, 'candidate.tar');
  command(repo, 'git', [
    'archive',
    '-o',
    tar,
    s.commit,
    'pnpm-lock.yaml',
    'bin/holo',
    'packages/platform/src',
    'packages/platform/package.json',
    'packages/monitor',
    'packages/archive',
  ]);
  command(s.work, 'tar', ['-xf', tar]);
  rmSync(tar);
  if (read(join(s.work, 'pnpm-lock.yaml')) !== read(join(repo, 'node_modules/.pnpm/lock.yaml')))
    throw Error('Install the candidate lockfile before launch.');
  for (const path of ['node_modules', 'packages/platform/node_modules']) {
    if (existsSync(join(repo, path))) symlinkSync(join(repo, path), join(s.work, path));
  }
  if (s.fault) {
    const before = fingerprint(s);
    command(s.work, 'git', ['apply', join(verify, 'faults', `${s.fault}.patch`)], {
      ...env,
      GIT_CEILING_DIRECTORIES: s.dir,
    });
    if (fingerprint(s) === before)
      throw Error('Check that the fault patch changed the export, then launch again.');
  }
  const door = `${address(s.ports.archive)}/mcp`;
  for (const name of ['archive', 'monitor']) {
    const path = config(s, name);
    const cfg = JSON.parse(read(path).replace(/^\s*\/\/.*$/gm, ''));
    delete cfg.env;
    if (name === 'archive') {
      cfg.dev.port = s.ports.archive;
      Object.assign(cfg.vars, {
        DOOR_MODE: 'live',
        DOOR_URL: door,
        PUBLIC_DOCS_ORIGIN: address(s.ports.page),
      });
    } else {
      cfg.vars.DOOR_PROBE_URL = door;
      s.heartbeat = cfg.vars.HEARTBEAT_CRON;
      s.marker = cfg.vars.CANARY_MARKER;
    }
    writeFileSync(path, JSON.stringify(cfg));
  }
  s.buildHash = fingerprint(s);
  s.db = migrate(s, 'monitor');
  rows(s);
  await start(s, 'page', s.work, process.execPath, [
    join(verify, 'helpers/serve.mjs'),
    String(s.ports.page),
    String(s.ports.receiver),
    s.marker,
  ]);
  await monitor(s);
}

export const log = (s) => join(s.work, 'monitor.log');
export const settings = (s) => parseEnv(read(variables(s)));
export async function monitor(s, key, missingPage = false) {
  await stop(s, 'monitor');
  const vars = { ALERT_WEBHOOK_URL: `${address(s.ports.receiver)}/alerts` };
  if (!missingPage) vars.CANARY_URL = `${address(s.ports.page)}/canary`;
  if (key) vars.DOOR_PROBE_KEY = key;
  writeFileSync(
    variables(s),
    Object.entries(vars)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n'),
    { mode: 0o600 }
  );
  s.varsHash = hash(read(variables(s)));
  writeFileSync(log(s), '');
  await start(s, 'monitor', pkg(s, 'monitor'), process.execPath, [
    join(verify, 'helpers/worker.mjs'),
    log(s),
    wrangler(s),
    ...dev(s, 'monitor'),
  ]);
  return Object.keys(vars);
}
function dev(s, name) {
  return [
    'dev',
    ...local(s, name),
    '--ip',
    '127.0.0.1',
    '--port',
    String(s.ports[name]),
    '--inspector-port',
    '0',
  ];
}

export async function archive(s) {
  s.archiveDb ??= migrate(s, 'archive');
  await start(s, 'archive', pkg(s, 'archive'), wrangler(s), dev(s, 'archive'));
  return request(s.ports.archive, '/');
}
export function clients(s, operation) {
  const args = [
    'clients',
    operation,
    'monitor',
    ...(operation === 'issue' ? ['--scopes', 'archive:read'] : []),
    '--local',
  ];
  const output = command(s.work, 'bin/holo', args, environment(s));
  const [read_back] = database(s.archiveDb, [
    "SELECT name,scopes,revoked_at FROM client_keys WHERE name='monitor'",
  ]);
  const key = output.match(/^secret: (\S+)$/m)?.[1];
  if (operation === 'issue' && !key) throw Error('Check local key issuance before retrying.');
  return {
    key,
    sent: ['bin/holo', ...args],
    reply: output.split('\n').filter((line) => /^(client:|scopes:|revoked )/.test(line)),
    read_back,
  };
}

export function status(s, args) {
  const sent = [
    'scripts/status.mjs',
    ...local(s, 'monitor'),
    '--secret-names',
    Object.keys(settings(s)).join(',') || ',',
    ...args,
  ];
  const result = spawnSync(process.execPath, sent, {
    env: environment(s),
    cwd: pkg(s, 'monitor'),
    encoding: 'utf8',
    timeout: 45000,
  });
  if (result.status === null) throw Error('Check the local status command and retry.');
  return {
    sent: ['node', ...sent],
    reply: { stdout: result.stdout, stderr: result.stderr, exit: result.status },
    read_back: rows(s),
  };
}

export async function checks(s) {
  const issues = [];
  const check = async (label, fn) => {
    try {
      if (await fn()) return;
    } catch {
      /* Report the check, never raw child output. */
    }
    issues.push(`Check ${label}, then run cleanup and launch again.`);
  };
  await check('exported build', () => s.buildHash === fingerprint(s));
  await check('loopback addresses and private settings', () => {
    const vars = settings(s);
    const addresses = [
      vars.ALERT_WEBHOOK_URL,
      vars.CANARY_URL,
      JSON.parse(read(config(s, 'monitor'))).vars.DOOR_PROBE_URL,
      ...['DOOR_URL', 'PUBLIC_DOCS_ORIGIN'].map(
        (k) => JSON.parse(read(config(s, 'archive'))).vars[k]
      ),
    ];
    return (
      addresses.filter(Boolean).every((value) => new URL(value).hostname === '127.0.0.1') &&
      hash(read(variables(s))) === s.varsHash
    );
  });
  await check('monitor D1 tables', () => rows(s));
  for (const name of ['page', 'receiver', 'monitor', ...(s.archiveDb ? ['archive'] : [])]) {
    const entry = s.processes.find((p) => p.name === (name === 'receiver' ? 'page' : name));
    await check(name, async () => {
      if (!entry || listening(entry, s.ports[name]) !== entry.listener.pid) return false;
      if (name === 'monitor') return true;
      const response = await request(s.ports[name], name === 'archive' ? '/' : '/state');
      return name === 'archive' || JSON.parse(response.body);
    });
  }
  return issues;
}
