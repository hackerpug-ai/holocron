#!/usr/bin/env node
/**
 * promote-archive — upload an archive version, judge it on its own address, and
 * only then move traffic to it in steps.
 *
 * Why this exists: `wrangler deploy` made a version live at 100 % the instant it
 * uploaded, and nothing judged it first. That is how one bad archive deploy took
 * the public pages down for six days. CAP-DEPL-01 makes the hops explicit —
 * upload a version, judge it on its own address, move traffic gradually, roll
 * back in one command — and this script is those hops, in that order, in one
 * runnable command.
 *
 * What it does, in order (nothing later can happen before the step before it):
 *
 * 0. Records the version serving right now from `wrangler deployments status`.
 *    That id is the rollback target, and it is read BEFORE the upload so a
 *    refusal leaves the deployment list exactly as it was.
 * 1. `check:deploy-migrations` for the target environment: the remote D1 must
 *    already carry every file in `migrations/`.
 * 2. SHIP-002's `checkForwardOnly()` over the same directory: no migration may
 *    drop, rename or retype anything, because a code rollback must never need a
 *    schema rollback.
 * 3. `wrangler versions upload`. The version takes no traffic; Cloudflare serves
 *    it at its own Version Preview URL (which `preview_urls` in wrangler.jsonc
 *    is what makes exist).
 * 4. Wait, bounded and logged, until that address answers something that is not
 *    Cloudflare's own error page. The upload returns before the edge knows the
 *    hostname, and the first seconds answer that page — `error 1042` among its
 *    codes — rather than the door; reading it as the door's verdict refused
 *    healthy candidates and rolled back good versions.
 * 5. `check:candidate-door <version preview url>/mcp` (DPRB-002), a write-free
 *    door contract against that one address. Exit 1 or 2, or an output without a
 *    verdict line, refuses: the check's lines are printed, `PROMOTION REFUSED`
 *    names the version, and no `wrangler versions deploy` runs at all.
 * 6. On exit 0 only: `wrangler versions deploy <candidate>@10 <previous>@90`,
 *    then `@50`, then `@100`, with the check after each step. After 10 % and
 *    50 % the check runs on the candidate's Version Preview URL only, because
 *    the Worker's own address then serves both versions and the check's
 *    `catalog` line compares against this checkout. Each step's address is
 *    waited for the same way before it is judged. After 100 %, once
 *    `deployments status` shows the candidate alone and 30 seconds have passed,
 *    it also runs against the Worker's own address.
 * 7. A failed check after a step runs a real `wrangler rollback <previous>` and
 *    exits 1. A rollback that fails prints no `ROLLED BACK` line: a rollback
 *    that is printed and not run is how a broken version stays live.
 *
 * Usage:
 *   pnpm -C packages/archive run promote
 *   pnpm -C packages/archive run promote -- --env preview
 *   pnpm -C packages/archive run promote -- --name hm-ship-abc123 --env preview \
 *     --config .tmp/SHIP-001/abc123/ship-wrangler.jsonc
 *   pnpm -C packages/archive run promote -- --var 'DOOR_MODE: read-only'
 *
 * Flags:
 *   --name <worker>     The Worker to promote. Default `holocron-archive`.
 *   --env <name>        A wrangler environment from wrangler.jsonc. Default none.
 *   --config <path>     The wrangler config to upload through. Default the
 *                       package's own `wrangler.jsonc`. A run-scoped copy of the
 *                       stack (a test's ship Worker) needs this.
 *   --var <K:V>         A var to override on the uploaded version. Repeatable.
 *   -- <args...>        Passed verbatim to `wrangler versions upload`.
 *
 * The check key comes from `PROMOTE_KEY`, else `HOLO_KEY_PROMOTION` in the
 * repository's ignored `.env`. It is read from the environment or that file
 * only — never from argv, which would put it in `ps` and in shell history — and
 * it is never printed, never written and never put in a message.
 *
 * Exit codes: 0 `PROMOTED`, 1 `PROMOTION REFUSED` or `ROLLED BACK` or a step
 * that could not run, 2 usage.
 *
 * Two things this script deliberately does not do:
 *
 * - It never touches `holocron-monitor` or `holocron-web`. It only ever names
 *   the Worker given to `--name`, so no archive promotion can stop the watch or
 *   the pages.
 * - It never replaces the candidate check with a dry run, a local `wrangler dev`
 *   boot or anything else that reports PASS without asking the deployed door.
 *   `check:deploy-migrations` reads the package's own `wrangler.jsonc` for the
 *   named environment, so `--config` changes the upload target only; a config
 *   whose `DB` binding is not that environment's database would make the
 *   migration check answer about the wrong database.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkForwardOnly, DEFAULT_MIGRATIONS_DIR } from './check-forward-only-migrations.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '../..');

/** The Worker an operator promotes when no `--name` is given. */
const DEFAULT_NAME = 'holocron-archive';
/** The package's own config, used when no `--config` is given. */
const DEFAULT_CONFIG = path.join(PACKAGE_DIR, 'wrangler.jsonc');
/** The environment variable an operator's promotion key arrives in. */
const KEY_VARIABLE = 'PROMOTE_KEY';
/** Where the key lives when the operator has not exported it. */
const KEY_FILE_VARIABLE = 'HOLO_KEY_PROMOTION';

/** The traffic steps, in the order they must be taken. */
const STEPS = [10, 50, 100];
/** After 100 %, the own address is only judged once the edge has settled. */
const SETTLE_AFTER_FULL_MS = 30_000;
/** How long the own address may take to report the candidate at 100 %. */
const FULL_TRAFFIC_DEADLINE_MS = 60_000;

/**
 * How long an address this run just published may take to become routable.
 *
 * `wrangler versions upload` returns as soon as the account holds the version;
 * the Version Preview hostname is not routed at the edge for the first few
 * seconds. Waiting is the difference between judging the candidate and judging
 * Cloudflare's error page.
 */
const ROUTABLE_BUDGET_MS = 60_000;
/** How often a not-yet-routable address is asked again. */
const ROUTABLE_POLL_MS = 1_000;
/**
 * How many routable answers in a row make an address settled rather than merely
 * seen. The route lands per edge, so one good answer says nothing about the edge
 * the check will reach a second later.
 */
const ROUTABLE_STABLE_POLLS = 5;
/** One routability probe: a keyless request, so a stall is bounded like a door check. */
const ROUTABLE_PROBE_TIMEOUT_MS = 10_000;

/** A wrangler call builds and uploads the Worker; a hang is a bug, not a slow account. */
const WRANGLER_TIMEOUT_MS = 600_000;
/** One door check against one address: five requests and one tool list. */
const CHECK_TIMEOUT_MS = 180_000;
/** One remote-migration read per environment. */
const MIGRATIONS_TIMEOUT_MS = 300_000;

const USAGE = `usage: pnpm -C packages/archive run promote [--name <worker>] [--env <name>]
                                    [--config <path>] [--var K:V]... [-- <upload args>...]`;

/** ANSI escapes, stripped before the upload's output lines are read. */
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
/** A 36-character UUID: the only shape a version id has. */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

/**
 * Reads one flag's value, refusing a missing one instead of inventing a Worker
 * name or an environment from the next flag along.
 */
function flagValue(argv, index, flag) {
  const value = argv[index];
  return value === undefined || value.startsWith('--')
    ? { error: `${flag} needs a value` }
    : { value };
}

/**
 * Parses the flag list.
 *
 * Everything after a literal `--` is passed through to `wrangler versions
 * upload` verbatim, which is how a tag or a compatibility flag reaches the
 * upload without this script growing a flag for each one.
 *
 * `pnpm run promote -- <args>` forwards the separator itself, so a first
 * argument of `--` that came from a package manager's lifecycle is dropped
 * rather than read as "pass everything after this to wrangler". A direct
 * `node scripts/promote-archive.mjs -- <args>` is untouched and still means
 * passthrough.
 *
 * There is deliberately no `--key`: the key comes from the environment or the
 * ignored `.env` only, so it never reaches `ps` or shell history.
 */
function parseFlags(argv) {
  const parsed = {
    name: DEFAULT_NAME,
    env: null,
    config: DEFAULT_CONFIG,
    vars: [],
    passthrough: [],
    help: false,
  };

  // pnpm/npm run forward their own `--` as a real argument.
  const args =
    argv[0] === '--' && process.env.npm_lifecycle_event !== undefined ? argv.slice(1) : [...argv];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === '--') {
      parsed.passthrough = args.slice(index + 1);
      return { parsed };
    }
    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
      continue;
    }
    if (arg === '--name' || arg === '--env' || arg === '--config' || arg === '--var') {
      const read = flagValue(args, index + 1, arg);
      if (read.error !== undefined) return { error: read.error };
      index += 1;
      if (arg === '--name') parsed.name = read.value;
      else if (arg === '--env') parsed.env = read.value;
      else if (arg === '--config') parsed.config = path.resolve(read.value);
      else parsed.vars.push(read.value);
      continue;
    }
    return { error: `unknown flag ${arg}` };
  }

  return { parsed };
}

/**
 * The check key: `PROMOTE_KEY` from the environment, else `HOLO_KEY_PROMOTION`
 * from the repository's ignored `.env`.
 *
 * The file is read as data, one name at a time, and a commented-out line is not
 * a value. Nothing here prints the key or its length.
 */
function checkKey() {
  const exported = process.env[KEY_VARIABLE];
  if (typeof exported === 'string' && exported.trim() !== '') return exported.trim();

  const file = path.join(REPO_ROOT, '.env');
  if (!existsSync(file)) return null;

  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = new RegExp(`^\\s*(?:export\\s+)?${KEY_FILE_VARIABLE}\\s*=\\s*(.*)$`).exec(line);
    if (match === null) continue;
    let value = (match[1] ?? '').trim();
    if (value.length > 1 && (value[0] === '"' || value[0] === "'") && value.at(-1) === value[0]) {
      value = value.slice(1, -1);
    }
    if (value !== '') return value;
  }
  return null;
}

/** Runs one real command from an argv array and returns its streams, never throwing. */
function run(file, args, options = {}) {
  const result = spawnSync(file, args, {
    cwd: options.cwd ?? PACKAGE_DIR,
    encoding: 'utf8',
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', ...options.env },
    timeout: options.timeoutMs ?? WRANGLER_TIMEOUT_MS,
    // Piped, so a prompt is a failure instead of a hang: every command here must
    // be answerable without a terminal.
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: `${result.stderr ?? ''}${result.error?.message ?? ''}`,
  };
}

function both(result) {
  return `${result.stdout}${result.stderr}`;
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** The keyless `initialize` one routability probe POSTs: a door answers it 401. */
const ROUTABLE_PROBE_REQUEST = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'promote-archive-routable-probe', version: '1.0.0' },
  },
};

/**
 * Cloudflare's own error page in a response body, when that body is the edge's
 * page rather than the door's answer.
 *
 * 1042 is `workers_dev_script_not_found` — "no Workers script was found for
 * this host" — and 1104 is the same "no such Worker" refusal on a route. Both
 * mean the name was published a moment ago and the edge does not know it yet.
 * Enumerating the codes is what made a healthy candidate fail its own check
 * once (1042 on a Version Preview URL, and the `/mcp/mcp` 404 before it), so the
 * test is structural: a body carrying Cloudflare's `error_code`, `error_name`
 * or `Error 1xxx: Cloudflare Error` markers is the edge's page, whichever code
 * this week's edge picks. A door never answers one of those — it answers
 * JSON-RPC or an event stream — so a new transient code can no longer end the
 * wait as a verdict.
 *
 * Three codes do not mean "not routed yet": 1019 `compute_error`, 1101
 * `worker_exception` and 1102 `resource_limit_exceeded` are the Worker itself
 * running and failing. That is the candidate's own answer, so the wait ends at
 * once and the check judges it.
 */
const WORKER_RAN_AND_FAILED = new Set(['1019', '1101', '1102']);

function routeErrorCode(body) {
  const code = /"error_code"\s*:\s*"?(\d{4})"?/u.exec(body)?.[1];
  if (code !== undefined) return WORKER_RAN_AND_FAILED.has(code) ? undefined : code;

  const name = /"error_name"\s*:\s*"([a-z0-9_]+)"/u.exec(body)?.[1];
  if (name !== undefined) return name;

  const titled = /Error (\d{4}): Cloudflare Error/u.exec(body)?.[1];
  if (titled !== undefined) return WORKER_RAN_AND_FAILED.has(titled) ? undefined : titled;

  if (/"cloudflare_error"\s*:\s*true/u.test(body)) return 'cloudflare_error';
  return undefined;
}

/**
 * One routability probe on its own connection.
 *
 * `fetch` pools sockets, so a streak of answers from one pooled connection says
 * nothing about the edge the check will reach a second later. Each probe opens
 * its own connection and asks the server to close it (`connection: close`), so
 * the streak counts distinct connections.
 */
function probeOnce(url) {
  const target = new URL(url);
  const payload = JSON.stringify(ROUTABLE_PROBE_REQUEST);
  const options = {
    method: 'POST',
    // A fresh connection per probe: `agent: false` keeps no socket to reuse.
    agent: false,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      connection: 'close',
      'content-length': Buffer.byteLength(payload),
    },
    timeout: ROUTABLE_PROBE_TIMEOUT_MS,
  };

  return new Promise((resolve, reject) => {
    const onResponse = (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
      });
      response.on('end', () => {
        resolve({ status: response.statusCode ?? 0, body });
      });
    };
    const request =
      target.protocol === 'https:'
        ? https.request(target, options, onResponse)
        : http.request(target, options, onResponse);
    request.on('timeout', () => {
      request.destroy(new Error(`no answer within ${ROUTABLE_PROBE_TIMEOUT_MS} ms`));
    });
    request.on('error', reject);
    request.end(payload);
  });
}

/**
 * Waits until `address` answers something that is not Cloudflare's own error page.
 *
 * A version uploaded a second ago is not routable on its Version Preview
 * hostname for the first few seconds: the edge answers its own 404 error page,
 * not the door. The candidate check reads that window as `default deny: FAIL …
 * got HTTP 404` and `catalog: FAIL … Error 1042`, so a perfectly good candidate
 * was reported as `candidate door: FAIL` and never promoted — the same
 * false-refusal class as the `/mcp/mcp` defect. So the not-yet-routable answer
 * is a wait, bounded and logged, and never a verdict of its own.
 *
 * Only Cloudflare's own error page is waited for. Any other answer — a 401, a
 * 500, a tool list — ends the wait at once and is judged by the check exactly
 * as before, and an address that never becomes routable is still handed to the
 * check, so a candidate that is genuinely dead or broken is still refused.
 *
 * Each probe is its own connection, so the streak counts distinct connections
 * rather than one pooled socket: a pooled socket proves one edge knows the
 * address, which is exactly what the check cannot rely on.
 */
async function waitUntilRoutable(address, label) {
  const started = Date.now();
  let attempts = 0;
  let streak = 0;
  let last = 'no answer';

  while (Date.now() - started < ROUTABLE_BUDGET_MS) {
    attempts += 1;
    let answer;
    try {
      answer = await probeOnce(`${address}/mcp`);
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      streak = 0;
      await sleep(ROUTABLE_POLL_MS);
      continue;
    }

    const code = routeErrorCode(answer.body);
    last = code === undefined ? `HTTP ${answer.status}` : `HTTP ${answer.status} error ${code}`;
    streak = code === undefined ? streak + 1 : 0;
    if (streak >= ROUTABLE_STABLE_POLLS) {
      console.log(
        `${label}: routable after ${String(Date.now() - started)} ms (${String(attempts)} poll(s), ${String(streak)} in a row on distinct connections, ${last})`
      );
      return;
    }
    await sleep(ROUTABLE_POLL_MS);
  }

  console.log(
    `${label}: still not routable after ${String(ROUTABLE_BUDGET_MS)} ms (${String(attempts)} poll(s), longest streak ${String(streak)}, ${last}); the check judges it`
  );
}

/**
 * `wrangler.jsonc` is JSONC. This package keeps its comments on their own lines
 * and never uses block comments, so dropping `//`-prefixed lines and trailing
 * commas is enough — the `https://` inside a var value survives untouched. The
 * same reader `tests/harness/holo-cli.ts` uses.
 */
function readWranglerConfig(file) {
  const stripped = readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped);
}

/** How many `.sql` files `checkForwardOnly` will have scanned. */
function migrationCount() {
  try {
    return readdirSync(DEFAULT_MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).length;
  } catch {
    return 0;
  }
}

async function main() {
  const parsedFlags = parseFlags(process.argv.slice(2));
  if (parsedFlags.error !== undefined) {
    console.error(`✗ ${parsedFlags.error}`);
    console.error(`  ${USAGE}`);
    return 2;
  }
  const options = parsedFlags.parsed;
  if (options.help) {
    console.log(USAGE);
    return 0;
  }

  // The one value that must never be echoed, logged or passed as an argument.
  const key = checkKey();
  if (key === null) {
    console.error(
      `✗ no promotion key: set ${KEY_VARIABLE}, or ${KEY_FILE_VARIABLE} in ${REPO_ROOT}/.env`
    );
    console.error(`  ${USAGE}`);
    return 2;
  }

  /** The wrangler scope every call for this target shares. */
  const scope = ['--config', options.config, '--name', options.name];
  if (options.env !== null) scope.push('--env', options.env);

  // The package's own install first: a checkout that installs per package keeps
  // wrangler there, and a hoisted workspace keeps it at the repository root.
  const localWrangler = path.join(PACKAGE_DIR, 'node_modules/.bin/wrangler');
  const wranglerBin = existsSync(localWrangler)
    ? localWrangler
    : path.join(REPO_ROOT, 'node_modules/.bin/wrangler');

  const wrangler = (subcommand, extra = [], timeoutMs = WRANGLER_TIMEOUT_MS) =>
    run(wranglerBin, [...subcommand, ...scope, ...extra], { timeoutMs });

  // 0. The rollback target, read before anything is uploaded.
  const status = wrangler(['deployments', 'status'], ['--json'], MIGRATIONS_TIMEOUT_MS);
  if (status.status !== 0) {
    console.error(`✗ wrangler deployments status --name ${options.name} exited ${status.status}`);
    console.error(both(status));
    return 1;
  }

  let deployment;
  try {
    deployment = JSON.parse(status.stdout);
  } catch {
    console.error(`✗ wrangler deployments status --name ${options.name} printed no JSON`);
    console.error(status.stdout);
    return 1;
  }

  const serving = Array.isArray(deployment.versions) ? deployment.versions : [];
  const full = serving.filter((entry) => entry.percentage === 100);
  if (serving.length !== 1 || full.length !== 1) {
    // A Worker already split between versions has no single rollback target, so
    // guessing one would make the rollback land on the wrong version.
    console.error(
      `✗ ${options.name} does not serve exactly one version at 100%: ${JSON.stringify(serving)}`
    );
    console.error('  resolve the split with `wrangler rollback` before promoting anything');
    return 1;
  }
  const previous = full[0].version_id;
  if (typeof previous !== 'string' || !UUID.test(previous)) {
    console.error(
      `✗ could not read the version serving ${options.name} now: ${JSON.stringify(serving)}`
    );
    return 1;
  }
  console.log(`previous: ${previous} (100%)`);

  // 1. The remote schema must already match migrations/.
  const environmentFlag =
    options.env === 'preview'
      ? ['--preview']
      : options.env === 'rehearsal'
        ? ['--rehearsal']
        : options.env === null
          ? ['--production']
          : [];
  const migrations = run('pnpm', ['run', 'check:deploy-migrations', '--', ...environmentFlag], {
    timeoutMs: MIGRATIONS_TIMEOUT_MS,
  });
  if (migrations.status !== 0) {
    console.error('✗ a remote database is behind migrations/, so nothing is uploaded');
    console.error(both(migrations));
    return 1;
  }
  console.log(`migrations: every file in migrations/ is applied (${options.env ?? 'production'})`);

  // 2. No migration may need a schema rollback.
  const findings = checkForwardOnly(DEFAULT_MIGRATIONS_DIR);
  if (findings.length > 0) {
    for (const finding of findings) {
      console.error(`FORWARD-ONLY REFUSED ${finding.file}: ${finding.kind}`);
    }
    console.error('✗ a version that ships this would need a schema rollback; nothing is uploaded');
    return 1;
  }
  console.log(`forward-only: ok (${migrationCount()} migration(s))`);

  // 3. The upload: a version that takes no traffic.
  const upload = wrangler(
    ['versions', 'upload'],
    [...options.vars.flatMap((entry) => ['--var', entry]), ...options.passthrough]
  );
  const uploadOutput = both(upload).replace(ANSI_ESCAPE, '');
  if (upload.status !== 0) {
    console.error(`✗ wrangler versions upload exited ${upload.status}`);
    console.error(uploadOutput);
    return 1;
  }

  const idLine = uploadOutput
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('Worker Version ID:'));
  const previewLine = uploadOutput
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('Version Preview URL:'));
  const candidate = idLine === undefined ? null : (UUID.exec(idLine)?.[0] ?? null);
  const previewUrl =
    previewLine === undefined ? '' : previewLine.slice('Version Preview URL:'.length).trim();

  if (candidate === null || previewUrl === '') {
    // Without its own address a candidate can only be judged after it serves
    // traffic, which is the one thing this gate exists to prevent.
    console.error(
      '✗ the upload printed no Worker Version ID / Version Preview URL, so nothing can judge it'
    );
    console.error(`  preview_urls must be true in ${options.config}`);
    console.error(uploadOutput);
    return 1;
  }
  console.log(`candidate: ${candidate}`);
  console.log(`candidate preview: ${previewUrl}`);

  // The upload has returned, but the edge does not route this hostname yet for
  // the first seconds. Waiting here is what keeps a healthy candidate from being
  // refused on Cloudflare's own 404.
  await waitUntilRoutable(previewUrl, 'candidate preview');

  /**
   * Runs the candidate-door check against one address and returns its verdict.
   *
   * The key travels in the child's environment only, and the check's own lines
   * are printed unchanged so a gate step can quote them. A pass requires exit 0
   * AND the check's own `candidate door: PASS` line: a missing check script exits
   * non-zero without ever judging anything, and reading that as a refusal would
   * hide a gate that is not there.
   */
  const check = (url) => {
    const result = run('pnpm', ['run', 'check:candidate-door', `${url}/mcp`], {
      env: { DOOR_TARGET_KEY: key },
      timeoutMs: CHECK_TIMEOUT_MS,
    });
    const output = both(result);
    process.stdout.write(output.endsWith('\n') ? output : `${output}\n`);
    return {
      output,
      pass: result.status === 0 && output.includes('candidate door: PASS'),
      judged: output.includes('candidate door: PASS') || output.includes('candidate door: FAIL'),
    };
  };

  /** Runs the real rollback and never claims it without it. */
  const rollback = (reason) => {
    const result = wrangler(['rollback', previous], ['-y', '--message', `promote: ${reason}`]);
    if (result.status !== 0) {
      console.error(
        `✗ wrangler rollback ${previous} exited ${result.status}; the previous version is NOT back`
      );
      console.error(both(result));
      return 1;
    }
    console.log(`ROLLED BACK to ${previous}`);
    return 1;
  };

  // 4. The gate: the candidate's own address, before any traffic.
  const first = check(previewUrl);
  if (!first.pass) {
    if (!first.judged) {
      console.error('✗ the check printed no verdict line, so nothing judged this candidate');
      console.error(
        '  `pnpm -C packages/archive run check:candidate-door` must report PASS or FAIL'
      );
    }
    console.log(`PROMOTION REFUSED: ${candidate} was not deployed`);
    return 1;
  }
  console.log(`candidate door: PASS (${previewUrl})`);

  // 5. The steps. Each one is judged before the next percentage is taken.
  const promote = async () => {
    for (const percentage of STEPS) {
      const remainder = 100 - percentage;
      const specs =
        remainder === 0
          ? [`${candidate}@${percentage}`]
          : [`${candidate}@${percentage}`, `${previous}@${remainder}`];

      // The step is announced before it is taken, not after it passed: an
      // operator watching the run acts when a step begins, and a regression
      // found mid-promotion has to be triggerable at that moment (SHIP-001's
      // regression proof revokes the check's client the instant this prints).
      console.log(`${percentage}%: moving traffic to ${candidate}`);

      const stepped = wrangler(
        ['versions', 'deploy'],
        [...specs, '-y', '--message', `promote ${percentage}%`]
      );
      if (stepped.status !== 0) {
        console.error(`✗ wrangler versions deploy ${specs.join(' ')} exited ${stepped.status}`);
        console.error(both(stepped));
        return rollback(`${percentage}% could not be deployed`);
      }

      // The Worker's own address serves both versions while traffic is split, so
      // only the candidate's own Version Preview URL states what this version is.
      // A hostname can flap while a deployment settles; a flap is the edge not
      // routing it, not the candidate failing, so it is waited for, never judged.
      await waitUntilRoutable(previewUrl, `${percentage}%: candidate preview`);
      const verdict = check(previewUrl);
      if (!verdict.pass) {
        console.log(`${percentage}%: candidate door: FAIL`);
        return rollback(`${percentage}% failed its check`);
      }
      console.log(`${percentage}%: candidate door: PASS`);

      if (percentage !== 100) continue;

      // 6. At full traffic the Worker's own address serves exactly this version,
      // and after the edge has settled it is the address a caller really reaches.
      const deadline = Date.now() + FULL_TRAFFIC_DEADLINE_MS;
      let fullTraffic = false;
      while (Date.now() < deadline) {
        const current = wrangler(['deployments', 'status'], ['--json'], MIGRATIONS_TIMEOUT_MS);
        if (current.status === 0) {
          try {
            const versions = JSON.parse(current.stdout).versions ?? [];
            fullTraffic =
              versions.length === 1 &&
              versions[0].version_id === candidate &&
              versions[0].percentage === 100;
          } catch {
            fullTraffic = false;
          }
        }
        if (fullTraffic) break;
        await sleep(1_000);
      }
      if (!fullTraffic) {
        console.log('100%: the candidate never reported 100% of the traffic');
        return rollback('the candidate never held 100%');
      }

      await sleep(SETTLE_AFTER_FULL_MS);

      const ownAddress = workerOrigin(options);
      if (ownAddress === null) {
        continue;
      }
      await waitUntilRoutable(ownAddress, '100%: worker address');
      const workerVerdict = check(ownAddress);
      if (!workerVerdict.pass) {
        console.log('100%: worker door: FAIL');
        return rollback('the Worker address failed its check at 100%');
      }
      console.log('100%: worker door: PASS');
    }

    console.log(`PROMOTED ${candidate}`);
    return 0;
  };

  return promote();
}

/**
 * The Worker's own origin, derived from the `DOOR_URL` var of the environment
 * being promoted.
 *
 * Wrangler inherits neither vars nor routes into an environment, so the door URL
 * the config states for that environment is the only statement of this account's
 * workers.dev subdomain in the tree. Replacing its first label with the Worker's
 * name keeps that a read fact instead of a second literal, and it answers the
 * configured address unchanged when the name already matches.
 *
 * The origin is returned rather than `<origin>/mcp`: the check appends the one
 * path it opens, exactly as it does for a Version Preview URL. Returning the
 * `/mcp` address would ask the door for `/mcp/mcp`, which answers 404 — the
 * gate would then roll back a perfectly good promotion.
 */
function workerOrigin(options) {
  let config;
  try {
    config = readWranglerConfig(options.config);
  } catch (error) {
    console.log(
      `100%: worker door: not checked (${options.config} is unreadable: ${error.message})`
    );
    return null;
  }
  const block = options.env === null ? config : (config.env?.[options.env] ?? {});
  const doorUrl = block.vars?.DOOR_URL ?? config.vars?.DOOR_URL;
  if (typeof doorUrl !== 'string') {
    console.log(`100%: worker door: not checked (no DOOR_URL in ${options.config})`);
    return null;
  }

  let url;
  try {
    url = new URL(doorUrl);
  } catch {
    console.log('100%: worker door: not checked (DOOR_URL is not a URL)');
    return null;
  }
  url.hostname = `${options.name}.${url.hostname.split('.').slice(1).join('.')}`;
  return url.origin;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
