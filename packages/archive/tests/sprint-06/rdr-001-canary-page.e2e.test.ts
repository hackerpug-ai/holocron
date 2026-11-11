/**
 * RDR-001 — the production canary page shows its content marker, and the
 * operator can remove and restore it on the same share link.
 *
 * The subject is the real `packages/web/scripts/canary-page.mjs`, spawned with
 * `node` from the repo root exactly as a gate step spawns it. Nothing here
 * imports the script, re-implements a command, or stubs the reader: every case
 * reads back the live public page at `PUBLIC_DOCS_ORIGIN`, and every edit goes
 * through the archive's own `update_document` tool at the door the script names.
 *
 * What the cases refuse to accept:
 *
 * - a `break` that withdraws the canary instead of editing it: the page would
 *   answer 404 (and re-sharing would mint a different token), so the drill case
 *   asserts HTTP 200 on the unchanged token;
 * - a `status` that treats any HTTP 200 as healthy: the live pre-split link
 *   answers 200 without the marker, and `status` must call that absent;
 * - a `status` that prints a remembered or hard-coded value: the drill case
 *   reads the page itself and requires the drill paragraph with no marker;
 * - a script that prints the bearer: the run's stdout and stderr are searched
 *   for the key's value and must not contain it;
 * - a `break` that edits whatever `CANARY_DOCUMENT_ID` names: the id is proved
 *   to be the canary document the token addresses before the first write, so an
 *   id that is not a uuid is refused locally and nothing is sent anywhere.
 *
 * The canary is restored on every exit path — a failed proof never leaves
 * production without its marker.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** `packages/archive`, resolved from this file, never from the caller's directory. */
const ARCHIVE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** The checkout that owns `packages/web/scripts`. */
const REPO_ROOT = path.resolve(ARCHIVE_DIR, '../..');
/** The subject: the one command a gate step spawns, run by the real `node`. */
const CANARY_SCRIPT = path.join(REPO_ROOT, 'packages/web/scripts/canary-page.mjs');
/** The command whose two printed values this lane requires, quoted in every remedy. */
const CREATE_ONCE = 'run `node packages/web/scripts/canary-page.mjs create` once';

/** The live public reader, never a local server. */
const PUBLIC_ORIGIN = (process.env.PUBLIC_DOCS_ORIGIN ?? 'https://docs.holocrnlib.com').replace(
  /\/+$/,
  ''
);

/** The one literal the watch judges a page by (MON-001 copies this into its var). */
const MARKER = 'holocron-canary-serving';
/** The document title the reader renders as its `<h1 class="reading-title">`. */
const CANARY_TITLE = 'Holocron health canary';
/** The paragraph a drilled page carries instead of the marker. */
const DRILL_PARAGRAPH = 'Canary drill in progress: the health marker is removed on purpose.';
/** The withdrawn-page heading: its presence would mean the link was lost, not edited. */
const WITHDRAWN_TITLE = 'This document is no longer shared';
/** `live_presplit_link` — the operator's circulating link, 200 without the marker. */
const PRESPLIT_TOKEN = 'mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328';
/** A token that was never minted: the reader answers 404, not an empty 200. */
const NEVER_MINTED_TOKEN = 'mcp-00000000-0000-4000-8000-000000000000';

/** The longest a reader's 60-second edge entry can trail one edit, doubled. */
const READER_SETTLE_MS = 120_000;
/** How often the page is read while settling. */
const POLL_EVERY_MS = 3_000;
/** A `break`/`restore` waits up to two minutes before it gives up, so never kill earlier. */
const SPAWN_TIMEOUT_MS = 180_000;

/** Every variable one run needs; a missing one is a named failure, never a skip. */
const REQUIRED_ENV = ['HOLO_KEY_MCP', 'CANARY_DOCUMENT_ID', 'CANARY_TOKEN'] as const;

interface CanaryRun {
  stdout: string;
  stderr: string;
  status: number | null;
  /** Non-empty stdout lines, in order — the gate steps grep these. */
  lines: string[];
}

interface PageObservation {
  /** ISO instant the page was read, so a failure states when it was true. */
  at: string;
  status: number;
  body: string;
}

/**
 * Read one variable, or fail with the remedy. `undefined`, empty and whitespace
 * all mean unset: a blank bearer is not a credential.
 */
function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `${name} is not set, so this proof cannot run. ${CREATE_ONCE} and append the two lines it prints to .env, then export ${REQUIRED_ENV.join(', ')} before running this file.`
    );
  }
  return value;
}

/** Spawn the real script once, from the repo root, and capture its two streams. */
function runCanary(args: string[], env: NodeJS.ProcessEnv): CanaryRun {
  const result = spawnSync('node', [CANARY_SCRIPT, ...args], {
    cwd: REPO_ROOT,
    env,
    encoding: 'utf8',
    timeout: SPAWN_TIMEOUT_MS,
  });
  expect(
    result.error,
    `spawning \`node packages/web/scripts/canary-page.mjs ${args.join(' ')}\` failed: ${String(result.error)}`
  ).toBeUndefined();
  const stdout = result.stdout ?? '';
  return {
    stdout,
    stderr: result.stderr ?? '',
    status: result.status,
    lines: stdout.split('\n').filter((line) => line.length > 0),
  };
}

/** One real HTTPS read of the public page, following no redirect. */
async function observePage(url: string): Promise<PageObservation> {
  const response = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.text();
  return { at: new Date().toISOString(), status: response.status, body };
}

/**
 * The page's rendered markup, as a reader sees it: the `<script>` blocks are the
 * route's hydration payload, and that payload carries the `NotFoundBoundary`
 * fallback ("This document is no longer shared.") on EVERY `/d/` page, healthy
 * ones included. Asserting what the page renders — not what it ships for later —
 * is what tells a drilled page from a withdrawn one.
 */
function renderedMarkup(body: string): string {
  return body.replace(/<script[\s\S]*?<\/script>/g, '');
}

/** The reader's visible text, shortened, so a log carries the excerpt and not the page. */
function visibleText(body: string): string {
  const text = renderedMarkup(body)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 240 ? `${text.slice(0, 240)}…` : text;
}

/**
 * Echo one real run into the lane's log: the evidence gates read these lines.
 *
 * The key is scrubbed even though the script is asserted never to print it, so a
 * broken script can never put a credential in a log that gets attached to a
 * review.
 */
function checkpoint(label: string, run: CanaryRun, secret: string): void {
  const scrub = (text: string) => text.split(secret).join('<redacted>');
  console.log(`[canary] ${label}: exit ${String(run.status)}`);
  for (const line of run.lines) console.log(`[canary] ${scrub(line)}`);
}

/** Echo one real page read: the status, whether the marker is there, and the visible text. */
function checkpointPage(label: string, observation: PageObservation): void {
  const marker = observation.body.includes(MARKER) ? 'present' : 'absent';
  console.log(`[canary] ${label}: ${observation.at} HTTP ${observation.status}, marker ${marker}`);
  console.log(`[canary] ${label} body: ${visibleText(observation.body)}`);
}

/** The observations, compactly, so a timeout states what was actually seen. */
function describeObservations(seen: PageObservation[]): string {
  return JSON.stringify(
    seen.map((observation) => ({
      at: observation.at,
      status: observation.status,
      markerPresent: observation.body.includes(MARKER),
      heading: observation.body.includes(CANARY_TITLE),
      drillParagraph: observation.body.includes(DRILL_PARAGRAPH),
    }))
  );
}

/**
 * Read the page until `predicate` holds, or until the bound expires.
 *
 * Every observation is kept: a 404 at any moment is proof the link was
 * withdrawn rather than edited, so the callers assert over the whole series.
 */
async function waitForPage(
  url: string,
  predicate: (observation: PageObservation) => boolean
): Promise<{ final: PageObservation; seen: PageObservation[] }> {
  const startedAt = Date.now();
  const seen: PageObservation[] = [];
  for (;;) {
    const observation = await observePage(url);
    seen.push(observation);
    if (predicate(observation)) return { final: observation, seen };
    if (Date.now() - startedAt >= READER_SETTLE_MS) return { final: observation, seen };
    await new Promise((resolve) => setTimeout(resolve, POLL_EVERY_MS));
  }
}

describe('RDR-001 — the canary page shows its marker and one command removes and restores it', () => {
  // `status`, `break` and `restore` each wait up to two minutes on the live
  // reader, and the case reads the page itself twice more, so the lane's
  // default 60-second ceiling is overridden here.
  it('RDR-001-AC1', async () => {
    const mcpKey = requireEnv('HOLO_KEY_MCP');
    const documentId = requireEnv('CANARY_DOCUMENT_ID');
    const token = requireEnv('CANARY_TOKEN');
    expect(documentId, 'CANARY_DOCUMENT_ID is not a document uuid').toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    expect(token, 'CANARY_TOKEN is not an mcp- share token').toMatch(
      /^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );

    const env: NodeJS.ProcessEnv = { ...process.env, HOLO_KEY_MCP: mcpKey };
    const url = `${PUBLIC_ORIGIN}/d/${token}`;
    const presentLine = `canary ${url}: 200, marker ${MARKER} present`;
    const absentLine = `canary ${url}: 200, marker ${MARKER} absent`;

    // The drill is only ever run against a healthy canary, so a healthy start
    // is asserted before anything edits production.
    let drilled = false;
    try {
      // 1. TC-1 — `status` on the healthy canary: 200 AND the marker, exit 0.
      const healthy = runCanary(['status'], env);
      expect(
        healthy.stdout + healthy.stderr,
        'the script printed the bearer it was given'
      ).not.toContain(mcpKey);
      expect(healthy.status, `\`status\` exited ${String(healthy.status)}: ${healthy.stderr}`).toBe(
        0
      );
      expect(healthy.stdout.trim(), '`status` must print exactly the gate line').toBe(presentLine);
      checkpoint('status', healthy, mcpKey);

      // 2. TC-2 — `break` edits the page through the real door and waits for
      //    the reader. From here production is expected to be without its
      //    marker until `restore` succeeds, so every later failure restores it.
      const broken = runCanary(['break'], env);
      drilled = true;
      expect(broken.status, `\`break\` exited ${String(broken.status)}: ${broken.stderr}`).toBe(0);
      expect(broken.lines, '`break` must print the edit line then the status line').toEqual([
        'canary edited: marker removed',
        absentLine,
      ]);
      checkpoint('break', broken, mcpKey);

      // The case reads the page itself: a script that only printed the line
      // would leave the marker where it was.
      const afterBreak = await waitForPage(
        url,
        (observation) => observation.status === 200 && !observation.body.includes(MARKER)
      );
      expect(
        afterBreak.seen.filter((observation) => observation.status === 404),
        `the share link answered 404 after \`break\` — it was withdrawn, not edited: ${describeObservations(afterBreak.seen)}`
      ).toEqual([]);
      expect(
        afterBreak.final.status,
        `the canary URL did not answer 200 without the marker within ${READER_SETTLE_MS} ms: ${describeObservations(afterBreak.seen)}`
      ).toBe(200);
      expect(
        afterBreak.final.body,
        `the drilled body still carries ${MARKER}: ${describeObservations(afterBreak.seen)}`
      ).not.toContain(MARKER);
      expect(
        afterBreak.final.body.replace(/\s+/g, ' '),
        `the drilled page lost its heading: ${describeObservations(afterBreak.seen)}`
      ).toContain(`<h1 class="reading-title">${CANARY_TITLE}</h1>`);
      expect(
        renderedMarkup(afterBreak.final.body).replace(/\s+/g, ' '),
        `the drilled page does not carry the drill paragraph: ${describeObservations(afterBreak.seen)}`
      ).toContain(DRILL_PARAGRAPH);
      expect(
        renderedMarkup(afterBreak.final.body),
        `the drilled page is the withdrawn-page state: ${describeObservations(afterBreak.seen)}`
      ).not.toContain(WITHDRAWN_TITLE);
      checkpointPage('after break', afterBreak.final);

      // 3. TC-3 — `restore` puts the marker back on the SAME token.
      const restored = runCanary(['restore'], env);
      if (restored.status === 0) drilled = false;
      expect(
        restored.status,
        `\`restore\` exited ${String(restored.status)}: ${restored.stderr}`
      ).toBe(0);
      expect(restored.lines, '`restore` must print the edit line then the status line').toEqual([
        'canary edited: marker restored',
        presentLine,
      ]);
      checkpoint('restore', restored, mcpKey);

      const afterRestore = await waitForPage(
        url,
        (observation) => observation.status === 200 && observation.body.includes(MARKER)
      );
      expect(
        afterRestore.final.status,
        `the canary URL did not answer 200 with the marker again within ${READER_SETTLE_MS} ms: ${describeObservations(afterRestore.seen)}`
      ).toBe(200);
      expect(
        renderedMarkup(afterRestore.final.body),
        `the marker is still missing after \`restore\`: ${describeObservations(afterRestore.seen)}`
      ).toContain(MARKER);
      expect(
        renderedMarkup(afterRestore.final.body),
        `the restored page still carries the drill paragraph: ${describeObservations(afterRestore.seen)}`
      ).not.toContain(DRILL_PARAGRAPH);
      // The link never changed: the page is read at the token `create` printed,
      // so a `restore` that re-shared the document would answer 404 here.
      expect(url).toBe(`${PUBLIC_ORIGIN}/d/${token}`);
      checkpointPage('after restore', afterRestore.final);
    } finally {
      // A run that edited the canary leaves production healthy on every exit
      // path. The restore is not asserted here: a failure above is the report.
      if (drilled) runCanary(['restore'], env);
    }
  }, 300_000);

  it('RDR-001-AC2', () => {
    // The script refuses to run without them, and this file refuses to report
    // a page it never judged: a missing variable fails here, never skips.
    for (const name of REQUIRED_ENV) requireEnv(name);
    const mcpKey = requireEnv('HOLO_KEY_MCP');
    const env: NodeJS.ProcessEnv = { ...process.env, HOLO_KEY_MCP: mcpKey };

    // 1. TC-4 — the live pre-split link answers 200 WITHOUT the marker. A
    //    `status` that treats any 200 as healthy calls this `present`.
    const absent = runCanary(['status', '--token', PRESPLIT_TOKEN], env);
    expect(
      absent.stdout + absent.stderr,
      'the script printed the bearer it was given'
    ).not.toContain(mcpKey);
    expect(
      absent.stdout.trim(),
      `\`status --token ${PRESPLIT_TOKEN}\` must print the absent line`
    ).toBe(`canary ${PUBLIC_ORIGIN}/d/${PRESPLIT_TOKEN}: 200, marker ${MARKER} absent`);
    expect(
      absent.status,
      `a 200 without the marker is not healthy, so \`status\` must exit 1: ${absent.stdout.trim()}`
    ).toBe(1);
    checkpoint('status --token <live pre-split link>', absent, mcpKey);

    // 2. TC-5 — a token that was never minted answers 404. `status` prints the
    //    real status and still exits 1; it never reports `: 200,`.
    const missing = runCanary(['status', '--token', NEVER_MINTED_TOKEN], env);
    expect(
      missing.stdout.trim(),
      `\`status --token ${NEVER_MINTED_TOKEN}\` must print the 404 line`
    ).toBe(`canary ${PUBLIC_ORIGIN}/d/${NEVER_MINTED_TOKEN}: 404, marker ${MARKER} absent`);
    expect(missing.stdout, 'a never-minted token must not read as a 200').not.toContain(': 200,');
    expect(
      missing.status,
      `a 404 is not healthy, so \`status\` must exit 1: ${missing.stdout.trim()}`
    ).toBe(1);
    checkpoint('status --token <never minted>', missing, mcpKey);
  }, 120_000);

  it('RDR-001-AC3', () => {
    // The one case in this file that proves a REFUSAL, so it is also the one
    // case that must make no request at all: the id is checked before the first
    // call, and the door is pointed at a port nothing listens on, so a script
    // that skipped the check would fail with a connection error instead of this
    // case's named refusal. Nothing is written and no production page is read.
    const mcpKey = requireEnv('HOLO_KEY_MCP');
    const refused = runCanary(['break'], {
      ...process.env,
      HOLO_KEY_MCP: mcpKey,
      CANARY_DOCUMENT_ID: 'not-a-document-uuid',
      CANARY_TOKEN: PRESPLIT_TOKEN,
      // A dead port: reaching the door would be this case's own failure.
      ORIGIN_MCP_URL: 'http://127.0.0.1:9',
    });

    // 3. TC-6 — an id that is not a uuid is refused by name, before any write.
    expect(
      refused.status,
      `\`break\` exited ${String(refused.status)} on a CANARY_DOCUMENT_ID that is not a uuid: ${refused.stderr}`
    ).toBe(1);
    expect(
      refused.stderr,
      'the refusal names CANARY_DOCUMENT_ID as the value that disagrees'
    ).toContain('CANARY_DOCUMENT_ID');
    expect(refused.stderr, 'the refusal says that nothing was written').toContain(
      'nothing was written'
    );
    expect(refused.lines, 'a refused edit prints neither the edit line nor a status line').toEqual(
      []
    );
    checkpoint('break with a non-uuid CANARY_DOCUMENT_ID', refused, mcpKey);
  });
});
