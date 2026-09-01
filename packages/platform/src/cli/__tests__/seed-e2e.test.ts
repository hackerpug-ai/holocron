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
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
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
      expect(parsed.documents, 'must seed 17 documents').toBe(17);
      expect(parsed.feed_items, 'must seed 5 feed items').toBe(5);
      expect(parsed.subscription_sources, 'must seed 4 subscription sources').toBe(4);
      expect(parsed.subscription_content, 'must seed 4 researched subscription rows').toBe(4);
      expect(
        parsed.research_sessions,
        'must seed active, completed, and saved-document research'
      ).toBe(3);
      expect(parsed.research_iterations, 'must seed research progress').toBe(5);
      expect(parsed.assimilation_sessions, 'must seed 3 pending review plans').toBe(3);
      // PLAT-002: the report must carry the figures-document asset count.
      expect(parsed.document_assets, 'must attach 3 figure assets to document 12').toBe(3);
      expect((parsed.messages ?? 0) >= 3, 'each conversation needs ≥1 message').toBe(true);
      expect((parsed.categories ?? 0) >= 3, 'documents must span multiple categories').toBe(true);

      // Live Postgres counts (not JSON self-report alone)
      expect(psqlCount('conversations')).toBe(5);
      expect(psqlCount('chat_messages')).toBeGreaterThanOrEqual(3);
      expect(psqlCount('documents')).toBe(17);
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
      expect(parsed2.document_assets, 'second reset still reports 3 figure assets').toBe(3);
      expect(parsed2.seed_fingerprint).toBe(parsed.seed_fingerprint);
      expect(psqlCount('conversations')).toBe(5);
      expect(psqlCount('documents')).toBe(17);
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
      expect(report.documents, 'corpus must stay at 17 documents').toBe(17);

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
    'PLAT-001 AC-3: corpus keeps 17 documents and exactly the two readable share-e2e tokens',
    () => {
      const { status, report, combined } = seedE2eResetJson();
      expect(status, `seed:e2e must exit 0: ${combined}`).toBe(0);
      expect(report.ok, combined).toBe(true);

      const documentCount = psqlScalar('SELECT count(*)::int FROM documents');
      expect(documentCount, 'SELECT count(*) FROM documents').toBe('17');

      const readableTokens = psqlScalar(
        `SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY share_token`
      );
      expect(readableTokens?.split('\n'), 'ordered share-e2e% tokens').toEqual([
        'share-e2e-figures',
        'share-e2e-plain',
      ]);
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

      // both reports: 17 documents, same nonempty seed_fingerprint
      expect(first.report.documents, 'first report document count').toBe(17);
      expect(second.report.documents, 'second report document count').toBe(17);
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
