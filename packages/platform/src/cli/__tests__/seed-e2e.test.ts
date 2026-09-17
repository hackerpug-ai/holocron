/**
 * DEPENDENCY-S24-E2E-SUBSTRATE AC-1 — seed:e2e --reset (real CLI + Postgres).
 *
 * Seeds conversations, documents, feed items, subscriptions, research, and assimilation plans
 * matching the Zero-published Postgres surface. Refuse prod; idempotent with --reset.
 *
 * Run:
 *   PLATFORM_IT=1 pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type LiveService, startLiveService } from '../../../tests/integration/service/harness';
import { createSql, type Sql } from '../../db/client';
import { DANGEROUS_PROD_DB_OVERRIDE_ENV } from '../../db/connection';
import {
  E2E_LONG_FORM_GATE_HEADING,
  E2E_LONG_FORM_GATE_HEADING_SLUG,
} from '../../db/fixtures/long-form-gate-heading';
import {
  SEARCH_CORPUS_CATEGORY_VALUES,
  SEARCH_CORPUS_DOCUMENTS,
  SEARCH_CORPUS_NEIGHBOR_N,
  SEARCH_CORPUS_PARAPHRASE_NS,
  SEARCH_CORPUS_PUBLIC_NS,
  SEARCH_CORPUS_QUERY_WORDS,
  SEARCH_CORPUS_SENTENCE,
  searchCorpusFacets,
} from '../../db/fixtures/search-corpus';
import {
  assertSearchCorpusFacetWorld,
  E2E_CIRCULATING_SHARE_TOKENS,
  E2E_DOCUMENT_CATEGORIES,
  E2E_DOCUMENT_COUNT,
  E2E_LONG_FORM_CITATION_SOURCE_URL,
  E2E_LONG_FORM_DOCUMENT,
  E2E_RETOKENED_SHARE_TOKENS,
  E2E_REVOKED_SHARE_TOKEN,
  E2E_SEED_VERSION,
  e2eDerivedShareToken,
  e2eDerivedTitle,
} from '../../db/seed-e2e';
import { PLATFORM_IT, REPO_ROOT, runHolo } from './fixtures/harness';

const itLive = PLATFORM_IT ? it : it.skip;

const NONPROD_URL = process.env.DATABASE_URL?.includes('holocron_nonprod')
  ? process.env.DATABASE_URL
  : 'postgres://127.0.0.1:5432/holocron_nonprod';

function psqlCount(table: string): number {
  const r = spawnSync(
    'psql',
    [NONPROD_URL, '-t', '-A', '-c', `SELECT count(*)::int FROM ${table}`],
    { encoding: 'utf8', timeout: 15_000 }
  );
  if (r.status !== 0) return -1;
  const n = Number((r.stdout ?? '').trim());
  return Number.isFinite(n) ? n : -1;
}

function psqlDistinctCategories(): number {
  const r = spawnSync(
    'psql',
    [
      NONPROD_URL,
      '-t',
      '-A',
      '-c',
      `SELECT count(DISTINCT category)::int FROM documents WHERE category IS NOT NULL`,
    ],
    { encoding: 'utf8', timeout: 15_000 }
  );
  if (r.status !== 0) return -1;
  const n = Number((r.stdout ?? '').trim());
  return Number.isFinite(n) ? n : -1;
}

describe('AC-1: holo seed:e2e --reset (real CLI + Postgres)', () => {
  it('command is registered (not unknown) and help mentions seed:e2e', () => {
    const help = runHolo(['--help']);
    expect(help.combined, 'help must document seed:e2e').toMatch(/seed:e2e/);
  });

  itLive(
    'seed:e2e --reset seeds conversations, documents, feed items, and subscription content',
    () => {
      const first = runHolo(['seed:e2e', '--reset', '--json'], {
        env: { DATABASE_URL: NONPROD_URL, HOLO_ALLOW_PROD_SEED: undefined },
        timeoutMs: 120_000,
      });
      expect(first.status, `seed:e2e must exit 0: ${first.combined}`).toBe(0);
      expect(first.combined).not.toMatch(/unknown command/i);

      const body = first.stdout.includes('{')
        ? first.stdout.slice(first.stdout.indexOf('{'))
        : first.stdout;
      const parsed = JSON.parse(body) as {
        ok?: boolean;
        conversations?: number;
        documents?: number;
        feed_items?: number;
        messages?: number;
        categories?: number;
        subscription_sources?: number;
        subscription_content?: number;
        research_sessions?: number;
        research_iterations?: number;
        assimilation_sessions?: number;
        document_assets?: number;
        seed_fingerprint?: string;
      };
      expect(parsed.ok, first.combined).toBe(true);
      expect(
        parsed.conversations,
        'must seed 3 drawer conversations + Streaming + the reference conversation'
      ).toBe(5);
      expect(parsed.documents, 'must seed 19 documents').toBe(19);
      expect(parsed.feed_items, 'must seed 5 feed items').toBe(5);
      expect(parsed.subscription_sources, 'must seed 4 subscription sources').toBe(4);
      expect(parsed.subscription_content, 'must seed 4 researched subscription rows').toBe(4);
      expect(
        parsed.research_sessions,
        'must seed active, completed, and saved-document research'
      ).toBe(3);
      expect(parsed.research_iterations, 'must seed research progress').toBe(5);
      expect(parsed.assimilation_sessions, 'must seed 3 pending review plans').toBe(3);
      // PLAT-002/PLAT-014: the report must carry the joined asset count
      // (3 figure rows on document 12 + 3 legacy rows on document 7).
      expect(parsed.document_assets, 'must attach 6 document_assets rows (figures + legacy)').toBe(
        6
      );
      expect((parsed.messages ?? 0) >= 3, 'each conversation needs ≥1 message').toBe(true);
      expect((parsed.categories ?? 0) >= 3, 'documents must span multiple categories').toBe(true);

      // Live Postgres counts (not JSON self-report alone)
      expect(psqlCount('conversations')).toBe(5);
      expect(psqlCount('chat_messages')).toBeGreaterThanOrEqual(3);
      expect(psqlCount('documents')).toBe(19);
      expect(psqlCount('feed_items')).toBe(5);
      expect(psqlCount('subscription_sources')).toBe(4);
      expect(psqlCount('subscription_content')).toBe(4);
      expect(psqlCount('research_sessions')).toBe(3);
      expect(psqlCount('research_iterations')).toBe(5);
      expect(psqlCount('assimilation_sessions')).toBe(3);
      expect(psqlDistinctCategories()).toBeGreaterThanOrEqual(3);

      // Idempotent: second --reset yields same fingerprint + counts
      const second = runHolo(['seed:e2e', '--reset', '--json'], {
        env: { DATABASE_URL: NONPROD_URL },
        timeoutMs: 120_000,
      });
      expect(second.status, second.combined).toBe(0);
      const body2 = second.stdout.includes('{')
        ? second.stdout.slice(second.stdout.indexOf('{'))
        : second.stdout;
      const parsed2 = JSON.parse(body2) as {
        seed_fingerprint?: string;
        ok?: boolean;
        document_assets?: number;
      };
      expect(parsed2.ok).toBe(true);
      expect(parsed2.document_assets, 'second reset still reports 6 document_assets rows').toBe(6);
      expect(parsed2.seed_fingerprint).toBe(parsed.seed_fingerprint);
      expect(psqlCount('conversations')).toBe(5);
      expect(psqlCount('documents')).toBe(19);
      expect(psqlCount('feed_items')).toBe(5);
      expect(psqlCount('subscription_sources')).toBe(4);
      expect(psqlCount('subscription_content')).toBe(4);
      expect(psqlCount('research_sessions')).toBe(3);
      expect(psqlCount('research_iterations')).toBe(5);
      expect(psqlCount('assimilation_sessions')).toBe(3);
    },
    180_000
  );

  itLive('seed:e2e refuses production-like DATABASE_URL', () => {
    const r = runHolo(['seed:e2e', '--reset', '--json'], {
      env: {
        DATABASE_URL: 'postgres://127.0.0.1:5432/holocron',
        HOLO_ALLOW_PROD_SEED: undefined,
      },
      timeoutMs: 30_000,
    });
    expect(r.status, `must fail closed on prod: ${r.combined}`).not.toBe(0);
    expect(r.combined).toMatch(/refus|prod/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PLAT-001 — retoken seeded documents 10, 11 and 12; frozen comparator alone.
// Real seed:e2e CLI + real Postgres assertions only (no mocked clients).
// ─────────────────────────────────────────────────────────────────────────────

const PLAT001_DOC1_ID = '00000000-0000-4000-8000-b00000000001';
const PLAT001_DOC10_ID = '00000000-0000-4000-8000-b0000000000a';
const PLAT001_DOC11_ID = '00000000-0000-4000-8000-b0000000000b';
const PLAT001_DOC12_ID = '00000000-0000-4000-8000-b0000000000c';

/** Sprint 01 committed reader fixtures + the frozen Sprint 29 comparator. */
const PLAT001_DOC10_TOKEN = 'mcp-00000000-0000-4000-8000-b0000000000a';
const PLAT001_DOC11_TOKEN = 'share-e2e-plain';
const PLAT001_DOC12_TOKEN = 'share-e2e-figures';
const PLAT001_FROZEN_COMPARATOR_TOKEN = 'e2e-share-token-00000000-0000-4000-8000-000000000001';
const PLAT001_COMPARATOR_FIXTURE = resolve(
  REPO_ROOT,
  'packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json'
);

/**
 * PLAT-014 — the live share-e2e% token set: the exported circulating corpus's
 * share-e2e% members plus the revocable fixture. Derived from the seed module
 * exports — never a hand-written list — so every share-e2e% enumeration in
 * this file retires onto ONE derivation.
 */
const READABLE_SHARE_E2E_TOKENS = [
  ...E2E_CIRCULATING_SHARE_TOKENS.filter((token) => token.startsWith('share-e2e')),
  E2E_REVOKED_SHARE_TOKEN,
].sort();

type SeedE2eReport = {
  ok?: boolean;
  database?: string;
  seed_fingerprint?: string;
  documents?: number;
  document_assets?: number;
  reset?: boolean;
  errors?: string[];
};

/** Single-value psql query against the configured non-production database. */
function psqlScalar(query: string): string | null {
  const r = spawnSync('psql', [NONPROD_URL, '-t', '-A', '-c', query], {
    encoding: 'utf8',
    timeout: 15_000,
  });
  if (r.status !== 0) return null;
  return (r.stdout ?? '').trim();
}

/** Run the REAL seed:e2e CLI with --reset --json and parse its stdout report. */
function seedE2eResetJson(): { status: number | null; report: SeedE2eReport; combined: string } {
  const r = runHolo(['seed:e2e', '--reset', '--json'], {
    env: { DATABASE_URL: NONPROD_URL, HOLO_ALLOW_PROD_SEED: undefined },
    timeoutMs: 120_000,
  });
  const body = r.stdout.includes('{') ? r.stdout.slice(r.stdout.indexOf('{')) : r.stdout;
  return { status: r.status, report: JSON.parse(body) as SeedE2eReport, combined: r.combined };
}

/** Query one seeded document's share_token by its deterministic id. */
function shareTokenFor(docUuid: string): string | null {
  return psqlScalar(`SELECT share_token FROM documents WHERE id = '${docUuid}'::uuid`);
}

/** Count documents rows carrying one exact token (retoken must UPDATE, not INSERT). */
function tokenRowCount(token: string): number {
  const v = psqlScalar(`SELECT count(*)::int FROM documents WHERE share_token = '${token}'`);
  return v === null ? -1 : Number(v);
}

describe('PLAT-001: retoken documents 10/11/12 — frozen cutover comparator untouched', () => {
  itLive(
    'PLAT-001 AC-1: documents 10, 11 and 12 hold the exact production-shape, plain and figures tokens',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);
      expect(report.documents, 'corpus must grow to 19 documents').toBe(19);

      // db_query evidence: token per deterministic document id
      expect(shareTokenFor(PLAT001_DOC10_ID), 'document 10 token').toBe(PLAT001_DOC10_TOKEN);
      expect(shareTokenFor(PLAT001_DOC11_ID), 'document 11 token').toBe(PLAT001_DOC11_TOKEN);
      expect(shareTokenFor(PLAT001_DOC12_ID), 'document 12 token').toBe(PLAT001_DOC12_TOKEN);

      // each exact token occurs exactly once (retoken is an UPDATE, never INSERT)
      expect(tokenRowCount(PLAT001_DOC10_TOKEN), 'doc-10 token count').toBe(1);
      expect(tokenRowCount(PLAT001_DOC11_TOKEN), 'doc-11 token count').toBe(1);
      expect(tokenRowCount(PLAT001_DOC12_TOKEN), 'doc-12 token count').toBe(1);

      // must_not_observe: empty token / obsolete e2e-share-token- prefix on targets
      for (const id of [PLAT001_DOC10_ID, PLAT001_DOC11_ID, PLAT001_DOC12_ID]) {
        const token = shareTokenFor(id);
        expect(token, `document ${id} share_token must be nonempty`).toBeTruthy();
        expect(
          token ?? '',
          `document ${id} must drop the obsolete e2e-share-token- prefix`
        ).not.toMatch(/^e2e-share-token-/);
      }
    },
    180_000
  );

  itLive(
    'PLAT-001 AC-2: document 1 keeps the exact frozen comparator token pinned by the committed Sprint 29 artifact',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      // file_artifact evidence: READ the committed comparator fixture (never rewrite it)
      const comparator = JSON.parse(readFileSync(PLAT001_COMPARATOR_FIXTURE, 'utf8')) as {
        shareToken?: string;
      };
      expect(comparator.shareToken, 'committed comparator token').toBe(
        PLAT001_FROZEN_COMPARATOR_TOKEN
      );

      // the live Postgres row must match the frozen token byte-for-byte, count 1
      expect(shareTokenFor(PLAT001_DOC1_ID), 'document 1 token in Postgres').toBe(
        PLAT001_FROZEN_COMPARATOR_TOKEN
      );
      expect(tokenRowCount(PLAT001_FROZEN_COMPARATOR_TOKEN), 'frozen comparator row count').toBe(1);
    },
    180_000
  );

  itLive(
    'PLAT-001 AC-3: corpus keeps 19 documents and exactly the readable share-e2e tokens',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      const documentCount = psqlScalar('SELECT count(*)::int FROM documents');
      expect(documentCount, 'SELECT count(*) FROM documents').toBe('19');

      const readableTokens = psqlScalar(
        `SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY share_token`
      );
      // PLAT-014: the enumeration retires onto the ONE derivation — the
      // exported circulating corpus's share-e2e% members + the revoked token.
      expect(readableTokens?.split('\n'), 'ordered share-e2e% tokens').toEqual(
        READABLE_SHARE_E2E_TOKENS
      );
    },
    180_000
  );

  itLive(
    'PLAT-001 AC-4: a second reset seed converges to the same token matrix, count and fingerprint',
    () => {
      const first = seedE2eResetJson();
      expect(first.status, `first seed:e2e must exit 0: ${first.combined}`).toBe(0);
      expect(first.report.ok, first.combined).toBe(true);

      const firstMatrix = [
        shareTokenFor(PLAT001_DOC1_ID),
        shareTokenFor(PLAT001_DOC10_ID),
        shareTokenFor(PLAT001_DOC11_ID),
        shareTokenFor(PLAT001_DOC12_ID),
      ];

      const second = seedE2eResetJson();
      expect(second.status, `second seed:e2e must exit 0: ${second.combined}`).toBe(0);
      expect(second.report.ok, second.combined).toBe(true);

      // both reports: 19 documents, same nonempty seed_fingerprint
      expect(first.report.documents, 'first report document count').toBe(19);
      expect(second.report.documents, 'second report document count').toBe(19);
      expect(first.report.seed_fingerprint, 'first fingerprint must be nonempty').toBeTruthy();
      expect(second.report.seed_fingerprint, 'second fingerprint must be nonempty').toBeTruthy();
      expect(second.report.seed_fingerprint, 'fingerprints must match across reset runs').toBe(
        first.report.seed_fingerprint
      );

      // same 4 exact tokens for documents 1, 10, 11 and 12 after the second reset
      const secondMatrix = [
        shareTokenFor(PLAT001_DOC1_ID),
        shareTokenFor(PLAT001_DOC10_ID),
        shareTokenFor(PLAT001_DOC11_ID),
        shareTokenFor(PLAT001_DOC12_ID),
      ];
      expect(secondMatrix, 'token matrix must be identical across reset runs').toEqual(firstMatrix);
      expect(secondMatrix, 'exact retoken matrix').toEqual([
        PLAT001_FROZEN_COMPARATOR_TOKEN,
        PLAT001_DOC10_TOKEN,
        PLAT001_DOC11_TOKEN,
        PLAT001_DOC12_TOKEN,
      ]);

      // no duplicate rows for any exact target token
      for (const token of secondMatrix) {
        expect(tokenRowCount(token ?? ''), `token ${token} must occur exactly once`).toBe(1);
      }
    },
    240_000
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// FIX-FIXTURE-REMOTE — every figure URL seeded into document 12 must resolve
// to real image bytes through the real serving path. RED-first: against the
// current seed the two absolute figures point at the dead host
// https://example.com/e2e-figures/*.png, so the fetch assertions fail. GREEN
// once the seed resolves them to the origin's own unauthenticated asset route
// (/article/share-e2e-figures/assets/:fileObjectId) for real committed bytes.
//
// Every layer is real, none mocked:
//   - database → throwaway Postgres database (never holocron_nonprod), seeded
//     twice through the REAL `holo seed:e2e --reset --json` CLI subprocess
//   - origin   → real platform service child (startLiveService) on an
//     ephemeral loopback port, with HOLO_E2E_ORIGIN_BASE_URL pointing the
//     seeded absolute figure URLs at exactly that origin
//   - bytes    → real HTTP GETs compared against the committed PNG fixtures
//
// Run (per AC):
//   PLATFORM_IT=1 pnpm vitest run --project live \\
//     packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'FIX-FIXTURE-REMOTE'
// ─────────────────────────────────────────────────────────────────────────────

// REDHAT follow-up: the 2026-09-06 seed allowlist (/^holocron_(nonprod|test)/, seed.ts)
// landed after this fixture DB was named and began refusing it — rename into the
// holocron_test* allowlist band instead of weakening the guard.
const SEEDFIX_DB = 'holocron_test_seedfix_figures';
const SEEDFIX_EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FIX-FIXTURE-REMOTE');
const SEEDFIX_BLOB_ROOT = resolve(SEEDFIX_EVIDENCE_DIR, 'blob-root');
const SEEDFIX_TOKEN = 'share-e2e-figures';
const SEEDFIX_DOC12_ID = '00000000-0000-4000-8000-b0000000000c';

const SEEDFIX_FIXTURE_FILES = [
  'e2e-chart-2400x1600.png',
  'e2e-figure-a-1200x800.png',
  'e2e-figure-b-1200x800.png',
] as const;

function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function seedfixDbUrl(): string {
  const u = new URL(NONPROD_URL);
  u.pathname = `/${SEEDFIX_DB}`;
  return u.toString();
}

function seedfixAdminUrl(): string {
  const u = new URL(NONPROD_URL);
  u.pathname = '/postgres';
  return u.toString();
}

async function dropAndCreateSeedfixDb(): Promise<void> {
  const admin = createSql(seedfixAdminUrl());
  try {
    await admin.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = '${SEEDFIX_DB}' AND pid <> pg_backend_pid()`
    );
    await admin.unsafe(`DROP DATABASE IF EXISTS ${SEEDFIX_DB}`);
    await admin.unsafe(`CREATE DATABASE ${SEEDFIX_DB}`);
  } finally {
    await admin.end({ timeout: 5 });
  }
}

async function dropSeedfixDb(): Promise<void> {
  const admin = createSql(seedfixAdminUrl());
  try {
    await admin.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = '${SEEDFIX_DB}' AND pid <> pg_backend_pid()`
    );
    await admin.unsafe(`DROP DATABASE IF EXISTS ${SEEDFIX_DB}`);
  } finally {
    await admin.end({ timeout: 5 });
  }
}

describe('FIX-FIXTURE-REMOTE: all 5 seeded figure URLs resolve through the real origin', () => {
  let sql: Sql | undefined;
  let service: LiveService | undefined;
  let doc12Content = '';

  /** Narrow the beforeAll-started live origin inside live tests. */
  function requireService(): LiveService {
    if (!service) throw new Error('live origin missing (beforeAll must run with PLATFORM_IT=1)');
    return service;
  }

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    rmSync(SEEDFIX_BLOB_ROOT, { recursive: true, force: true });
    mkdirSync(SEEDFIX_BLOB_ROOT, { recursive: true });
    await dropAndCreateSeedfixDb();

    const seedfixUrl = seedfixDbUrl();
    const seedEnv = (originBase: string) => ({
      DATABASE_URL: seedfixUrl,
      HOLO_BLOB_ROOT: SEEDFIX_BLOB_ROOT,
      HOLO_E2E_ORIGIN_BASE_URL: originBase,
      HOLO_ALLOW_PROD_SEED: undefined,
    });

    // Seed #1 — real CLI applies migrations to the throwaway DB and seeds it.
    // The origin base is a placeholder; only migrations + row counts matter.
    const first = runHolo(['seed:e2e', '--reset', '--json'], {
      env: seedEnv('http://127.0.0.1:9'),
      timeoutMs: 120_000,
    });
    expect(first.status, `seed:e2e #1 must exit 0: ${first.combined}`).toBe(0);
    expect(first.combined).not.toMatch(/unknown command/i);

    // Real origin on an ephemeral loopback port against the throwaway DB.
    // The /article routes fail closed to holocron_nonprod by name; the
    // dangerous-override env — scoped to THIS child process only, and aimed
    // at a throwaway database, never production — is the sanctioned way to
    // serve a differently-named database.
    service = await startLiveService({
      databaseUrl: seedfixUrl,
      extraEnv: {
        HOLO_BLOB_ROOT: SEEDFIX_BLOB_ROOT,
        [DANGEROUS_PROD_DB_OVERRIDE_ENV]: '1',
      },
    });

    // Seed #2 — reset re-seed so the absolute figure URLs point at THIS live
    // origin, exactly the URLs a reader of the document will fetch.
    const second = runHolo(['seed:e2e', '--reset', '--json'], {
      env: seedEnv(service.baseUrl),
      timeoutMs: 120_000,
    });
    expect(second.status, `seed:e2e #2 must exit 0: ${second.combined}`).toBe(0);
    expect(second.combined).not.toMatch(/unknown command/i);

    sql = createSql(seedfixUrl);
    const rows = await sql<{ content: string }[]>`
      SELECT content FROM documents WHERE id = ${SEEDFIX_DOC12_ID}::uuid
    `;
    doc12Content = rows[0]?.content ?? '';
    expect(doc12Content, 'document 12 content must be seeded').toContain('## Figure evidence');
  }, 300_000);

  afterAll(async () => {
    const teardown = async () => {
      await service?.stop();
      await sql?.end({ timeout: 5 });
      if (PLATFORM_IT) await dropSeedfixDb();
    };
    // Bounded teardown: a wedged stop/end/drop must never fail an otherwise
    // green suite. The next run's dropAndCreateSeedfixDb() terminates stray
    // backends and recreates the throwaway DB, so a lost race self-heals.
    await Promise.race([teardown(), new Promise((resolve) => setTimeout(resolve, 30_000))]);
  }, 45_000);

  itLive(
    'document 12 carries 3 document-relative + 2 origin-absolute figures and every URL serves real PNG bytes',
    async () => {
      const live = requireService();

      // Parse the seeded markdown the same way the PLAT-002 service test does.
      // FIX-SEED-ASSET-PATHS: document-relative sources are BARE fileObjectIds —
      // the web reader's resolveAssetSrc joins any relative src onto
      // /d/<token>/assets, so an "assets/"-prefixed src would double into
      // /d/<token>/assets/assets/<id> and 404.
      const imageNodes = [...doc12Content.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g)];
      const local = imageNodes.filter((n) => (n[2] ?? '') && !/^https?:\/\//.test(n[2] ?? ''));
      const remote = imageNodes.filter((n) => /^https?:\/\//.test(n[2] ?? ''));

      // The #wide full-bleed marker must remain authored exactly once, on a
      // document-relative figure (the one data-full-bleed figure).
      const wideNodes = imageNodes.filter((n) => (n[3] ?? '').includes('#wide'));
      expect(wideNodes.length, 'exactly one #wide full-bleed figure').toBe(1);
      expect(
        wideNodes.every((n) => local.includes(n)),
        'the #wide figure must be the document-relative chart'
      ).toBe(true);

      // FIX-SEED-ASSET-PATHS teeth: no figure src may carry the doubling
      // "assets/" prefix; document-relative srcs must be bare UUIDs.
      expect(
        imageNodes.filter((n) => (n[2] ?? '').startsWith('assets/')).map((n) => n[2] ?? ''),
        'no figure src may begin "assets/"'
      ).toEqual([]);

      expect(imageNodes.length, 'five captioned figures in total').toBe(5);
      expect(local.length, 'three document-relative blob figures').toBe(3);
      expect(remote.length, 'two absolute-URL figures').toBe(2);

      // Committed fixture digests: every resolved figure must be real bytes.
      const fixtureDigests = new Set(
        SEEDFIX_FIXTURE_FILES.map((name) =>
          sha256Hex(readFileSync(join(REPO_ROOT, 'packages/platform/src/db/fixtures', name)))
        )
      );

      // Resolve + fetch every figure URL through the real serving path:
      //   document-relative bare <id>   → origin /article/:token/assets/:id
      //     (exactly what resolveAssetSrc produces from a bare src against
      //      the reader's /d/<token>/assets base)
      //   absolute URLs                 → fetched verbatim, exactly as the
      //                                   reader's resolveAssetSrc passes them
      // Collect all results FIRST so the evidence report exists even on RED.
      const results: Array<{
        destination: string;
        resolvedUrl: string;
        kind: 'local' | 'remote';
        error?: string;
        status?: number;
        contentType?: string;
        sha256?: string;
        byteLength?: number;
      }> = [];

      for (const node of [...local, ...remote]) {
        const destination = node[2] ?? '';
        const kind = /^https?:\/\//.test(destination) ? 'remote' : 'local';
        const resolvedUrl =
          kind === 'local'
            ? `${live.baseUrl}/article/${SEEDFIX_TOKEN}/assets/${destination}`
            : destination;
        try {
          const res = await fetch(resolvedUrl, { signal: AbortSignal.timeout(15_000) });
          const body = Buffer.from(await res.arrayBuffer());
          results.push({
            destination,
            resolvedUrl,
            kind,
            status: res.status,
            contentType: res.headers.get('content-type') ?? '',
            sha256: sha256Hex(body),
            byteLength: body.length,
          });
        } catch (err) {
          results.push({
            destination,
            resolvedUrl,
            kind,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      // Evidence artifacts (RED + GREEN runs both land here).
      mkdirSync(SEEDFIX_EVIDENCE_DIR, { recursive: true });
      writeFileSync(
        join(SEEDFIX_EVIDENCE_DIR, 'figure-resolution-report.json'),
        JSON.stringify(
          {
            task: 'FIX-FIXTURE-REMOTE',
            origin_base: live.baseUrl,
            database: SEEDFIX_DB,
            figure_count: imageNodes.length,
            local_count: local.length,
            remote_count: remote.length,
            results,
          },
          null,
          2
        ),
        'utf8'
      );
      writeFileSync(join(SEEDFIX_EVIDENCE_DIR, 'document12-content.md'), doc12Content, 'utf8');
      for (const [i, r] of results.entries()) {
        if (r.sha256 && r.byteLength) {
          const res = await fetch(r.resolvedUrl, { signal: AbortSignal.timeout(15_000) });
          writeFileSync(
            join(SEEDFIX_EVIDENCE_DIR, `figure-${i + 1}-${r.kind}.png`),
            Buffer.from(await res.arrayBuffer())
          );
        }
      }

      // ── the actual teeth ────────────────────────────────────────────────
      for (const r of results) {
        expect(r.error, `figure ${r.destination} must fetch without error`).toBeUndefined();
        expect(r.status, `figure ${r.destination} HTTP status`).toBe(200);
        expect(
          (r.contentType ?? '').startsWith('image/'),
          `figure ${r.destination} content-type must be an image (got ${r.contentType})`
        ).toBe(true);
        expect(
          fixtureDigests.has(r.sha256 ?? ''),
          `figure ${r.destination} must serve committed fixture bytes`
        ).toBe(true);
      }

      // The two absolute figures must be same-origin with the REAL origin —
      // a dead public host (example.com) fails this even if it served bytes.
      for (const node of remote) {
        const destination = node[2] ?? '';
        expect(
          new URL(destination).origin,
          `absolute figure ${destination} must point at the live origin`
        ).toBe(live.baseUrl);
        expect(
          destination,
          `absolute figure must use the origin's own asset route: ${destination}`
        ).toMatch(
          new RegExp(
            `^${live.baseUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/article/${SEEDFIX_TOKEN}/assets/[0-9a-f-]+$`
          )
        );
      }
    },
    300_000
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// FIX-SEED-ASSET-PATHS — document 12's document-relative figure markdown must
// carry BARE fileObjectId sources. The web reader's resolveAssetSrc joins any
// relative src onto `/d/<token>/assets`, so an `assets/<id>` src doubles into
// `/d/<token>/assets/assets/<id>` → 404 → "(image unavailable)" on all 3 local
// blob figures (WEB-005 review finding; sprint gate steps 12/13/20 demand 5
// LOADED figures).
//
// RED-first: reseed holocron_nonprod through the REAL seed:e2e CLI (explicit
// verbatim DATABASE_URL — never ambient, never a differently-named database,
// never destructive beyond the suite's standard idempotent --reset), boot a
// real origin on an ephemeral loopback port against that same database, fetch
// /article/share-e2e-figures as JSON, and assert no markdown image src begins
// "assets/". RED against the v12 seed; GREEN once the seed emits bare ids.
//
// Run (per AC):
//   PLATFORM_IT=1 DATABASE_URL="postgres://127.0.0.1:5432/holocron_nonprod" \
//     pnpm vitest run --project live \
//     packages/platform/src/cli/__tests__/seed-e2e.test.ts -t 'FIX-SEED-ASSET-PATHS'
// ─────────────────────────────────────────────────────────────────────────────

const SEEDPATH_NONPROD_URL = 'postgres://127.0.0.1:5432/holocron_nonprod';
const SEEDPATH_EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FIX-SEED-ASSET-PATHS');
const SEEDPATH_TOKEN = 'share-e2e-figures';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('FIX-SEED-ASSET-PATHS: document 12 figure markdown uses bare fileObjectId sources', () => {
  let service: LiveService | undefined;
  let seedReport: SeedE2eReport | undefined;

  /** Narrow the beforeAll-started live origin inside live tests. */
  function requireService(): LiveService {
    if (!service) throw new Error('live origin missing (beforeAll must run with PLATFORM_IT=1)');
    return service;
  }

  beforeAll(async () => {
    if (!PLATFORM_IT) return;

    // Reseed holocron_nonprod with the CURRENT seed code. The subprocess env
    // exports the nonprod DATABASE_URL verbatim (explicit name — the article
    // route fails closed to holocron_nonprod by name); HOLO_ALLOW_PROD_SEED is
    // deleted so prod-like targets stay refused. Standard idempotent --reset,
    // the same operation every other suite in this file performs.
    const seed = runHolo(['seed:e2e', '--reset', '--json'], {
      env: { DATABASE_URL: SEEDPATH_NONPROD_URL, HOLO_ALLOW_PROD_SEED: undefined },
      timeoutMs: 120_000,
    });
    expect(seed.status, `seed:e2e must exit 0: ${seed.combined}`).toBe(0);
    const body = seed.stdout.includes('{')
      ? seed.stdout.slice(seed.stdout.indexOf('{'))
      : seed.stdout;
    seedReport = JSON.parse(body) as SeedE2eReport;
    expect(seedReport.ok, seed.combined).toBe(true);

    // Fixture sanity (supervisor-directed): the nonprod corpus must survive the
    // reset with exactly 19 documents and 6 document_assets rows (PLAT-014:
    // document 7 joins the same three file_objects document 12 attaches).
    expect(seedReport.documents, 'nonprod documents after reset').toBe(19);
    expect(seedReport.document_assets, 'nonprod document_assets after reset').toBe(6);

    // Real origin on an ephemeral loopback port against holocron_nonprod — the
    // article route accepts this database BY NAME, no dangerous override.
    service = await startLiveService({ databaseUrl: SEEDPATH_NONPROD_URL });
  }, 300_000);

  afterAll(async () => {
    const teardown = async () => {
      await service?.stop();
    };
    // Bounded teardown: a wedged stop() must never fail an otherwise green
    // suite. The nonprod DB is only ever reset (never dropped) by this suite.
    await Promise.race([teardown(), new Promise((resolve) => setTimeout(resolve, 30_000))]);
  }, 45_000);

  itLive(
    'no markdown image src begins "assets/" — document-relative figures are bare ids on the JSON article',
    async () => {
      const live = requireService();

      const res = await fetch(`${live.baseUrl}/article/${SEEDPATH_TOKEN}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      expect(res.status, 'figures article must be reachable as JSON').toBe(200);
      const article = (await res.json()) as {
        content?: string;
        title?: string;
        updatedAt?: string;
      };
      const content = article.content ?? '';
      expect(content, 'figures document content must be present').toContain('## Figure evidence');

      // REDHAT CHG-006: the served JSON must carry updatedAt durably — the web card's
      // immutable ?v= key falls back to publishedInstant when this column vanishes, so
      // only an assertion HERE fails that removal (unfurl.spec's ?v= presence can't).
      expect(
        article.updatedAt,
        'origin ArticleDoc JSON must project a real updatedAt instant (PLAT-010/CHG-001)'
      ).toMatch(/^20\d{2}-\d{2}-\d{2}T/);

      // Parse the seeded markdown exactly like the PLAT-002 / reader-side
      // consumers do.
      const imageNodes = [...content.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g)];
      expect(imageNodes.length, 'five captioned figures in total').toBe(5);

      // ── THE TEETH (RED against the v12 seed) ────────────────────────────
      // The web reader's resolveAssetSrc joins relative srcs onto
      // /d/<token>/assets; an "assets/"-prefixed src doubles into a 404.
      const prefixed = imageNodes.filter((n) => (n[2] ?? '').startsWith('assets/'));
      expect(
        prefixed.map((n) => n[2] ?? ''),
        'no figure src may begin "assets/" — resolveAssetSrc would double it into /d/<token>/assets/assets/<id>'
      ).toEqual([]);

      // 3 document-relative bare ids + 2 origin-absolute asset-route URLs.
      const relative = imageNodes.filter((n) => (n[2] ?? '') && !/^https?:\/\//.test(n[2] ?? ''));
      const absolute = imageNodes.filter((n) => /^https?:\/\//.test(n[2] ?? ''));
      expect(relative.length, 'three document-relative blob figures').toBe(3);
      expect(absolute.length, 'two origin-absolute figures').toBe(2);

      for (const node of relative) {
        expect(
          node[2] ?? '',
          `relative figure src must be a bare fileObjectId: ${node[2]}`
        ).toMatch(UUID_RE);
      }
      for (const node of absolute) {
        expect(
          node[2] ?? '',
          `absolute figure must use the origin asset route: ${node[2]}`
        ).toMatch(/^https?:\/\/[^/]+\/article\/share-e2e-figures\/assets\/[0-9a-f-]+$/);
      }

      // The #wide full-bleed marker stays authored exactly once, on a
      // document-relative figure.
      const wideNodes = imageNodes.filter((n) => (n[3] ?? '').includes('#wide'));
      expect(wideNodes.length, 'exactly one #wide full-bleed figure').toBe(1);
      expect(
        wideNodes.every((n) => relative.includes(n)),
        'the #wide figure must be a document-relative figure'
      ).toBe(true);

      // Evidence artifacts (RED + GREEN runs both land here).
      mkdirSync(SEEDPATH_EVIDENCE_DIR, { recursive: true });
      writeFileSync(join(SEEDPATH_EVIDENCE_DIR, 'nonprod-article-content.md'), content, 'utf8');
      writeFileSync(
        join(SEEDPATH_EVIDENCE_DIR, 'figure-src-report.json'),
        JSON.stringify(
          {
            task: 'FIX-SEED-ASSET-PATHS',
            origin_base: live.baseUrl,
            database: 'holocron_nonprod',
            seed_fingerprint: seedReport?.seed_fingerprint ?? null,
            documents: seedReport?.documents ?? null,
            document_assets: seedReport?.document_assets ?? null,
            figure_count: imageNodes.length,
            assets_prefixed_srcs: prefixed.map((n) => n[2] ?? ''),
            relative_srcs: relative.map((n) => n[2] ?? ''),
            absolute_srcs: absolute.map((n) => n[2] ?? ''),
          },
          null,
          2
        ),
        'utf8'
      );
    },
    180_000
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// PLAT-005 — committed long-form fixture + the 18-document seed surface.
// Unit tier by ruling (task notes): AC-1..AC-3 assert over the committed
// fixture file bytes; AC-4..AC-5 assert over exported seed-e2e module
// constants. The seed is NEVER executed here — no database, no network, no
// writes. Every behavioural claim about real Postgres rows lives in the
// verification gates (TC-1..TC-9) and in the live suites above.
// ─────────────────────────────────────────────────────────────────────────────

const PLAT005_FIXTURE_PATH = resolve(
  REPO_ROOT,
  'packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md'
);

describe('PLAT-005: committed long-form fixture + 18-document seed constants', () => {
  it('AC-1: fixture body has zero h1 lines and exactly fourteen h2 lines', () => {
    const lines = readFileSync(PLAT005_FIXTURE_PATH, 'utf8').split('\n');
    expect(
      lines.filter((line) => /^# /.test(line)),
      'no h1 lines — the rendered h1 comes from documents.title'
    ).toEqual([]);
    expect(lines.filter((line) => /^## /.test(line)).length, 'exactly fourteen h2 lines').toBe(14);
  });

  it('AC-2: fixture body is at least 4200 words and carries the exact throughput sentence', () => {
    const body = readFileSync(PLAT005_FIXTURE_PATH, 'utf8');
    const wordCount = body.trim().split(/\s+/).length;
    expect(wordCount >= 4200, `at least 4200 words (got ${wordCount})`).toBe(true);
    expect(
      body.includes('Batch size above 32 stops improving throughput on the smaller node'),
      'the exact throughput sentence must appear in the body'
    ).toBe(true);
  });

  it('AC-3: the exported citation source_url occurs exactly once as a markdown link in the fixture body', () => {
    const body = readFileSync(PLAT005_FIXTURE_PATH, 'utf8');
    const link = `(${E2E_LONG_FORM_CITATION_SOURCE_URL})`;
    expect(body.split(link).length - 1, `markdown link ${link} occurs exactly once`).toBe(1);
  });

  it('AC-4: exported constants carry 17 categories and 19 documents with no seed executed', () => {
    expect(E2E_DOCUMENT_CATEGORIES.length, 'category count stays 17').toBe(17);
    expect(E2E_DOCUMENT_COUNT, 'document definition count rises to 19').toBe(19);
  });

  it('PLAT-005 AC-5: derived share tokens are exactly the readable share-e2e fixtures; document 1 keeps the frozen comparator', () => {
    const tokens: string[] = [];
    for (let n = 1; n <= E2E_DOCUMENT_COUNT; n++) {
      tokens.push(e2eDerivedShareToken(n));
    }
    expect(tokens[0], 'document 1 keeps the frozen Sprint 29 comparator token').toBe(
      'e2e-share-token-00000000-0000-4000-8000-000000000001'
    );
    expect(
      tokens.filter((token) => /^share-e2e/.test(token)).sort(),
      'exactly the readable share-e2e tokens, sorted — the ONE derivation (PLAT-014)'
    ).toEqual(READABLE_SHARE_E2E_TOKENS);
    expect(
      E2E_LONG_FORM_DOCUMENT.shareToken,
      'the explicit eighteenth document definition carries the long-form token'
    ).toBe('share-e2e-long');
    expect(E2E_LONG_FORM_DOCUMENT.id, 'document 18 uses the deterministic docId scheme').toBe(
      '00000000-0000-4000-8000-b00000000012'
    );
  });

  it('AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value', () => {
    const lines = readFileSync(PLAT005_FIXTURE_PATH, 'utf8').split('\n');
    const matches = lines.filter((line) => line === `## ${E2E_LONG_FORM_GATE_HEADING}`);
    expect(matches.length, `exactly one h2 line equals "${E2E_LONG_FORM_GATE_HEADING}"`).toBe(1);
    expect(E2E_LONG_FORM_GATE_HEADING_SLUG, 'the pinned slug is the expected value').toBe(
      'latency-under-batch-load'
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// LIB09-002 — search-corpus definition constraints. Unit tier, same ruling as
// the PLAT-005 block above: assertions run over the committed corpus
// definition and the standing seed constants only — the seed is NEVER executed
// here (no database, no network, no writes). Behavioural claims about real
// Postgres rows (sentence exactly-once, neighbor word isolation, paraphrase
// counts, DISTINCT category) are enforced live by the seed CLI's own
// fail-closed assertions and captured under .tmp/LIB09-002/cycle-1/green/.
// ─────────────────────────────────────────────────────────────────────────────

describe('LIB09-002: search-corpus definition constraints', () => {
  it('AC-1: the corpus authors exactly 181 documents numbered 20..200 so the seeded total is 200', () => {
    expect(SEARCH_CORPUS_DOCUMENTS.length, 'exactly 181 authored documents').toBe(181);
    expect(
      E2E_DOCUMENT_COUNT + SEARCH_CORPUS_DOCUMENTS.length,
      '19 standing + 181 authored = 200'
    ).toBe(200);
    const ns = SEARCH_CORPUS_DOCUMENTS.map((d) => d.n);
    expect(new Set(ns).size, 'authored ns are unique').toBe(ns.length);
    expect(ns, 'ns are exactly the contiguous range 20..200').toEqual(
      Array.from({ length: 181 }, (_, i) => 20 + i)
    );
  });

  it('AC-2: no authored title or body contains the eleven-word sentence (exactly-once stays anchored in document 18)', () => {
    for (const doc of SEARCH_CORPUS_DOCUMENTS) {
      expect(
        `${doc.title}\n${doc.body}`.includes(SEARCH_CORPUS_SENTENCE),
        `authored document ${doc.n} ("${doc.title}") must not duplicate the sentence`
      ).toBe(false);
    }
  });

  it('AC-2: the zero-shared-words neighbor shares none of the five query words — as words or substrings, case-insensitive', () => {
    const neighbor = SEARCH_CORPUS_DOCUMENTS.find((d) => d.n === SEARCH_CORPUS_NEIGHBOR_N);
    expect(neighbor, `the neighbor document (n=${SEARCH_CORPUS_NEIGHBOR_N}) exists`).toBeDefined();
    const haystack = `${neighbor?.title ?? ''}\n${neighbor?.body ?? ''}`.toLowerCase();
    for (const word of SEARCH_CORPUS_QUERY_WORDS) {
      expect(
        haystack.includes(word.toLowerCase()),
        `neighbor must share none of the five query words — "${word}" appears (even as a substring)`
      ).toBe(false);
    }
  });

  it('AC-2: at least three batching-paraphrase documents exist and none carries the sentence', () => {
    expect(
      SEARCH_CORPUS_PARAPHRASE_NS.length,
      '>= 3 batching-paraphrase documents'
    ).toBeGreaterThanOrEqual(3);
    for (const n of SEARCH_CORPUS_PARAPHRASE_NS) {
      const doc = SEARCH_CORPUS_DOCUMENTS.find((d) => d.n === n);
      expect(doc, `paraphrase document n=${n} exists in the corpus`).toBeDefined();
      expect(`${doc?.title}\n${doc?.body}`).not.toContain(SEARCH_CORPUS_SENTENCE);
    }
  });

  it('AC-3: every authored category is research | transcript | digest verbatim and all three kinds are present', () => {
    expect(
      SEARCH_CORPUS_CATEGORY_VALUES,
      'the kind vocabulary is exactly the three literals'
    ).toEqual(['digest', 'research', 'transcript']);
    const categories = new Set(SEARCH_CORPUS_DOCUMENTS.map((d) => d.category));
    for (const category of categories) {
      expect(
        (SEARCH_CORPUS_CATEGORY_VALUES as readonly string[]).includes(category),
        `authored category "${category}" is one of the three verbatim kinds (never namespaced or mangled)`
      ).toBe(true);
    }
    expect(categories.size, 'all three kinds appear in the corpus').toBe(3);
  });

  it('AC-5: authored titles are unique so re-runs derive identical corpus rows', () => {
    const titles = SEARCH_CORPUS_DOCUMENTS.map((d) => d.title);
    expect(new Set(titles).size, 'authored titles are unique').toBe(titles.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// FIX-PLAT-009-1 — pin the frozen comparator row's created_at so a fresh
// reseed byte-reproduces the committed Sprint 29 baseline on any calendar
// day, not just the day it was captured. Real Postgres (holocron_nonprod)
// reseeded through the real `holo seed:e2e --reset` CLI, real Hono origin on
// an ephemeral loopback port, real curl-equivalent fetch (no Accept header,
// matching `curl -s`) — the expected bytes come from reading the committed
// fixture at run time, never a hardcoded literal.
//
// Run:
//   PLATFORM_IT=1 pnpm --filter @holocron/platform vitest run \
//     packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "FIX-PLAT-009-1 AC-1"
// ─────────────────────────────────────────────────────────────────────────────

const FIXPLAT0091_EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FIX-PLAT-009-1/cycle-1/green');

describe('FIX-PLAT-009-1: frozen comparator created_at is pinned across reseeds', () => {
  let service: LiveService | undefined;

  function requireService(): LiveService {
    if (!service) throw new Error('live origin missing (beforeAll must run with PLATFORM_IT=1)');
    return service;
  }

  beforeAll(async () => {
    if (!PLATFORM_IT) return;

    const { status, report, combined } = seedE2eResetJson();
    expect(status, `seed:e2e --reset must exit 0: ${combined}`).toBe(0);
    expect(report.ok, combined).toBe(true);

    service = await startLiveService({ databaseUrl: NONPROD_URL });
  }, 300_000);

  afterAll(async () => {
    const teardown = async () => {
      await service?.stop();
    };
    await Promise.race([teardown(), new Promise((resolve) => setTimeout(resolve, 30_000))]);
  }, 45_000);

  itLive(
    'FIX-PLAT-009-1 AC-1: fresh reseed renders the frozen comparator byte-exact on the live origin',
    async () => {
      const live = requireService();

      // file_artifact evidence: the committed fixture is the ONLY source of
      // the expected byteLength / sha256 — never a hardcoded literal here.
      const baseline = JSON.parse(readFileSync(PLAT001_COMPARATOR_FIXTURE, 'utf8')) as {
        shareToken: string;
        sha256: string;
        byteLength: number;
      };
      expect(baseline.shareToken, 'committed comparator token').toBe(
        PLAT001_FROZEN_COMPARATOR_TOKEN
      );

      // Plain curl sends `Accept: */*`, which the origin's content-negotiation
      // resolves to HTML (the same articleHtml() path the fixture captured).
      const res = await fetch(`${live.baseUrl}/article/${PLAT001_FROZEN_COMPARATOR_TOKEN}`, {
        headers: { accept: '*/*' },
        signal: AbortSignal.timeout(15_000),
      });
      expect(res.status, 'frozen comparator article must be reachable').toBe(200);
      const buf = Buffer.from(await res.arrayBuffer());
      const byteLength = buf.byteLength;
      const sha256 = createHash('sha256').update(buf).digest('hex');

      mkdirSync(FIXPLAT0091_EVIDENCE_DIR, { recursive: true });
      writeFileSync(
        join(FIXPLAT0091_EVIDENCE_DIR, 'live-comparator-render.json'),
        JSON.stringify(
          { origin_base: live.baseUrl, byteLength, sha256, expected: baseline },
          null,
          2
        ),
        'utf8'
      );

      expect(byteLength, 'live render byteLength must equal the committed fixture').toBe(
        baseline.byteLength
      );
      expect(sha256, 'live render sha256 must equal the committed fixture').toBe(baseline.sha256);
    },
    180_000
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// FIX-PLAT-008-1 — `seed:e2e --json` must report `seed_version`, sourced from
// the module's exported E2E_SEED_VERSION on both success and error returns,
// closing the return-object and CLI-serializer halves together. Real
// `holo seed:e2e --json` CLI + real Postgres (holocron_nonprod).
//
// Run:
//   PLATFORM_IT=1 pnpm vitest run --project live \
//     packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "FIX-PLAT-008-1 AC-1"
// ─────────────────────────────────────────────────────────────────────────────

describe('FIX-PLAT-008-1: seed:e2e --json reports the module seed_version', () => {
  itLive(
    'FIX-PLAT-008-1 AC-1 seed:e2e --json reports the module seed_version',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e --reset --json must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);
      expect(
        (report as SeedE2eReport & { seed_version?: number }).seed_version,
        'seed_version must equal the module export, never hardcoded'
      ).toBe(E2E_SEED_VERSION);
      expect(report.documents, 'must seed the full document set').toBe(E2E_DOCUMENT_COUNT);
    },
    180_000
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// PLAT-011 — retitle documents 11 (share-e2e-plain) and 12 (share-e2e-figures)
// to the locked-scenario og:title literals; bodies byte-identical; bump
// E2E_SEED_VERSION 16 → 17. Real `holo seed:e2e --reset` CLI + real Postgres.
//
// Run:
//   PLATFORM_IT=1 pnpm vitest run --project live \
//     packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-011"
// ─────────────────────────────────────────────────────────────────────────────

const PLAT011_DOC11_ID = '00000000-0000-4000-8000-b0000000000b';
const PLAT011_DOC12_ID = '00000000-0000-4000-8000-b0000000000c';
const PLAT011_DOC18_TOKEN = 'share-e2e-long';
const PLAT011_DOC1_ID = '00000000-0000-4000-8000-b00000000001';

describe('PLAT-011: seed:e2e retitles documents 11 and 12 to locked scenario literals', () => {
  itLive(
    'PLAT-011 AC-1: documents 12 and 11 carry the locked scenario titles, documents 18 and 1 untouched',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e --reset --json must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      // AC-1 primary: retitled titles come from live Postgres, not from the module constants.
      // REDHAT CHG-006: the locked scenario literals are pinned DIRECTLY first — a typo in
      // E2E_RETITLED_DOCUMENTS (the same seam the seed consults) must fail here, not only at
      // the human gate. The e2eDerivedTitle equality stays as the seam-consistency check.
      const title12 = psqlScalar(
        `SELECT title FROM documents WHERE id = '${PLAT011_DOC12_ID}'::uuid`
      );
      expect(title12, 'document 12 (share-e2e-figures) locked literal').toBe(
        'Edge Inference Cost Curves'
      );
      expect(title12, 'document 12 title matches the seed seam').toBe(
        e2eDerivedTitle(12, 'ai-roi')
      );

      const title11 = psqlScalar(
        `SELECT title FROM documents WHERE id = '${PLAT011_DOC11_ID}'::uuid`
      );
      expect(title11, 'document 11 (share-e2e-plain) locked literal').toBe(
        'Usage-based billing rollout'
      );
      expect(title11, 'document 11 title matches the seed seam').toBe(
        e2eDerivedTitle(11, 'competitive-analysis')
      );

      // corpus count stays 19
      const documentCount = psqlScalar('SELECT count(*)::int FROM documents');
      expect(documentCount, 'SELECT count(*) FROM documents').toBe('19');

      // document 18 (share-e2e-long) title is unchanged
      const title18 = psqlScalar(
        `SELECT title FROM documents WHERE share_token = '${PLAT011_DOC18_TOKEN}'`
      );
      expect(title18, 'document 18 (share-e2e-long) must keep its own title').toBe(
        'Edge Inference Cost Curves'
      );

      // document 1's frozen-comparator title is unchanged
      const title1 = psqlScalar(
        `SELECT title FROM documents WHERE id = '${PLAT011_DOC1_ID}'::uuid`
      );
      expect(title1, "document 1 title must remain 'E2E Document 1 (research)'").toBe(
        'E2E Document 1 (research)'
      );
    },
    180_000
  );

  itLive(
    'PLAT-011 AC-2: bodies stay byte-identical and seed:e2e --json reports the module seed_version',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e --reset --json must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      // seed_version must equal the module export — never a hardcoded literal
      expect(
        (report as SeedE2eReport & { seed_version?: number }).seed_version,
        'seed_version must equal E2E_SEED_VERSION, never hardcoded'
      ).toBe(E2E_SEED_VERSION);
      expect(report.documents, 'document count must equal E2E_DOCUMENT_COUNT').toBe(
        E2E_DOCUMENT_COUNT
      );

      // document 11 content opener: byte-identical (retitle only)
      const opener11 = psqlScalar(
        `SELECT left(content, 80) FROM documents WHERE id = '${PLAT011_DOC11_ID}'::uuid`
      );
      expect(opener11, 'document 11 content opener').toMatch(
        /^Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads\./
      );

      // document 12 content opener: the figures-fixture markdown, byte-identical
      const opener12 = psqlScalar(
        `SELECT left(content, 30) FROM documents WHERE id = '${PLAT011_DOC12_ID}'::uuid`
      );
      expect(opener12, 'document 12 content opener').toMatch(/^# E2E Markdown Reading Fixture/);

      const imageNodes12 = psqlScalar(
        `SELECT (CHAR_LENGTH(content) - CHAR_LENGTH(REPLACE(content, '![', ''))) / 2 ` +
          `FROM documents WHERE id = '${PLAT011_DOC12_ID}'::uuid`
      );
      expect(Number(imageNodes12), 'document 12 must carry exactly 5 image nodes').toBe(5);
    },
    180_000
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// PLAT-012 — seed document 19 (share-e2e-revoked): a published, ordinary,
// prose-only fixture whose revocation is driven through the real platform API
// by PLAT-013 (wave B). The row ships PRE-REVOKE — is_public true under a
// live token — and re-seed restores it through the ON CONFLICT upsert
// (repeatably revocable). Real `holo seed:e2e --reset --json` CLI subprocess
// + real Postgres (holocron_nonprod) + the committed fixture read at run time.
//
// Run (per AC):
//   PLATFORM_IT=1 pnpm vitest run --project live \
//     packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-012 AC-1"
// ─────────────────────────────────────────────────────────────────────────────

const PLAT012_DOC19_ID = '00000000-0000-4000-8000-b00000000013';
const PLAT012_DOC19_TOKEN = 'share-e2e-revoked';
const PLAT012_FIXTURE_PATH = resolve(
  REPO_ROOT,
  'packages/platform/src/db/fixtures/e2e-revocable-ordinary-notes.md'
);

describe('PLAT-012: seed document 19 share-e2e-revoked (seed v18)', () => {
  itLive(
    'PLAT-012 AC-1: seed:e2e --json reports 19 documents, the module seed_version and the derived share-e2e tokens',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e --reset --json must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      const full = report as SeedE2eReport & { seed_version?: number };
      expect(full.documents, 'documents must report 19').toBe(19);
      expect(full.documents, 'documents must equal E2E_DOCUMENT_COUNT').toBe(E2E_DOCUMENT_COUNT);
      expect(full.seed_version, 'seed_version must report 19 (PLAT-014 bump)').toBe(19);
      expect(full.seed_version, 'seed_version must equal E2E_SEED_VERSION, never hardcoded').toBe(
        E2E_SEED_VERSION
      );

      // psql-first enumeration of the share-e2e% corpus (PLAT-001 AC-3 pattern);
      // PLAT-014 retires the hand-written list onto the ONE derivation.
      const tokens = psqlScalar(
        `SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY share_token`
      );
      expect(tokens?.split('\n'), 'ordered share-e2e% tokens equal the derived set').toEqual(
        READABLE_SHARE_E2E_TOKENS
      );

      // seam: the retoken map must carry 19 through the ONE derivation path
      expect(
        e2eDerivedShareToken(19),
        'e2eDerivedShareToken(19) must return the revoked fixture token, never the loop default'
      ).toBe(PLAT012_DOC19_TOKEN);
    },
    180_000
  );

  itLive(
    'PLAT-012 AC-2: document 19 is a published prose-only public row under share-e2e-revoked',
    async () => {
      const preSeed = new Date();
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e --reset --json must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      const sql = createSql(NONPROD_URL);
      try {
        // Live Postgres row read by deterministic id (psql-first; never the
        // module constants alone).
        const rows = await sql<
          {
            is_public: boolean;
            share_token: string | null;
            status: string;
            category: string;
            created_at: Date | null;
            content: string;
          }[]
        >`
          SELECT is_public, share_token, status, category, created_at, content
          FROM documents WHERE id = ${PLAT012_DOC19_ID}::uuid
        `;
        expect(rows.length, 'exactly one row under the deterministic doc-19 id').toBe(1);
        const row = rows[0];
        if (!row) throw new Error('document 19 row missing after seed');

        // PRE-REVOKE shape: public + live token (revocation is PLAT-013's)
        expect(row.is_public, 'is_public must be true at seed time (pre-revoke)').toBe(true);
        const token = row.share_token;
        expect(token, 'live Postgres token for document 19').toBe(PLAT012_DOC19_TOKEN);
        expect(token, 'must not be an mcp- token').not.toMatch(/^mcp-/);
        expect(token, 'must not be a loop-default e2e-share-token- value').not.toMatch(
          /^e2e-share-token-/
        );

        expect(row.status, 'status must be published').toBe('published');
        expect(row.category, 'category must be general').toBe('general');

        // now() timestamps: created_at lands at/after the pre-seed instant
        expect(row.created_at, 'created_at must be non-NULL').not.toBeNull();
        expect(
          row.created_at ? row.created_at.getTime() : Number.NaN,
          'created_at must be >= the captured pre-seed instant'
        ).toBeGreaterThanOrEqual(preSeed.getTime());

        // byte-equality vs the run-time fixture read — never synthesized
        const fixture = readFileSync(PLAT012_FIXTURE_PATH, 'utf8');
        expect(row.content, 'content must byte-equal the committed fixture').toBe(fixture);
        expect(row.content, 'must not carry the loop-generated body opener').not.toContain(
          'Seeded e2e document #19'
        );

        // prose-only shape: 3 paragraph blocks, zero headings, zero image nodes
        expect(row.content.trim().split(/\n\s*\n/), 'exactly three paragraph blocks').toHaveLength(
          3
        );
        expect(
          row.content.split('\n').filter((line) => /^#{1,6} /.test(line)),
          'zero markdown heading lines'
        ).toEqual([]);
        expect(row.content.includes('!['), 'zero image nodes').toBe(false);

        // zero citations rows for document 19
        const citations = await sql<{ n: number }[]>`
          SELECT count(*)::int AS n FROM citations WHERE document_id = ${PLAT012_DOC19_ID}::uuid
        `;
        expect(citations[0]?.n, 'document 19 must carry zero citations rows').toBe(0);
      } finally {
        await sql.end({ timeout: 5 }).catch(() => undefined);
      }
    },
    180_000
  );

  itLive(
    'PLAT-012 AC-3: growth retires no frozen invariant and double reset converges',
    () => {
      const first = seedE2eResetJson();
      expect(first.status, `first seed must exit 0: ${first.combined}`).toBe(0);
      expect(first.report.ok, first.combined).toBe(true);

      const second = seedE2eResetJson();
      expect(second.status, `second seed must exit 0: ${second.combined}`).toBe(0);
      expect(second.report.ok, second.combined).toBe(true);

      // both runs: 19 documents, identical nonempty fingerprints
      expect(first.report.documents, 'first report documents').toBe(19);
      expect(second.report.documents, 'second report documents').toBe(19);
      expect(first.report.seed_fingerprint, 'first fingerprint must be nonempty').toBeTruthy();
      expect(second.report.seed_fingerprint, 'second fingerprint must be nonempty').toBeTruthy();
      expect(second.report.seed_fingerprint, 'fingerprints must match across reset runs').toBe(
        first.report.seed_fingerprint
      );

      // frozen doc-1 comparator: token + title unchanged
      expect(
        psqlScalar(`SELECT share_token FROM documents WHERE id = '${PLAT001_DOC1_ID}'::uuid`),
        'frozen doc-1 comparator token'
      ).toBe(PLAT001_FROZEN_COMPARATOR_TOKEN);
      expect(
        psqlScalar(`SELECT title FROM documents WHERE id = '${PLAT001_DOC1_ID}'::uuid`),
        'frozen doc-1 comparator title'
      ).toBe('E2E Document 1 (research)');

      // docs 11/12/18 openers, image count and title intact
      expect(
        psqlScalar(
          `SELECT left(content, 80) FROM documents WHERE id = '${PLAT011_DOC11_ID}'::uuid`
        ),
        'document 11 content opener'
      ).toMatch(
        /^Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads\./
      );
      expect(
        psqlScalar(
          `SELECT left(content, 30) FROM documents WHERE id = '${PLAT011_DOC12_ID}'::uuid`
        ),
        'document 12 content opener'
      ).toMatch(/^# E2E Markdown Reading Fixture/);
      expect(
        Number(
          psqlScalar(
            `SELECT (CHAR_LENGTH(content) - CHAR_LENGTH(REPLACE(content, '![', ''))) / 2 ` +
              `FROM documents WHERE id = '${PLAT011_DOC12_ID}'::uuid`
          )
        ),
        'document 12 keeps exactly 5 image nodes'
      ).toBe(5);
      expect(
        psqlScalar(`SELECT title FROM documents WHERE share_token = 'share-e2e-long'`),
        'document 18 title intact'
      ).toBe('Edge Inference Cost Curves');

      // assets stay 6 after PLAT-014 (figures doc 12 + legacy doc 7 share the
      // same three file_objects); distinct categories stay 17
      expect(psqlCount('document_assets'), 'document_assets stay 6 after PLAT-014').toBe(6);
      expect(psqlDistinctCategories(), 'distinct categories stay 17').toBe(17);

      // the nineteenth insert is idempotent: each share-e2e token exactly once
      for (const token of READABLE_SHARE_E2E_TOKENS) {
        expect(tokenRowCount(token), `token ${token} must occur exactly once`).toBe(1);
      }
    },
    240_000
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// PLAT-014 — retoken documents 2-9 into grammar-valid circulating fixtures
// (seed v19) and give document 7 (share-e2e-legacy) a three-figure body over
// REUSED committed PNG file_objects. Real `holo seed:e2e --reset --json` CLI
// subprocess + real Postgres (holocron_nonprod) + the real Hono origin on an
// ephemeral loopback port. No row is ever written from this file.
//
// Run (per AC):
//   PLATFORM_IT=1 pnpm exec vitest run --project live \
//     packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-1"
// ─────────────────────────────────────────────────────────────────────────────

const PLAT014_DOC7_ID = '00000000-0000-4000-8000-b00000000007';
/** The incumbent token grammar both readers accept (lowercase-hex form). */
const PLAT014_GRAMMAR_SQL =
  `share_token ~ '^(mcp-|share-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'` +
  ` OR share_token ~ '^share-[A-Za-z0-9]+-[A-Za-z0-9]+$'`;
const PLAT014_HARNESS_PATH = resolve(REPO_ROOT, 'scripts/lib/e2e-web/harness.mjs');

describe('PLAT-014: eight retokens raise the grammar-valid corpus to 13 (seed v19)', () => {
  itLive(
    'PLAT-014 AC-1: eight retokens raise the grammar-valid corpus to 13 with document 1 frozen',
    () => {
      const first = seedE2eResetJson();
      expect(first.status, `seed:e2e --reset must exit 0: ${first.combined}`).toBe(0);
      expect(first.report.ok, first.combined).toBe(true);

      // the grammar-valid token count is exactly 13 (12 circulating + 1 revoked)
      expect(
        psqlScalar(`SELECT count(*)::int FROM documents WHERE ${PLAT014_GRAMMAR_SQL}`),
        'grammar-valid token count'
      ).toBe('13');
      expect(
        psqlScalar(
          `SELECT count(*)::int FROM documents WHERE (${PLAT014_GRAMMAR_SQL}) AND share_token <> '${E2E_REVOKED_SHARE_TOKEN}'`
        ),
        'public circulating grammar-valid tokens'
      ).toBe('12');
      expect(
        tokenRowCount(E2E_REVOKED_SHARE_TOKEN),
        'share-e2e-revoked occurs exactly once — and OUTSIDE the twelve'
      ).toBe(1);

      // document 1 keeps the frozen comparator literal — read from the
      // committed Sprint 29 fixture at run time, never a hardcoded copy.
      const comparator = JSON.parse(readFileSync(PLAT001_COMPARATOR_FIXTURE, 'utf8')) as {
        shareToken?: string;
      };
      expect(shareTokenFor(PLAT001_DOC1_ID), 'document 1 frozen token').toBe(comparator.shareToken);

      // the two named fixtures resolve to exactly one row each (derived tokens)
      expect(tokenRowCount(e2eDerivedShareToken(7)), 'share-e2e-legacy row count').toBe(1);
      expect(tokenRowCount(e2eDerivedShareToken(8)), 'share-e2e-forwarded row count').toBe(1);

      // TC-2: a second --reset is idempotent — 13 again, documents still 19
      const second = seedE2eResetJson();
      expect(second.status, `second seed:e2e must exit 0: ${second.combined}`).toBe(0);
      expect(second.report.ok, second.combined).toBe(true);
      expect(second.report.documents, 'documents stay 19 across resets').toBe(19);
      expect(
        psqlScalar(`SELECT count(*)::int FROM documents WHERE ${PLAT014_GRAMMAR_SQL}`),
        'grammar-valid count after the second reset'
      ).toBe('13');
    },
    240_000
  );

  itLive(
    'PLAT-014 AC-2: the exported circulating corpus is twelve and is the one derivation',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e --reset must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      // exported constant: exactly 12 entries, revoked excluded
      expect(E2E_CIRCULATING_SHARE_TOKENS.length, 'exported corpus size').toBe(12);
      expect(
        E2E_CIRCULATING_SHARE_TOKENS.includes(E2E_REVOKED_SHARE_TOKEN),
        'share-e2e-revoked must NOT be inside the exported twelve'
      ).toBe(false);

      // sorted-equals: the live grammar-valid public set minus the revoked
      // token equals the exported constant with ZERO differences
      const liveTokens = psqlScalar(
        `SELECT share_token FROM documents WHERE (${PLAT014_GRAMMAR_SQL})` +
          ` AND share_token <> '${E2E_REVOKED_SHARE_TOKEN}' ORDER BY share_token`
      );
      expect(
        liveTokens?.split('\n'),
        'live grammar-valid public set sorted-equals the export'
      ).toEqual([...E2E_CIRCULATING_SHARE_TOKENS]);

      // one derivation: e2eDerivedShareToken(n) agrees with the retoken map
      // for all 19 values of n; the map grew by EXACTLY eight entries (5+8=13)
      expect(Object.keys(E2E_RETOKENED_SHARE_TOKENS).length, 'retoken map size').toBe(13);
      for (let n = 1; n <= E2E_DOCUMENT_COUNT; n++) {
        expect(e2eDerivedShareToken(n), `derived token for document ${n}`).toBe(
          E2E_RETOKENED_SHARE_TOKENS[n] ??
            `e2e-share-token-00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
        );
      }

      // the eight new entries are exactly the locked literals for docs 2-9
      expect(e2eDerivedShareToken(2)).toBe('00000000-0000-4000-8000-f00000000002');
      expect(e2eDerivedShareToken(3)).toBe('00000000-0000-4000-8000-f00000000003');
      expect(e2eDerivedShareToken(4)).toBe('share-00000000-0000-4000-8000-f00000000004');
      expect(e2eDerivedShareToken(5)).toBe('share-00000000-0000-4000-8000-f00000000005');
      expect(e2eDerivedShareToken(6)).toBe('mcp-00000000-0000-4000-8000-f00000000006');
      expect(e2eDerivedShareToken(7)).toBe('share-e2e-legacy');
      expect(e2eDerivedShareToken(8)).toBe('share-e2e-forwarded');
      expect(e2eDerivedShareToken(9)).toBe('mcp-00000000-0000-4000-8000-f00000000009');
      // document 1 is NOT retokened — it keeps the frozen loop-default literal
      expect(e2eDerivedShareToken(1)).toBe(PLAT001_FROZEN_COMPARATOR_TOKEN);
    },
    180_000
  );

  itLive(
    'PLAT-014 AC-4: the seed report and the managed harness agree',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e --reset must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      const full = report as SeedE2eReport & { seed_version?: number };
      expect(full.seed_version, 'seed_version reports 19').toBe(19);
      expect(full.documents, 'documents report 19').toBe(19);
      expect(full.document_assets, 'document_assets report 6').toBe(6);
      expect(full.documents, 'documents equal E2E_DOCUMENT_COUNT — NOT changed').toBe(
        E2E_DOCUMENT_COUNT
      );

      // the harness constant read from DISK — never a hardcoded copy
      const harnessSource = readFileSync(PLAT014_HARNESS_PATH, 'utf8');
      const expectedSeed = harnessSource.match(
        /const EXPECTED_SEED = \{ documents: (\d+), document_assets: (\d+) \};/
      );
      expect(expectedSeed, 'EXPECTED_SEED literal must exist in harness.mjs').not.toBeNull();
      const [, harnessDocuments, harnessAssets] = expectedSeed ?? [];
      expect(Number(harnessDocuments), 'harness EXPECTED_SEED.documents').toBe(19);
      expect(Number(harnessAssets), 'harness EXPECTED_SEED.document_assets').toBe(6);
    },
    180_000
  );

  itLive(
    'PLAT-014 AC-5: the share-e2e prefix count is six and every pre-existing pin passes',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e --reset must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      // the prefix count is asserted as 6 — written over the exported twelve
      // (plus the revoked fixture), never a hand-written list
      expect(READABLE_SHARE_E2E_TOKENS.length, 'derived share-e2e% set size').toBe(6);
      expect(
        psqlScalar(`SELECT count(*)::int FROM documents WHERE share_token LIKE 'share-e2e%'`),
        'share-e2e% prefix count'
      ).toBe('6');
      const tokens = psqlScalar(
        `SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY share_token`
      );
      expect(tokens?.split('\n'), 'ordered share-e2e% tokens equal the derived set').toEqual(
        READABLE_SHARE_E2E_TOKENS
      );
    },
    180_000
  );
});

describe('PLAT-014: share-e2e-legacy serves three relative figures (real origin)', () => {
  let service: LiveService | undefined;

  /** Narrow the beforeAll-started live origin inside live tests. */
  function requireService(): LiveService {
    if (!service) throw new Error('live origin missing (beforeAll must run with PLATFORM_IT=1)');
    return service;
  }

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    const { status, report, combined } = seedE2eResetJson();
    expect(status, `seed:e2e must exit 0: ${combined}`).toBe(0);
    expect(report.ok, combined).toBe(true);
    service = await startLiveService({ databaseUrl: NONPROD_URL });
  }, 300_000);

  afterAll(async () => {
    const teardown = async () => {
      await service?.stop();
    };
    await Promise.race([teardown(), new Promise((resolve) => setTimeout(resolve, 30_000))]);
  }, 45_000);

  itLive(
    'PLAT-014 AC-3: share-e2e-legacy carries three relative figures over three reused file_objects',
    async () => {
      const live = requireService();
      const token = e2eDerivedShareToken(7);

      const res = await fetch(`${live.baseUrl}/article/${token}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      expect(res.status, 'legacy article must be reachable as JSON').toBe(200);
      const article = (await res.json()) as { content?: string };
      const content = article.content ?? '';

      const imageNodes = [...content.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g)];
      const destinations = imageNodes.map((n) => n[2] ?? '');
      expect(imageNodes.length, 'exactly three Markdown image destinations').toBe(3);
      expect(
        destinations.filter((d) => d.startsWith('http')).length,
        'no destination may begin http'
      ).toBe(0);
      expect(
        destinations.filter((d) => d.startsWith('assets/')).length,
        'no destination may carry the doubling assets/ prefix'
      ).toBe(0);
      for (const destination of destinations) {
        expect(destination, `destination must be a bare fileObjectId: ${destination}`).toMatch(
          UUID_RE
        );
      }
      // full-bleed stays document 12's assertion alone
      expect(
        imageNodes.filter((n) => (n[3] ?? '').includes('#wide')).length,
        'no #wide marker in document 7 image titles'
      ).toBe(0);

      // the first asset through the origin's token-scoped route: real bytes
      const first = destinations[0] ?? '';
      const assetRes = await fetch(`${live.baseUrl}/article/${token}/assets/${first}`, {
        signal: AbortSignal.timeout(15_000),
      });
      expect(assetRes.status, 'first asset HTTP status').toBe(200);
      expect(assetRes.headers.get('content-type'), 'first asset content-type').toBe('image/png');
      const bytes = Buffer.from(await assetRes.arrayBuffer());
      expect(bytes.length, 'first asset body must exceed 1000 bytes').toBeGreaterThan(1000);

      // TC-5: three document_assets rows for document 7 REUSING document 12's
      // file_object_ids; file_objects itself stays at 3
      expect(
        psqlScalar(
          `SELECT count(*)::int FROM document_assets WHERE document_id = '${PLAT014_DOC7_ID}'`
        ),
        'document 7 owns 3 document_assets rows'
      ).toBe('3');
      expect(
        psqlScalar(
          `SELECT count(*)::int FROM document_assets a
           WHERE a.document_id = '${PLAT014_DOC7_ID}'
             AND a.file_object_id IN (
               SELECT b.file_object_id FROM document_assets b
               WHERE b.document_id = '${PLAT001_DOC12_ID}'
             )`
        ),
        'document 7 reuses document 12 file_object_ids'
      ).toBe('3');
      expect(psqlCount('file_objects'), 'file_objects stays at 3 — the PNGs are reused').toBe(3);
    },
    180_000
  );

  itLive(
    'PLAT-014 AC-3 (doc 12 unchanged): five destinations, two absolute, one #wide marker',
    async () => {
      const live = requireService();

      const res = await fetch(`${live.baseUrl}/article/${PLAT001_DOC12_TOKEN}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      expect(res.status, 'figures article must be reachable as JSON').toBe(200);
      const article = (await res.json()) as { content?: string };
      const content = article.content ?? '';

      const imageNodes = [...content.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g)];
      expect(imageNodes.length, 'document 12 still carries 5 image destinations').toBe(5);
      expect(
        imageNodes.filter((n) => /^https?:\/\//.test(n[2] ?? '')).length,
        'two absolute destinations'
      ).toBe(2);
      expect(
        imageNodes.filter((n) => (n[3] ?? '').includes('#wide')).length,
        'the #wide full-bleed marker appears exactly once'
      ).toBe(1);
    },
    180_000
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// PLAT08-001 — seed:e2e grows a real --no-documents mode: a true zero-document
// world (0 documents, 0 document_assets, 0 file_objects, 0 citations) with
// every non-document fixture still per v19. Every test below is
// self-contained: each one drives its own seed sequence against a throwaway
// private holocron_test* database (SEEDFIX drop/create pattern — NEVER shared
// holocron_nonprod, whose seed reset would wipe Fulcrum's data) with a private
// HOLO_BLOB_ROOT, so any single -t selection reproduces its own start state.
// All counts are re-measured through real psql subprocesses against the
// seeded database — never asserted from the report alone.
//
// Pre-task RED signature: the unwired parser answers
// `unknown flag: --no-documents` with exit 2.
//
// Run (per AC/TC):
//   PLATFORM_IT=1 pnpm vitest run \
//     packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT08-001 AC-1"
// ─────────────────────────────────────────────────────────────────────────────

const PLAT08_DB = 'holocron_test_plat08_nodocuments';
const PLAT08_BLOB_ROOT = resolve(REPO_ROOT, '.tmp/PLAT08-001/blob-root');
/** v19 report literals the default invocation must reproduce byte-exactly. */
const PLAT08_V19_COUNTS = {
  conversations: 5,
  messages: 10,
  documents: 19,
  document_assets: 6,
  categories: 17,
  feed_items: 5,
  subscription_sources: 4,
  subscription_content: 4,
  research_sessions: 3,
  research_iterations: 5,
  assimilation_sessions: 3,
  whats_new_reports: 1,
} as const;

type Plat08Report = SeedE2eReport & {
  seed_version?: number;
  conversations?: number;
  messages?: number;
  categories?: number;
  feed_items?: number;
  subscription_sources?: number;
  subscription_content?: number;
  research_sessions?: number;
  research_iterations?: number;
  assimilation_sessions?: number;
  whats_new_reports?: number;
};

function plat08DbUrl(): string {
  const u = new URL(NONPROD_URL);
  u.pathname = `/${PLAT08_DB}`;
  return u.toString();
}

function plat08AdminUrl(): string {
  const u = new URL(NONPROD_URL);
  u.pathname = '/postgres';
  return u.toString();
}

async function dropAndCreatePlat08Db(): Promise<void> {
  const admin = createSql(plat08AdminUrl());
  try {
    await admin.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = '${PLAT08_DB}' AND pid <> pg_backend_pid()`
    );
    await admin.unsafe(`DROP DATABASE IF EXISTS ${PLAT08_DB}`);
    await admin.unsafe(`CREATE DATABASE ${PLAT08_DB}`);
  } finally {
    await admin.end({ timeout: 5 });
  }
}

async function dropPlat08Db(): Promise<void> {
  const admin = createSql(plat08AdminUrl());
  try {
    await admin.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = '${PLAT08_DB}' AND pid <> pg_backend_pid()`
    );
    await admin.unsafe(`DROP DATABASE IF EXISTS ${PLAT08_DB}`);
  } finally {
    await admin.end({ timeout: 5 });
  }
}

/** Single-value psql query against the PLAT08-001 private database. */
function plat08Psql(query: string): string | null {
  const r = spawnSync('psql', [plat08DbUrl(), '-t', '-A', '-c', query], {
    encoding: 'utf8',
    timeout: 15_000,
  });
  if (r.status !== 0) return null;
  return (r.stdout ?? '').trim();
}

/** Table row count from the PLAT08-001 private database (-1 on psql failure). */
function plat08Count(table: string): number {
  const v = plat08Psql(`SELECT count(*)::int FROM ${table}`);
  return v === null ? -1 : Number(v);
}

/**
 * Run the REAL `holo seed:e2e <flags...> --json` CLI against the private
 * database. The report parse is defensive so the pre-task RED (exit 2 +
 * `unknown flag`) surfaces as a failed status assertion with the CLI's own
 * stderr in the message, not as a JSON.parse throw.
 */
function plat08SeedJson(...flags: string[]): {
  status: number | null;
  stdout: string;
  combined: string;
  report: Plat08Report;
} {
  const r = runHolo(['seed:e2e', ...flags, '--json'], {
    env: {
      DATABASE_URL: plat08DbUrl(),
      HOLO_BLOB_ROOT: PLAT08_BLOB_ROOT,
      HOLO_ALLOW_PROD_SEED: undefined,
    },
    timeoutMs: 180_000,
  });
  const start = r.stdout.indexOf('{');
  const report =
    start >= 0 ? (JSON.parse(r.stdout.slice(start)) as Plat08Report) : ({} as Plat08Report);
  return { status: r.status, stdout: r.stdout, combined: r.combined, report };
}

describe('PLAT08-001: seed:e2e --no-documents — a real zero-document world', () => {
  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    rmSync(PLAT08_BLOB_ROOT, { recursive: true, force: true });
    mkdirSync(PLAT08_BLOB_ROOT, { recursive: true });
    await dropAndCreatePlat08Db();
  }, 120_000);

  afterAll(async () => {
    const teardown = async () => {
      if (PLATFORM_IT) await dropPlat08Db();
    };
    // Bounded teardown: a wedged drop must never fail an otherwise green
    // suite. The next run's dropAndCreatePlat08Db() terminates stray backends
    // and recreates the throwaway DB, so a lost race self-heals.
    await Promise.race([teardown(), new Promise((resolve) => setTimeout(resolve, 30_000))]);
  }, 45_000);

  itLive(
    'PLAT08-001 AC-1: --no-documents reports measured documents:0 and document_assets:0 with ok:true',
    () => {
      const { status, stdout, combined, report } = plat08SeedJson('--reset', '--no-documents');
      expect(status, `seed:e2e --reset --no-documents must exit 0: ${combined}`).toBe(0);
      expect(combined, 'the flag must be wired into the parser').not.toMatch(
        /unknown flag: --no-documents/
      );
      expect(report.ok, combined).toBe(true);

      // the gate-step-3 grep shape: JSON literals in the real stdout
      expect(stdout, 'stdout must carry the "documents": 0 literal').toContain('"documents": 0');
      expect(stdout, 'stdout must carry the "document_assets": 0 literal').toContain(
        '"document_assets": 0'
      );
      expect(report.documents, 'report documents').toBe(0);
      expect(report.document_assets, 'report document_assets').toBe(0);
      // a mode lever is not a seed-content revision
      expect(report.seed_version, 'seed_version stays 19 in empty mode').toBe(19);

      // the zeros are MEASURED from the seeded database, never flipped constants
      expect(plat08Count('documents'), 'psql documents count').toBe(0);
      expect(plat08Count('document_assets'), 'psql document_assets count').toBe(0);
      expect(plat08Count('file_objects'), 'psql file_objects count').toBe(0);
      expect(plat08Count('citations'), 'psql citations count').toBe(0);

      // no FK-violation errors swallowed into ok:true
      expect(report.errors ?? [], 'errors must be empty').toEqual([]);
    },
    300_000
  );

  itLive(
    'PLAT08-001 AC-2: the non-document world survives exactly as v19',
    () => {
      const { status, combined, report } = plat08SeedJson('--reset', '--no-documents');
      expect(status, `seed:e2e --reset --no-documents must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      // report side: every non-document count at its exact v19 literal
      expect(report.conversations, 'conversations').toBe(PLAT08_V19_COUNTS.conversations);
      expect(report.messages, 'messages').toBe(PLAT08_V19_COUNTS.messages);
      expect(report.feed_items, 'feed_items').toBe(PLAT08_V19_COUNTS.feed_items);
      expect(report.subscription_sources, 'subscription_sources').toBe(
        PLAT08_V19_COUNTS.subscription_sources
      );
      expect(report.subscription_content, 'subscription_content').toBe(
        PLAT08_V19_COUNTS.subscription_content
      );
      expect(report.research_sessions, 'research_sessions').toBe(
        PLAT08_V19_COUNTS.research_sessions
      );
      expect(report.research_iterations, 'research_iterations').toBe(
        PLAT08_V19_COUNTS.research_iterations
      );
      expect(report.assimilation_sessions, 'assimilation_sessions').toBe(
        PLAT08_V19_COUNTS.assimilation_sessions
      );
      expect(report.whats_new_reports, 'whats_new_reports').toBe(
        PLAT08_V19_COUNTS.whats_new_reports
      );
      expect(report.categories, 'no documents means zero categories').toBe(0);

      // psql side: report and database agree on every field
      expect(plat08Count('conversations'), 'psql conversations').toBe(5);
      expect(plat08Count('chat_messages'), 'psql chat_messages').toBe(10);
      expect(plat08Count('feed_items'), 'psql feed_items').toBe(5);
      expect(plat08Count('subscription_sources'), 'psql subscription_sources').toBe(4);
      expect(plat08Count('subscription_content'), 'psql subscription_content').toBe(4);
      expect(plat08Count('research_sessions'), 'psql research_sessions').toBe(3);
      expect(plat08Count('research_iterations'), 'psql research_iterations').toBe(5);
      expect(plat08Count('assimilation_sessions'), 'psql assimilation_sessions').toBe(3);
      expect(plat08Count('whats_new_reports'), 'psql whats_new_reports').toBe(1);
      expect(plat08Count('improvement_requests'), 'psql improvement_requests').toBe(2);
      expect(plat08Count('creator_profiles'), 'psql creator_profiles').toBe(1);
      expect(
        plat08Psql('SELECT count(DISTINCT category)::int FROM documents'),
        'psql distinct categories'
      ).toBe('0');

      // migration-0038 FK references are NULLed — same semantics as their
      // ON DELETE SET NULL FKs — never left dangling, never dropped
      expect(
        plat08Psql('SELECT count(*)::int FROM subscription_content WHERE document_id IS NOT NULL'),
        'all four subscription_content document_id values must be NULL'
      ).toBe('0');
      expect(
        plat08Psql(
          `SELECT count(*)::int FROM research_sessions
           WHERE topic LIKE 'E2E Saved Research%' AND document_id IS NULL`
        ),
        'the saved research session survives with document_id NULL'
      ).toBe('1');

      // no document-world leakage into the supposedly empty world
      expect(plat08Count('documents'), 'psql documents').toBe(0);
      expect(plat08Count('document_assets'), 'psql document_assets').toBe(0);
      expect(plat08Count('file_objects'), 'psql file_objects').toBe(0);
      expect(plat08Count('citations'), 'psql citations').toBe(0);
      expect(report.errors ?? [], 'errors must be empty').toEqual([]);
    },
    240_000
  );

  itLive(
    'PLAT08-001 AC-3: a follow-up full re-seed restores 19/6 through the same entrypoint',
    () => {
      // run 1 — full seed, capture report + fingerprint
      const run1 = plat08SeedJson('--reset');
      expect(run1.status, `run 1 must exit 0: ${run1.combined}`).toBe(0);
      expect(run1.report.ok, run1.combined).toBe(true);

      // run 2 — empty seed over the full world; verify 0/0 via psql
      const run2 = plat08SeedJson('--reset', '--no-documents');
      expect(run2.status, `run 2 must exit 0: ${run2.combined}`).toBe(0);
      expect(plat08Count('documents'), 'empty re-seed leaves 0 documents').toBe(0);
      expect(plat08Count('document_assets'), 'empty re-seed leaves 0 document_assets').toBe(0);

      // run 3 — full re-seed through the SAME entrypoint
      const run3 = plat08SeedJson('--reset');
      expect(run3.status, `run 3 must exit 0: ${run3.combined}`).toBe(0);
      expect(run3.report.ok, run3.combined).toBe(true);
      expect(run3.report.documents, 'run 3 reports 19 documents').toBe(19);
      expect(run3.report.document_assets, 'run 3 reports 6 document_assets').toBe(6);
      expect(plat08Count('documents'), 'psql documents after run 3').toBe(19);
      expect(plat08Count('document_assets'), 'psql document_assets after run 3').toBe(6);

      // the circulating corpus is intact: 13 grammar-valid tokens (12
      // circulating + the revoked one), 6 share-e2e% prefixes (PLAT-014)
      expect(
        plat08Psql(`SELECT count(*)::int FROM documents WHERE ${PLAT014_GRAMMAR_SQL}`),
        'grammar-valid token count after the full re-seed'
      ).toBe('13');
      expect(
        plat08Psql(`SELECT count(*)::int FROM documents WHERE share_token LIKE 'share-e2e%'`),
        'share-e2e% prefix count after the full re-seed'
      ).toBe('6');

      // two independently parsed reports: identical nonempty fingerprints
      expect(run1.report.seed_fingerprint, 'run 1 fingerprint nonempty').toBeTruthy();
      expect(
        run3.report.seed_fingerprint,
        'run 3 fingerprint equals run 1 (mode does not leak)'
      ).toBe(run1.report.seed_fingerprint);
      expect(run3.report.errors ?? [], 'run 3 errors must be empty').toEqual([]);
    },
    420_000
  );

  itLive(
    'PLAT08-001 AC-4: the default invocation stays byte-identical to the v19 report',
    () => {
      const run1 = plat08SeedJson('--reset');
      const run2 = plat08SeedJson('--reset');
      for (const run of [run1, run2]) {
        expect(run.status, `default seed must exit 0: ${run.combined}`).toBe(0);
        expect(run.report.ok, run.combined).toBe(true);
        expect(run.report.documents, 'documents literal').toBe(PLAT08_V19_COUNTS.documents);
        expect(run.report.document_assets, 'document_assets literal').toBe(
          PLAT08_V19_COUNTS.document_assets
        );
        expect(run.report.conversations, 'conversations literal').toBe(
          PLAT08_V19_COUNTS.conversations
        );
        expect(run.report.messages, 'messages literal').toBe(PLAT08_V19_COUNTS.messages);
        expect(run.report.feed_items, 'feed_items literal').toBe(PLAT08_V19_COUNTS.feed_items);
        expect(run.report.subscription_sources, 'subscription_sources literal').toBe(
          PLAT08_V19_COUNTS.subscription_sources
        );
        expect(run.report.subscription_content, 'subscription_content literal').toBe(
          PLAT08_V19_COUNTS.subscription_content
        );
        expect(run.report.research_sessions, 'research_sessions literal').toBe(
          PLAT08_V19_COUNTS.research_sessions
        );
        expect(run.report.research_iterations, 'research_iterations literal').toBe(
          PLAT08_V19_COUNTS.research_iterations
        );
        expect(run.report.assimilation_sessions, 'assimilation_sessions literal').toBe(
          PLAT08_V19_COUNTS.assimilation_sessions
        );
        expect(run.report.whats_new_reports, 'whats_new_reports literal').toBe(
          PLAT08_V19_COUNTS.whats_new_reports
        );
        expect(run.report.categories, 'categories literal').toBe(PLAT08_V19_COUNTS.categories);
        expect(run.report.seed_version, 'seed_version reports 19').toBe(19);
        // module export comparison — never a test-local constant
        expect(run.report.seed_version, 'seed_version === E2E_SEED_VERSION').toBe(E2E_SEED_VERSION);
      }

      // fingerprint stability across the two independently parsed default runs
      expect(run1.report.seed_fingerprint, 'run 1 fingerprint is 32 hex chars').toMatch(
        /^[0-9a-f]{32}$/
      );
      expect(run2.report.seed_fingerprint, 'run 2 fingerprint is 32 hex chars').toMatch(
        /^[0-9a-f]{32}$/
      );
      expect(
        run2.report.seed_fingerprint,
        'fingerprints byte-equal across consecutive default runs'
      ).toBe(run1.report.seed_fingerprint);

      // harness oracle read from DISK at run time (READ-ONLY) still pins 19/6
      const harnessSource = readFileSync(PLAT014_HARNESS_PATH, 'utf8');
      const expectedSeed = harnessSource.match(
        /const EXPECTED_SEED = \{ documents: (\d+), document_assets: (\d+) \};/
      );
      expect(expectedSeed, 'EXPECTED_SEED literal must exist in harness.mjs').not.toBeNull();
      expect(Number(expectedSeed?.[1]), 'harness EXPECTED_SEED.documents').toBe(19);
      expect(Number(expectedSeed?.[2]), 'harness EXPECTED_SEED.document_assets').toBe(6);
    },
    420_000
  );

  itLive(
    'PLAT08-001 TC-1: gate-step-3 grep shape on the real CLI stdout, reproducible outside vitest',
    () => {
      const r = runHolo(['seed:e2e', '--reset', '--no-documents', '--json'], {
        env: {
          DATABASE_URL: plat08DbUrl(),
          HOLO_BLOB_ROOT: PLAT08_BLOB_ROOT,
          HOLO_ALLOW_PROD_SEED: undefined,
        },
        timeoutMs: 180_000,
      });
      expect(r.status, `the real command must exit 0: ${r.combined}`).toBe(0);
      expect(r.stdout, 'grep shape: "documents": 0').toContain('"documents": 0');
      expect(r.stdout, 'grep shape: "document_assets": 0').toContain('"document_assets": 0');
      expect(plat08Count('documents'), 'psql re-measure answers 0').toBe(0);
      expect(plat08Count('document_assets'), 'psql re-measure answers 0').toBe(0);
    },
    240_000
  );

  itLive(
    'PLAT08-001 TC-2: the empty reset truncates for real — 0 rows survive a full seed',
    () => {
      // full seed first: the document world genuinely exists
      const full = plat08SeedJson('--reset');
      expect(full.status, `full seed must exit 0: ${full.combined}`).toBe(0);
      expect(plat08Count('documents'), 'full seed leaves 19 documents').toBe(19);
      expect(plat08Count('document_assets'), 'full seed leaves 6 document_assets').toBe(6);

      // empty seed over it: the truncate genuinely ran
      const empty = plat08SeedJson('--reset', '--no-documents');
      expect(empty.status, `empty seed must exit 0: ${empty.combined}`).toBe(0);
      expect(plat08Count('documents'), 'documents truncated to 0').toBe(0);
      expect(plat08Count('document_assets'), 'document_assets truncated to 0').toBe(0);
      expect(plat08Count('file_objects'), 'file_objects truncated to 0').toBe(0);
      expect(plat08Count('citations'), 'citations truncated to 0').toBe(0);
    },
    360_000
  );

  itLive(
    'PLAT08-001 TC-3: migration-0038 FK references are NULLed, not dangled and not dropped',
    () => {
      const { status, combined, report } = plat08SeedJson('--reset', '--no-documents');
      expect(status, `empty seed must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      // rows survive at v19 counts (NULL-referenced, never dropped)
      expect(plat08Psql('SELECT count(*)::int FROM subscription_content')).toBe('4');
      expect(plat08Psql('SELECT count(*)::int FROM research_sessions')).toBe('3');

      // every reference is NULL
      expect(
        plat08Psql('SELECT count(*)::int FROM subscription_content WHERE document_id IS NOT NULL'),
        'all four subscription_content document_id values NULL'
      ).toBe('0');
      expect(
        plat08Psql(
          `SELECT count(*)::int FROM research_sessions
           WHERE topic LIKE 'E2E Saved Research%' AND document_id IS NULL`
        ),
        'saved research session document_id NULL'
      ).toBe('1');

      // and nothing dangles: no non-NULL reference points at a missing row
      expect(
        plat08Psql(
          `SELECT count(*)::int FROM subscription_content sc
           WHERE sc.document_id IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.id = sc.document_id)`
        ),
        'no dangling subscription_content.document_id'
      ).toBe('0');
      expect(
        plat08Psql(
          `SELECT count(*)::int FROM research_sessions rs
           WHERE rs.document_id IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.id = rs.document_id)`
        ),
        'no dangling research_sessions.document_id'
      ).toBe('0');
    },
    240_000
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// PLAT10-001 — search-corpus facet overlay. The 200-document search world
// gains research types (deep|quick|web), three statuses
// (archived|draft|published), and 7 authored public documents inside the
// research + deep + published cell — written by the authored INSERT itself
// from the pure rule searchCorpusFacets(n), never by an UPDATE pass. Standing
// documents 1-19 and the whole default world stay byte-identical.
//
// Live tests run against the PRIVATE holocron_test_s10_plat01 database (never
// holocron_nonprod / holocron / the held gate database) through the real seed
// CLI, real Postgres, and the real local inference fleet. The describe's
// beforeAll performs the search-corpus seed; AC-4's default reset runs last
// among the live tests; AC-5 is pure logic over the committed corpus module.
//
// Sprint-start constants below were captured at base SHA e247706cd against
// this same private database (evidence: .tmp/PLAT10-001/red/).
//
// Run (per AC):
//   env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 \
//     DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 \
//     ./node_modules/.bin/vitest run --project live \
//     packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-1"
// ─────────────────────────────────────────────────────────────────────────────

const PLAT10_DB = 'holocron_test_s10_plat01';
const PLAT10_BLOB_ROOT = resolve(REPO_ROOT, '.tmp/PLAT10-001/blob-root');
/** Standing-row md5 at the sprint-start SHA (same ANY($1) query as AC-2). */
const PLAT10_STANDING_MD5 = '814f0c01d23023bbd313a0f7f494190e';
/** Default-world seed_fingerprint at the sprint-start SHA (19/6/17, v19). */
const PLAT10_DEFAULT_FINGERPRINT = '563ed4b90042629f13f367944e288d01';
/** Gate step-4 / step-5 literals the overlaid world must read. */
const PLAT10_STEP4 = '104|68|35|26|174|1';
const PLAT10_STEP5 = 'deep,quick,web|archived,draft,published';
/** The sprint-start signature: no research types, one status, 200 public. */
const PLAT10_SPRINT_START_STEP4 = '104|0|0|200|0|1';

const PLAT10_STEP4_SQL = `
  SELECT ((count(*) FILTER (WHERE category = 'research'))::text
      || '|' || (count(*) FILTER (WHERE category = 'research' AND research_type = 'deep'))::text
      || '|' || (count(*) FILTER (WHERE category = 'research' AND research_type = 'deep' AND status = 'published'))::text
      || '|' || (count(*) FILTER (WHERE is_public))::text
      || '|' || (count(*) FILTER (WHERE NOT is_public))::text
      || '|' || (count(*) FILTER (WHERE category = 'deep-research'))::text) AS v
  FROM documents`;

const PLAT10_STEP5_SQL = `
  SELECT (string_agg(DISTINCT research_type, ',' ORDER BY research_type)
      || '|' || string_agg(DISTINCT status, ',' ORDER BY status)) AS v
  FROM documents`;

type Plat10Report = SeedE2eReport & {
  categories?: number;
  nullEmbeddingCount?: number;
};

/** The deterministic docId(n) scheme the seed commits (e2eUuid('b', n)). */
function plat10DocId(n: number): string {
  return `00000000-0000-4000-8000-b${n.toString(16).padStart(11, '0')}`;
}

const PLAT10_STANDING_IDS = Array.from({ length: 19 }, (_, i) => plat10DocId(i + 1));

function plat10DbUrl(): string {
  const u = new URL(NONPROD_URL);
  u.pathname = `/${PLAT10_DB}`;
  return u.toString();
}

function plat10AdminUrl(): string {
  const u = new URL(NONPROD_URL);
  u.pathname = '/postgres';
  return u.toString();
}

async function dropAndCreatePlat10Db(): Promise<void> {
  const admin = createSql(plat10AdminUrl());
  try {
    await admin.unsafe(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
       WHERE datname = '${PLAT10_DB}' AND pid <> pg_backend_pid()`
    );
    await admin.unsafe(`DROP DATABASE IF EXISTS ${PLAT10_DB}`);
    await admin.unsafe(`CREATE DATABASE ${PLAT10_DB}`);
  } finally {
    await admin.end({ timeout: 5 });
  }
}

/** Parameter type taken from postgres.js's own unsafe() signature. */
type Plat10SqlParams = Parameters<Sql['unsafe']>[1];

/** Open/query/close against the private PLAT10-001 database. */
async function plat10Query<T>(query: string, params?: Plat10SqlParams): Promise<T[]> {
  const sql = createSql(plat10DbUrl());
  try {
    return params ? await sql.unsafe<T[]>(query, params) : await sql.unsafe<T[]>(query);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

describe('PLAT10-001: search-corpus facet overlay — research types, three statuses, 7 public docs', () => {
  let searchSeedReport: Plat10Report | undefined;

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    rmSync(PLAT10_BLOB_ROOT, { recursive: true, force: true });
    mkdirSync(PLAT10_BLOB_ROOT, { recursive: true });
    await dropAndCreatePlat10Db();
    // The REAL seed CLI on the private database: authors the 181 documents,
    // corpus-writes all 200, and embeds every passage through the real fleet.
    const r = runHolo(['seed:e2e', '--reset', '--search-corpus', '--json'], {
      env: {
        DATABASE_URL: plat10DbUrl(),
        HOLO_BLOB_ROOT: PLAT10_BLOB_ROOT,
        HOLO_ALLOW_PROD_SEED: undefined,
      },
      timeoutMs: 480_000,
    });
    expect(r.status, `search-corpus seed must exit 0: ${r.combined}`).toBe(0);
    const start = r.stdout.indexOf('{');
    expect(start, 'stdout must carry the JSON report').toBeGreaterThanOrEqual(0);
    searchSeedReport = JSON.parse(r.stdout.slice(start)) as Plat10Report;
  }, 600_000);

  itLive(
    'PLAT10-001 AC-1: the search-corpus re-seed pins the chip chain',
    async () => {
      expect(searchSeedReport, 'beforeAll must have run the real seed CLI').toBeDefined();
      expect(searchSeedReport?.ok, 'the seed report must be ok').toBe(true);
      expect(searchSeedReport?.documents, '200 documents').toBe(200);
      expect(searchSeedReport?.document_assets, '6 document_assets').toBe(6);
      expect(searchSeedReport?.nullEmbeddingCount, 'zero null embeddings').toBe(0);
      expect(searchSeedReport?.errors ?? [], 'no swallowed errors').toEqual([]);

      const step4 = await plat10Query<{ v: string }>(`${PLAT10_STEP4_SQL}`);
      expect(step4[0]?.v, 'gate step-4 SQL').toBe(PLAT10_STEP4);
      expect(step4[0]?.v, 'must NOT read the sprint-start signature').not.toBe(
        PLAT10_SPRINT_START_STEP4
      );

      const step5 = await plat10Query<{ v: string }>(`${PLAT10_STEP5_SQL}`);
      expect(step5[0]?.v, 'gate step-5 SQL').toBe(PLAT10_STEP5);
    },
    120_000
  );

  itLive(
    'PLAT10-001 AC-2: standing documents 1-19 stay byte-intact inside the overlay',
    async () => {
      const standing = await plat10Query<{ n: number }>(
        `SELECT count(*)::int AS n FROM documents
         WHERE id::text = ANY($1::text[])
           AND status = 'published' AND is_public AND research_type IS NULL`,
        [PLAT10_STANDING_IDS]
      );
      expect(standing[0]?.n, '19 standing rows stay published, public, untyped').toBe(19);

      const md5 = await plat10Query<{ md5: string }>(
        `SELECT md5(string_agg(
            id::text || coalesce(title, '') || coalesce(content, '')
              || coalesce(category, '') || coalesce(share_token, ''),
            '' ORDER BY id)) AS md5
         FROM documents WHERE id::text = ANY($1::text[])`,
        [PLAT10_STANDING_IDS]
      );
      expect(md5[0]?.md5, 'standing md5 equals the pinned sprint-start constant').toBe(
        PLAT10_STANDING_MD5
      );

      const sentence = await plat10Query<{ id: string }>(
        `SELECT id::text AS id FROM documents WHERE content LIKE $1`,
        [`%${SEARCH_CORPUS_SENTENCE}%`]
      );
      expect(sentence.length, 'the sentence still appears exactly once').toBe(1);
      expect(sentence[0]?.id, 'and that row is document 18').toBe(plat10DocId(18));
    },
    60_000
  );

  itLive(
    'PLAT10-001 AC-3: assertSearchCorpusFacetWorld fails closed by name and passes after each revert',
    async () => {
      const sql = createSql(plat10DbUrl());
      try {
        // case 1 — flip document 20 (public in the overlay) to private.
        await sql.unsafe(`UPDATE documents SET is_public = false WHERE id = $1::uuid`, [
          plat10DocId(20),
        ]);
        let case1Message = '';
        try {
          await assertSearchCorpusFacetWorld(sql);
        } catch (err) {
          case1Message = err instanceof Error ? err.message : String(err);
        }
        expect(case1Message, 'must throw (never return normally with 25 public rows)').toMatch(
          /.+/s
        );
        expect(case1Message, 'names the broken column').toContain('is_public');
        expect(case1Message, 'names the pinned number').toContain('26');
        await sql.unsafe(`UPDATE documents SET is_public = true WHERE id = $1::uuid`, [
          plat10DocId(20),
        ]);
        await assertSearchCorpusFacetWorld(sql); // returns without throwing

        // case 2 — retyping document 22 (research, deep, published, public).
        await sql.unsafe(`UPDATE documents SET research_type = 'quick' WHERE id = $1::uuid`, [
          plat10DocId(22),
        ]);
        let case2Message = '';
        try {
          await assertSearchCorpusFacetWorld(sql);
        } catch (err) {
          case2Message = err instanceof Error ? err.message : String(err);
        }
        expect(case2Message, 'must throw (never return normally with 67 deep rows)').toMatch(/.+/s);
        expect(case2Message, 'names the broken column').toContain('research_type');
        expect(case2Message, 'names the pinned number').toContain('68');
        await sql.unsafe(`UPDATE documents SET research_type = 'deep' WHERE id = $1::uuid`, [
          plat10DocId(22),
        ]);
        await assertSearchCorpusFacetWorld(sql); // returns without throwing
      } finally {
        await sql.end({ timeout: 5 });
      }

      const step4 = await plat10Query<{ v: string }>(`${PLAT10_STEP4_SQL}`);
      expect(step4[0]?.v, 'the reverted world reads the pinned chain again').toBe(PLAT10_STEP4);
    },
    120_000
  );

  itLive(
    'PLAT10-001 AC-4: the default world is unchanged by the overlay',
    async () => {
      const r = runHolo(['seed:e2e', '--reset', '--json'], {
        env: {
          DATABASE_URL: plat10DbUrl(),
          HOLO_BLOB_ROOT: PLAT10_BLOB_ROOT,
          HOLO_ALLOW_PROD_SEED: undefined,
        },
        timeoutMs: 180_000,
      });
      expect(r.status, `default seed must exit 0: ${r.combined}`).toBe(0);
      const start = r.stdout.indexOf('{');
      expect(start, 'stdout must carry the JSON report').toBeGreaterThanOrEqual(0);
      const report = JSON.parse(r.stdout.slice(start)) as Plat10Report;
      expect(report.ok, r.combined).toBe(true);
      expect(report.documents, '19 documents (never 200 — no overlay leak)').toBe(19);
      expect(report.document_assets, '6 document_assets').toBe(6);
      expect(report.categories, '17 categories').toBe(17);
      expect(report.seed_fingerprint, 'sprint-start fingerprint unchanged').toBe(
        PLAT10_DEFAULT_FINGERPRINT
      );

      const rows = await plat10Query<{ v: string }>(
        `SELECT (count(*) FILTER (WHERE is_public))::text
            || '|' || count(research_type)::text AS v
         FROM documents`
      );
      expect(rows[0]?.v, 'SQL reads 19|0').toBe('19|0');
    },
    240_000
  );

  it('PLAT10-001 AC-5: the pure facet rule yields the pinned chain and public set', () => {
    // case 1 — the narrowing chain over the committed corpus module.
    const research = SEARCH_CORPUS_DOCUMENTS.filter((d) => d.category === 'research');
    const deep = research.filter((d) => searchCorpusFacets(d.n).researchType === 'deep');
    const published = deep.filter((d) => searchCorpusFacets(d.n).status === 'published');
    expect(research.length, 'authored research').toBe(102);
    expect(deep.length, '+ researchType deep').toBe(68);
    expect(published.length, '+ status published').toBe(35);

    const cellNs = published.map((d) => d.n).sort((a, b) => a - b);
    expect(cellNs.slice(0, 7), 'first 7 ns of the cell').toEqual([...SEARCH_CORPUS_PUBLIC_NS]);
    expect(SEARCH_CORPUS_PUBLIC_NS, 'the public set is the pinned literal').toEqual([
      20, 22, 28, 40, 46, 52, 58,
    ]);

    const publicNs = SEARCH_CORPUS_DOCUMENTS.filter((d) => searchCorpusFacets(d.n).isPublic)
      .map((d) => d.n)
      .sort((a, b) => a - b);
    expect(publicNs, 'exactly 7 authored ns are public').toEqual([...SEARCH_CORPUS_PUBLIC_NS]);
    expect(
      publicNs.every((n) => cellNs.includes(n)),
      'all 7 sit inside the 35-document cell'
    ).toBe(true);

    expect(
      [...new Set(SEARCH_CORPUS_DOCUMENTS.map((d) => searchCorpusFacets(d.n).researchType))].sort(),
      'distinct research types'
    ).toEqual(['deep', 'quick', 'web']);
    expect(
      [...new Set(SEARCH_CORPUS_DOCUMENTS.map((d) => searchCorpusFacets(d.n).status))].sort(),
      'distinct statuses'
    ).toEqual(['archived', 'draft', 'published']);

    // case 2 — spot values pinned by the rule.
    expect(searchCorpusFacets(20)).toEqual({
      researchType: 'deep',
      status: 'published',
      isPublic: true,
    });
    expect(searchCorpusFacets(21)).toEqual({
      researchType: 'web',
      status: 'draft',
      isPublic: false,
    });
    expect(searchCorpusFacets(23)).toEqual({
      researchType: 'deep',
      status: 'archived',
      isPublic: false,
    });
    expect(searchCorpusFacets(24)).toEqual({
      researchType: 'quick',
      status: 'published',
      isPublic: false,
    });

    // every authored n yields a full rule result (never undefined / empty).
    for (const doc of SEARCH_CORPUS_DOCUMENTS) {
      const facets = searchCorpusFacets(doc.n);
      expect(facets.researchType, `n=${doc.n} researchType defined`).toBeDefined();
      expect(['archived', 'draft', 'published'], `n=${doc.n} status in vocabulary`).toContain(
        facets.status
      );
    }
  });
});
