/**
 * DPRB-001 — the monitor's door probe, driven against the real archive door.
 *
 * Every case here talks to a real address over the public internet and drives
 * the real operator CLI. Nothing is mocked, nothing is skipped, and no case
 * sends a real key anywhere except the archive's own preview door:
 *
 * - AC-1 issues TWO real `archive:read` clients on preview with `bin/holo` and
 *   keeps them apart on purpose: one (`dprb-raw-<run>`) sends the single raw
 *   `tools/list` POST this case counts with, the other (`dprb-<run>`) is touched
 *   by nothing but `probeDoor`. The probe's `toolCount` has to equal the raw
 *   count, so a probe that answers `ok: true` with a guessed number cannot pass;
 *   and because only the probe ever presents `dprb-<run>`, that client's D1 LAST
 *   USED moving from `never` to a UTC stamp can only be the probe's own admitted
 *   initialize. One client for both jobs cannot prove that: a raw POST is an
 *   admitted request too, so it stamps the row before the probe runs and a probe
 *   that never leaves the machine would inherit its stamp.
 * - AC-2 revokes a client and probes with its secret, then probes with a literal
 *   bearer that matches no row, and checks that neither serialized verdict holds
 *   the key.
 * - AC-3 points the probe at four real addresses that are not the working door
 *   and reads one named failure from each, never a pass and never a rejection.
 *
 * The lane's stdout IS the evidence (vitest's `verbose` reporter keeps a passing
 * case's output in the log), so each case prints every observation it asserts.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { probeDoor } from '../../src/door-probe';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(PACKAGE_DIR, '../..');
const HOLO = path.join(REPO_ROOT, 'bin', 'holo');

/** The production address MON-001's `DOOR_PROBE_URL` var must carry. */
const PREVIEW_DOOR = 'https://holocron-archive-preview.justin-d51.workers.dev/mcp';
/** The production archive Worker, at a path it does not route. */
const ARCHIVE_ROOT = 'https://holocron-archive.justin-d51.workers.dev/';
/** The door's own hostname while Cloudflare Access still fronts it (Sprint 08 lifts it). */
const ACCESS_HOST = 'https://mcp.holocrnlib.com/mcp';
/** Nothing listens on TCP 9, so a connect here is refused. */
const REFUSED_PORT = 'http://127.0.0.1:9/mcp';
/** Another vendor's conformant MCP server, named `DeepWiki`. */
const DEEPWIKI = 'https://mcp.deepwiki.com/mcp';

/**
 * The one literal bearer every non-door case sends: it hashes to no row in
 * `client_keys`, so the door answers `KEY_UNKNOWN`. No real key ever leaves the
 * archive's own preview address.
 */
const NOT_A_KEY = 'holo_not_a_real_key';

/**
 * One run's suffix, so two runs never fight over a client name. `issue` refuses
 * a name that is already active, so a name has to be fresh per run.
 */
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const UTC_STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/;
const UTC_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A refusal's `detail` is cut to 200 characters, so nothing longer is a verdict. */
const DETAIL_LIMIT = 200;
/** A day stamp is accepted within 36 hours of now, so a UTC-midnight run is not a flake. */
const DAY_TOLERANCE_MS = 36 * 60 * 60 * 1000;

interface RunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Runs one real command in a real subprocess and returns its exit code and both
 * streams instead of throwing, so a failing CLI is asserted as evidence rather
 * than swallowed. Stdin is closed and a hung child is killed, so a CLI that
 * stops to ask a question fails the case instead of stalling the lane.
 */
function execFile(file: string, args: readonly string[], timeoutMs = 180_000): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(file, [...args], {
      cwd: REPO_ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result: RunResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      stderr += `\n[dprb001] ${file} ${args.join(' ')} did not finish in ${timeoutMs}ms`;
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      finish({ code: -1, stdout, stderr });
    }, timeoutMs);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      finish({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      finish({ code: code ?? -1, stdout, stderr });
    });
  });
}

/** One `bin/holo` invocation, with both streams in the failure message. */
async function holo(args: readonly string[]): Promise<string> {
  const answer = await execFile(HOLO, args);
  expect(
    answer.code,
    `bin/holo ${args.join(' ')} exited ${answer.code}\n${answer.stdout}\n${answer.stderr}`
  ).toBe(0);
  return answer.stdout;
}

/**
 * Issues `name` on preview with the real CLI and returns the one `secret:` value
 * it prints. The secret is held here and nowhere else: it is never written to
 * disk, never logged, and never put in an assertion message.
 */
async function issuePreviewClient(name: string): Promise<string> {
  const stdout = await holo([
    'clients',
    'issue',
    name,
    '--scopes',
    'archive:read',
    '--env',
    'preview',
  ]);
  const secrets = [...stdout.matchAll(/^secret: (holo_\S+)$/gm)].map((match) => match[1]);
  expect(secrets.length, `clients issue ${name} printed one secret line`).toBe(1);
  const secret = secrets[0] as string;
  expect(secret, 'the issued secret is a holo_ key').toMatch(/^holo_[A-Za-z0-9_-]{16,}$/);
  return secret;
}

/** Revokes `name` on preview. Safe to call on an already-revoked row. */
async function revokePreviewClient(name: string): Promise<string> {
  return holo(['clients', 'revoke', name, '--env', 'preview']);
}

interface ClientRow {
  readonly name: string;
  readonly may: string;
  readonly lastUsed: string;
  readonly key: string;
  readonly revoked: string;
}

/**
 * Parses the real `holo clients list` table.
 *
 * The CLI pads every cell to its column's widest cell plus a gap, so a header
 * label and the cell under it start at the same offset: the five header labels
 * give the five column boundaries, and each cell is the text between two
 * boundaries. Nothing is guessed from the gap width.
 */
function clientRows(listing: string): readonly ClientRow[] {
  const lines = listing.split('\n');
  const headerAt = lines.findIndex((line) => line.trimStart().startsWith('NAME'));
  expect(headerAt, `holo clients list printed a NAME header\n${listing}`).toBeGreaterThanOrEqual(0);
  const header = lines[headerAt] as string;
  const starts = ['NAME', 'MAY', 'LAST USED', 'KEY', 'REVOKED'].map((label) =>
    header.indexOf(label)
  );
  expect(
    starts.every((start) => start >= 0),
    `every column header is present\n${header}`
  ).toBe(true);

  return lines
    .slice(headerAt + 1)
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const cells = starts.map((start, index) =>
        line.slice(start, index + 1 < starts.length ? starts[index + 1] : undefined).trim()
      );
      return {
        name: cells[0] ?? '',
        may: cells[1] ?? '',
        lastUsed: cells[2] ?? '',
        key: cells[3] ?? '',
        revoked: cells[4] ?? '',
      };
    });
}

/** The one row the preview D1 holds for `name`. */
async function previewClientRow(name: string): Promise<ClientRow> {
  const rows = clientRows(await holo(['clients', 'list', '--env', 'preview']));
  const row = rows.find((candidate) => candidate.name === name);
  expect(row, `holo clients list --env preview shows ${name}`).not.toBeUndefined();
  return row as ClientRow;
}

interface RawAnswer {
  readonly status: number;
  readonly body: unknown;
  readonly text: string;
}

/**
 * One raw JSON-RPC POST, read back the way a hand-written client reads it: the
 * door answers a request with an SSE stream, so the answer is the first `data:`
 * line. `key` null sends no Authorization header at all.
 */
async function rawPost(url: string, key: string | null, message: unknown): Promise<RawAnswer> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (key !== null) headers.authorization = `Bearer ${key}`;
  const answer = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(message),
  });
  const text = await answer.text();
  const data = text
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => line.slice('data: '.length));
  // A request is answered on the SSE stream; a refusal is answered as one plain
  // JSON body. Both shapes are read here, so a case can assert either.
  const payload = data.length > 0 ? (data[0] as string) : text;
  try {
    return { status: answer.status, body: JSON.parse(payload) as unknown, text };
  } catch {
    return { status: answer.status, body: payload, text };
  }
}

/**
 * Counts the door's tools with one raw `tools/list` POST, so the probe's count
 * is compared against what the door actually serves rather than a constant that
 * ages as the catalog grows.
 */
async function rawToolCount(url: string, key: string): Promise<number> {
  const answer = await rawPost(url, key, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  expect(
    answer.status,
    `raw tools/list answered ${answer.status}: ${answer.text.slice(0, 200)}`
  ).toBe(200);
  const message = answer.body as { result?: { tools?: unknown[] } } | string;
  const tools = typeof message === 'string' ? undefined : message.result?.tools;
  expect(
    Array.isArray(tools),
    `raw tools/list answered a tools array: ${answer.text.slice(0, 200)}`
  ).toBe(true);
  return (tools as unknown[]).length;
}

/** A UTC day stamp is real when it parses and sits within the run's day. */
function isRecentUtcDay(day: string): boolean {
  if (!UTC_DAY.test(day)) return false;
  const instant = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(instant) && Math.abs(Date.now() - instant) < DAY_TOLERANCE_MS;
}

/** Prints one observation so the lane's log carries what was seen. */
function observe(label: string, value: unknown): void {
  console.log(`[DPRB-001] ${label}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
}

describe('DPRB-001 — the monitor probes the real archive door', () => {
  it('DPRB-HEALTHY a fresh preview key opens the door and the verdict carries its own name and tool count', async () => {
    // Two clients, and they may not swap jobs. `dprb-raw-<run>` sends the one raw
    // `tools/list` POST whose count TC-2 compares; `dprb-<run>` is presented to
    // nothing except `probeDoor`. Sharing one client would let the raw POST stamp
    // the row the case reads afterwards, so the case would pass even if the probe
    // never sent a byte — which is exactly what a no-contact stub does.
    const name = `dprb-${RUN}`;
    const rawName = `dprb-raw-${RUN}`;
    const secret = await issuePreviewClient(name);
    try {
      const rawSecret = await issuePreviewClient(rawName);
      try {
        // The fixture's own first record, for both clients: a fresh client may
        // read and has never been used.
        const before = await previewClientRow(name);
        observe('before.may', before.may);
        observe('before.lastUsed', before.lastUsed);
        expect(before.may, `${name} was issued archive:read only`).toBe('read');
        expect(before.lastUsed, `${name} has never opened the door`).toBe('never');

        const rawBefore = await previewClientRow(rawName);
        observe('raw before.may', rawBefore.may);
        observe('raw before.lastUsed', rawBefore.lastUsed);
        expect(rawBefore.may, `${rawName} was issued archive:read only`).toBe('read');
        expect(rawBefore.lastUsed, `${rawName} has never opened the door`).toBe('never');

        // The door's `tools/list` is one unfiltered list for every admitted key
        // (packages/archive/src/door/endpoint.ts lines 267-279), so the count the
        // raw client reads is the count the probe's own key would read.
        const rawCount = await rawToolCount(PREVIEW_DOOR, rawSecret);
        observe('raw tools/list count', rawCount);
        expect(rawCount, 'the preview door serves at least one tool').toBeGreaterThanOrEqual(1);

        // The raw POST is itself an admitted request, so its client's row carries
        // the stamp: this is the very D1 write the probe's own initialize makes,
        // observed once before it is used as proof of the probe.
        const rawAfter = await previewClientRow(rawName);
        observe('raw after.lastUsed', rawAfter.lastUsed);
        expect(rawAfter.lastUsed, `${rawName} shows the UTC time of the raw POST`).toMatch(
          UTC_STAMP
        );

        // And the probe's client is still untouched after that POST, so any stamp
        // it carries from here on is the probe's alone.
        const beforeProbe = await previewClientRow(name);
        observe('beforeProbe.lastUsed', beforeProbe.lastUsed);
        expect(beforeProbe.lastUsed, `${name} is stamped by nothing but the probe`).toBe('never');

        const verdict = await probeDoor({ url: PREVIEW_DOOR, key: secret, timeoutMs: 10_000 });
        observe('verdict', verdict);
        if (!verdict.ok) {
          throw new Error(`expected a healthy door, read ${verdict.reason}: ${verdict.detail}`);
        }
        expect(verdict.server, "the verdict carries the door's own serverInfo name").toBe(
          'holocron-archive'
        );
        expect(verdict.toolCount, 'the verdict counts what a raw tools/list POST counts').toBe(
          rawCount
        );
        expect(verdict.ms, 'the verdict reports how long the probe took').toBeGreaterThanOrEqual(0);
        expect(JSON.stringify(verdict), 'a healthy verdict never holds the key').not.toContain(
          secret
        );

        // D1's own stamp, attributed: `dprb-<run>` was `never` immediately before
        // `probeDoor` and no other request ever carried it, so an admitted
        // initialize reaching the door is the only thing that can have written
        // this row. A probe that stays home leaves it `never` and fails here.
        const after = await previewClientRow(name);
        observe('after.lastUsed', after.lastUsed);
        expect(after.lastUsed, `${name} shows the UTC time of the probe`).toMatch(UTC_STAMP);
        expect(after.lastUsed, 'the stamp is the run day').not.toBe('never');
        expect(isRecentUtcDay((after.lastUsed.match(/^\S+/) ?? [''])[0] as string)).toBe(true);
      } finally {
        const revokedRaw = await revokePreviewClient(rawName);
        observe('revoked raw', revokedRaw.trim());
      }
    } finally {
      const revoked = await revokePreviewClient(name);
      observe('revoked', revoked.trim());
    }
  });

  it('DPRB-KEY-REFUSED a revoked key and an unknown key each read as a refusal that never echoes the key', async () => {
    const name = `dprb-r-${RUN}`;
    const secret = await issuePreviewClient(name);
    await revokePreviewClient(name);

    // The fixture's other record: a keyless POST is answered 401 `KEY_UNKNOWN`,
    // which is the shape the probe reads its refusal code out of.
    const keyless = await rawPost(PREVIEW_DOOR, null, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'dprb-001', version: '0.0.0' },
      },
    });
    observe('keyless status', keyless.status);
    observe('keyless body', keyless.body);
    expect(keyless.status, 'a keyless POST to the preview door is refused').toBe(401);
    expect((keyless.body as { code?: string }).code, 'the refusal names KEY_UNKNOWN').toBe(
      'KEY_UNKNOWN'
    );

    const revokedVerdict = await probeDoor({ url: PREVIEW_DOOR, key: secret });
    observe('revoked verdict', revokedVerdict);
    if (revokedVerdict.ok) throw new Error('a revoked key opened the door');
    expect(revokedVerdict.reason, "the door's 401 reads as a key refusal").toBe('DOOR_KEY_REFUSED');
    expect(revokedVerdict.detail, "the detail carries the door's own code").toContain(
      'KEY_REVOKED'
    );
    expect(revokedVerdict.detail, 'the detail names the client').toContain(name);
    expect(revokedVerdict.detail.trim(), 'the detail is never empty').not.toBe('');
    expect(
      revokedVerdict.detail.length,
      'the detail is cut to the verdict limit'
    ).toBeLessThanOrEqual(DETAIL_LIMIT);
    expect(
      JSON.stringify(revokedVerdict),
      'the serialized verdict holds no part of the key'
    ).not.toContain(secret);
    expect(revokedVerdict.detail, 'no key material reaches the detail').not.toContain('holo_');

    const revokedDay = [...revokedVerdict.detail.matchAll(/(\d{4}-\d{2}-\d{2}) UTC/g)].map(
      (match) => match[1] as string
    );
    expect(revokedDay.length, 'the detail names the UTC day of the revocation').toBe(1);
    expect(isRecentUtcDay(revokedDay[0] as string), 'the named day is the run day').toBe(true);

    // The fixture's other record: the revoked row reads today's UTC date.
    // Only the four non-secret cells are observed: the row's KEY column is the
    // CLI's four-character hint, and no lane of this task prints key material.
    const row = await previewClientRow(name);
    observe('revoked row name', row.name);
    observe('revoked row may', row.may);
    observe('revoked row lastUsed', row.lastUsed);
    observe('revoked row revoked', row.revoked);
    expect(row.revoked, 'the row is stamped revoked').toMatch(UTC_DAY);
    expect(row.revoked, "the row's revoked day is the day the door named").toBe(revokedDay[0]);

    const unknownVerdict = await probeDoor({ url: PREVIEW_DOOR, key: NOT_A_KEY });
    observe('unknown verdict', unknownVerdict);
    if (unknownVerdict.ok) throw new Error('a key that matches no client opened the door');
    expect(unknownVerdict.reason, 'an unknown key reads as a key refusal').toBe('DOOR_KEY_REFUSED');
    expect(unknownVerdict.detail, "the detail carries the door's own code").toContain(
      'KEY_UNKNOWN'
    );
    expect(unknownVerdict.detail.trim(), 'the detail is never empty').not.toBe('');
    expect(
      JSON.stringify(unknownVerdict),
      'the serialized verdict holds no part of the key'
    ).not.toContain(NOT_A_KEY);
  });

  it('DPRB-NOT-SERVING each address that is not the working door reads its own named failure', async () => {
    // Every call is awaited directly: a rejection is the failure this case
    // exists to prevent, so an unhandled rejection fails the case by itself.
    const rootVerdict = await probeDoor({ url: ARCHIVE_ROOT, key: NOT_A_KEY });
    observe('archive root', rootVerdict);
    if (rootVerdict.ok) throw new Error('the archive root was read as the working door');
    expect(rootVerdict.reason, 'a path the Worker does not route is an HTTP failure').toBe(
      'DOOR_HTTP'
    );
    expect(rootVerdict.detail, 'the detail starts with the status the Worker answered').toMatch(
      /^HTTP 404/
    );
    expect(rootVerdict.detail, "the Worker's own body stays visible").toContain('not_found');

    const accessVerdict = await probeDoor({ url: ACCESS_HOST, key: NOT_A_KEY });
    observe('access host', accessVerdict);
    if (accessVerdict.ok) throw new Error('the Access-guarded host was read as the working door');
    expect(
      accessVerdict.reason,
      'a redirect that is never followed is an HTTP failure, not a 2xx answer'
    ).toBe('DOOR_HTTP');
    expect(accessVerdict.detail, 'the detail starts with the 302 Access answers').toMatch(
      /^HTTP 302/
    );

    const refusedVerdict = await probeDoor({ url: REFUSED_PORT, key: NOT_A_KEY });
    observe('refused port', refusedVerdict);
    if (refusedVerdict.ok) throw new Error('a refused port was read as the working door');
    expect(refusedVerdict.reason, 'a refused connect resolves, it does not reject').toBe(
      'DOOR_UNREACHABLE'
    );
    expect(refusedVerdict.detail, 'the detail names the connect failure').not.toBe('');

    const deepwikiVerdict = await probeDoor({ url: DEEPWIKI, key: NOT_A_KEY });
    observe('deepwiki', deepwikiVerdict);
    if (deepwikiVerdict.ok)
      throw new Error("another vendor's MCP server was read as the archive door");
    expect(
      deepwikiVerdict.reason,
      'a conformant MCP server that is not the archive is not this door'
    ).toBe('DOOR_NOT_MCP');
    expect(deepwikiVerdict.detail, 'the detail names the server that answered').toContain(
      'DeepWiki'
    );

    for (const verdict of [rootVerdict, accessVerdict, refusedVerdict, deepwikiVerdict]) {
      if (verdict.ok) throw new Error('a not-serving address passed');
      expect(verdict.detail.length, 'every detail is cut to the verdict limit').toBeLessThanOrEqual(
        DETAIL_LIMIT
      );
      expect(JSON.stringify(verdict), 'no not-serving verdict holds a key').not.toContain(
        NOT_A_KEY
      );
    }
  });
});
