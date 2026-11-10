/**
 * SHIP-001 — the archive promotion gate: a candidate is judged on its own
 * Version Preview URL before it may take traffic, traffic moves in 10 %, 50 %
 * and 100 % steps with a check after each, and a failed check rolls back.
 *
 * Nothing here is local and nothing here is canned. Every case deploys a
 * run-scoped ship Worker `hm-ship-<run>` from THIS tree, with the preview
 * stack's real D1, R2, Vectorize and AI bindings, issues its own read-only
 * client through the real operator CLI, and drives the real
 * `scripts/promote-archive.mjs` — which itself runs the real
 * `wrangler versions upload`, the real `wrangler versions deploy` and the real
 * `wrangler rollback` against the operator's Cloudflare account. The door is
 * opened by the official MCP SDK client over Streamable HTTP.
 *
 * The ship Worker is deployed from a generated config that carries
 * `env.preview` verbatim and declares no triggers. The archive config's
 * `triggers.crons` is an every-minute recovery sweep; a second copy of it
 * running from a throwaway Worker would write to the shared preview D1, R2 and
 * Vectorize for the whole life of the run, so the copy is made cron-free
 * instead (the same ruling MON-002 recorded for its door copy).
 *
 * The three cases the task names, plus the primitive proof they rest on:
 *
 * 1. `FLOW-ARCH05-broken-deploy-previous-serves` — a candidate uploaded with a
 *    blank `PUBLIC_DOCS_ORIGIN` answers HTTP 500 on its own address and is
 *    refused, while a real MCP client opens the ship Worker every second and a
 *    real share page is read every ten seconds.
 * 2. `SHIP-GOOD-PROMOTES-GRADUALLY` — the unmodified door passes the check and
 *    moves 10 %, 50 %, 100 %, and one `wrangler rollback` restores the previous
 *    version.
 * 3. `SHIP-REGRESSION-ROLLS-BACK` — the check's client is revoked as soon as the
 *    script prints `10%`, the next check fails, and the script really rolls back.
 * 4. `PROMOTION-PRIMITIVES-REAL` — the wrangler primitives the gate is built on
 *    (a Version Preview URL for every upload, a 500 from the broken candidate on
 *    that URL, the 10/50/100 splits in `deployments status`, and one rollback)
 *    observed directly on the same ship Worker.
 *
 * Every terminal path deletes the ship Worker and revokes its client.
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** `packages/archive`, resolved from this file, never from the caller's directory. */
const PACKAGE_DIR = path.resolve(HERE, '../..');
/** The checkout that owns `bin/holo` and `.tmp`. */
const REPO_ROOT = path.resolve(PACKAGE_DIR, '../..');
const WRANGLER_CONFIG = path.join(PACKAGE_DIR, 'wrangler.jsonc');
/** The subject: the operator's one promotion command. */
const PROMOTE_SCRIPT = path.join(PACKAGE_DIR, 'scripts/promote-archive.mjs');
const HOLO_BIN = path.join(REPO_ROOT, 'bin', 'holo');

/** The stack whose real bindings the ship Worker carries. */
const PREVIEW_ENV = 'preview';
/** Every run-scoped Worker and client this file creates starts with this. */
const SHIP_PREFIX = 'hm-ship-';
/** The circulating share page, read beside the gate as context only. */
const SHARE_PAGE = 'https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328';

/** The sprint whose locked flows this package owns. */
const SPRINT_ID = 'sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble';
/**
 * Where this sprint's locked flows declare their artifact:
 * `.tmp/<sprint-id>/e2e-evidence/<flow-id>.json`, resolved against this checkout's
 * own root — the same path `human-flows.json` names, so the file a flow declares
 * is the file its own playback writes.
 */
const FLOW_EVIDENCE_DIR = path.join(REPO_ROOT, '.tmp', SPRINT_ID, 'e2e-evidence');
/** The locked flow this file's AC-1 case is the playback of. */
const FLOW_ID = 'FLOW-ARCH05-broken-deploy-previous-serves';

/** A deploy-and-judge proof measures in tens of seconds; a stall is a broken door. */
const CASE_TIMEOUT_MS = 900_000;
/** One wrangler call builds and uploads ~230 KiB; a hang is a bug, not a slow account. */
const WRANGLER_TIMEOUT_MS = 300_000;
/** One CLI call writes one row to the preview D1. */
const CLI_TIMEOUT_MS = 240_000;
/** A delete or a revoke is one API call. */
const TEARDOWN_TIMEOUT_MS = 120_000;

/**
 * How long a Worker this case just created may take to answer on its own
 * workers.dev address.
 *
 * `wrangler deploy` returns as soon as the account holds the script; the edge
 * does not route the name for the first few seconds and answers its own 404
 * `error 1042` instead. Waiting is the difference between reading the door and
 * reading Cloudflare's error page.
 */
const ROUTING_BUDGET_MS = 60_000;
/** How often a not-yet-routable address is asked again. */
const ROUTING_POLL_MS = 1_000;
/** One routability probe: a keyless request, so a stall is bounded like a door check. */
const ROUTING_PROBE_TIMEOUT_MS = 10_000;
/**
 * How many routable answers in a row make the name settled rather than merely
 * seen. A brand-new workers.dev name answers 1042 from some edges for ~10s after
 * the first edge answers it, and the door loop reads the Worker once a second
 * for the length of the case, so one good answer is not enough to start it.
 *
 * Each of these answers is read on its own connection (see `keylessPost`), so the
 * streak counts distinct connections rather than one pooled socket: a pooled
 * socket proves one edge knows the name, which is exactly what the loop cannot
 * rely on.
 */
const ROUTING_STABLE_POLLS = 10;
/**
 * How long the door loop tolerates Cloudflare's own not-yet-routed page before it
 * counts one as a failed answer.
 *
 * The routability wait proves the name answers on ten distinct connections, but
 * the loop's connections reach other edges, and an edge that has not learned a
 * name created seconds ago answers Cloudflare's `error 1042` page instead of the
 * door. That page is the edge not routing the name, not the door failing, so it
 * is retried for this window measured from the loop's start. A real door failure
 * — a 5xx, a refused key, a wrong tool list — is recorded at once, and after the
 * window a 1042 is recorded too, so a name that never becomes routable still
 * fails the case.
 */
const DOOR_SETTLING_MS = 30_000;

/** A 36-character UUID: the only shape a version id may have. */
const UUID_IN_LINE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
/** ANSI escapes, built without a control character in the source. */
const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

interface RunResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface WranglerEnvironmentBlock {
  readonly name?: string;
  readonly main?: string;
  readonly compatibility_date?: string;
  readonly account_id?: string;
  readonly d1_databases?: unknown;
  readonly r2_buckets?: unknown;
  readonly vectorize?: unknown;
  readonly ai?: unknown;
  readonly vars?: Record<string, string>;
  readonly triggers?: { readonly crons?: readonly string[] };
}

interface WranglerConfig {
  readonly name?: string;
  readonly main?: string;
  readonly compatibility_date?: string;
  readonly account_id?: string;
  readonly env?: Record<string, WranglerEnvironmentBlock>;
}

/**
 * `wrangler.jsonc` is JSONC. This package keeps its comments on their own lines
 * and never uses block comments, so dropping `//`-prefixed lines and trailing
 * commas is enough — the `https://` inside a var value survives untouched.
 */
function readWranglerConfig(): WranglerConfig {
  const stripped = readFileSync(WRANGLER_CONFIG, 'utf8')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped) as WranglerConfig;
}

/**
 * The pinned wrangler: the package's own install when it has one, then the
 * first `node_modules/.bin/wrangler` on the way up. A worktree keeps its
 * dependencies in the checkout above it, and the version that answered is the
 * one the evidence records.
 */
function findWranglerBin(): string {
  let current = PACKAGE_DIR;
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = path.join(current, 'node_modules', '.bin', 'wrangler');
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(`no node_modules/.bin/wrangler found above ${PACKAGE_DIR}`);
}

const WRANGLER_BIN = findWranglerBin();

/** Runs one real command from an argv array and returns its streams, never throwing. */
function ask(
  file: string,
  args: readonly string[],
  options: {
    readonly cwd?: string;
    readonly env?: NodeJS.ProcessEnv;
    readonly timeoutMs?: number;
  } = {}
): RunResult {
  const result = spawnSync(file, [...args], {
    cwd: options.cwd ?? PACKAGE_DIR,
    encoding: 'utf8',
    env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', ...options.env },
    timeout: options.timeoutMs ?? WRANGLER_TIMEOUT_MS,
  });
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? '',
    stderr: `${result.stderr ?? ''}${result.error?.message ?? ''}`,
  };
}

/** Both streams, so a grep suits whichever one wrangler wrote to. */
function both(result: RunResult): string {
  return `${result.stdout}${result.stderr}`;
}

/** A secret never reaches a failure message. */
function withoutSecret(text: string, secret: string): string {
  return secret === '' ? text : text.split(secret).join('<redacted>');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** A run marker: eight hex characters, unique to this case on this machine. */
function runMarker(): string {
  return randomUUID().replace(/-/g, '').slice(0, 8);
}

interface VersionShare {
  readonly versionId: string;
  readonly percentage: number;
}

/**
 * One deployment's traffic split, normalized from wrangler's spelling.
 *
 * Wrangler prints `{ id, strategy, versions: [{ version_id, percentage }] }`;
 * this file spells it `versionId` so the same read serves `deployments status`
 * and `deployments list`.
 */
function parseShares(parsed: {
  versions?: readonly { version_id?: string; percentage?: number }[];
}): VersionShare[] {
  return (parsed.versions ?? []).map((entry) => ({
    versionId: entry.version_id ?? '',
    percentage: entry.percentage ?? 0,
  }));
}

/** The versions `wrangler deployments status --json` reports. */
function deployedVersions(name: string, config: string): VersionShare[] {
  const status = ask(WRANGLER_BIN, [
    'deployments',
    'status',
    '--name',
    name,
    '--config',
    config,
    '--json',
  ]);
  expect(
    status.status,
    `wrangler deployments status --name ${name} exited ${status.status}: ${both(status)}`
  ).toBe(0);
  return parseShares(
    JSON.parse(status.stdout) as {
      versions?: readonly { version_id?: string; percentage?: number }[];
    }
  );
}

/** The version carrying 100 % of the traffic. A split has no such version. */
function soleServing(versions: readonly VersionShare[]): string | null {
  const full = versions.filter((entry) => entry.percentage === 100);
  return full.length === 1 && versions.length === 1 ? (full[0]?.versionId ?? null) : null;
}

/**
 * The version serving at 100 % in a deployment read taken now, which every case
 * treats as its rollback target.
 *
 * Read only once the Worker's own address answers, never from a read taken
 * before that wait: the retry path (`10007`, or `10013` on `/subdomain`) deploys
 * a second time, so a version id captured around an earlier deploy can name a
 * version a later one superseded — and a case that then compares a settled
 * deployment with that stale id fails its own bookkeeping instead of reporting
 * what the gate did.
 *
 * Fails with the read in the message when the settled deployment is not exactly
 * one version at 100 %: a case cannot open on a split it did not cause.
 */
function settledSoleServing(name: string, config: string): string {
  const versions = deployedVersions(name, config);
  const sole = soleServing(versions);
  expect(
    sole,
    `the ship Worker must settle at exactly one version at 100% before a case starts, got ${JSON.stringify(versions)}`
  ).not.toBeNull();
  return sole as string;
}

/**
 * Every version id `wrangler versions list --json` holds for the Worker.
 *
 * Uploaded-but-never-deployed versions appear here and nowhere in
 * `deployments status`; that difference is what proves a refusal deployed
 * nothing.
 */
function versionIds(name: string, config: string): string[] {
  const listed = ask(WRANGLER_BIN, [
    'versions',
    'list',
    '--name',
    name,
    '--config',
    config,
    '--json',
  ]);
  expect(
    listed.status,
    `wrangler versions list --name ${name} exited ${listed.status}: ${both(listed)}`
  ).toBe(0);
  // Wrangler prints a flat array of `{ id, number, metadata: { has_preview } }`.
  const rows = JSON.parse(listed.stdout) as readonly { id?: string }[];
  return rows.map((row) => row.id ?? '').filter((id) => id.length > 0);
}

/** The first `Worker Version ID:` line's UUID, which is what an upload answers. */
function uploadedVersionId(output: string): string | null {
  const plain = output.replace(ANSI_ESCAPE, '');
  const line = plain
    .split('\n')
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.startsWith('Worker Version ID:'));
  if (line === undefined) return null;
  return UUID_IN_LINE.exec(line)?.[0] ?? null;
}

/** The `Version Preview URL:` line, which only exists when `preview_urls` is on. */
function uploadedPreviewUrl(output: string): string | null {
  const plain = output.replace(ANSI_ESCAPE, '');
  const line = plain
    .split('\n')
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.startsWith('Version Preview URL:'));
  if (line === undefined) return null;
  const url = line.slice('Version Preview URL:'.length).trim();
  return url === '' ? null : url;
}

/**
 * True when a deploy failed only because the name it created is not ready at the
 * edge yet.
 *
 * Two answers say that, and nothing else does: `10007 This Worker does not exist`
 * (the account has the script but not yet the Worker) and `10013` on the
 * `/subdomain` call (the script uploaded, but enabling its workers.dev route did
 * not land). Both are the same real deploy still settling, so both are retried
 * and nothing else is — a deploy that failed for any other reason fails at once.
 */
function nameNotReadyYet(detail: string): boolean {
  if (detail.includes('code: 10007')) return true;
  return detail.includes('code: 10013') && detail.includes('/subdomain');
}

/**
 * The run-scoped ship Worker: the preview stack's real bindings under a name
 * this case owns, plus a read-only client issued by the real CLI.
 *
 * The generated config is written once per stack into `.tmp/SHIP-001/<run>/`
 * and carries `env.preview` verbatim except for its crons, which are dropped on
 * purpose: the archive's every-minute sweep would otherwise run from a second
 * Worker against the shared preview database.
 */
interface ShipStack {
  readonly name: string;
  readonly clientName: string;
  readonly secret: string;
  /** The generated config every wrangler call for this Worker uses. */
  readonly config: string;
  /** The version serving at 100 % when the stack was opened. */
  readonly previous: string;
  /** Deletes the Worker and revokes the client; safe to call twice. */
  teardown(): void;
}

async function openShipStack(run: string): Promise<ShipStack> {
  const real = readWranglerConfig();
  const preview = real.env?.[PREVIEW_ENV];
  expect(preview, `${WRANGLER_CONFIG} declares env.${PREVIEW_ENV}`).toBeDefined();
  if (preview === undefined) throw new Error('unreachable: preview block missing');

  const name = `${SHIP_PREFIX}${run}`;
  const clientName = `s6-${run}`;
  const directory = path.join(REPO_ROOT, '.tmp/SHIP-001', run);
  mkdirSync(directory, { recursive: true });
  const config = path.join(directory, 'ship-wrangler.jsonc');

  // `triggers` is the one field removed: every other field is the preview
  // stack's own, byte for byte, so the ship Worker really carries preview's
  // D1, R2, Vectorize, AI and vars.
  const { triggers: _crons, ...bindings } = preview;
  // `migrations_dir` is relative to the config that declares it, and this
  // config is written into `.tmp`, so it is restated as the package's own
  // directory. Nothing here applies a migration; the promotion gate's
  // `check:deploy-migrations` reads the package config and the same remote D1.
  const d1Databases = (
    bindings.d1_databases as readonly Record<string, unknown>[] | undefined
  )?.map((database) => ({ ...database, migrations_dir: path.join(PACKAGE_DIR, 'migrations') }));
  const generated = {
    name,
    main: path.resolve(PACKAGE_DIR, real.main ?? 'src/index.ts'),
    compatibility_date: real.compatibility_date,
    account_id: real.account_id,
    // Every field of this block is the preview stack's own, `preview_urls`
    // included: the gate can only judge a candidate if an upload prints a
    // Version Preview URL, so the real setting is the one under test here and a
    // config that lost it turns the primitives case red.
    env: {
      [PREVIEW_ENV]: { ...bindings, name, d1_databases: d1Databases },
    },
  };
  writeFileSync(config, `${JSON.stringify(generated, null, 2)}\n`, 'utf8');

  /**
   * Deletes the Worker, revokes the client and removes the generated config.
   *
   * Idempotent, and defined before the first thing it has to undo: a boot that
   * fails halfway (an unexpected deploy output, a refused client) leaves a
   * Worker on the account, and a case that never returned a stack could never
   * clean it up.
   */
  const teardown = (): void => {
    ask(WRANGLER_BIN, ['delete', '--name', name, '--force'], { timeoutMs: TEARDOWN_TIMEOUT_MS });
    ask(HOLO_BIN, ['clients', 'revoke', clientName, '--env', PREVIEW_ENV], {
      cwd: REPO_ROOT,
      timeoutMs: TEARDOWN_TIMEOUT_MS,
    });
    rmSync(directory, { recursive: true, force: true });
  };

  try {
    // A Worker that was created a moment ago can answer `10007 This Worker does
    // not exist` to the call that follows its own script upload: the account has
    // the script but not yet the Worker. That is the same real deploy finishing,
    // not a different one, so it is retried three times and nothing else is.
    //
    // The same deploy also lags at the edge: `/subdomain` can answer `10013`
    // while the workers.dev route is being enabled, and `deployments status`
    // knows the version while the edge still answers its own 404 `error 1042`
    // for the hostname. Both are the same "not there yet" and are folded into the
    // same retry — a case must never start by reading Cloudflare's error page
    // instead of the door.
    //
    // The rollback target is read only after the address answers, from a fresh
    // `deployments status`: a retry deploys a second time, so an id read around
    // an earlier deploy can name a version a later one superseded, and the case
    // would then fail its own bookkeeping instead of what the gate did.
    let serving: VersionShare[] | null = null;
    let previous: string | null = null;
    let detail = '';
    for (let attempt = 0; attempt < 3 && previous === null; attempt += 1) {
      if (attempt > 0) await sleep(3_000);
      const deployed = ask(WRANGLER_BIN, ['deploy', '--env', PREVIEW_ENV, '--config', config]);
      detail = both(deployed);
      if (deployed.status === 0) {
        const status = ask(WRANGLER_BIN, [
          'deployments',
          'status',
          '--name',
          name,
          '--config',
          config,
          '--json',
        ]);
        if (status.status === 0) {
          try {
            serving = parseShares(
              JSON.parse(status.stdout) as {
                versions?: readonly { version_id?: string; percentage?: number }[];
              }
            );
          } catch {
            detail = `${detail}${status.stdout}`;
          }
        } else {
          detail = `${detail}${both(status)}`;
        }
      }
      if (serving === null) {
        // Only a name the edge does not know yet is retried; a build failure, a
        // refused auth or a genuine API error stops the loop with its own output.
        if (!nameNotReadyYet(detail)) break;
        continue;
      }
      // The deployment list knows the version; the edge may not know the name.
      const wait = await waitUntilRoutable(workerDoorUrl(name));
      if (!wait.routable) {
        serving = null;
        detail = `${detail}\n${name} never answered on its own workers.dev address: routable after ${wait.line}`;
        continue;
      }
      // Routable, so the deployment is settled: this is the one read the case's
      // rollback target comes from, never the older one above.
      previous = settledSoleServing(name, config);
    }
    if (previous === null) {
      throw new Error(
        `wrangler deploy --env ${PREVIEW_ENV} --name ${name} never produced a settled deployment:\n${detail}`
      );
    }

    const issued = ask(
      HOLO_BIN,
      ['clients', 'issue', clientName, '--scopes', 'archive:read', '--env', PREVIEW_ENV],
      {
        cwd: REPO_ROOT,
        timeoutMs: CLI_TIMEOUT_MS,
      }
    );
    expect(
      issued.status,
      `holo clients issue ${clientName} --scopes archive:read --env ${PREVIEW_ENV} exited ${issued.status}: ${withoutSecret(both(issued), '')}`
    ).toBe(0);
    const secrets = issued.stdout
      .split('\n')
      .filter((line) => line.startsWith('secret: holo_'))
      .map((line) => line.slice('secret: '.length).trim());
    expect(
      secrets,
      `holo clients issue printed ${secrets.length} secret line(s), expected exactly one`
    ).toHaveLength(1);
    const secret = secrets[0] as string;

    return {
      name,
      clientName,
      secret,
      config,
      previous: previous as string,
      teardown,
    };
  } catch (error) {
    teardown();
    throw error;
  }
}

/** The `https://<name>.<subdomain>.workers.dev/mcp` address of the ship Worker. */
function workerDoorUrl(name: string): string {
  const preview = readWranglerConfig().env?.[PREVIEW_ENV];
  const doorUrl = preview?.vars?.DOOR_URL;
  expect(
    doorUrl,
    `${WRANGLER_CONFIG} env.${PREVIEW_ENV}.vars.DOOR_URL is the door address`
  ).toBeDefined();
  const url = new URL(doorUrl as string);
  // Wrangler inherits neither vars nor routes into an environment, so the
  // preview door's host is the only statement of this account's workers.dev
  // subdomain in the tree. Swapping the first label keeps it a stated fact
  // rather than a second literal.
  url.hostname = `${name}.${url.hostname.split('.').slice(1).join('.')}`;
  url.pathname = '/mcp';
  return url.toString();
}

interface PromotionRun {
  /** Everything the script has written so far, stdout and stderr interleaved. */
  readonly output: () => string;
  /** Resolves once `text` appears in the output, rejects if the script exits first. */
  readonly waitFor: (text: string, timeoutMs: number) => Promise<void>;
  /** The exit code and streams, once the script is over. */
  readonly done: Promise<RunResult>;
}

/**
 * Starts the real promotion command and lets the case watch its stdout.
 *
 * A regression case must revoke the check's client BETWEEN two traffic steps,
 * which is only observable if the script's own lines are read as they are
 * written — so this spawns the real Node process with piped stdio instead of
 * collecting the result after the fact.
 */
function startPromotion(
  args: readonly string[],
  extraEnv: Record<string, string> = {}
): PromotionRun {
  const child: ChildProcess = spawn(process.execPath, [PROMOTE_SCRIPT, ...args], {
    cwd: PACKAGE_DIR,
    env: {
      ...process.env,
      CI: '1',
      WRANGLER_SEND_METRICS: 'false',
      ...extraEnv,
    },
  });

  let collected = '';
  const waiters: { text: string; resolve: () => void; reject: (error: Error) => void }[] = [];
  const settle = (): void => {
    for (const waiter of waiters.splice(0)) {
      if (collected.includes(waiter.text)) {
        waiter.resolve();
      } else {
        waiter.reject(
          new Error(
            `the promotion exited without ever printing ${JSON.stringify(waiter.text)}:\n${collected}`
          )
        );
      }
    }
  };

  child.stdout?.on('data', (chunk: Buffer) => {
    collected += chunk.toString();
    for (const waiter of [...waiters]) {
      if (collected.includes(waiter.text)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve();
      }
    }
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    collected += chunk.toString();
  });

  const done = new Promise<RunResult>((resolve) => {
    child.on('close', (code) => {
      settle();
      resolve({ status: code ?? -1, stdout: collected, stderr: '' });
    });
  });

  return {
    output: () => collected,
    waitFor: (text: string, timeoutMs: number) =>
      new Promise<void>((resolve, reject) => {
        if (collected.includes(text)) {
          resolve();
          return;
        }
        const timer = setTimeout(() => {
          reject(
            new Error(
              `timed out after ${timeoutMs} ms waiting for ${JSON.stringify(text)}:\n${collected}`
            )
          );
        }, timeoutMs);
        waiters.push({
          text,
          resolve: () => {
            clearTimeout(timer);
            resolve();
          },
          reject: (error: Error) => {
            clearTimeout(timer);
            reject(error);
          },
        });
      }),
    done,
  };
}

/** Connects the official MCP client to `url` over Streamable HTTP with `key`. */
async function connect(url: string, key: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(
    new URL(url),
    key === '' ? {} : { requestInit: { headers: { authorization: `Bearer ${key}` } } }
  );
  const client = new Client({ name: 'ship-001-promotion-gate', version: '0.0.0' });
  await client.connect(transport);
  return client;
}

/** The tool names one real `tools/list` answers, sorted so two listings compare as sets. */
async function toolNames(url: string, key: string): Promise<string[]> {
  const client = await connect(url, key);
  try {
    const listed = await client.listTools();
    return listed.tools.map((tool) => tool.name).sort();
  } finally {
    await client.close();
  }
}

/**
 * One observation, written straight to the process's stdout so it lands in the
 * run's log.
 *
 * Not `console.log`: Vitest intercepts the console and prints a passing test's
 * output only under a verbose reporter, so a green run's log would carry no
 * observation at all. `process.stdout.write` is not intercepted, which is what
 * makes the green log hold what the case saw.
 */
function observe(label: string, value: unknown): void {
  process.stdout.write(
    `[ship-001] ${label}: ${typeof value === 'string' ? value : JSON.stringify(value)}\n`
  );
}

/**
 * The first line of a run's output that carries `needle`, trimmed.
 *
 * The green log quotes the gate's own words instead of restating them, so a
 * reader compares the passing line with the one the contract names.
 */
function lineContaining(output: string, needle: string): string {
  const line = output
    .split('\n')
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.includes(needle));
  return line ?? `<no line containing ${needle}>`;
}

/** An ISO timestamp, or `never` when there is no time to state. */
function iso(ms: number): string {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : 'never';
}

/**
 * Writes a locked flow's DECLARED artifact: `.tmp/<sprint-id>/e2e-evidence/
 * <flow-id>.json`, the exact path `human-flows.json` names for that flow, resolved
 * against this checkout's root.
 *
 * The file is created by the flow's own playback, from the observations that
 * playback just made, and it is written BEFORE those observations are asserted —
 * so the artifact is a record of what happened, never a fixture that makes the
 * assertions true. It carries ids, counts and statuses only: no key, no address
 * and no message body (AGENTS.md, §Secrets).
 */
function writeFlowArtifact(flowId: string, observations: Record<string, unknown>): string {
  mkdirSync(FLOW_EVIDENCE_DIR, { recursive: true });
  const artifact = path.join(FLOW_EVIDENCE_DIR, `${flowId}.json`);
  writeFileSync(
    artifact,
    `${JSON.stringify(
      {
        flow: flowId,
        sprint: SPRINT_ID,
        recorded_at: iso(Date.now()),
        ...observations,
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  return artifact;
}

/**
 * One keyless JSON-RPC POST on its own connection, so a refused or exploded door
 * is read as its HTTP answer.
 *
 * `fetch` pools sockets, so ten answers from one pooled connection say nothing
 * about the edge the door loop will reach a second later. Each probe therefore
 * opens its own connection and asks the server to close it (`connection: close`),
 * which is what makes a routability streak count distinct connections.
 */
async function keylessPost(url: string): Promise<{ status: number; body: string }> {
  const target = new URL(url);
  const payload = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'ship-001', version: '0.0.0' },
    },
  });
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
    timeout: ROUTING_PROBE_TIMEOUT_MS,
  };

  return new Promise((resolve, reject) => {
    const onResponse = (response: IncomingMessage): void => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => {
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
      request.destroy(new Error(`no answer within ${ROUTING_PROBE_TIMEOUT_MS} ms`));
    });
    request.on('error', reject);
    request.end(payload);
  });
}

/**
 * Cloudflare's own error page in a body, when that body is the edge's page rather
 * than the door's answer.
 *
 * 1042 is `workers_dev_script_not_found` — "no Workers script was found for this
 * host" — and 1104 is the same "no such Worker" refusal on a route. Both mean the
 * name was published a moment ago and the edge does not know it yet. The codes
 * are not the test: a name this run just created can answer a page with a code
 * nobody listed, so the markers Cloudflare puts on its own page
 * (`error_code`, `error_name`, `Error 1xxx: Cloudflare Error`,
 * `cloudflare_error`) are what identify it. A door never answers one.
 *
 * 1019 `compute_error`, 1101 `worker_exception` and 1102
 * `resource_limit_exceeded` are the Worker itself running and failing: that is
 * the ship Worker's own answer, so it ends the wait.
 */
const WORKER_RAN_AND_FAILED = new Set(['1019', '1101', '1102']);

function routeErrorCode(body: string): string | undefined {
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
 * Waits until `doorUrl` answers something that is not Cloudflare's own error page,
 * and keeps answering it.
 *
 * A Worker that `wrangler deploy` has just created is not routable on
 * workers.dev for the first seconds: the edge answers its own 404 error page,
 * not the door, so a `tools/list` that follows the deploy reads `HTTP 404 error
 * 1042` and the case dies before its first assertion. That is the same deploy
 * still landing, not a different one, so it is waited for — bounded and logged.
 *
 * One good answer is not enough: the route lands per edge, so a name answers the
 * door from one edge while another still says 1042 for several seconds. The wait
 * therefore requires `ROUTING_STABLE_POLLS` answers in a row, each on its own
 * connection, which is what makes the name settled before a twenty-second door
 * loop starts reading it.
 *
 * Only Cloudflare's own error page is waited for. Anything else — a 401, a 500,
 * a tool list — is a routable answer and is used exactly as before, so the wait
 * can never turn a real failure into a pass.
 *
 * The `routable after` line is returned as well as printed, so a case whose name
 * never becomes routable fails with that line in its message instead of a bare
 * timeout.
 */
interface RoutabilityWait {
  readonly routable: boolean;
  /** The `routable after` line, printed and returned. */
  readonly line: string;
}

async function waitUntilRoutable(doorUrl: string): Promise<RoutabilityWait> {
  const started = Date.now();
  let attempts = 0;
  let streak = 0;
  let last = 'no answer';

  while (Date.now() - started < ROUTING_BUDGET_MS) {
    attempts += 1;
    try {
      const answer = await keylessPost(doorUrl);
      const code = routeErrorCode(answer.body);
      last = code === undefined ? `HTTP ${answer.status}` : `HTTP ${answer.status} error ${code}`;
      streak = code === undefined ? streak + 1 : 0;
      if (streak >= ROUTING_STABLE_POLLS) {
        const line = `${Date.now() - started} ms, ${attempts} poll(s), ${streak} answer(s) in a row on distinct connections, last ${last}`;
        observe('routable after', line);
        return { routable: true, line };
      }
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      streak = 0;
    }
    await sleep(ROUTING_POLL_MS);
  }

  const line = `gave up after ${ROUTING_BUDGET_MS} ms, ${attempts} poll(s), longest streak ${streak}, last ${last}`;
  observe('routable after', line);
  return { routable: false, line };
}

interface DoorLoop {
  /** One entry per completed `tools/list`, each the sorted tool-name set. */
  readonly answers: string[][];
  /** One entry per failed session; the whole point is that this stays empty. */
  readonly failures: string[];
  /**
   * One entry per session that failed on Cloudflare's own not-yet-routed page
   * inside the settling window. Retried, never counted as a failed answer.
   */
  readonly edgeRetries: string[];
  /** The HTTP status of every share-page sample. */
  readonly shareStatuses: number[];
  stop(): Promise<void>;
}

/**
 * True when a failed session's message carries Cloudflare's own error page.
 *
 * The MCP client's `StreamableHTTPError` message is
 * `Error POSTing to endpoint: <body>`, so the body is what is classified — the
 * same `routeErrorCode` the routability wait uses. A door's own failure (a 5xx
 * body, a `KEY_REVOKED` refusal, a wrong tool list) carries none of those
 * markers and is a real failed answer.
 */
function isEdgePageFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return routeErrorCode(message) !== undefined;
}

/**
 * Opens a real MCP session on the ship Worker every second and reads the
 * circulating share page every ten seconds, until it is stopped.
 *
 * Every iteration builds its own transport and its own client: the door is
 * stateless, and a loop that reused one connection would report the first
 * answer twenty times instead of twenty answers.
 *
 * A session that fails on Cloudflare's own not-yet-routed page is retried, not
 * recorded: the name was created seconds ago and an edge that has not learned it
 * answers `error 1042` instead of the door. That is the edge not routing the
 * name, not the door failing, so it is tolerated for `DOOR_SETTLING_MS` measured
 * from the loop's start. A real door failure — a 5xx, a refused key, a wrong tool
 * list — is recorded at once, and after the window a 1042 is recorded too.
 */
function startDoorLoop(doorUrl: string, key: string): DoorLoop {
  const answers: string[][] = [];
  const failures: string[] = [];
  const edgeRetries: string[] = [];
  const shareStatuses: number[] = [];
  let running = true;
  // Fixed, and measured from the loop's start rather than from each failure: a
  // name that never becomes routable must still fail the case.
  const settledBy = Date.now() + DOOR_SETTLING_MS;

  const door = (async () => {
    while (running) {
      try {
        answers.push(await toolNames(doorUrl, key));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (isEdgePageFailure(error) && Date.now() < settledBy) {
          edgeRetries.push(message);
        } else {
          failures.push(message);
        }
      }
      await sleep(1_000);
    }
  })();

  const share = (async () => {
    while (running) {
      try {
        shareStatuses.push((await fetch(SHARE_PAGE, { redirect: 'follow' })).status);
      } catch {
        shareStatuses.push(0);
      }
      await sleep(10_000);
    }
  })();

  return {
    answers,
    failures,
    edgeRetries,
    shareStatuses,
    async stop(): Promise<void> {
      running = false;
      await Promise.all([door, share]);
    },
  };
}

/** The version id a refusal names, read from the one line the gate prints for it. */
function refusedVersionId(output: string): string | null {
  const line = output
    .split('\n')
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.startsWith('PROMOTION REFUSED:'));
  if (line === undefined) return null;
  return UUID_IN_LINE.exec(line)?.[0] ?? null;
}

/** The version id a successful promotion names, read from its `PROMOTED` line. */
function promotedVersionId(output: string): string | null {
  const line = output
    .split('\n')
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.startsWith('PROMOTED '));
  if (line === undefined) return null;
  return UUID_IN_LINE.exec(line)?.[0] ?? null;
}

/** The version id a rollback names, read from its `ROLLED BACK to` line. */
function rolledBackVersionId(output: string): string | null {
  const line = output
    .split('\n')
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.includes('ROLLED BACK to'));
  if (line === undefined) return null;
  return UUID_IN_LINE.exec(line)?.[0] ?? null;
}

/**
 * The deployment list as it read while the gate was running.
 *
 * `wrangler deployments list` keeps one row per deployment, so the 10 % and
 * 50 % splits are still there after the run and can be read back instead of
 * raced for.
 */
interface DeploymentRow {
  readonly id?: string;
  readonly versions?: readonly VersionShare[];
}

function deploymentHistory(name: string, config: string): DeploymentRow[] {
  const listed = ask(WRANGLER_BIN, [
    'deployments',
    'list',
    '--name',
    name,
    '--config',
    config,
    '--json',
  ]);
  expect(
    listed.status,
    `wrangler deployments list --name ${name} exited ${listed.status}: ${both(listed)}`
  ).toBe(0);
  // Wrangler prints a flat array of `{ id, strategy, versions: [...] }`, newest
  // first; every deployment keeps its own split, which is where the 10 % and
  // 50 % hops are still readable after the run.
  const rows = JSON.parse(listed.stdout) as readonly {
    id?: string;
    versions?: readonly { version_id?: string; percentage?: number }[];
  }[];
  return rows.map((row) => ({
    id: row.id,
    versions: (row.versions ?? []).map((entry) => ({
      versionId: entry.version_id ?? '',
      percentage: entry.percentage ?? 0,
    })),
  }));
}

/** Whether one deployment row carries `versionId` at exactly `percentage`. */
function rowHas(row: DeploymentRow, versionId: string, percentage: number): boolean {
  return (row.versions ?? []).some(
    (entry) => entry.versionId === versionId && entry.percentage === percentage
  );
}

describe('SHIP-001 — an archive version is judged on its own address before it takes traffic', () => {
  it(
    'FLOW-ARCH05-broken-deploy-previous-serves',
    async () => {
      const run = runMarker();
      const stack = await openShipStack(run);
      try {
        const doorUrl = workerDoorUrl(stack.name);
        const baseline = await toolNames(doorUrl, stack.secret);
        expect(baseline.length, 'the ship Worker serves at least one tool').toBeGreaterThan(0);

        const before = deployedVersions(stack.name, stack.config);
        const beforeIds = versionIds(stack.name, stack.config);

        const loop = startDoorLoop(doorUrl, stack.secret);
        let promotion: RunResult;
        try {
          // The candidate carries a blank public address, so its door throws
          // before the key check and answers HTTP 500 on its own address. It
          // boots: this is a refusal at the gate, not a build failure.
          promotion = await startPromotion(
            [
              '--name',
              stack.name,
              '--env',
              PREVIEW_ENV,
              '--config',
              stack.config,
              '--var',
              'PUBLIC_DOCS_ORIGIN: ',
            ],
            { PROMOTE_KEY: stack.secret }
          ).done;
          // Twenty answers is the floor the flow names; a fast refusal finishes
          // long before it, so the loop is allowed to reach it.
          const deadline = Date.now() + 40_000;
          while (loop.answers.length < 20 && Date.now() < deadline) await sleep(1_000);
        } finally {
          await loop.stop();
        }

        // TC-1 — the gate refused, and it named the version it did not deploy.
        expect(
          promotion.status,
          `a candidate whose door answers 500 must exit 1, got ${promotion.status}:\n${promotion.stdout}`
        ).toBe(1);
        const candidate = refusedVersionId(promotion.stdout);
        expect(
          candidate,
          `the refusal must print "PROMOTION REFUSED: <candidate id> was not deployed":\n${promotion.stdout}`
        ).not.toBeNull();
        expect(promotion.stdout, 'the refusal names the candidate it did not deploy').toContain(
          `PROMOTION REFUSED: ${candidate as string} was not deployed`
        );

        // TC-2 — the two lines the check printed are the reason.
        expect(
          promotion.stdout,
          `the check's handshake line is what refused this candidate:\n${promotion.stdout}`
        ).toContain('handshake: FAIL DOOR_HTTP HTTP 500');
        expect(
          promotion.stdout,
          `the check's verdict line is what refused this candidate:\n${promotion.stdout}`
        ).toContain('candidate door: FAIL');

        // TC-3 — the deployment list is exactly what it was.
        const after = deployedVersions(stack.name, stack.config);
        expect(
          after,
          `a refusal must leave the deployment list unchanged: before ${JSON.stringify(before)} after ${JSON.stringify(after)}`
        ).toEqual(before);
        expect(soleServing(after), 'the previous version is still the only one at 100%').toBe(
          stack.previous
        );

        // TC-4 — the candidate exists as a version and holds no traffic.
        const afterIds = versionIds(stack.name, stack.config);
        expect(
          afterIds,
          `the refused candidate must exist as an uploaded version: ${JSON.stringify(afterIds)}`
        ).toContain(candidate as string);
        expect(
          afterIds,
          'the refusal must not have added any version beyond the candidate'
        ).toEqual(expect.arrayContaining(beforeIds));
        expect(
          after.filter((entry) => entry.versionId === candidate).length,
          'no deployment holds the refused candidate'
        ).toBe(0);

        observe('ship worker', stack.name);
        observe('previous (100%)', stack.previous);
        observe('promotion exit', promotion.status);
        observe('refusal', lineContaining(promotion.stdout, 'PROMOTION REFUSED:'));
        observe('candidate address wait', lineContaining(promotion.stdout, 'routable after'));
        observe('check handshake', lineContaining(promotion.stdout, 'handshake:'));
        observe('check verdict', lineContaining(promotion.stdout, 'candidate door:'));
        observe('deployments status after refusal', after);
        observe(
          'candidate holds a deployment',
          after.some((entry) => entry.versionId === candidate) ? 'yes' : 'no'
        );

        // The flow declares `.tmp/<sprint-id>/e2e-evidence/FLOW-ARCH05-broken-
        // deploy-previous-serves.json` as the artifact of exactly this playback,
        // so this case writes that file itself — from the observations above,
        // BEFORE asserting them. The file is this run's own record; it sits
        // beside the assertions below and never stands in for one.
        const artifact = writeFlowArtifact(FLOW_ID, {
          ship_worker: stack.name,
          previous_version: stack.previous,
          candidate_version: candidate,
          promotion_exit: promotion.status,
          refusal_line: lineContaining(promotion.stdout, 'PROMOTION REFUSED:'),
          check_handshake: lineContaining(promotion.stdout, 'handshake:'),
          check_verdict: lineContaining(promotion.stdout, 'candidate door:'),
          deployments_status: after,
          candidate_holds_a_deployment: after.some((entry) => entry.versionId === candidate),
          door_answers: loop.answers.length,
          door_failures: loop.failures.length,
          door_edge_retries: loop.edgeRetries.length,
          share_statuses: loop.shareStatuses,
        });
        observe('flow artifact', artifact);

        // The context observations: the door kept answering while the gate ran.
        expect(
          loop.failures,
          `every MCP session on the ship Worker must answer while the gate runs: ${JSON.stringify(loop.failures)}`
        ).toEqual([]);
        expect(
          loop.answers.length,
          `the loop recorded ${loop.answers.length} answer(s), expected at least 20`
        ).toBeGreaterThanOrEqual(20);
        for (const names of loop.answers) {
          expect(names, 'every answer lists the same tools as before the promotion').toEqual(
            baseline
          );
        }
        observe(
          'door answers during the gate',
          `${loop.answers.length} answer(s), ${loop.failures.length} failure(s), ${loop.edgeRetries.length} edge page(s) retried`
        );
        observe('share page samples', loop.shareStatuses);
        expect(
          loop.shareStatuses.length,
          'the share page was sampled at least once'
        ).toBeGreaterThan(0);
        for (const status of loop.shareStatuses) {
          expect(status, `the circulating share page answered ${status}, expected 200`).toBe(200);
        }
      } finally {
        stack.teardown();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'SHIP-GOOD-PROMOTES-GRADUALLY',
    async () => {
      const run = runMarker();
      const stack = await openShipStack(run);
      try {
        const promotion = await startPromotion(
          ['--name', stack.name, '--env', PREVIEW_ENV, '--config', stack.config],
          { PROMOTE_KEY: stack.secret }
        ).done;

        expect(
          promotion.status,
          `a healthy candidate must exit 0, got ${promotion.status}:\n${promotion.stdout}`
        ).toBe(0);

        // TC-5 — 10 %, 50 %, 100 % in order, each followed by its own PASS, then
        // the PROMOTED line naming the candidate.
        const steps = ['10%', '50%', '100%'].map((percentage) => ({
          percentage,
          at: promotion.stdout.indexOf(`${percentage}: candidate door: PASS`),
        }));
        for (const step of steps) {
          expect(
            step.at,
            `the gate must print "${step.percentage}: candidate door: PASS":\n${promotion.stdout}`
          ).toBeGreaterThanOrEqual(0);
        }
        const [ten, fifty, hundred] = steps;
        expect(
          (ten as { at: number }).at < (fifty as { at: number }).at &&
            (fifty as { at: number }).at < (hundred as { at: number }).at,
          `the steps must appear in the order 10%, 50%, 100%:\n${promotion.stdout}`
        ).toBe(true);
        const promoted = promotedVersionId(promotion.stdout);
        expect(
          promoted,
          `the gate must print "PROMOTED <version id>":\n${promotion.stdout}`
        ).not.toBeNull();
        expect(
          promotion.stdout.indexOf('PROMOTED '),
          'the PROMOTED line comes after the last step'
        ).toBeGreaterThan((hundred as { at: number }).at);

        // The own address is judged at 100 %, after the edge has settled: a
        // regression that skipped it would leave a promoted version unverified
        // on the address callers really reach.
        expect(
          promotion.stdout,
          `the gate must judge the Worker's own address at 100%:\n${promotion.stdout}`
        ).toContain('100%: worker door: PASS');

        // The deployment history the run left behind holds every split, so the
        // steps are observed in the deployment list, not only in the output.
        const history = deploymentHistory(stack.name, stack.config);
        expect(
          history.some((row) => rowHas(row, promoted as string, 10)),
          `no deployment carried the candidate at 10%: ${JSON.stringify(history)}`
        ).toBe(true);
        expect(
          history.some((row) => rowHas(row, promoted as string, 50)),
          `no deployment carried the candidate at 50%: ${JSON.stringify(history)}`
        ).toBe(true);

        // TC-6 — the candidate holds all the traffic.
        expect(
          soleServing(deployedVersions(stack.name, stack.config)),
          'after a successful promotion the candidate is the only version at 100%'
        ).toBe(promoted);

        observe('ship worker', stack.name);
        observe('previous (100%)', stack.previous);
        observe(
          'gate on the candidate address',
          lineContaining(promotion.stdout, 'candidate door:')
        );
        observe('candidate address wait', lineContaining(promotion.stdout, 'routable after'));
        observe('step 10%', lineContaining(promotion.stdout, '10%: candidate door: PASS'));
        observe('step 50%', lineContaining(promotion.stdout, '50%: candidate door: PASS'));
        observe('step 100%', lineContaining(promotion.stdout, '100%: candidate door: PASS'));
        observe(
          'step 100% worker address',
          lineContaining(promotion.stdout, '100%: worker door: PASS')
        );
        observe('promoted', lineContaining(promotion.stdout, 'PROMOTED '));
        observe('promotion exit', promotion.status);
        observe('deployments status after promotion', deployedVersions(stack.name, stack.config));
        observe(
          'recorded splits carrying the candidate',
          history
            .filter(
              (row) => rowHas(row, promoted as string, 10) || rowHas(row, promoted as string, 50)
            )
            .map((row) => row.versions ?? [])
        );

        // TC-7 — one command reverses it, and it really reverses it.
        const rollback = ask(WRANGLER_BIN, [
          'rollback',
          stack.previous,
          '--name',
          stack.name,
          '--config',
          stack.config,
          '-y',
        ]);
        expect(
          rollback.status,
          `wrangler rollback ${stack.previous} exited ${rollback.status}: ${both(rollback)}`
        ).toBe(0);
        expect(
          soleServing(deployedVersions(stack.name, stack.config)),
          'after the rollback the previous version is the only one at 100%'
        ).toBe(stack.previous);
        observe('rollback exit', rollback.status);
        observe('deployments status after rollback', deployedVersions(stack.name, stack.config));
      } finally {
        stack.teardown();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'SHIP-REGRESSION-ROLLS-BACK',
    async () => {
      const run = runMarker();
      const stack = await openShipStack(run);
      try {
        const promotion = startPromotion(
          ['--name', stack.name, '--env', PREVIEW_ENV, '--config', stack.config],
          { PROMOTE_KEY: stack.secret }
        );

        // The regression: the check's key dies the moment the first traffic
        // step is printed, so the NEXT check sees a revoked client. That is a
        // real failure of the candidate's contract, and the gate must act.
        await promotion.waitFor('10%', 600_000);
        const revoked = ask(
          HOLO_BIN,
          ['clients', 'revoke', stack.clientName, '--env', PREVIEW_ENV],
          {
            cwd: REPO_ROOT,
            timeoutMs: TEARDOWN_TIMEOUT_MS,
          }
        );
        expect(
          revoked.status,
          `holo clients revoke ${stack.clientName} --env ${PREVIEW_ENV} exited ${revoked.status}: ${withoutSecret(both(revoked), stack.secret)}`
        ).toBe(0);
        // The CLI's own line is what proves the client is gone — `revoked
        // <name> <YYYY-MM-DD> UTC`, printed from the date D1 stored. Without
        // this the case could pass on a transient failure with the key still
        // live, so it is asserted here rather than assumed.
        expect(
          both(revoked),
          `holo clients revoke must confirm the client it revoked: ${withoutSecret(both(revoked), stack.secret)}`
        ).toMatch(new RegExp(`revoked\\s+${stack.clientName}\\s+\\d{4}-\\d{2}-\\d{2} UTC`, 'u'));

        const finished = await promotion.done;

        // TC-8 — the failed step is named, and the rollback names its target.
        expect(
          finished.stdout,
          `the failed step must print "10%: candidate door: FAIL":\n${finished.stdout}`
        ).toContain('10%: candidate door: FAIL');
        // …and the check's own reason for that failure is the revoked key, on the
        // authenticated handshake probe. Without this a transient edge error
        // would satisfy the case without the client ever being revoked.
        expect(
          finished.stdout,
          `the 10% failure must be the revoked key, not a transient error:\n${finished.stdout}`
        ).toContain('handshake: FAIL DOOR_KEY_REFUSED KEY_REVOKED');
        // The failure is the 10% step, so the key — not a later flap — is what
        // the rollback answers, and the gate stopped before it took 50%.
        expect(
          finished.stdout,
          `the gate must stop at the 10% step and never take the next one:\n${finished.stdout}`
        ).not.toContain('50%: moving traffic');
        expect(
          finished.stdout,
          `the gate must print "ROLLED BACK to ${stack.previous}":\n${finished.stdout}`
        ).toContain(`ROLLED BACK to ${stack.previous}`);
        expect(rolledBackVersionId(finished.stdout), 'the rollback line names a version id').toBe(
          stack.previous
        );

        // TC-9 — a real failure is a non-zero exit.
        expect(finished.status, `a failed step must exit 1, got ${finished.status}`).toBe(1);

        // TC-10 — the split is gone: the previous version is alone at 100 %.
        const after = deployedVersions(stack.name, stack.config);
        expect(
          after,
          `after the rollback the deployment list holds exactly the previous version at 100%: ${JSON.stringify(after)}`
        ).toEqual([{ versionId: stack.previous, percentage: 100 }]);
        expect(soleServing(after), 'no split survives the rollback').toBe(stack.previous);

        observe('ship worker', stack.name);
        observe('previous (100%)', stack.previous);
        observe('revoke', lineContaining(both(revoked), 'revoked '));
        observe('failed step', lineContaining(finished.stdout, '10%: candidate door: FAIL'));
        observe('check reason', lineContaining(finished.stdout, 'handshake: FAIL'));
        observe('step wait', lineContaining(finished.stdout, 'routable after'));
        observe('rollback', lineContaining(finished.stdout, 'ROLLED BACK to'));
        observe('promotion exit', finished.status);
        observe('deployments status after rollback', after);
      } finally {
        stack.teardown();
      }
    },
    CASE_TIMEOUT_MS
  );

  it(
    'PROMOTION-PRIMITIVES-REAL',
    async () => {
      const run = runMarker();
      const stack = await openShipStack(run);
      try {
        observe('ship worker', stack.name);
        observe('previous (100%)', stack.previous);

        // The two uploads the gate performs, run here as the bare wrangler
        // commands they are: the good candidate and the deliberately broken one.
        const goodUpload = ask(WRANGLER_BIN, [
          'versions',
          'upload',
          '--env',
          PREVIEW_ENV,
          '--name',
          stack.name,
          '--config',
          stack.config,
          '--tag',
          `ship-good-${run}`,
          '--message',
          'SHIP-001 candidate; the promotion gate deploys only on a green check',
        ]);
        expect(
          goodUpload.status,
          `wrangler versions upload exited ${goodUpload.status}: ${both(goodUpload)}`
        ).toBe(0);
        const good = uploadedVersionId(both(goodUpload));
        const goodPreview = uploadedPreviewUrl(both(goodUpload));
        expect(
          good,
          `the upload must print "Worker Version ID:": ${both(goodUpload)}`
        ).not.toBeNull();
        expect(
          goodPreview,
          `preview_urls must make the upload print "Version Preview URL:": ${both(goodUpload)}`
        ).not.toBeNull();
        observe('good candidate', `${good as string} at ${goodPreview as string}`);

        const brokenUpload = ask(WRANGLER_BIN, [
          'versions',
          'upload',
          '--env',
          PREVIEW_ENV,
          '--name',
          stack.name,
          '--config',
          stack.config,
          '--var',
          'PUBLIC_DOCS_ORIGIN: ',
          '--tag',
          `ship-broken-${run}`,
          '--message',
          'SHIP-001 deliberately broken candidate; never deployed',
        ]);
        expect(
          brokenUpload.status,
          `the broken upload itself must succeed, it is the door that is broken: ${both(brokenUpload)}`
        ).toBe(0);
        const brokenPreview = uploadedPreviewUrl(both(brokenUpload));
        expect(
          brokenPreview,
          'the broken candidate also gets its own Version Preview URL'
        ).not.toBeNull();
        observe('broken candidate', brokenPreview as string);

        // An upload takes no traffic: the ship Worker still serves the previous
        // version, which is what makes a refusal free.
        expect(
          deployedVersions(stack.name, stack.config),
          'an upload must never change the deployment'
        ).toEqual([{ versionId: stack.previous, percentage: 100 }]);

        // The broken candidate's own address answers 500 — that is the fact the
        // check refuses, and it is observable without the check.
        // A Version Preview hostname is not routed the instant the upload
        // returns, so the same bounded wait the fixture uses runs first: a
        // not-yet-routed page is a wait here too, never the candidate's answer.
        await waitUntilRoutable(`${brokenPreview as string}/mcp`);
        const brokenAnswer = await keylessPost(`${brokenPreview as string}/mcp`);
        expect(
          brokenAnswer.status,
          `the broken candidate must answer HTTP 500 on its own address, got ${brokenAnswer.status}: ${brokenAnswer.body.slice(0, 200)}`
        ).toBe(500);
        observe('broken candidate POST /mcp', `HTTP ${brokenAnswer.status}`);

        // A good candidate is judgeable on its own address: keyless it refuses
        // the key and with the key it lists tools, which is what the check reads.
        // Same wait for the good candidate's own address, so its 401 is the
        // door's default deny and not Cloudflare's not-yet-routed page.
        await waitUntilRoutable(`${goodPreview as string}/mcp`);
        const goodKeyless = await keylessPost(`${goodPreview as string}/mcp`);
        expect(
          goodKeyless.status,
          `a good candidate must answer the default-deny check with 401, got ${goodKeyless.status}: ${goodKeyless.body.slice(0, 200)}`
        ).toBe(401);
        expect(goodKeyless.body, 'the refusal names the key it never saw').toContain('KEY_UNKNOWN');
        observe('good candidate keyless POST /mcp', `HTTP ${goodKeyless.status} KEY_UNKNOWN`);
        const goodTools = await toolNames(`${goodPreview as string}/mcp`, stack.secret);
        expect(goodTools.length, 'the good candidate serves a tool list').toBeGreaterThan(0);
        observe('good candidate tools/list', `${goodTools.length} tools`);

        // The staged traffic the gate performs: 10, then 50, then 100.
        const step = (spec: readonly string[]): RunResult =>
          ask(WRANGLER_BIN, [
            'versions',
            'deploy',
            ...spec,
            '--name',
            stack.name,
            '--config',
            stack.config,
            '-y',
          ]);

        const ten = step([`${good as string}@10`, `${stack.previous}@90`]);
        expect(ten.status, `a 10% step exited ${ten.status}: ${both(ten)}`).toBe(0);
        observe('deployments status after 10%', deployedVersions(stack.name, stack.config));
        expect(
          deployedVersions(stack.name, stack.config),
          'the 10% step splits traffic between the candidate and the previous version'
        ).toEqual(
          expect.arrayContaining([
            { versionId: good as string, percentage: 10 },
            { versionId: stack.previous, percentage: 90 },
          ])
        );

        const fifty = step([`${good as string}@50`, `${stack.previous}@50`]);
        expect(fifty.status, `a 50% step exited ${fifty.status}: ${both(fifty)}`).toBe(0);
        observe('deployments status after 50%', deployedVersions(stack.name, stack.config));
        expect(
          deployedVersions(stack.name, stack.config),
          'the 50% step splits traffic evenly'
        ).toEqual(
          expect.arrayContaining([
            { versionId: good as string, percentage: 50 },
            { versionId: stack.previous, percentage: 50 },
          ])
        );

        const hundred = step([`${good as string}@100`]);
        expect(hundred.status, `a 100% step exited ${hundred.status}: ${both(hundred)}`).toBe(0);
        observe('deployments status after 100%', deployedVersions(stack.name, stack.config));
        expect(
          soleServing(deployedVersions(stack.name, stack.config)),
          'the 100% step leaves the candidate alone at full traffic'
        ).toBe(good);

        // One command reverses it.
        const rollback = ask(WRANGLER_BIN, [
          'rollback',
          stack.previous,
          '--name',
          stack.name,
          '--config',
          stack.config,
          '-y',
        ]);
        expect(
          rollback.status,
          `wrangler rollback exited ${rollback.status}: ${both(rollback)}`
        ).toBe(0);
        expect(
          soleServing(deployedVersions(stack.name, stack.config)),
          'one rollback puts the previous version back at 100%'
        ).toBe(stack.previous);
        observe('deployments status after rollback', deployedVersions(stack.name, stack.config));
      } finally {
        stack.teardown();
      }
    },
    CASE_TIMEOUT_MS
  );
});
