/**
 * PLAT-015 — pre-cutover circulating-token identity recorder + immutable-baseline
 * comparator, proven against the REAL two-reader local stack.
 *
 * Preconditions (established by the task's verification harness, not by this
 * file): `pnpm seed:e2e --reset --json` has run (seed_version 19, 19 documents,
 * 12 circulating tokens public), the real Hono origin serves /article/:token
 * and POST /mcp, the incumbent reader (packages/docs-reader under
 * `wrangler dev`, port 8787) proxies the origin, and the built rewritten
 * Worker (`pnpm --filter @holocron/web build:worker && dev:worker`, port 8788)
 * serves /d/:token. Every fetch in this file is a real TCP hop against those
 * services — fetch is never mocked, no reader response is stubbed, and a
 * stopped reader fails the suite rather than skipping it.
 *
 * Stack overrides (defaults follow the sprint gate's documented ports):
 *   PLAT015_INCUMBENT_URL (default http://127.0.0.1:8787)
 *   PLAT015_WORKER_URL    (default http://127.0.0.1:8788)
 *   PLAT015_ORIGIN_URL    (default http://127.0.0.1:4111) — MCP withdrawal hop
 *   HOLO_KEY_MCP          (default e2e-revoke-mcp-key)    — scoped MCP key
 *
 * NEGATIVE CONTROL (would fail if):
 * - fetch is mocked, so the recorder writes 12 records with both readers stopped
 * - `served_by` comes from a flag instead of the x-holocron-cache response
 *   header, so a baseline can claim `legacy` while the rewritten Worker answered
 * - the comparison is byte-wise, so every token mismatches purely because the
 *   incumbent proxies origin HTML while the successor renders it
 * - verify re-derives the baseline instead of loading the recorded file
 * - the same-server guard is absent, so the rewritten Worker can verify itself
 *   after the cutover and report a cheerful matched: 12 that proves nothing
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { E2E_CIRCULATING_SHARE_TOKENS } from '../../src/db/seed-e2e';
import { CIRCULATING_TOKEN_ERROR_CODES } from '../../src/web/circulating-tokens';
import { BUN_BIN, DEFAULT_DATABASE_URL, HOLO_CLI, PLATFORM_IT, REPO_ROOT } from './service/harness';

const itLive = PLATFORM_IT ? it : it.skip;

const INCUMBENT_URL = process.env.PLAT015_INCUMBENT_URL ?? 'http://127.0.0.1:8787';
const WORKER_URL = process.env.PLAT015_WORKER_URL ?? 'http://127.0.0.1:8788';
const ORIGIN_URL = process.env.PLAT015_ORIGIN_URL ?? 'http://127.0.0.1:4111';
// The withdrawal hop must carry the key the ORIGIN UNDER TEST was booted with —
// the sprint's documented convention (gate step 8) — never an ambient
// HOLO_KEY_MCP that belongs to some other stack.
const MCP_KEY = process.env.PLAT015_MCP_KEY ?? 'e2e-revoke-mcp-key';

/** The twelve circulating tokens are consumed from PLAT-014's derived export — never re-derived here. */
const TOKENS = [...E2E_CIRCULATING_SHARE_TOKENS];

/** Boring bare-uuid circulating token (document 3) — the AC-2 withdrawal target. */
const WITHDRAW_TOKEN = '00000000-0000-4000-8000-f00000000003';

const TMP_DIR = resolve(REPO_ROOT, '.tmp/PLAT-015/test-run');

function runCli(args: string[], options?: { stdin?: string }) {
  const result = spawnSync(BUN_BIN, [HOLO_CLI, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    input: options?.stdin ?? '',
    env: { ...process.env, DATABASE_URL: DEFAULT_DATABASE_URL },
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  };
}

function fileSha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/** A genuinely closed local port — real TCP connection refusal, not a mock. */
async function closedPort(): Promise<number> {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const port = (srv.address() as AddressInfo).port;
      srv.close(() => res(port));
    });
    srv.on('error', rej);
  });
}

/**
 * Withdraw one circulating token through the REAL MCP gateway (POST /mcp,
 * tools/call unshare_document, Bearer scoped key) — the same wire the platform
 * client drives. The document id is read from real Postgres by share_token.
 */
async function withdrawToken(token: string): Promise<void> {
  const { createSql } = await import('../../src/db/client');
  const sql = createSql(DEFAULT_DATABASE_URL);
  let documentId: string;
  try {
    const rows = await sql<{ id: string }[]>`
      SELECT id FROM documents WHERE share_token = ${token} LIMIT 1
    `;
    expect(rows.length, `document row for ${token} must exist before withdrawal`).toBe(1);
    documentId = rows[0]!.id;
  } finally {
    await sql.end();
  }

  const res = await fetch(`${ORIGIN_URL}/mcp`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${MCP_KEY}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'unshare_document', arguments: { documentId } },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  expect(res.status, `POST /mcp tools/call unshare_document -> HTTP ${res.status}`).toBe(200);

  const contentType = res.headers.get('content-type') ?? '';
  const raw = await res.text();
  let payload: unknown;
  if (contentType.includes('text/event-stream')) {
    const dataLines = raw
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    payload = JSON.parse(dataLines[dataLines.length - 1] ?? '{}');
  } else {
    payload = JSON.parse(raw);
  }
  const result = (payload as { result?: { isError?: boolean; content?: { text?: string }[] } })
    .result;
  expect(result?.isError, `unshare_document errored: ${raw.slice(0, 400)}`).not.toBe(true);
  const toolOut = JSON.parse(result?.content?.[0]?.text ?? '{}') as { isPublic?: boolean };
  expect(toolOut.isPublic, `unshare_document must report isPublic=false for ${token}`).toBe(false);
}

/** Restore the seeded corpus after a withdrawal — the documented repeatable seed. */
function reseedCorpus(): void {
  const seeded = runCli(['seed:e2e', '--reset', '--json']);
  expect(
    seeded.status,
    `seed:e2e --reset --json failed to restore the corpus: ${seeded.output.slice(0, 400)}`
  ).toBe(0);
  expect(seeded.stdout).toContain('"ok": true');
  expect(seeded.stdout, "the twelve-token v19 corpus is this suite's hard precondition").toContain(
    '"seed_version": 19'
  );
}

/**
 * Wait until a reader serves every circulating token as 200. The corpus is
 * reseeded first, so the ORIGIN is already correct; the only thing this waits
 * out is the readers' 60-second public cache holding a stale 404 for the token
 * a previous AC-2 run withdrew (both readers cache 404s by design). Fails with
 * a named message once the deadline passes — never silently proceeds.
 */
async function awaitCorpusOnReader(baseUrl: string, label: string): Promise<void> {
  const deadline = Date.now() + 75_000;
  for (;;) {
    const statuses = await Promise.all(
      TOKENS.map(async (token) => {
        const res = await fetch(`${baseUrl}/d/${token}`, {
          headers: { accept: 'text/html' },
          signal: AbortSignal.timeout(15_000),
        });
        return res.status;
      })
    );
    if (statuses.every((s) => s === 200)) return;
    if (Date.now() > deadline) {
      throw new Error(
        `${label} at ${baseUrl} does not serve all 12 circulating tokens as 200 ` +
          `(last statuses: ${statuses.join(',')} — the corpus was reseeded, so a stale ` +
          `cached 404 or a broken reader is the cause)`
      );
    }
    await new Promise((r) => setTimeout(r, 5_000));
  }
}

/**
 * Poll until the reader serves the withdrawn token a REAL 404 on the wire.
 * The 60s public-cache entry expiring is not by itself sufficient — review
 * observed the worker's re-render path still serving a stale 200 past the edge
 * TTL — so the only honest readiness signal is the observed 404 itself.
 * Bounded: fails with a named cause at the deadline instead of sleeping blind.
 * (HIT polls do not refresh the cached entry — only a MISS re-render does — so
 * a short interval cannot keep the stale 200 alive.)
 */
async function awaitTokenGoneFromReader(
  baseUrl: string,
  token: string,
  deadlineMs = 180_000
): Promise<void> {
  const deadline = Date.now() + deadlineMs;
  for (;;) {
    const res = await fetch(`${baseUrl}/d/${token}`, {
      headers: { accept: 'text/html' },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 404) return;
    if (Date.now() > deadline) {
      throw new Error(
        `${baseUrl}/d/${token} still served HTTP ${res.status} after ${deadlineMs}ms — the ` +
          `withdrawal is not observable through the reader (stale render cache, or a sibling ` +
          `suite re-seeded the shared corpus mid-window); re-run this suite`
      );
    }
    await new Promise((r) => setTimeout(r, 5_000));
  }
}

/**
 * Assert the withdrawn token's row is STILL unshared right before re-verify.
 * unshare_document nulls share_token, so a vanished row is the withdrawn
 * state; a row that is public again means a sibling suite re-seeded the shared
 * corpus mid-window — fail with that named cause instead of a confusing
 * matched: 12.
 */
async function assertDocumentStillWithdrawn(token: string): Promise<void> {
  const { createSql } = await import('../../src/db/client');
  const sql = createSql(DEFAULT_DATABASE_URL);
  try {
    const rows = await sql<{ is_public: boolean }[]>`
      SELECT is_public FROM documents WHERE share_token = ${token} LIMIT 1
    `;
    expect(
      rows.length === 0 || rows[0]!.is_public === false,
      `${token} is public again in Postgres — a sibling suite re-seeded the shared corpus ` +
        `mid-window; re-run this suite`
    ).toBe(true);
  } finally {
    await sql.end();
  }
}

describe('PLAT-015 — circulating-token identity recorder + immutable-baseline comparator', () => {
  mkdirSync(TMP_DIR, { recursive: true });

  // The corpus is the suite's HARD PRECONDITION (fixture two-reader-local-stack,
  // seed_method: cli) and the database is shared across sibling worktrees —
  // establish it here rather than trusting whatever state the last sibling left,
  // then wait for both readers to reflect it (their 60s caches may still hold a
  // 404 for the token an earlier run withdrew).
  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    reseedCorpus();
    await awaitCorpusOnReader(INCUMBENT_URL, 'incumbent reader');
    await awaitCorpusOnReader(WORKER_URL, 'rewritten Worker');
  }, 120_000);

  itLive(
    'PLAT-015 AC-1: record captures identity and attributes the serving worker from x-holocron-cache',
    async () => {
      // --- record from the incumbent reader (CLI, tokens over stdin) ---
      const legacyPath = resolve(TMP_DIR, 'ac1-incumbent-baseline.json');
      const legacyRun = runCli(
        [
          'reader:record-circulating-tokens',
          '--reader',
          INCUMBENT_URL,
          '--tokens-stdin',
          '--output',
          legacyPath,
        ],
        { stdin: `${TOKENS.join('\n')}\n` }
      );
      expect(legacyRun.status, `incumbent record failed: ${legacyRun.output.slice(0, 600)}`).toBe(
        0
      );

      const legacySummary = JSON.parse(legacyRun.stdout) as {
        recorded: number;
        missing: number;
        served_by: string;
      };
      expect(legacySummary.recorded).toBe(12);
      expect(legacySummary.missing).toBe(0);
      expect(legacySummary.served_by).toBe('legacy');

      type IdentityRecord = {
        token: string;
        status: number;
        title: string;
        prose_head_sha256: string;
        served_by: string;
      };
      const legacyRecords = (
        JSON.parse(readFileSync(legacyPath, 'utf8')) as { tokens: IdentityRecord[] }
      ).tokens;
      expect(legacyRecords).toHaveLength(12);
      for (const record of legacyRecords) {
        expect(record.status, `${record.token} status`).toBe(200);
        expect(record.served_by, `${record.token} served_by from the incumbent`).toBe('legacy');
        expect(record.title, `${record.token} title must be non-empty`).not.toBe('');
        expect(record.prose_head_sha256, `${record.token} fingerprint must be 64 hex`).toMatch(
          /^[0-9a-f]{64}$/
        );
      }
      const legacyFingerprints = new Set(legacyRecords.map((r) => r.prose_head_sha256));
      expect(
        legacyFingerprints.size,
        'at least 2 distinct prose fingerprints across the twelve'
      ).toBeGreaterThanOrEqual(2);

      // --- record the same twelve from the rewritten Worker ---
      const rewrittenPath = resolve(TMP_DIR, 'ac1-worker-baseline.json');
      const rewrittenRun = runCli(
        [
          'reader:record-circulating-tokens',
          '--reader',
          WORKER_URL,
          '--tokens-stdin',
          '--output',
          rewrittenPath,
        ],
        { stdin: `${TOKENS.join('\n')}\n` }
      );
      expect(
        rewrittenRun.status,
        `rewritten record failed: ${rewrittenRun.output.slice(0, 600)}`
      ).toBe(0);

      const rewrittenRecords = (
        JSON.parse(readFileSync(rewrittenPath, 'utf8')) as {
          tokens: { token: string; title: string; served_by: string }[];
        }
      ).tokens;
      expect(rewrittenRecords).toHaveLength(12);
      for (const record of rewrittenRecords) {
        expect(record.served_by, `${record.token} served_by from the rewritten Worker`).toBe(
          'rewritten'
        );
      }

      // The twelve titles are identical across both readers — 0 differences.
      const titleOf = (records: { token: string; title: string }[]) =>
        new Map(records.map((r) => [r.token, r.title]));
      const legacyTitles = titleOf(legacyRecords);
      const differingTitles = rewrittenRecords.filter((r) => legacyTitles.get(r.token) !== r.title);
      expect(
        differingTitles,
        `titles diverged across the renderer change: ${differingTitles
          .map((r) => `${r.token}: ${String(legacyTitles.get(r.token))} != ${r.title}`)
          .join('; ')}`
      ).toEqual([]);

      // --- TC-3: --from-zone-baseline consumes gate step 17's shape verbatim ---
      const zonePath = resolve(TMP_DIR, 'zone-baseline.json');
      writeFileSync(
        zonePath,
        `${JSON.stringify({ tokens: TOKENS, gateToken: 'share-e2e-figures' }, null, 2)}\n`
      );
      const zoneOutPath = resolve(TMP_DIR, 'ac1-zone-baseline-out.json');
      const zoneRun = runCli([
        'reader:record-circulating-tokens',
        '--reader',
        INCUMBENT_URL,
        '--from-zone-baseline',
        zonePath,
        '--output',
        zoneOutPath,
      ]);
      expect(zoneRun.status, `zone-baseline record failed: ${zoneRun.output.slice(0, 600)}`).toBe(
        0
      );
      const zoneBaseline = JSON.parse(readFileSync(zoneOutPath, 'utf8')) as {
        recorded: number;
        missing: number;
        tokens: { token: string }[];
      };
      expect(zoneBaseline.recorded).toBe(12);
      expect(zoneBaseline.missing).toBe(0);
      expect(zoneBaseline.tokens.map((r) => r.token).sort()).toEqual([...TOKENS].sort());
    },
    120_000
  );

  itLive(
    'PLAT-015 AC-2: verify compares an incumbent baseline against the rewritten reader and detects a withdrawn token',
    async () => {
      const baselinePath = resolve(TMP_DIR, 'ac2-incumbent-baseline.json');
      const recordRun = runCli(
        [
          'reader:record-circulating-tokens',
          '--reader',
          INCUMBENT_URL,
          '--tokens-stdin',
          '--output',
          baselinePath,
        ],
        { stdin: `${TOKENS.join('\n')}\n` }
      );
      expect(recordRun.status, `record failed: ${recordRun.output.slice(0, 400)}`).toBe(0);
      const beforeSha = fileSha256(baselinePath);

      // --- 12/12 matched against the rewritten Worker, baseline untouched ---
      const verifyRun = runCli([
        'reader:verify-circulating-tokens',
        '--reader',
        WORKER_URL,
        '--baseline',
        baselinePath,
        '--json',
      ]);
      expect(verifyRun.status, `verify failed: ${verifyRun.output.slice(0, 600)}`).toBe(0);
      const verifyOut = JSON.parse(verifyRun.stdout) as {
        compared: number;
        matched: number;
        mismatched: number;
        baseline_rewritten: boolean;
        served_by: string;
      };
      expect(verifyOut.compared).toBe(12);
      expect(verifyOut.matched).toBe(12);
      expect(verifyOut.mismatched).toBe(0);
      expect(verifyOut.baseline_rewritten).toBe(false);
      expect(verifyOut.served_by).toBe('rewritten');
      expect(fileSha256(baselinePath), 'baseline must stay byte-identical through verify').toBe(
        beforeSha
      );

      // --- one REAL withdrawal through the real MCP gateway ---
      await withdrawToken(WITHDRAW_TOKEN);
      try {
        // Wait until the rewritten Worker actually serves the withdrawn token
        // a 404 on the wire — a bounded poll, never a blind sleep. The 60s
        // public cache expiring is not sufficient (review observed a stale
        // re-render 200 past the edge TTL), and a sibling suite can re-seed
        // the shared corpus mid-window; both surface here as a NAMED failure.
        await awaitTokenGoneFromReader(WORKER_URL, WITHDRAW_TOKEN, 180_000);
        // The corpus is shared — pin the withdrawal itself immediately before
        // re-verifying so a sibling re-seed fails loudly, not as matched: 12.
        await assertDocumentStillWithdrawn(WITHDRAW_TOKEN);

        const reverifyRun = runCli([
          'reader:verify-circulating-tokens',
          '--reader',
          WORKER_URL,
          '--baseline',
          baselinePath,
          '--json',
        ]);
        expect(reverifyRun.status, 'a mismatched verify run must exit nonzero').toBe(1);
        const reverifyOut = JSON.parse(reverifyRun.stdout) as {
          compared: number;
          matched: number;
          mismatched: number;
          baseline_rewritten: boolean;
          results: { token: string; outcome: string; reason?: string }[];
        };
        expect(reverifyOut.matched).toBe(11);
        expect(reverifyOut.mismatched).toBe(1);
        expect(reverifyOut.baseline_rewritten).toBe(false);
        const mismatch = reverifyOut.results.find((r) => r.outcome !== 'matched');
        expect(mismatch?.token, 'the mismatch must name the withdrawn token').toBe(WITHDRAW_TOKEN);
        expect(mismatch?.reason).toBe('TOKEN_NOT_FOUND');
        expect(fileSha256(baselinePath), 'baseline still byte-identical after the mismatch').toBe(
          beforeSha
        );
      } finally {
        // The corpus is shared across the sprint — restore the twelve public
        // tokens so READ06-001 and the human gate find the seeded state.
        reseedCorpus();
      }
    },
    300_000
  );

  itLive(
    'PLAT-015 AC-3: verify refuses an absent, corrupt, or same-server baseline',
    async () => {
      // --- same-server: a baseline recorded FROM the rewritten Worker cannot
      // verify against that same Worker — the before/after axis is structural.
      const sameServerPath = resolve(TMP_DIR, 'ac3-worker-baseline.json');
      const recordRun = runCli(
        [
          'reader:record-circulating-tokens',
          '--reader',
          WORKER_URL,
          '--tokens-stdin',
          '--output',
          sameServerPath,
        ],
        { stdin: 'share-e2e-figures\n' }
      );
      expect(recordRun.status, `record failed: ${recordRun.output.slice(0, 400)}`).toBe(0);

      const sameServerRun = runCli([
        'reader:verify-circulating-tokens',
        '--reader',
        WORKER_URL,
        '--baseline',
        sameServerPath,
        '--json',
      ]);
      expect(sameServerRun.status, 'same-server verify must exit 1').toBe(1);
      expect(sameServerRun.output).toContain('BASELINE_SAME_SERVER');
      // The message names BOTH served_by values (baseline's and reader's).
      const mentions = sameServerRun.output.match(/served_by=rewritten/g) ?? [];
      expect(mentions.length, 'message must name both served_by values').toBeGreaterThanOrEqual(2);
      // Zero matches reported — the guard fires before any comparison.
      expect(sameServerRun.output).not.toMatch(/"matched":\s*[1-9]/);

      // --- missing baseline: exits 1 naming the exact path ---
      const absentPath = resolve(TMP_DIR, 'ac3-no-such-baseline.json');
      rmSync(absentPath, { force: true });
      const absentRun = runCli([
        'reader:verify-circulating-tokens',
        '--reader',
        WORKER_URL,
        '--baseline',
        absentPath,
        '--json',
      ]);
      expect(absentRun.status, 'absent baseline must exit 1').toBe(1);
      expect(absentRun.output).toContain('BASELINE_MISSING');
      expect(absentRun.output).toContain(absentPath);

      // --- corrupt baseline: literal 'not json' exits 1 with BASELINE_CORRUPT ---
      const corruptPath = resolve(TMP_DIR, 'ac3-corrupt-baseline.json');
      writeFileSync(corruptPath, 'not json');
      const corruptRun = runCli([
        'reader:verify-circulating-tokens',
        '--reader',
        WORKER_URL,
        '--baseline',
        corruptPath,
        '--json',
      ]);
      expect(corruptRun.status, 'corrupt baseline must exit 1').toBe(1);
      expect(corruptRun.output).toContain('BASELINE_CORRUPT');

      // Two distinct named error codes across the last two runs.
      expect(absentRun.output).not.toContain('BASELINE_CORRUPT');
      expect(corruptRun.output).not.toContain('BASELINE_MISSING');
    },
    90_000
  );

  itLive(
    'PLAT-015 AC-4: the error vocabulary is closed and carries no length-based diagnosis',
    async () => {
      // --- the exported error-code set is exactly the six named codes ---
      expect([...CIRCULATING_TOKEN_ERROR_CODES].sort()).toEqual(
        [
          'ORIGIN_UNREACHABLE',
          'TOKEN_NOT_FOUND',
          'IDENTITY_MISMATCH',
          'BASELINE_MISSING',
          'BASELINE_CORRUPT',
          'BASELINE_SAME_SERVER',
        ].sort()
      );
      expect(new Set(CIRCULATING_TOKEN_ERROR_CODES).size).toBe(6);

      // --- a genuinely closed local port is a real TCP refusal ---
      const port = await closedPort();
      const closedRun = runCli(
        [
          'reader:record-circulating-tokens',
          '--reader',
          `http://127.0.0.1:${port}`,
          '--tokens-stdin',
          '--output',
          resolve(TMP_DIR, 'ac4-closed-port-baseline.json'),
        ],
        { stdin: 'share-e2e-figures\n' }
      );
      expect(closedRun.status, 'unreachable reader must exit 1').toBe(1);
      expect(closedRun.output).toContain('ORIGIN_UNREACHABLE');
      expect(
        closedRun.output,
        'an unreachable origin must never be conflated with a dead link'
      ).not.toContain('TOKEN_NOT_FOUND');

      // --- credential-blindness: the module source inspects no credential ---
      const moduleSource = readFileSync(
        resolve(REPO_ROOT, 'packages/platform/src/web/circulating-tokens.ts'),
        'utf8'
      );
      expect(
        moduleSource,
        'the module must never mention credentials or CF Access headers'
      ).not.toMatch(/credential|CF-Access|cf_access/i);
      expect(
        moduleSource,
        'no code path may reason about a secret value or its length/format'
      ).not.toMatch(/secret/i);
    },
    60_000
  );
});
