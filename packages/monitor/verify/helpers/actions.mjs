import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  archive,
  clients,
  file,
  hash,
  log,
  monitor,
  read,
  request,
  rows,
  save,
  settings,
  status,
  stop,
  until,
} from './runtime.mjs';

export function validAction(handle, args) {
  const [value, duration] = args;
  if (handle === 'probe' || handle === 'heartbeat') return args.length === 0;
  if (handle === 'page') return args.length === 1 && ['ok', 'wrong', 'down'].includes(value);
  if (handle === 'receiver') return args.length === 1 && value === 'refuse';
  return (
    handle === 'status' &&
    (args.length === 0 ||
      (args.length === 1 && value === '--unknown') ||
      (args.length === 2 && value === '--since' && ['30m', 'bad'].includes(duration)))
  );
}

export function canObserve(s, handle) {
  if (handle === 'archive') return s.processes.some((p) => p.name === 'archive');
  return ['page', 'receiver', 'rows', 'console', 'status'].includes(handle);
}

export function paths(s) {
  const folder = join(s.dir, 'evidence');
  return { folder, index: join(folder, 'index.json') };
}
export function evidence(s) {
  if (!s?.indexHash) throw Error('Run launch, doctor and drive before reading evidence.');
  const { folder, index } = paths(s);
  const bytes = read(index);
  if (
    hash(bytes) !== s.indexHash ||
    JSON.parse(bytes).actions.some((a) => a.captures.some((c) => hash(read(c.path)) !== c.sha256))
  )
    throw Error('Check the evidence directory for changed files and repeat the run.');
  return { folder, index };
}

const unreachable = [
  ['automatic schedules', 'Only the local runtime dispatches scheduled events.'],
  ['operator alert channel', 'Delivery ends at the local receiver.'],
  ['heartbeat pruning', 'No two-week-old rows can be created through this surface.'],
  ['deployed secrets', 'The local status command uses installed names.'],
].map(([path, reason]) => ({ path, reason }));

export function recorder(s, feature) {
  const { folder, index } = paths(s);
  const data = existsSync(index)
    ? JSON.parse(read(evidence(s).index))
    : { commit: s.commit, fault: s.fault, actions: [], unreachable };
  mkdirSync(folder, { recursive: true });
  const start = data.actions.length;
  function update() {
    save(index, data);
    s.indexHash = hash(read(index));
    save(file, s);
  }
  function capture(action) {
    const record = { feature, at: Date.now(), ...action };
    const bytes = JSON.stringify(record);
    const secrets = Object.values(settings(s));
    if (
      secrets.some((value) => bytes.includes(value)) ||
      /holo_|bearer |cookie:|password[:=]/i.test(bytes)
    )
      throw Error('Remove sensitive data from the product reply before capturing again.');
    const path = join(folder, `${data.actions.length + 1}.json`);
    writeFileSync(path, bytes, { flag: 'wx' });
    const artifact = { kind: 'json', path, sha256: hash(bytes) };
    data.actions.push({ ...record, captures: [artifact] });
    update();
    return { ...action, ...artifact };
  }
  const state = async (name) => JSON.parse((await request(s.ports[name], '/state')).body);
  async function fire(handle) {
    const heartbeat = handle === 'heartbeat';
    const before = rows(s);
    const offset = read(log(s)).length;
    const query = new URLSearchParams({ cron: heartbeat ? s.heartbeat : '* * * * *' });
    let sent, reply;
    for (const route of ['/cdn-cgi/local/scheduled', '/__scheduled']) {
      sent = `${route}?${query}`;
      reply = await request(s.ports.monitor, sent);
      if (reply.status !== 404) break;
    }
    // D1 writes precede delivery. Wait for the last target's completion too.
    const signal = heartbeat ? 'monitor: heartbeat probes_24h=' : 'monitor: door class=';
    const stored = await until(() => {
      if (!read(log(s)).slice(offset).includes(signal)) return;
      const current = rows(s);
      const ready = heartbeat
        ? current.heartbeats.length > before.heartbeats.length
        : current.probe_results.length >= before.probe_results.length + 2;
      return ready && current;
    }, `${handle} completion and new D1 rows`);
    return capture({ sent, reply, read_back: { ...stored, ...(await state('receiver')) } });
  }
  async function act(handle, ...args) {
    if (!validAction(handle, args))
      throw Error('Use a documented action and arguments from system.md.');
    if (handle === 'probe' || handle === 'heartbeat') return fire(handle);
    if (handle === 'status') return capture(status(s, args));
    const path = `/${args[0]}`;
    const reply = await request(s.ports[handle], path, 'PUT');
    return capture({ sent: `PUT ${handle}${path}`, reply, read_back: await state(handle) });
  }
  async function observe(handle) {
    let value;
    if (handle === 'page' || handle === 'receiver') value = await state(handle);
    else if (handle === 'rows') value = rows(s);
    else if (handle === 'console') value = read(log(s));
    else if (handle === 'archive' && s.archiveDb) value = await request(s.ports.archive, '/');
    else if (handle === 'status') return act('status');
    else throw Error('Observe page, receiver, rows, console, status or a running archive.');
    return capture({ sent: handle, reply: value, read_back: value });
  }
  async function restart(key, missingPage = false) {
    const names = await monitor(s, key, missingPage);
    capture({
      sent: { restart: 'monitor', names },
      reply: s.processes.find((p) => p.name === 'monitor'),
      read_back: Object.keys(settings(s)),
    });
  }
  async function door(operation) {
    if (operation === 'start') {
      const health = await archive(s);
      return capture({
        sent: 'start local archive',
        reply: s.processes.find((p) => p.name === 'archive'),
        read_back: health,
      });
    }
    if (operation === 'stop') {
      const stopped = await stop(s, 'archive');
      const reachable = await request(s.ports.archive, '/').then(
        () => true,
        () => false
      );
      return capture({ sent: 'stop local archive', reply: stopped, read_back: { reachable } });
    }
    const { key, ...action } = clients(s, operation);
    capture(action);
    if (key) await restart(key);
  }
  async function prepare() {
    await door('start');
    await door('issue');
  }
  return {
    act,
    observe,
    door,
    prepare,
    restart,
    omitPage: () => restart(settings(s).DOOR_PROBE_KEY, true),
    count: () => data.actions.length - start,
    missed(reason) {
      data.unreachable.push({ path: feature, reason });
      update();
    },
  };
}
