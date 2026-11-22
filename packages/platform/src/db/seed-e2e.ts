/**
 * DEPENDENCY-S24-E2E-SUBSTRATE — deterministic Maestro/e2e seed for Sprint 24+.
 *
 * Seeds the Zero-published Postgres surface:
 *   - 3 drawer conversations + 'Streaming' (Sprint 25 reactive) + Sprint 20 reference
 *   - 17 category-cycled documents + the PLAT-005 long-form and PLAT-012
 *     revocable fixture documents (19 total)
 *   - 5 feed_items (What's New feed)
 *   - 4 subscription sources and 4 researched subscription-content rows
 *
 * Refuse production-like DATABASE_URL (same guard as seed.ts).
 * Idempotent under --reset (truncate the seed-owned tables then re-insert).
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { upsertFileObject } from '../blob/file-objects';
import { BlobStore, defaultBlobRoot } from '../blob/store';
import { writeDocumentCorpus } from '../etl/corpus-write';
import { embedRun, embedVerify } from '../inference/embed-run';
import { resolveModel } from '../inference/resolve-model';
import { createSql, type Sql } from './client';
import {
  SEARCH_CORPUS_CATEGORY_VALUES,
  SEARCH_CORPUS_DOCUMENTS,
  SEARCH_CORPUS_NEIGHBOR_N,
  SEARCH_CORPUS_PARAPHRASE_NS,
  SEARCH_CORPUS_QUERY_WORDS,
  SEARCH_CORPUS_SENTENCE,
  searchCorpusFacets,
} from './fixtures/search-corpus';
import { E2E_SLUG_DIVERGENCE_CORPUS } from './fixtures/slug-divergence-corpus';
import { applyMigrations } from './migrate';
import {
  databaseNameFromUrl,
  isProdDatabaseUrl,
  NONPROD_DB_NAME,
  provisionNonprodNamespace,
} from './nonprod';
import { assertSeedTargetAllowed } from './seed';

/**
 * v11 (PLAT-002): document 12 gains 3 real PNG assets + 5-image Markdown.
 * v12 (FIX-FIXTURE-REMOTE): document 12's two non-blob figures move from the
 * dead host https://example.com/e2e-figures/*.png to the origin's own
 * /article/:shareToken/assets/:fileObjectId route over real committed bytes.
 * v13 (WEB-005 addendum, FIX-HOSTILE-FIXTURE-RESCOPE): document 11
 * (share-e2e-plain) carries the hostile-markdown golden-corpus section
 * embedded in its body — no 18th documents row, no third share-e2e% token,
 * no document_assets change, so sprint-gate steps 2/3 and step 19 keep
 * their pinned invariants while the origin still serves the hostile corpus.
 * v14 (FIX-SEED-ASSET-PATHS): document 12's document-relative figure sources
 * become BARE fileObjectIds — the web reader's resolveAssetSrc joins any
 * relative src onto /d/<token>/assets, so the former `assets/<id>` src doubled
 * into /d/<token>/assets/assets/<id> → 404 → "(image unavailable)" on all 3
 * local blob figures.
 * v15 (PLAT-005): an explicit eighteenth document — share-e2e-long,
 * 'Edge Inference Cost Curves' — is seeded OUTSIDE the category loop from the
 * committed fixture src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md
 * (read at seed time, never synthesized), with a real published_at/date pair
 * (2026-03-12) and one real citations row whose source_url the fixture body
 * links as a markdown href. This deliberately SUPERSEDES two Sprint 01 pins:
 * documents rise from E2E_DOCUMENT_CATEGORIES.length (17) to 18, and the
 * share-e2e% token set grows from two to three. Categories stay 17 — that
 * array still drives the Toolbelt filter fixtures and the report's categories
 * field — and document 1's frozen cutover comparator gains no field values.
 * v16 (PLAT-007 + PLAT-008): share-e2e-long's third section heading renames
 * from 'Batch size and the knee of the curve' to 'Latency under batch load'
 * (PLAT-007, long-form-gate-heading.ts), and share-e2e-plain's body gains a
 * second adversarial section — a character-class slug-divergence corpus
 * (PLAT-008, fixtures/slug-divergence-corpus.ts) appended AFTER
 * E2E_HOSTILE_SECTION — 25 headings and an 8-link 'Jump to' paragraph proving
 * risk 48 (the origin's slugifyText and the web reader's DocumentBody
 * slugify disagree) with a real, servable fixture. One bump covers the
 * whole wave's seed-content change.
 * v17 (PLAT-011): documents 11 (share-e2e-plain) and 12 (share-e2e-figures)
 * are retitled to the locked-scenario og:title literals — 'Usage-based billing
 * rollout' and 'Edge Inference Cost Curves' respectively — via the
 * E2E_RETITLED_DOCUMENTS override seam. Content is byte-identical; only titles
 * change. One bump covers the wave's seed-content change.
 * v18 (PLAT-012): an explicit nineteenth document — share-e2e-revoked — is
 * seeded OUTSIDE the category loop from the committed fixture
 * src/db/fixtures/e2e-revocable-ordinary-notes.md (read at seed time, never
 * synthesized): published, public, category 'general', generated title
 * 'E2E Document 19 (general)', loop INSERT column shape with now()
 * timestamps, zero citations rows. The row ships PRE-REVOKE — is_public true
 * under a live token; revocation itself is PLAT-013's, driven through the
 * real platform API, and re-seed restores the public row via the ON CONFLICT
 * upsert (repeatably revocable). Documents rise 18 → 19 and the share-e2e%
 * token set grows from three to four; categories stay 17.
 * v19 (PLAT-014): documents 2-9 are retokened into grammar-valid circulating
 * fixtures spanning all four incumbent shapes — bare uuid (2, 3),
 * share-<uuid> (4, 5), mcp-<uuid> (6, 9; the shape share_document mints),
 * share-<a>-<b> (7 share-e2e-legacy, 8 share-e2e-forwarded) — so twelve
 * seeded documents carry tokens BOTH readers accept
 * (E2E_CIRCULATING_SHARE_TOKENS, which deliberately EXCLUDES the revocable
 * share-e2e-revoked). Document 1 stays frozen (Sprint-29 cutover comparator).
 * Document 7 gains a three-figure body whose destinations are BARE
 * fileObjectIds REUSING the three committed PNG file_objects document 12
 * already attaches: three new document_assets join rows only, so
 * document_assets moves 3 → 6 while file_objects stays 3 and no document
 * row is added. The token grammar regexes are consumed unchanged.
 */
export const E2E_SEED_VERSION = 19;

/**
 * LIB09-002 — fixed epoch for corpus uuidv7 derivation. NEVER the DB row's
 * now(): writeDocumentCorpus derives deterministic passage/source ids from
 * created_at_ms, so a fixed per-n epoch makes fresh-database re-runs
 * reproduce identical id sets (AC-5). Noon UTC 2026-03-12 mirrors document
 * 18's fixture day; arbitrary but frozen.
 */
const SEARCH_CORPUS_EPOCH_MS = Date.UTC(2026, 2, 12, 12, 0, 0);

/** Deterministic UUIDs (uuid v4-shaped) so Maestro / Zero can target stable ids. */
export const E2E_CONVERSATION_IDS = [
  '00000000-0000-4000-8000-0000000000e1',
  '00000000-0000-4000-8000-0000000000e2',
  '00000000-0000-4000-8000-0000000000e3',
] as const;

/** Sprint 25 reactive Maestro oracle — title exactly 'Streaming', ≥1 message. */
export const E2E_STREAMING_CONVERSATION_ID = '00000000-0000-4000-8000-0000000000e4';

export const E2E_REFERENCE_CONVERSATION_ID = '00000000-0000-0000-0000-000000000020';

export const E2E_DOCUMENT_CATEGORIES = [
  'research',
  'deep-research',
  'business',
  'technical-analysis',
  'patterns',
  'general',
  'academic',
  'factual',
  'platforms',
  'libraries',
  'competitive-analysis',
  'ai-roi',
  'cli',
  'framework',
  'service',
  'database',
  'tool',
] as const;

/** Sprint 01 committed reader-fixture share token for the figures document. */
export const E2E_FIGURES_SHARE_TOKEN = 'share-e2e-figures';

/** PLAT-005 — Sprint 02 committed long-form reader-fixture token for document 18. */
export const E2E_LONG_FORM_SHARE_TOKEN = 'share-e2e-long';

/** PLAT-012 — Sprint 05 committed revocable reader-fixture token for document 19. */
export const E2E_REVOKED_SHARE_TOKEN = 'share-e2e-revoked';

/** PLAT-012 — deterministic id of the revocable fixture document (share-e2e-revoked). */
export const E2E_REVOKED_DOCUMENT_ID = docId(19);

/**
 * FIX-FIXTURE-REMOTE — loopback base that document 12's absolute figure URLs
 * are seeded against. The documented e2e stack boots the origin on :4111
 * (SPRINT.md human gate step 7); integration harnesses that boot the origin
 * on an ephemeral port set HOLO_E2E_ORIGIN_BASE_URL so the seeded URLs match
 * the live origin exactly.
 */
export const E2E_ORIGIN_BASE_URL = 'http://127.0.0.1:4111';

/** Resolve the loopback origin base for absolute figure URLs. */
export function e2eOriginBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.HOLO_E2E_ORIGIN_BASE_URL?.trim();
  if (!raw) return E2E_ORIGIN_BASE_URL;
  const parsed = new URL(raw);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`HOLO_E2E_ORIGIN_BASE_URL must be an http(s) URL, got '${raw}'`);
  }
  return raw.replace(/\/+$/, '');
}

/**
 * PLAT-001/PLAT-005/PLAT-012/PLAT-014 — committed reader-fixture + circulating
 * tokens for seeded documents 2-12, 18 and 19, spanning every shape the
 * incumbent ever served: bare uuid (2, 3), share-<uuid> (4, 5), the
 * production-shape mcp-<uuid> that share_document mints (6, 9, 10), and
 * share-<a>-<b> (7 share-e2e-legacy, 8 share-e2e-forwarded, 11, 12, 18, 19).
 * The `f` nibble tag keeps the doc 2-9 token uuids visibly distinct from the
 * `b`-tagged documents.id values. Every other seeded document keeps its
 * deterministic `e2e-share-token-` value — including document 1, whose token
 * is the frozen Sprint 29 cutover comparator pinned byte-exact by
 * packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json
 * and which is NEVER retokened. RETOKEN only; the production token grammar is
 * consumed unchanged.
 */
export const E2E_RETOKENED_SHARE_TOKENS: Readonly<Record<number, string>> = {
  2: '00000000-0000-4000-8000-f00000000002',
  3: '00000000-0000-4000-8000-f00000000003',
  4: 'share-00000000-0000-4000-8000-f00000000004',
  5: 'share-00000000-0000-4000-8000-f00000000005',
  6: 'mcp-00000000-0000-4000-8000-f00000000006',
  7: 'share-e2e-legacy',
  8: 'share-e2e-forwarded',
  9: 'mcp-00000000-0000-4000-8000-f00000000009',
  10: 'mcp-00000000-0000-4000-8000-b0000000000a',
  11: 'share-e2e-plain',
  12: E2E_FIGURES_SHARE_TOKEN,
  18: E2E_LONG_FORM_SHARE_TOKEN,
  19: E2E_REVOKED_SHARE_TOKEN,
};

/**
 * PLAT-014 — the twelve grammar-valid PUBLIC circulating tokens: every
 * retokened token EXCEPT the deliberately revocable share-e2e-revoked, which
 * READ06-002 must stay free to revoke while READ06-001 asserts 200 on all
 * twelve. DERIVED from the retoken map — never a second hand-written list —
 * so a map edit can never leave the corpus and this constant disagreeing.
 * READ06-001's packages/web/e2e/sprint-06/fixtures/circulating-tokens.json
 * MUST be generated from THIS export.
 */
export const E2E_CIRCULATING_SHARE_TOKENS: readonly string[] = Object.values(
  E2E_RETOKENED_SHARE_TOKENS
)
  .filter((token) => token !== E2E_REVOKED_SHARE_TOKEN)
  .sort();

/**
 * PLAT-001/PLAT-005/PLAT-014 — derived share token for seeded document n: the
 * committed reader-fixture retokens win; every other document (including the
 * frozen document-1 cutover comparator) keeps its deterministic
 * e2e-share-token- value.
 * Exported so the seed and the unit suite derive tokens through ONE code path.
 */
export function e2eDerivedShareToken(n: number): string {
  return (
    E2E_RETOKENED_SHARE_TOKENS[n] ??
    `e2e-share-token-00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  );
}

/**
 * PLAT-011 — Sprint 04-A locked-scenario og:title literals for seeded documents
 * 11 (share-e2e-plain) and 12 (share-e2e-figures). Every other seeded document
 * keeps its generated `E2E Document ${n} (${category})` title from the loop.
 * Exported so the seed and the unit suite derive titles through ONE code path.
 */
export const E2E_RETITLED_DOCUMENTS: Readonly<Record<number, string>> = {
  11: 'Usage-based billing rollout',
  12: 'Edge Inference Cost Curves',
};

/**
 * PLAT-011 — derived title for seeded document n: the locked-scenario override
 * wins for documents 11 and 12; every other document keeps its generated value.
 * Exported so the seed and the unit suite derive titles through ONE code path.
 */
export function e2eDerivedTitle(n: number, category: string): string {
  return E2E_RETITLED_DOCUMENTS[n] ?? `E2E Document ${n} (${category})`;
}

/**
 * FIX-PLAT-009-1 — document 1's `created_at` pinned to the exact instant the
 * frozen Sprint 29 cutover comparator was captured at (`Date.UTC(2026, 7, 2)`
 * in article-provenance-projection.test.ts's FROZEN_COMPARATOR_DOC). Every
 * other seeded document keeps `now()`; only this row must byte-reproduce the
 * committed article-baseline-pre-freeze.json fixture on any calendar day.
 */
export const E2E_FROZEN_COMPARATOR_CREATED_AT = '2026-08-02T00:00:00.000Z';

/** Deterministic id of the Sprint 01 figures document (share-e2e-figures). */
export const E2E_FIGURES_DOCUMENT_ID = docId(12);

/**
 * PLAT-002 — committed PNG fixtures attached to document 12 as real BlobStore
 * bytes, file_objects rows and document_assets rows. STRICTLY one 2400x1600
 * chart and two 1200x800 figures; the first local image title carries the
 * committed `#wide` full-bleed marker consumed by the web reader. Bytes are
 * read from src/db/fixtures at seed time — never synthesized, never
 * placeholder pixels.
 */
export const E2E_DOCUMENT_ASSET_FIXTURES = [
  {
    file: 'e2e-chart-2400x1600.png',
    caption: 'Research pipeline throughput across the seeded evaluation window',
    title: 'Seeded evaluation chart #wide',
  },
  {
    file: 'e2e-figure-a-1200x800.png',
    caption: 'Recovery sequence for interrupted synchronization requests',
    title: 'Recovery sequence',
  },
  {
    file: 'e2e-figure-b-1200x800.png',
    caption: 'Storage fan-out across durable command replicas',
    title: 'Replica fan-out',
  },
] as const;

/**
 * PLAT-014 — captions for document 7's (share-e2e-legacy) three figures. The
 * figures REUSE the three committed PNG file_objects document 12 attaches; only
 * the captions differ, and deliberately NO `#wide` marker — full-bleed stays
 * document 12's assertion alone.
 */
const E2E_LEGACY_FIGURE_LABELS = [
  {
    caption: 'Legacy reader capture: annotated margin alongside the original text',
    title: 'Annotated margin',
  },
  {
    caption: 'Legacy reader capture: archived figure reproduction at original scale',
    title: 'Archived reproduction',
  },
  {
    caption: 'Legacy reader capture: survey snapshot preserved from the first import',
    title: 'Survey snapshot',
  },
] as const;

/**
 * PLAT-005 — the citation row the seed writes for share-e2e-long. The URL is
 * the exact literal the committed long-form fixture body links as a markdown
 * href exactly once (asserted by the seed-e2e unit suite, AC-3).
 */
export const E2E_LONG_FORM_CITATION_SOURCE_URL =
  'https://example.com/e2e-long-form-edge-inference-cost-curves';

/**
 * PLAT-005 — the explicit eighteenth document, seeded OUTSIDE the category
 * loop so the document count decouples from E2E_DOCUMENT_CATEGORIES.length
 * (which stays 17: it still drives the Toolbelt filter fixtures and the
 * report's categories field). The body is read from src/db/fixtures at seed
 * time — never synthesized, never generated filler; a missing fixture throws.
 * published_at and date agree on 2026-03-12 (the origin projects `date` today
 * and `published_at` after PLAT-006; both must say the same thing).
 */
export const E2E_LONG_FORM_DOCUMENT = {
  n: 18,
  id: docId(18),
  title: 'Edge Inference Cost Curves',
  category: 'research',
  shareToken: E2E_LONG_FORM_SHARE_TOKEN,
  // ponytail: noon UTC so published_at::date is 2026-03-12 in any realistic
  // session timezone (UTC midnight casts back a day for UTC-negative zones).
  publishedAt: '2026-03-12T12:00:00.000Z',
  date: '2026-03-12',
  bodyFile: 'e2e-long-form-edge-inference-cost-curves.md',
  citationId: e2eUuid('e', 81),
  citationSourceUrl: E2E_LONG_FORM_CITATION_SOURCE_URL,
  citationTitle: 'Holocron edge inference benchmark corpus',
} as const;

/**
 * PLAT-012 — the explicit nineteenth document, seeded OUTSIDE the category
 * loop like document 18 so the document count stays decoupled from
 * E2E_DOCUMENT_CATEGORIES.length (17: it still drives the Toolbelt filter
 * fixtures and the report's categories field). Deliberately ORDINARY: the
 * generated-title path supplies 'E2E Document 19 (general)' (one exported
 * derivation, e2eDerivedTitle), and the body is ~3 calm prose paragraphs read
 * from src/db/fixtures/e2e-revocable-ordinary-notes.md at seed time — a
 * missing or empty fixture throws, never a synthesized fallback. Zero
 * headings, zero image nodes, zero citations rows; the loop INSERT column
 * shape with now() timestamps (no doc-18-style pinned published_at/date
 * pair). The row ships PRE-REVOKE — is_public true under a live token;
 * revocation itself is PLAT-013's, driven through the real platform API, and
 * re-seed restores the public row via the ON CONFLICT upsert.
 */
export const E2E_REVOKED_DOCUMENT = {
  n: 19,
  id: E2E_REVOKED_DOCUMENT_ID,
  title: e2eDerivedTitle(19, 'general'),
  category: 'general',
  shareToken: E2E_REVOKED_SHARE_TOKEN,
  bodyFile: 'e2e-revocable-ordinary-notes.md',
} as const;

/**
 * Total seeded documents: the 17 category-cycled rows + the explicit
 * long-form (PLAT-005) and revocable (PLAT-012) fixture documents.
 */
export const E2E_DOCUMENT_COUNT = E2E_DOCUMENT_CATEGORIES.length + 2;

/**
 * FIX-RH-04B — the share-link transfer fixture.
 *
 * This mode exists for the SHR-001 transfer proof and for nothing else: five
 * documents carry a token — four public, one private that keeps its token (the
 * device's `unshare_document` writes NULL, so a private row that still holds a
 * token is the state the parity check must be able to see) — and one document
 * carries none, so the destination-only `not_on_source` drift has a real row to
 * attach a token to. Tokens are distinct by construction and never equal to a
 * document id: a difference prints the document id in full, so a token equal to
 * its id would leak through the one field that must stay clear of it.
 */
export const SHARE_LINKS_FIXTURE_DOCUMENTS = [
  {
    n: 1,
    title: 'Share fixture: live link one',
    content: 'Share-link transfer fixture document one.',
    token: 'shr001-fixture-link-1',
    live: true,
  },
  {
    n: 2,
    title: 'Share fixture: live link two',
    content: 'Share-link transfer fixture document two.',
    token: 'shr001-fixture-link-2',
    live: true,
  },
  {
    n: 3,
    title: 'Share fixture: live link three',
    content: 'Share-link transfer fixture document three.',
    token: 'shr001-fixture-link-3',
    live: true,
  },
  {
    n: 4,
    title: 'Share fixture: live link four',
    content: 'Share-link transfer fixture document four.',
    token: 'shr001-fixture-link-4',
    live: true,
  },
  {
    n: 5,
    title: 'Share fixture: private link',
    content: 'Share-link transfer fixture document five, kept private while it holds its link.',
    token: 'shr001-fixture-link-private',
    live: false,
  },
  {
    n: 6,
    title: 'Share fixture: no link',
    content: 'Share-link transfer fixture document six, which carries no link.',
    token: null,
    live: true,
  },
] as const;

/** The loopback hosts the share-link fixture may write to, and no other host. */
const SHARE_LINKS_FIXTURE_LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Every libpq environment name can redirect a connection without changing
 * `DATABASE_URL`, so the fixture refuses a run that also sets one: the guard is
 * only worth anything if the URL it reads is the URL Postgres would really open.
 */
const SHARE_LINKS_FIXTURE_PG_VAR = /^PG[A-Z]/;

/** One fully validated fixture target: the endpoint and the database on it. */
type ShareLinksFixtureTarget = {
  readonly protocol: string;
  readonly host: string;
  readonly port: string;
  readonly database: string;
};

class ShareFixtureRefusal extends Error {}

/** This mode never provisions, migrates or resets. Its caller must migrate a fresh database first. */
async function runShareFixture(
  databaseUrl: string,
  conflictingMode: boolean
): Promise<SeedE2eResult> {
  const result: SeedE2eResult = {
    ok: false,
    database: 'private fixture',
    seed_version: E2E_SEED_VERSION,
    seed_fingerprint: '',
    conversations: 0,
    messages: 0,
    documents: 0,
    categories: 0,
    feed_items: 0,
    subscription_sources: 0,
    subscription_content: 0,
    research_sessions: 0,
    research_iterations: 0,
    assimilation_sessions: 0,
    whats_new_reports: 0,
    document_assets: 0,
    passages: 0,
    embeddedPassages: 0,
    nullEmbeddingCount: 0,
    reset: false,
    messages_log: [],
    errors: [],
  };
  let sql: Sql | undefined;
  try {
    if (conflictingMode) {
      throw new ShareFixtureRefusal('seed:e2e: choose only one fixture mode');
    }
    assertShareLinksFixtureTarget(databaseUrl);
    // Do not resolve "localhost" again after verifying the IPv4 socket.
    const endpoint = new URL(databaseUrl);
    endpoint.hostname = '127.0.0.1';
    sql = createSql(endpoint.href, { max: 1 });
    const fixture = await seedShareLinksFixture(sql, endpoint);
    result.ok = true;
    result.documents = fixture.documents;
    result.seed_fingerprint = fixture.fingerprint;
    result.messages_log.push(
      'seeded 6 share-link fixture documents (5 share tokens: 4 live, 1 private)'
    );
  } catch (error) {
    result.errors.push(
      error instanceof ShareFixtureRefusal
        ? error.message
        : 'seed:e2e --share-links-fixture failed: cluster identity, schema or database operation unavailable'
    );
  } finally {
    await sql?.end({ timeout: 5 }).catch(() => undefined);
  }
  return result;
}

/**
 * Read one target URL and refuse anything that is not unambiguous.
 *
 * A URL query (`?host=…`, `?dbname=…`, `?service=…`, `?options=…`) can redirect
 * the connection, so no query is accepted at all. The port must be present:
 * a default port would silently target whichever cluster owns 5432.
 */
function parseShareLinksFixtureTarget(
  databaseUrl: string,
  sentence: string
): ShareLinksFixtureTarget {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new ShareFixtureRefusal(`${sentence}; the database URL cannot be read`);
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new ShareFixtureRefusal(`${sentence}; a PostgreSQL URL is required`);
  }
  if (parsed.search !== '') {
    // VALUE-FREE: the query itself may name a host, a service or a credential,
    // and this message is printed to the operator and captured in test output.
    throw new ShareFixtureRefusal(
      `${sentence}; the URL must not carry a query setting — a query can redirect the connection`
    );
  }
  if (parsed.hash !== '') {
    throw new ShareFixtureRefusal(`${sentence}; the URL must not carry a fragment`);
  }
  const host = parsed.hostname.trim().toLowerCase();
  if (!SHARE_LINKS_FIXTURE_LOOPBACK_HOSTS.has(host)) {
    throw new ShareFixtureRefusal(`${sentence}; the URL host must be localhost or 127.0.0.1`);
  }
  const port = parsed.port;
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65_535) {
    throw new ShareFixtureRefusal(
      `${sentence}; the URL must name the private cluster's port explicitly`
    );
  }
  const database = databaseNameFromUrl(databaseUrl);
  if (!/^holocron_test[a-z0-9_]*$/.test(database)) {
    throw new ShareFixtureRefusal(`${sentence}; the database name must start with holocron_test`);
  }
  return { protocol: parsed.protocol, host, port, database };
}

/**
 * True when a process exists. `EPERM` means it exists but belongs to another
 * user, which is still alive; `ESRCH` is the only "gone" answer.
 */
function shareLinksFixturePidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** The full command line of one live process, or null when it cannot be read. */
function shareLinksFixtureProcessCommand(pid: number): string | null {
  try {
    const answer = execFileSync('ps', ['-p', String(pid), '-o', 'command='], {
      encoding: 'utf8',
      timeout: 5_000,
    });
    return answer.trim() === '' ? null : answer.trim();
  } catch {
    return null;
  }
}

/** The working directory one live process was started in, or null. */
function shareLinksFixtureProcessCwd(pid: number): string | null {
  try {
    const answer = execFileSync('lsof', ['-nP', '-a', '-p', String(pid), '-d', 'cwd', '-Fn'], {
      encoding: 'utf8',
      timeout: 5_000,
    });
    const line = answer
      .split('\n')
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith('n/'));
    return line === undefined ? null : line.slice(1);
  } catch {
    return null;
  }
}

/** True only when the exact PID owns a TCP LISTEN socket on the exact port. */
function shareLinksFixtureProcessListensOn(pid: number, port: string): boolean {
  try {
    const answer = execFileSync(
      'lsof',
      ['-nP', '-a', '-p', String(pid), `-i4TCP:${port}`, '-sTCP:LISTEN', '-Fn'],
      { encoding: 'utf8', timeout: 5_000 }
    );
    return answer.split('\n').includes(`n127.0.0.1:${port}`);
  } catch {
    return false;
  }
}

/** The canonical path of an existing directory, or null when it cannot be read. */
function shareLinksFixtureCanonical(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/** True when two existing paths name the same directory after symlinks resolve. */
function shareLinksFixtureSameDirectory(left: string, right: string): boolean {
  const a = shareLinksFixtureCanonical(left);
  const b = shareLinksFixtureCanonical(right);
  return a !== null && b !== null && a === b;
}

/** Refuse persistent directories; the run-specific marker is checked separately. */
function assertShareLinksFixtureEphemeral(dataDir: string, sentence: string): void {
  const root = shareLinksFixtureCanonical(tmpdir());
  const canonical = shareLinksFixtureCanonical(dataDir);
  if (root === null || canonical === null || !canonical.startsWith(`${root}${sep}`)) {
    throw new ShareFixtureRefusal(
      `${sentence}; the cluster's data directory must live under this run's ephemeral temp directory`
    );
  }
}

/**
 * Bind the URL to the run-owned cluster through `HOLO_PRIVATE_PG_DATA_DIR`.
 *
 * A matching database name on any loopback port is still some other cluster's
 * database, and a lockfile is only two lines of text. Before any connection the
 * guard proves ALL of:
 *
 * - the data directory is inside this run's ephemeral temp root;
 * - the directory carries `PG_VERSION` = 18 and a `postmaster.pid`;
 * - the PID in that file is alive AND is a running PostgreSQL `postgres`
 *   process whose `-D` (or cwd) is that exact canonical directory;
 * - that exact PID owns the TCP LISTEN socket on the URL's exact port, so a
 *   stale lockfile or a reused port belonging to another listener is refused.
 */
function assertShareLinksFixtureOwnership(
  target: ShareLinksFixtureTarget,
  sentence: string,
  env: NodeJS.ProcessEnv
): void {
  const raw = env.HOLO_PRIVATE_PG_DATA_DIR;
  if (raw === undefined || raw.trim() === '') {
    throw new ShareFixtureRefusal(
      `${sentence}; HOLO_PRIVATE_PG_DATA_DIR must name the run-owned private cluster's data directory, so the target cannot be some other loopback cluster`
    );
  }
  const dataDir = resolve(raw.trim());
  if (!existsSync(dataDir) || !statSync(dataDir).isDirectory()) {
    throw new ShareFixtureRefusal(
      `${sentence}; the HOLO_PRIVATE_PG_DATA_DIR directory does not exist`
    );
  }
  assertShareLinksFixtureEphemeral(dataDir, sentence);

  const versionFile = join(dataDir, 'PG_VERSION');
  if (!existsSync(versionFile) || readFileSync(versionFile, 'utf8').trim() !== '18') {
    throw new ShareFixtureRefusal(
      `${sentence}; the HOLO_PRIVATE_PG_DATA_DIR directory is not a PostgreSQL 18 cluster`
    );
  }

  const pidFile = join(dataDir, 'postmaster.pid');
  if (!existsSync(pidFile)) {
    throw new ShareFixtureRefusal(
      `${sentence}; the cluster named by HOLO_PRIVATE_PG_DATA_DIR is not running (no postmaster.pid), so it cannot own the URL's port`
    );
  }
  const lines = readFileSync(pidFile, 'utf8').split('\n');
  const pid = Number((lines[0] ?? '').trim());
  const pidDataDir = (lines[1] ?? '').trim();
  const pidPort = (lines[3] ?? '').trim();
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new ShareFixtureRefusal(`${sentence}; postmaster.pid names no valid process id`);
  }
  if (!shareLinksFixturePidAlive(pid)) {
    throw new ShareFixtureRefusal(
      `${sentence}; the cluster named by HOLO_PRIVATE_PG_DATA_DIR has a stale postmaster.pid (its process is not running)`
    );
  }
  if (pidDataDir === '' || !shareLinksFixtureSameDirectory(pidDataDir, dataDir)) {
    throw new ShareFixtureRefusal(`${sentence}; postmaster.pid names a different data directory`);
  }

  const command = shareLinksFixtureProcessCommand(pid);
  if (command === null) {
    throw new ShareFixtureRefusal(
      `${sentence}; the process named by postmaster.pid cannot be read, so its ownership cannot be proven`
    );
  }
  const argv = command.split(/\s+/).filter((token) => token !== '');
  const program = basename(argv[0] ?? '');
  const dataFlag = argv.indexOf('-D');
  const commandDataDir = dataFlag >= 0 ? argv[dataFlag + 1] : undefined;
  const commandCwd = commandDataDir === undefined ? shareLinksFixtureProcessCwd(pid) : null;
  const bindsThisDirectory =
    commandDataDir !== undefined
      ? shareLinksFixtureSameDirectory(commandDataDir, dataDir)
      : commandCwd !== null && shareLinksFixtureSameDirectory(commandCwd, dataDir);
  if (program !== 'postgres' || !bindsThisDirectory) {
    throw new ShareFixtureRefusal(
      `${sentence}; the process named by postmaster.pid is not a PostgreSQL 18 postmaster bound to this data directory`
    );
  }
  if (!shareLinksFixtureProcessListensOn(pid, target.port) || pidPort !== target.port) {
    throw new ShareFixtureRefusal(
      `${sentence}; the process named by postmaster.pid does not own the requested IPv4 listener`
    );
  }
  // The fixture creator writes this exclusive marker into the newly initialized
  // cluster, not into a shared temp directory. A marker cannot authorize a
  // different parent process, database or postmaster incarnation.
  const nonce = env.HOLO_SHARE_FIXTURE_NONCE;
  const marker = JSON.parse(readFileSync(join(dataDir, 'share-fixture-owner.json'), 'utf8'));
  if (
    !nonce ||
    !/^[0-9a-f-]{36}$/.test(nonce) ||
    marker.nonce !== nonce ||
    marker.parent !== process.ppid ||
    marker.database !== target.database ||
    marker.postmaster !== lines[0] ||
    marker.started !== lines[2]
  ) {
    throw new ShareFixtureRefusal(
      `${sentence}; cluster is not bound to this fixture run and database`
    );
  }
}

/**
 * FIX-RH-04B — refuse any share-link fixture target except a test database on
 * the run-owned private loopback cluster.
 *
 * Deliberately separate from `assertSeedTargetAllowed`: that guard allows
 * `holocron_nonprod` and honours `HOLO_ALLOW_PROD_SEED`, while this mode must
 * refuse both. Nothing about the mode is a general seed path, so no override
 * widens it. Runs before provision, migration, reset, connection or blob write.
 */
export function assertShareLinksFixtureTarget(
  databaseUrl: string,
  env: NodeJS.ProcessEnv = process.env
): void {
  const sentence =
    'seed:e2e --share-links-fixture writes only to a holocron_test* database on localhost or 127.0.0.1';
  const target = parseShareLinksFixtureTarget(databaseUrl, sentence);
  for (const name of Object.keys(env)) {
    const value = env[name];
    if (SHARE_LINKS_FIXTURE_PG_VAR.test(name) && value !== undefined && value !== '') {
      throw new ShareFixtureRefusal(
        `${sentence}; a libpq variable is also set, so the connection target would be ambiguous — pass the target as DATABASE_URL only`
      );
    }
  }
  const ownerUrl = env.DATABASE_URL_OWNER;
  if (ownerUrl !== undefined && ownerUrl.trim() !== '') {
    const owner = parseShareLinksFixtureTarget(ownerUrl, sentence);
    if (
      owner.protocol !== target.protocol ||
      owner.host !== target.host ||
      owner.port !== target.port ||
      owner.database !== target.database
    ) {
      throw new ShareFixtureRefusal(
        `${sentence}; DATABASE_URL_OWNER names a different full endpoint than DATABASE_URL`
      );
    }
  }
  assertShareLinksFixtureOwnership(target, sentence, env);
}

/**
 * The share-link fixture's own write: exactly six documents, five of them
 * holding a token and four of those live. There is no reset. The emptiness check
 * and the inserts share one transaction, so a refusal changes no rows. The expected
 * columns are verified before the first write: a database whose schema is not
 * migrated refuses without changing a row.
 */
async function seedShareLinksFixture(
  sql: Sql,
  endpoint: URL
): Promise<{
  documents: number;
  fingerprint: string;
}> {
  const documents = SHARE_LINKS_FIXTURE_DOCUMENTS.length;
  const counts = { tokens: 0, live: 0 };
  await sql.begin(async (tx) => {
    const columns = await tx<{ column_name: string }[]>`
      SELECT column_name
        FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'documents'
         AND column_name IN (
           'id', 'title', 'content', 'category', 'status', 'is_public', 'share_token', 'created_at'
         )
    `;
    if (columns.length !== 8) {
      throw new Error(
        'seed:e2e --share-links-fixture refused: the documents schema is not migrated on this database — run bin/holo db:migrate first'
      );
    }
    const [server] = await tx<{ directory: string; correct: boolean }[]>`
      SELECT current_setting('data_directory') AS directory,
             current_setting('server_version_num')::int / 10000 = 18
             AND current_database() = ${endpoint.pathname.slice(1)}
             AND inet_server_addr() = '127.0.0.1'::inet
             AND inet_server_port() = ${Number(endpoint.port)} AS correct
    `;
    if (
      !server?.correct ||
      !shareLinksFixtureSameDirectory(server.directory, process.env.HOLO_PRIVATE_PG_DATA_DIR ?? '')
    ) {
      throw new ShareFixtureRefusal(
        'seed:e2e --share-links-fixture refused: cluster identity changed'
      );
    }

    // Lock first, then inspect on the same transaction so a second seeder
    // cannot pass the empty check concurrently. Migrations install three
    // control rows; only their original migration transactions are exempt.
    const tables = await tx<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
    `;
    for (const { tablename } of tables) {
      await tx`LOCK TABLE public.${tx(tablename)} IN SHARE ROW EXCLUSIVE MODE NOWAIT`;
    }
    for (const { tablename } of tables) {
      if (tablename === 'drizzle_migrations') continue;
      const bootstrap = ['budget_ceiling', 'queue_backend_meta', 'degraded_mode'].includes(
        tablename
      );
      const rows = await tx`SELECT 1 FROM public.${tx(tablename)} AS t
        WHERE NOT (${bootstrap} AND t.xmin IN (SELECT xmin FROM public.drizzle_migrations)) LIMIT 1`;
      if (rows.length) {
        throw new ShareFixtureRefusal(
          'seed:e2e --share-links-fixture refused: target already contains application rows'
        );
      }
    }
    for (const doc of SHARE_LINKS_FIXTURE_DOCUMENTS) {
      await tx.unsafe(
        `INSERT INTO documents (id, title, content, category, status, is_public, share_token, created_at)
         VALUES ($1::uuid, $2, $3, 'general', 'published', $4, $5, now())`,
        [e2eUuid('5', doc.n), doc.title, doc.content, doc.live, doc.token]
      );
    }
    const rows = await tx<{ tokens: number; live: number }[]>`
      SELECT count(*)::int AS tokens,
             count(*) FILTER (WHERE is_public)::int AS live
        FROM documents
       WHERE share_token IS NOT NULL
    `;
    counts.tokens = rows[0]?.tokens ?? 0;
    counts.live = rows[0]?.live ?? 0;
    if (counts.tokens !== 5 || counts.live !== 4) {
      throw new Error(
        `share-links fixture wrote ${String(documents)} documents but ${String(counts.tokens)} share tokens (${String(counts.live)} live); it must seed exactly 5 tokens, 4 of them live`
      );
    }
  });
  return {
    documents,
    fingerprint: fingerprint({
      version: E2E_SEED_VERSION,
      mode: 'share-links-fixture',
      documents,
      share_tokens: counts.tokens,
      live_share_tokens: counts.live,
    }),
  };
}

/**
 * FIX-FIXTURE-REMOTE — the two non-blob figure captions for document 12.
 *
 * Their destinations are resolved AT SEED TIME to the origin's own
 * unauthenticated asset route — `/article/share-e2e-figures/assets/<fileObjectId>`
 * for the real committed fixture bytes — instead of the former dead host
 * (`https://example.com/e2e-figures/*.png`), which 404s and renders every
 * figure after the third as a broken-image placeholder in the shared reader.
 *
 * Deliberate constraints:
 *   - `assetIndex` points into `E2E_DOCUMENT_ASSET_FIXTURES` and reuses ONLY
 *     the two in-measure 1200x800 figures — never the `#wide` chart (index 0),
 *     so the document's one full-bleed figure stays unique.
 *   - No new blobs or document_assets rows: the route serves only assets
 *     linked via document_assets, and both the PLAT-002 contract and the
 *     human gate pin that count at exactly 3.
 *   - Absolute (not document-relative) destinations keep these two requests
 *     OFF the reader's `/d/<token>/assets/<id>` route, whose Network panel the
 *     human gate counts at exactly 3.
 */
export const E2E_DOCUMENT12_REMOTE_IMAGES = [
  {
    assetIndex: 1,
    caption: 'Publication timeline of the underlying research corpus',
  },
  {
    assetIndex: 2,
    caption: 'Deployment topology referenced by the long-form evidence section',
  },
] as const;

/**
 * WEB-005 addendum, re-scoped by FIX-HOSTILE-FIXTURE-RESCOPE: the golden
 * hostile-markdown corpus lives INSIDE document 11's body (share-e2e-plain)
 * instead of an 18th document with a third share-e2e% token.
 *
 * A real origin-served negative corpus: raw `<script>`, a raw `onerror=`
 * handler image, and `javascript:`-URL markdown link and image payloads — the
 * vectors the sanitiser must strip — alongside the safe paragraph literal that
 * must survive exactly once. The e2e golden corpus in packages/web
 * (e2e/document-body-golden.spec.ts) pins the sanitised rendering of exactly
 * this record served through the real Worker; keep the payloads in sync.
 *
 * Deliberately absent from the addendum's original five-vector form: the SAFE
 * titled local-asset figure. A safe figure would render a real `<img>` on the
 * worker-served plain page and break sprint-gate step 19's pinned
 * `grep -c '<img'` = 0 invariant (and the plain corpus' zero-figure shape);
 * safe-figure + metadata preservation stays pinned by the figures document
 * corpus (share-e2e-figures, five figures with full metadata). No asset
 * reference also means no document_assets row — the count stays pinned at 3.
 */
export const E2E_HOSTILE_SECTION = `# E2E Hostile Markdown Fixture

<script>alert("hostile-script")</script>

A safe hostile-corpus paragraph survives sanitisation exactly once in the public reader.

<img src="https://example.com/e2e-hostile-handler.png" onerror="window.__hostileBreach = 1" alt="hostile handler image">

[hostile link](javascript:alert("hostile-link"))

![hostile url image](javascript:alert("hostile-img") "hostile url title")
`;

/** The safe literal inside E2E_HOSTILE_SECTION that must survive sanitisation
 * exactly once in the rendered public reader (AC-2). */
export const E2E_HOSTILE_SAFE_PARAGRAPH =
  'A safe hostile-corpus paragraph survives sanitisation exactly once in the public reader.';

const E2E_IMPROVEMENTS = [
  {
    id: e2eUuid('e', 1),
    title: 'E2E Improvement Open',
    description: 'A deterministic open improvement for native list, search, and detail coverage.',
    status: 'pending',
  },
  {
    id: e2eUuid('e', 2),
    title: 'E2E Improvement Closed',
    description: 'A deterministic completed improvement for the closed status filter.',
    status: 'completed',
  },
] as const;

const E2E_WHATS_NEW_FINDINGS = [
  {
    title: 'E2E Discovery: Native testing bridge',
    url: 'https://example.com/e2e-discovery-native-testing',
    source: 'Example Research',
    category: 'discovery',
    score: 91,
    summary: 'A deterministic discovery finding for native e2e coverage.',
  },
  {
    title: 'E2E Discovery: Durable knowledge graph',
    url: 'https://example.com/e2e-discovery-knowledge-graph',
    source: 'Example Research',
    category: 'discovery',
    score: 88,
    summary: 'A second discovery finding for category-filter membership checks.',
  },
  {
    title: 'E2E Release: Holocron 1.0',
    url: 'https://example.com/e2e-release-holocron-1',
    source: 'Example Releases',
    category: 'release',
    score: 95,
    summary: 'A deterministic release finding with a secure external source.',
  },
  {
    title: 'E2E Release: Native client update',
    url: 'https://example.com/e2e-release-native-client',
    source: 'Example Releases',
    category: 'release',
    score: 89,
    summary: 'A second release finding for category-filter membership checks.',
  },
  {
    title: 'E2E Trend: Agentic workflows',
    url: 'https://example.com/e2e-trend-agentic-workflows',
    source: 'Example Trends',
    category: 'trend',
    score: 84,
    summary: 'A deterministic trend finding for feed and source-navigation coverage.',
  },
  {
    title: 'E2E Discussion: Offline queue recovery',
    url: 'https://example.com/e2e-discussion-offline-queue',
    source: 'r/e2e',
    category: 'discussion',
    score: 82,
    summary: 'A deterministic social finding for native feed group coverage.',
  },
] as const;

const E2E_SUBSCRIPTION_SOURCES = [
  {
    id: e2eUuid('f', 1),
    creatorProfileId: e2eUuid('f', 101),
    sourceType: 'newsletter',
    identifier: 'e2e-aurora-newsletter',
    name: 'E2E Creator Aurora',
    url: 'https://example.com/e2e-aurora-newsletter',
    config: { platform: 'website' },
    autoResearch: true,
  },
  {
    id: e2eUuid('f', 2),
    creatorProfileId: e2eUuid('f', 101),
    sourceType: 'youtube',
    identifier: '@e2eaurora',
    name: 'E2E Creator Aurora',
    url: 'https://example.com/e2e-aurora-video',
    config: { platform: 'youtube' },
    autoResearch: true,
  },
  {
    id: e2eUuid('f', 3),
    creatorProfileId: null,
    sourceType: 'changelog',
    identifier: 'e2e-platform-release-notes',
    name: 'E2E Platform Release Notes',
    url: 'https://example.com/e2e-platform-release',
    config: { platform: 'website' },
    autoResearch: false,
  },
  {
    id: e2eUuid('f', 4),
    creatorProfileId: null,
    sourceType: 'reddit',
    identifier: 'r/e2e',
    name: 'E2E Community',
    url: 'https://example.com/e2e-community',
    config: {},
    autoResearch: false,
  },
] as const;

const E2E_SUBSCRIPTION_CONTENT = [
  {
    id: e2eUuid('f', 11),
    sourceId: E2E_SUBSCRIPTION_SOURCES[0].id,
    documentId: docId(1),
    title: 'E2E Aurora Article: Native Data Contracts',
    url: 'https://example.com/e2e-aurora-article',
    category: 'article',
    description:
      'A deterministic researched article for the Aurora creator group. It explains how durable data contracts keep native clients synchronized after a relaunch, including predictable fallback behavior when a field is unavailable.',
  },
  {
    id: e2eUuid('f', 12),
    sourceId: E2E_SUBSCRIPTION_SOURCES[1].id,
    documentId: docId(2),
    title: 'E2E Aurora Video: Zero Synchronization',
    url: 'https://example.com/e2e-aurora-video',
    category: 'video',
    description:
      'A deterministic researched video for the Aurora creator group. The walkthrough covers reactive synchronization, reconnect recovery, and the visible states a mobile operator should expect while data arrives.',
  },
  {
    id: e2eUuid('f', 13),
    sourceId: E2E_SUBSCRIPTION_SOURCES[2].id,
    documentId: docId(3),
    title: 'E2E Platform Release: Durable Commands',
    url: 'https://example.com/e2e-platform-release',
    category: 'release',
    description:
      'A deterministic researched release note for subscription search. It records the command durability changes, the migration expectations, and why retries do not create duplicate side effects.',
  },
  {
    id: e2eUuid('f', 14),
    sourceId: E2E_SUBSCRIPTION_SOURCES[3].id,
    documentId: docId(4),
    title: 'E2E Community Discussion: Offline Queue',
    url: 'https://example.com/e2e-community-discussion',
    category: 'social',
    description:
      'A deterministic researched social discussion for subscription search. The thread documents offline queue recovery, how pending work drains only once after reconnect, and the user-facing indicators that prove it.',
  },
] as const;

const E2E_RESEARCH_SESSIONS = [
  {
    id: e2eUuid('e', 51),
    topic: 'E2E Active Research: Native resilience',
    status: 'running',
    maxIterations: 4,
    currentIteration: 2,
    documentId: null,
  },
  {
    id: e2eUuid('e', 52),
    topic: 'E2E Completed Research: Durable mobile data',
    status: 'completed',
    maxIterations: 3,
    currentIteration: 3,
    documentId: null,
  },
  {
    id: e2eUuid('e', 53),
    topic: 'E2E Saved Research: Canonical document redirect',
    status: 'completed',
    maxIterations: 1,
    currentIteration: 1,
    documentId: docId(5),
  },
] as const;

const E2E_RESEARCH_ITERATIONS = [
  {
    id: e2eUuid('e', 61),
    sessionId: E2E_RESEARCH_SESSIONS[0].id,
    number: 1,
    status: 'completed',
    coverage: 2.5,
    summary: 'Established the baseline native synchronization and recovery constraints.',
  },
  {
    id: e2eUuid('e', 62),
    sessionId: E2E_RESEARCH_SESSIONS[0].id,
    number: 2,
    status: 'running',
    coverage: 3.2,
    summary:
      '## Current activity\nEvaluating interrupted requests and reconnection behavior without duplicate writes.\n\n## Next step\nCompare the recovered request sequence against the baseline before continuing.',
  },
  {
    id: e2eUuid('e', 63),
    sessionId: E2E_RESEARCH_SESSIONS[1].id,
    number: 1,
    status: 'completed',
    coverage: 2.8,
    summary: 'Collected durable data and offline recovery evidence.',
  },
  {
    id: e2eUuid('e', 64),
    sessionId: E2E_RESEARCH_SESSIONS[1].id,
    number: 2,
    status: 'completed',
    coverage: 3.7,
    summary: 'Validated mobile state transitions across background and relaunch.',
  },
  {
    id: e2eUuid('e', 65),
    sessionId: E2E_RESEARCH_SESSIONS[1].id,
    number: 3,
    status: 'completed',
    coverage: 4.4,
    summary:
      '## Executive summary\nDurable server commands and reactive reads preserve mobile correctness through transient failure.\n\n## Evidence\nThe recovery path resumes reads without duplicating durable writes and keeps the native view coherent after relaunch.',
    sources: [
      { title: 'React Native networking guide', url: 'https://reactnative.dev/docs/network' },
      {
        title: 'Expo development builds',
        url: 'https://docs.expo.dev/develop/development-builds/introduction/',
      },
    ],
  },
] as const;

const E2E_ASSIMILATION_SESSIONS = [
  {
    id: e2eUuid('e', 71),
    repositoryName: 'E2E Plan Render Repository',
    repositoryUrl: 'https://example.com/e2e/plan-render',
    planSummary: 'A reviewable native plan with durable approval controls.',
    planContent:
      '# E2E Assimilation Plan\n\n## Objective\nVerify that a proposed knowledge change is reviewable before execution.\n\n- Inspect the native data contract\n- Confirm the recovery path\n- Record the reviewer decision',
  },
  {
    id: e2eUuid('e', 72),
    repositoryName: 'E2E Feedback Repository',
    repositoryUrl: 'https://example.com/e2e/feedback',
    planSummary: 'A separate pending plan used to prove cancel and feedback behavior.',
    planContent:
      '# E2E Feedback Plan\n\n## Review\nCancel leaves this plan pending. Submitting feedback returns it to planning with the exact reviewer rationale.',
  },
  {
    id: e2eUuid('e', 73),
    repositoryName: 'E2E Approve Repository',
    repositoryUrl: 'https://example.com/e2e/approve',
    planSummary: 'A disposable plan used to prove a single durable approval execution.',
    planContent:
      '# E2E Approval Plan\n\n## Execute once\nApprove starts exactly one server-side execution and prevents a second approval.',
  },
] as const;

export type SeedE2eResult = {
  ok: boolean;
  database: string;
  seed_version: number;
  seed_fingerprint: string;
  conversations: number;
  messages: number;
  documents: number;
  categories: number;
  feed_items: number;
  subscription_sources: number;
  subscription_content: number;
  research_sessions: number;
  research_iterations: number;
  assimilation_sessions: number;
  whats_new_reports: number;
  /** PLAT-002/PLAT-014 — document_assets rows (figures doc 12 + legacy doc 7). */
  document_assets: number;
  /**
   * LIB09-002 — corpus-mode counts, measured from the database. passages is
   * the total passages rows after the corpus write; embeddedPassages counts
   * non-null (1024-dim) embeddings; nullEmbeddingCount must be 0 for ok:true
   * in --search-corpus mode (fail closed — a partial corpus is never success).
   * The default and --no-documents modes report 0/0/0: they write no passages.
   */
  passages: number;
  embeddedPassages: number;
  nullEmbeddingCount: number;
  reset: boolean;
  messages_log: string[];
  errors: string[];
};

function fingerprint(parts: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);
}

/** Build a deterministic UUID with a 12-hex trailing group. */
function e2eUuid(prefix: string, n: number): string {
  // prefix is a single hex nibble tag (a/b/c/d); n zero-padded to 11 hex digits → 12 total
  const tail = `${prefix}${n.toString(16).padStart(11, '0')}`;
  if (tail.length !== 12) {
    throw new Error(`e2eUuid tail must be 12 hex chars, got ${tail}`);
  }
  return `00000000-0000-4000-8000-${tail}`;
}

function msgId(convIndex: number, msgIndex: number): string {
  // encode conv*10+msg into the numeric payload
  return e2eUuid('a', convIndex * 10 + msgIndex);
}

function docId(n: number): string {
  return e2eUuid('b', n);
}

function feedId(n: number): string {
  return e2eUuid('c', n);
}

function whatsNewId(): string {
  return e2eUuid('d', 1);
}

/**
 * PLAT-002 / FIX-FIXTURE-REMOTE / FIX-SEED-ASSET-PATHS — the figure section
 * for document 12. Built from the REAL upsertFileObject ids: every
 * document-relative destination is the BARE fileObjectId persisted in
 * document_assets (the web reader's resolveAssetSrc joins a relative src onto
 * /d/<token>/assets, so any "assets/" prefix would double into a 404), and
 * every absolute destination is the origin's own asset route for those same
 * committed bytes. Exactly 5 captioned images: 3 document-relative + 2
 * origin-absolute; one local title carries `#wide`.
 */
function document12FiguresSection(
  assets: Array<{
    fileObjectId: string;
    caption: string;
    title: string;
  }>,
  originBase: string
): string {
  const localLines = assets
    // FIX-SEED-ASSET-PATHS: BARE fileObjectId — the reader's resolveAssetSrc
    // joins it onto /d/<token>/assets; an "assets/" prefix would double.
    .map((a) => `![${a.caption}](${a.fileObjectId} "${a.title}")`)
    .join('\n\n');
  const remoteLines = E2E_DOCUMENT12_REMOTE_IMAGES.map(({ assetIndex, caption }) => {
    const asset = assets.at(assetIndex);
    if (!asset) {
      throw new Error(
        `seed:e2e remote figure ${assetIndex} has no committed asset to resolve against`
      );
    }
    return `![${caption}](${originBase}/article/${E2E_FIGURES_SHARE_TOKEN}/assets/${asset.fileObjectId})`;
  }).join('\n\n');
  return `## Figure evidence

${localLines}

${remoteLines}`;
}

/**
 * PLAT-014 — the figure section for document 7 (share-e2e-legacy): exactly
 * three captioned images whose destinations are the BARE fileObjectIds of the
 * SAME committed PNG file_objects document 12 attaches (REUSED — no new
 * blobs, no new file_objects rows; only document_assets join rows are added).
 * Bare ids only: an absolute URL would bypass the Worker's token-scoped asset
 * route (resolveAssetSrc passes https?:// through unchanged), and an
 * `assets/` prefix would double into /d/<token>/assets/assets/<id> → 404.
 */
function document7FiguresSection(assets: Array<{ fileObjectId: string }>): string {
  const lines = E2E_LEGACY_FIGURE_LABELS.map(({ caption, title }, i) => {
    const asset = assets.at(i);
    if (!asset) {
      throw new Error(`seed:e2e legacy figure ${i} has no committed asset`);
    }
    return `![${caption}](${asset.fileObjectId} "${title}")`;
  }).join('\n\n');
  return `## Legacy figure evidence

${lines}`;
}

/**
 * DOC-02 needs a real, scrollable Markdown surface instead of a placeholder.
 * Keep it tied to the stable AI-ROI document so the Articles list can exercise
 * rich rendering without a special test-only route.
 */
function seededDocumentContent(
  n: number,
  category: string,
  figureAssets?: Array<{
    fileObjectId: string;
    caption: string;
    title: string;
  }>,
  originBase: string = E2E_ORIGIN_BASE_URL
): string {
  if (n !== 12) {
    const body = `Seeded e2e document #${n} in category ${category} for Maestro Zero reads.`;
    // WEB-005 addendum (re-scoped): document 11 is the plain negative control
    // AND the origin-served hostile-markdown corpus carrier. The Worker's
    // sanitiser must strip every hostile vector so the sprint-gate step 19
    // invariants hold (`<img` count 0, `Seeded e2e document` count 1).
    // PLAT-008 appends the character-class slug-divergence corpus AFTER the
    // hostile section as a second adversarial carrier riding the same document.
    if (n === 11) {
      return `${body}\n\n${E2E_HOSTILE_SECTION}\n\n${E2E_SLUG_DIVERGENCE_CORPUS}`;
    }
    // PLAT-014: document 7 (share-e2e-legacy) carries three figures over the
    // SAME committed file_objects document 12 reuses — BARE fileObjectId
    // destinations only, so every figure resolves through the Worker's own
    // token-scoped asset route.
    if (n === 7) {
      if (!figureAssets?.length) {
        throw new Error('seed:e2e document 7 requires the committed figure assets');
      }
      return `${body}\n\n${document7FiguresSection(figureAssets)}`;
    }
    return body;
  }

  const figuresSection = figureAssets?.length
    ? document12FiguresSection(figureAssets, originBase)
    : '';

  return `# E2E Markdown Reading Fixture

## Native document fidelity

This seeded article verifies **bold emphasis**, *italic emphasis*, and a [secure source](https://example.com/e2e-markdown-source) inside the same real document reader used by saved knowledge.

> A quoted callout must remain visually distinct and constrained to the reader width.

### Recovery checklist

- Preserve the originating list position when returning.
- Keep long paragraphs readable without horizontal clipping.
- Retain document actions after scrolling to the end.

1. Synchronize durable data.
2. Render its structured content.
3. Recover navigation context.

| Surface | Expected behavior |
| --- | --- |
| Reader | Structured text remains legible |
| Back | Returns to the same article list |

\`\`\`ts
const result = await recoverDocument();
assert(result.isDurable);
\`\`\`

## Long-form evidence

Native readers must keep a coherent line length when a report contains detailed operational context. This paragraph intentionally describes the same deterministic fixture in enough prose to cross the initial viewport while remaining ordinary product content: a durable command produces a server-side record, Zero synchronizes that record to the device, and the article screen preserves both the content hierarchy and the operator's path back to the library.

The second long paragraph ensures that scrolling reaches a true ending rather than only a short body. It records that recovery should be observable, source links should be reachable, and document-level actions should remain available after the user has read the complete evidence. The fixture is deterministic so a manual run can distinguish rendering regressions from changing upstream content.

## Completion

The end of this fixture is intentional: reaching it proves that the real scroll container handles headings, lists, a quote, a table, code, links, and long prose together.

${figuresSection}`;
}

/**
 * PLAT10-001 — the live facet-world verifier for `--search-corpus`. Queries
 * the REAL database and throws (fail closed, named message naming the broken
 * column and the pinned number) on any miss of the chip chain. Exported so
 * the PLAT10-001 live tests can run the exact verifier the seed itself runs
 * against a mutated world — constants are never compared without querying
 * Postgres. Pinned values were measured independently by mastra-planner and
 * mcp-planner on 2026-09-16: 104|68|35|26|174|1, 37 cell passages (the
 * candidate budget the query oracle relies on stays <= 100), and exactly 6
 * cell documents with a websearch_to_tsquery('english','latency') passage.
 */
export async function assertSearchCorpusFacetWorld(sql: Sql): Promise<void> {
  const expectCount = async (query: string, pinned: number, constraint: string) => {
    const rows = await sql.unsafe<{ n: number }[]>(query);
    const measured = rows[0]?.n ?? -1;
    if (measured !== pinned) {
      throw new Error(
        `--search-corpus facet world FAILED: ${constraint} — pinned ${pinned}, measured ${measured}`
      );
    }
  };

  // The chip chain: category research 104 (2 standing + 102 authored)
  // -> + research_type deep 68 -> + status published 35.
  await expectCount(
    `SELECT count(*)::int AS n FROM documents WHERE category = 'research'`,
    104,
    "category 'research' must total 104 (2 standing + 102 authored)"
  );
  await expectCount(
    `SELECT count(*)::int AS n FROM documents
     WHERE category = 'research' AND research_type = 'deep'`,
    68,
    "category research + research_type 'deep' must total 68"
  );
  await expectCount(
    `SELECT count(*)::int AS n FROM documents
     WHERE category = 'research' AND research_type = 'deep' AND status = 'published'`,
    35,
    "category research + research_type 'deep' + status 'published' must total 35"
  );

  // The 35-document cell's candidate budget: its passages number at most 100
  // (measured 37) — the ceiling the query oracle's both-legs pre-filter
  // ruling relies on.
  const cellPassageRows = await sql.unsafe<{ n: number }[]>(`
    SELECT count(*)::int AS n
    FROM passages p
    JOIN documents d ON p.document_id = d.id::text
    WHERE d.category = 'research' AND d.research_type = 'deep' AND d.status = 'published'
  `);
  const cellPassages = cellPassageRows[0]?.n ?? -1;
  if (cellPassages < 0 || cellPassages > 100) {
    throw new Error(
      `--search-corpus facet world FAILED: passages of the research + deep + published cell must number at most 100 (the query-oracle candidate budget; 37 measured at pin time) — measured ${cellPassages}`
    );
  }

  // The lexical leg inside the cell: 'latency' reaches exactly 6 documents.
  await expectCount(
    `SELECT count(DISTINCT p.document_id)::int AS n
     FROM passages p
     JOIN documents d ON p.document_id = d.id::text
     WHERE d.category = 'research' AND d.research_type = 'deep' AND d.status = 'published'
       AND p.search_vector @@ websearch_to_tsquery('english', 'latency')`,
    6,
    "documents in the research + deep + published cell whose passages match websearch_to_tsquery('english','latency') must total 6"
  );

  // The public/private split: 26 public (19 standing + the 7 authored ns,
  // all seven inside the cell) and 174 private.
  await expectCount(
    `SELECT count(*)::int AS n FROM documents WHERE is_public`,
    26,
    'is_public must be true for 26 documents (19 standing + the 7 authored public ns)'
  );
  await expectCount(
    `SELECT count(*)::int AS n FROM documents WHERE NOT is_public`,
    174,
    'is_public must be false for 174 documents'
  );
  await expectCount(
    `SELECT count(*)::int AS n FROM documents
     WHERE category = 'research' AND research_type = 'deep' AND status = 'published' AND is_public`,
    7,
    'is_public inside the research + deep + published cell must total 7 (exactly the shared documents)'
  );

  // The standing deep-research row stays the only one.
  await expectCount(
    `SELECT count(*)::int AS n FROM documents WHERE category = 'deep-research'`,
    1,
    "category 'deep-research' must total 1 (standing document 2)"
  );

  // World vocabularies: exactly the three research types and three statuses.
  const typeRows = await sql<{ v: string | null }[]>`
    SELECT string_agg(DISTINCT research_type, ',' ORDER BY research_type) AS v FROM documents
  `;
  if (typeRows[0]?.v !== 'deep,quick,web') {
    throw new Error(
      `--search-corpus facet world FAILED: distinct research_type must be exactly deep,quick,web — measured '${typeRows[0]?.v ?? 'NULL'}'`
    );
  }
  const statusRows = await sql<{ v: string | null }[]>`
    SELECT string_agg(DISTINCT status, ',' ORDER BY status) AS v FROM documents
  `;
  if (statusRows[0]?.v !== 'archived,draft,published') {
    throw new Error(
      `--search-corpus facet world FAILED: distinct status must be exactly archived,draft,published — measured '${statusRows[0]?.v ?? 'NULL'}'`
    );
  }
}

export async function seedE2eDatabase(options?: {
  databaseUrl?: string;
  reset?: boolean;
  /** Overrides the BlobStore root (default: HOLO_BLOB_ROOT or cwd/.tmp/holocron-blobs). */
  blobRoot?: string;
  /**
   * PLAT08-001 — empty-document mode (CLI: --no-documents). Skips ONLY the
   * document world (the figureAssets fixtures, the 17-category loop, the
   * explicit documents 18/19 + their citations row, and both document_assets
   * attach blocks); conversations, messages, feed_items, creator_profiles,
   * subscriptions, research, assimilation, improvements and whats_new all
   * still seed per v19. The two migration-0038 document_id references
   * (subscription_content rows, the saved research session) are NULLed — the
   * same semantics their ON DELETE SET NULL FKs already express — because
   * zero documents makes the deterministic docId values unsatisfiable. The
   * truncate + PLAT-002 orphan-blob cleanup still run under --reset, so the
   * lever is reversible: a follow-up full re-seed restores 19/6 through this
   * same entrypoint. E2E_SEED_VERSION stays 19 — a mode lever is not a seed
   * content revision.
   */
  noDocuments?: boolean;
  /**
   * LIB09-002 — search-corpus mode (CLI: --search-corpus). Beside the default
   * document world, authors the 181 deterministic topical documents from
   * fixtures/search-corpus.ts (documents 20..200, categories
   * research|transcript|digest verbatim), then runs EVERY document through
   * the production writeDocumentCorpus + embed-run pipeline so the
   * document-scoped hybrid search has real passages and real fleet embeddings
   * (1024-dim, zero nulls — verified fail-closed). Seed-time SQL assertions
   * enforce the scenario constraints (sentence exactly-once, zero-shared-words
   * neighbor, >= 3 paraphrases, verbatim categories). The DEFAULT path is
   * byte-identical: this mode only adds blocks guarded by searchCorpus, and
   * E2E_SEED_VERSION stays 19. Refuses holocron_nonprod — corpus-mode
   * verification is strictly private-cluster (holocron_test*), and --reset
   * here also truncates passages/sources (they are NOT in the default
   * truncate closure: their document_id columns are plain text, no FK).
   */
  searchCorpus?: boolean;
  /**
   * FIX-RH-04B — share-link transfer mode (CLI: --share-links-fixture).
   *
   * Writes ONLY the six-document share-link fixture: exactly five non-null
   * tokens (four live, one private) and one document with no token. Opt-in and
   * mutually exclusive with `--no-documents` and `--search-corpus`; the target
   * must be a `holocron_test*` database on localhost/127.0.0.1, on the cluster
   * whose data directory `HOLO_PRIVATE_PG_DATA_DIR` names, and is refused
   * before any provision, migration, reset, connection or blob write. Every
   * other mode is byte-for-byte unchanged and E2E_SEED_VERSION stays 19.
   */
  shareLinksFixture?: boolean;
}): Promise<SeedE2eResult> {
  const databaseUrl =
    options?.databaseUrl ??
    process.env.DATABASE_URL ??
    `postgres://127.0.0.1:5432/${NONPROD_DB_NAME}`;
  const reset = options?.reset !== false;
  const noDocuments = options?.noDocuments === true;
  const searchCorpus = options?.searchCorpus === true;
  const shareLinksFixture = options?.shareLinksFixture === true;
  let passagesCount = 0;
  let embeddedPassages = 0;
  let nullEmbeddingCount = 0;
  const messages_log: string[] = [];
  const errors: string[] = [];

  if (shareLinksFixture) return runShareFixture(databaseUrl, noDocuments || searchCorpus);

  try {
    assertSeedTargetAllowed(databaseUrl);

    // ── LIB09-002 — search-corpus mode guards (before ANY database work) ──
    // Fail closed before a single row is written: a partial corpus is never
    // reported as success, and a fleet-down run never reaches the truncate.
    if (searchCorpus) {
      if (noDocuments) {
        throw new Error('seed:e2e: --search-corpus and --no-documents are mutually exclusive');
      }
      const corpusDbName = databaseNameFromUrl(databaseUrl);
      if (corpusDbName === NONPROD_DB_NAME || corpusDbName === 'holocron') {
        throw new Error(
          `seed:e2e --search-corpus refuses database '${corpusDbName}' — corpus-mode runs are strictly private-cluster (holocron_test*); the shared database keeps other PRDs' passages/sources`
        );
      }
      try {
        // Live health probe against the embed role (honours FLEET_URL).
        await resolveModel('embed');
      } catch (err) {
        throw new Error(
          `seed:e2e --search-corpus fleet preflight FAILED: the local inference fleet is unreachable. Start it with fleet-start (LiteLLM http://127.0.0.1:4545 — Qwen3-Embedding 1024-dim embed role). Refusing to write a corpus whose passages could never be embedded; no zero-vector or synthetic fallback exists. Cause: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      }
    }
  } catch (err) {
    return {
      ok: false,
      database: databaseNameFromUrl(databaseUrl),
      seed_version: E2E_SEED_VERSION,
      seed_fingerprint: '',
      conversations: 0,
      messages: 0,
      documents: 0,
      categories: 0,
      feed_items: 0,
      subscription_sources: 0,
      subscription_content: 0,
      research_sessions: 0,
      research_iterations: 0,
      assimilation_sessions: 0,
      whats_new_reports: 0,
      document_assets: 0,
      passages: 0,
      embeddedPassages: 0,
      nullEmbeddingCount: 0,
      reset,
      messages_log,
      errors: [err instanceof Error ? err.message : String(err)],
    };
  }

  // Prefer nonprod provision path when targeting holocron_nonprod
  if (databaseNameFromUrl(databaseUrl) === NONPROD_DB_NAME) {
    const prov = await provisionNonprodNamespace({ ownerUrl: databaseUrl });
    messages_log.push(...prov.messages);
    if (!prov.ok) {
      return {
        ok: false,
        database: NONPROD_DB_NAME,
        seed_version: E2E_SEED_VERSION,
        seed_fingerprint: '',
        conversations: 0,
        messages: 0,
        documents: 0,
        categories: 0,
        feed_items: 0,
        subscription_sources: 0,
        subscription_content: 0,
        research_sessions: 0,
        research_iterations: 0,
        assimilation_sessions: 0,
        whats_new_reports: 0,
        document_assets: 0,
        passages: 0,
        embeddedPassages: 0,
        nullEmbeddingCount: 0,
        reset,
        messages_log,
        errors: prov.errors,
      };
    }
  } else if (!isProdDatabaseUrl(databaseUrl)) {
    const mig = await applyMigrations({ databaseUrl });
    messages_log.push(...mig.messages);
    if (!mig.ok) {
      errors.push(...mig.errors);
    }
  }

  const sql = createSql(databaseUrl);
  // FIX-FIXTURE-REMOTE: resolved once per seed run so the absolute figure URLs
  // in document 12 point at the origin the e2e stack will actually serve.
  const originBase = e2eOriginBaseUrl();
  // PLAT-002: content hashes of blobs previously linked to the figures
  // document (captured pre-truncate when resetting). Cleanup after re-seed may
  // delete only these — and only when no file_objects row references them.
  let priorFigureBlobHashes: string[] = [];
  try {
    if (reset) {
      // PLAT-002: blob cleanup may delete only blobs previously linked to the
      // deterministic E2E figures document — capture those hashes BEFORE the
      // truncate removes the join rows that identify them.
      const priorFigureBlobs = await sql<{ content_hash: string }[]>`
        SELECT f.content_hash
        FROM document_assets a
        JOIN file_objects f ON f.id::text = a.file_object_id
        WHERE a.document_id = ${E2E_FIGURES_DOCUMENT_ID}
      `;
      priorFigureBlobHashes = priorFigureBlobs.map((row) => row.content_hash);

      // data_plane_ponr is the UC-SYNC-04 append-only point-of-no-return ledger.
      // Its BEFORE TRUNCATE trigger (migration 0031) refuses to reset it — and a
      // nonprod e2e seed must never destroy that record anyway — so reset
      // preserves it alongside the migrations bookkeeping table.
      //
      // Fulcrum ledger tables (migration 0043) refuse TRUNCATE unless the
      // transaction sets fulcrum.allow_ledger_reset. Production modules under
      // src/ must never set that GUC (FUL-FIX-002); this seed does not insert
      // Fulcrum rows, so it preserves the ledger the same way as data_plane_ponr.
      //
      // FIX-GATE06-5: holocron_nonprod is shared with other PRDs (Fulcrum's
      // mission runtime keeps mission_*, passages and sources there), so reset
      // truncates only the tables this seed writes plus every table that
      // references one by foreign key, transitively, read from pg_constraint at
      // run time. No CASCADE: the closure already holds every referencing
      // table, so CASCADE would add nothing — and if the closure is ever
      // incomplete (an excluded table gaining an FK to an owned table), Postgres
      // refuses the TRUNCATE loudly instead of reaching past the owned set.
      const seedTables = [
        'assimilation_sessions',
        'chat_messages',
        'citations',
        'conversations',
        'creator_profiles',
        'document_assets',
        'documents',
        'feed_items',
        'file_objects',
        'improvement_requests',
        'research_iterations',
        'research_sessions',
        'subscription_content',
        'subscription_sources',
        'whats_new_reports',
      ];
      const tables = await sql<{ name: string }[]>`
        WITH RECURSIVE owned(oid) AS (
          SELECT c.oid
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public'
            AND c.relkind = 'r'
            AND c.relname IN ${sql(seedTables)}
          UNION
          SELECT con.conrelid
          FROM pg_constraint con
          JOIN owned o ON con.confrelid = o.oid
          WHERE con.contype = 'f'
        )
        SELECT o.oid::regclass::text AS name
        FROM owned o
        JOIN pg_class c ON c.oid = o.oid
        WHERE c.relname NOT IN (
            'drizzle_migrations',
            'data_plane_ponr',
            'candidates',
            'belief_scores',
            'weight_versions',
            'weight_components',
            'domain_tier_versions',
            'domain_tiers',
            'touches',
            'probes',
            'claim_evidence_bindings'
          )
        ORDER BY 1
      `;
      if (tables.length) {
        // regclass text is already a correctly quoted identifier.
        const list = tables.map((t) => t.name).join(', ');
        await sql.unsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY`);
        messages_log.push(
          `truncated ${tables.length} e2e-owned tables (seed tables + foreign-key children)`
        );
      }
      // LIB09-002: passages/sources are NOT in the documents FK closure (their
      // document_id columns are plain text), so corpus mode truncates them
      // explicitly — never in the default mode, whose byte-identity contract
      // and the shared nonprod database both forbid touching them.
      if (searchCorpus) {
        await sql.unsafe('TRUNCATE TABLE passages, sources RESTART IDENTITY');
        messages_log.push('search-corpus mode: truncated passages + sources (corpus-owned reset)');
      }
      messages_log.push('preserved append-only data_plane_ponr ledger (UC-SYNC-04)');
    }

    // ── conversations + messages ──────────────────────────────────────────
    const titles = ['E2E Conversation Alpha', 'E2E Conversation Beta', 'E2E Conversation Gamma'];
    let messageCount = 0;
    for (const [i, id] of E2E_CONVERSATION_IDS.entries()) {
      const title = titles.at(i);
      if (!id || !title) {
        throw new Error(`seed conversation ${i} is missing its id or title`);
      }
      const preview = `Hello from ${title}`;
      await sql.unsafe(
        `INSERT INTO conversations (id, title, last_message_preview, created_at, updated_at)
         VALUES ($1::uuid, $2, $3, now(), now())
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           last_message_preview = EXCLUDED.last_message_preview,
           updated_at = now()`,
        [id, title, preview]
      );
      // user + assistant message per conversation
      for (const [j, role] of [
        ['1', 'user'],
        ['2', 'assistant'],
      ] as const) {
        const mid = msgId(i + 1, Number(j));
        const content =
          role === 'user' ? `User seed message for ${title}` : `Assistant seed reply for ${title}`;
        await sql.unsafe(
          `INSERT INTO chat_messages (id, conversation_id, role, content, message_type, created_at)
           VALUES ($1::uuid, $2, $3, $4, 'text', now())
           ON CONFLICT (id) DO UPDATE SET
             content = EXCLUDED.content,
             role = EXCLUDED.role`,
          [mid, id, role, content]
        );
        messageCount += 1;
      }

      // S31-FE-04: prefix-colliding pair on Conversation Alpha (shared 24-char prefix).
      // m1/m2 stay distinct by durable id; never content-prefix identity.
      if (i === 0) {
        const prefixPair: Array<[number, string]> = [
          [3, 'Summarise the quarterly report for Q1'],
          [4, 'Summarise the quarterly report for Q2'],
        ];
        for (const [j, content] of prefixPair) {
          const mid = msgId(i + 1, j);
          await sql.unsafe(
            `INSERT INTO chat_messages (id, conversation_id, role, content, message_type, created_at)
             VALUES ($1::uuid, $2, 'user', $3, 'text', now())
             ON CONFLICT (id) DO UPDATE SET
               content = EXCLUDED.content,
               role = EXCLUDED.role`,
            [mid, id, content]
          );
          messageCount += 1;
        }
        messages_log.push('seeded prefix-colliding message pair on Alpha (24-char shared prefix)');
      }
    }
    messages_log.push(
      `seeded ${E2E_CONVERSATION_IDS.length} conversations + ${messageCount} messages`
    );

    // REDHAT-FIX-01 / S-REACTIVE-01: deterministic 'Streaming' conversation so
    // Maestro visible: "Streaming" oracles and the seeded-streaming-conversation
    // fixture match real Postgres rows (not optional:true greenwash).
    {
      const id = E2E_STREAMING_CONVERSATION_ID;
      const title = 'Streaming';
      const preview = 'Hello from Streaming';
      await sql.unsafe(
        `INSERT INTO conversations (id, title, last_message_preview, created_at, updated_at)
         VALUES ($1::uuid, $2, $3, now(), now())
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           last_message_preview = EXCLUDED.last_message_preview,
           updated_at = now()`,
        [id, title, preview]
      );
      // conv index 4 keeps msg UUIDs distinct from Alpha/Beta/Gamma (1..3)
      for (const [j, role] of [
        ['1', 'user'],
        ['2', 'assistant'],
      ] as const) {
        const mid = msgId(4, Number(j));
        const content =
          role === 'user' ? `User seed message for ${title}` : `Assistant seed reply for ${title}`;
        await sql.unsafe(
          `INSERT INTO chat_messages (id, conversation_id, role, content, message_type, created_at)
           VALUES ($1::uuid, $2, $3, $4, 'text', now())
           ON CONFLICT (id) DO UPDATE SET
             content = EXCLUDED.content,
             role = EXCLUDED.role`,
          [mid, id, role, content]
        );
        messageCount += 1;
      }
      messages_log.push('seeded Streaming conversation + 2 messages');
    }

    // CHAT-15 uses the same stable reference route as the non-E2E seed. Keep
    // this conversation message-free so the manual run can prove exactly-once
    // creation of its unique user and assistant rows.
    await sql.unsafe(
      `INSERT INTO conversations (id, title, last_message_preview, created_at, updated_at)
       VALUES ($1::uuid, 'Sprint 20 reference conversation', '', now(), now())
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         last_message_preview = EXCLUDED.last_message_preview,
         updated_at = now()`,
      [E2E_REFERENCE_CONVERSATION_ID]
    );
    messages_log.push('seeded Sprint 20 reference conversation');

    // ── document 12 figure assets (PLAT-002) ────────────────────────────────
    // Real committed PNG bytes → BlobStore.put → upsertFileObject. The returned
    // ids feed both document_assets and the document-relative Markdown below,
    // so the article's asset destinations are the persisted file-object ids.
    // PLAT08-001: the whole block is document-world and skipped in
    // --no-documents mode; the BlobStore itself stays live because the
    // PLAT-002 orphan-blob cleanup below still needs it under --reset.
    const blobStore = new BlobStore(options?.blobRoot ?? defaultBlobRoot());
    const figureAssets: Array<{
      fileObjectId: string;
      contentHash: string;
      byteSize: number;
      caption: string;
      title: string;
    }> = [];
    if (!noDocuments) {
      for (const fixture of E2E_DOCUMENT_ASSET_FIXTURES) {
        const bytes = readFileSync(join(import.meta.dirname, 'fixtures', fixture.file));
        if (bytes.length === 0) {
          throw new Error(`seed:e2e fixture ${fixture.file} is empty`);
        }
        const put = await blobStore.put(bytes, { filename: fixture.file });
        if (put.mimeType !== 'image/png') {
          throw new Error(`seed:e2e fixture ${fixture.file} is not a PNG (mime ${put.mimeType})`);
        }
        const fileObject = await upsertFileObject(sql, {
          contentHash: put.sha256,
          mimeType: put.mimeType,
          byteSize: put.byteLength,
          storagePath: put.relativePath,
          originalName: fixture.file,
          metadata: {
            producers: ['seed:e2e'],
            sourceRefs: [`seed-e2e:document-12:${fixture.file}`],
          },
        });
        figureAssets.push({
          fileObjectId: fileObject.id,
          contentHash: put.sha256,
          byteSize: put.byteLength,
          caption: fixture.caption,
          title: fixture.title,
        });
      }
      messages_log.push(
        `wrote ${figureAssets.length} figure PNG blobs to blob root ${blobStore.root}`
      );
    }

    // ── documents 1..17 (multi-category loop; PLAT-005 adds document 18 below) ────────────────────────────────────
    // HIGH-3 / GATE-FIX-002 + GATE-FIX-007: every seeded public doc carries a
    // stable share_token so share-url-mastra can assert Mastra /article/ on any
    // list card, regardless of its seed insertion order.
    // PLAT08-001: the loop is the document world — skipped whole in
    // --no-documents mode (report counts are measured from the database, so
    // the empty world answers 0 without flipping any constant).
    if (!noDocuments) {
      for (let n = 1; n <= E2E_DOCUMENT_CATEGORIES.length; n++) {
        const id = docId(n);
        const category = E2E_DOCUMENT_CATEGORIES.at((n - 1) % E2E_DOCUMENT_CATEGORIES.length);
        if (!category) {
          throw new Error(`seed category missing for document ${n}`);
        }
        // PLAT-011: documents 11 and 12 carry the locked-scenario og:title literals;
        // every other document keeps its generated value. One derivation path.
        const title = e2eDerivedTitle(n, category);
        // PLAT-002/PLAT-014: documents 7 and 12 embed the REAL file-object ids so
        // their document-relative image destinations match the document_assets rows.
        const content = seededDocumentContent(
          n,
          category,
          n === 7 || n === 12 ? figureAssets : undefined,
          originBase
        );
        // PLAT-001/PLAT-005/PLAT-012/PLAT-014: documents 2-12, 18 and 19 carry
        // grammar-valid circulating / committed reader-fixture tokens; every other
        // document (including the frozen document-1 cutover comparator) keeps its
        // deterministic e2e-share-token- value. One derivation, shared with the unit suite.
        const shareToken = e2eDerivedShareToken(n);
        const isToolbeltDocument = [
          'libraries',
          'cli',
          'framework',
          'service',
          'database',
          'tool',
        ].includes(category);
        // FIX-PLAT-009-1: document 1's created_at is pinned to the frozen
        // Sprint 29 comparator instant; every other document keeps now().
        const createdAt = n === 1 ? E2E_FROZEN_COMPARATOR_CREATED_AT : null;
        await sql.unsafe(
          `INSERT INTO documents (
             id, title, content, category, status, is_public, share_token, file_path, file_type, created_at
           ) VALUES ($1::uuid, $2, $3, $4, 'published', true, $5, $6, $7, COALESCE($8::timestamptz, now()))
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             content = EXCLUDED.content,
             category = EXCLUDED.category,
             status = EXCLUDED.status,
             is_public = EXCLUDED.is_public,
             share_token = EXCLUDED.share_token,
             file_path = EXCLUDED.file_path,
             file_type = EXCLUDED.file_type`,
          [
            id,
            title,
            content,
            category,
            shareToken,
            isToolbeltDocument ? `https://example.com/e2e-toolbelt-${category}` : null,
            isToolbeltDocument ? 'website' : null,
            createdAt,
          ]
        );
      }
      const categorySet = new Set(E2E_DOCUMENT_CATEGORIES);
      messages_log.push(
        `seeded ${E2E_DOCUMENT_CATEGORIES.length} loop documents across ${categorySet.size} categories`
      );
      messages_log.push(
        'retokened documents 2-9 into the circulating grammar-valid corpus (PLAT-014) + 10/11/12 to Sprint 01 reader fixtures'
      );
      messages_log.push(
        'embedded WEB-005 hostile-markdown corpus section in share-e2e-plain (worker sanitiser must strip it)'
      );
    }

    // ── document 18 — the PLAT-005 long-form fixture document ────────────
    // Defined explicitly OUTSIDE the category loop: the loop stays welded to
    // the 17 Toolbelt categories; this row decouples the document count from
    // the category count. The body is read from the committed fixture at seed
    // time — a missing or empty fixture throws, never a synthesized fallback.
    // PLAT08-001: document-world — skipped (with its citations row) in
    // --no-documents mode.
    if (!noDocuments) {
      const doc = E2E_LONG_FORM_DOCUMENT;
      const body = readFileSync(join(import.meta.dirname, 'fixtures', doc.bodyFile), 'utf8');
      if (body.trim().length === 0) {
        throw new Error(`seed:e2e fixture ${doc.bodyFile} is empty`);
      }
      await sql.unsafe(
        `INSERT INTO documents (
           id, title, content, category, status, is_public, share_token, published_at, date, created_at
         ) VALUES ($1::uuid, $2, $3, $4, 'published', true, $5, $6::timestamptz, $7, now())
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           content = EXCLUDED.content,
           category = EXCLUDED.category,
           status = EXCLUDED.status,
           is_public = EXCLUDED.is_public,
           share_token = EXCLUDED.share_token,
           published_at = EXCLUDED.published_at,
           date = EXCLUDED.date`,
        [doc.id, doc.title, body, doc.category, doc.shareToken, doc.publishedAt, doc.date]
      );
      messages_log.push(
        `seeded share-e2e-long 'Edge Inference Cost Curves' (document 18) from committed fixture ${doc.bodyFile}`
      );

      await sql.unsafe(
        `INSERT INTO citations (
           id, document_id, source_url, source_title, source_domain, retrieved_at, created_at
         ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, now(), now())
         ON CONFLICT (id) DO UPDATE SET
           document_id = EXCLUDED.document_id,
           source_url = EXCLUDED.source_url,
           source_title = EXCLUDED.source_title,
           source_domain = EXCLUDED.source_domain,
           retrieved_at = EXCLUDED.retrieved_at`,
        [
          doc.citationId,
          doc.id,
          doc.citationSourceUrl,
          doc.citationTitle,
          new URL(doc.citationSourceUrl).host,
        ]
      );
      messages_log.push(
        `seeded 1 citations row for share-e2e-long (source_url ${doc.citationSourceUrl})`
      );
    }

    // ── document 19 — the PLAT-012 revocable ordinary fixture document ────
    // Explicitly OUTSIDE the category loop like document 18. Loop INSERT
    // column shape (file_path/file_type NULL — 'general' is not a Toolbelt
    // category) with now() timestamps: no pinned published_at/date pair, no
    // citations row. The body is read from the committed fixture at seed
    // time — a missing or empty fixture throws, never a synthesized fallback.
    // Ships PRE-REVOKE (is_public true + live token); PLAT-013 revokes
    // through the real platform API, and the ON CONFLICT upsert above
    // restores the public row on re-seed.
    // PLAT08-001: document-world — skipped in --no-documents mode.
    if (!noDocuments) {
      const doc = E2E_REVOKED_DOCUMENT;
      const body = readFileSync(join(import.meta.dirname, 'fixtures', doc.bodyFile), 'utf8');
      if (body.trim().length === 0) {
        throw new Error(`seed:e2e fixture ${doc.bodyFile} is empty`);
      }
      await sql.unsafe(
        `INSERT INTO documents (
           id, title, content, category, status, is_public, share_token, file_path, file_type, created_at
         ) VALUES ($1::uuid, $2, $3, $4, 'published', true, $5, NULL, NULL, now())
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           content = EXCLUDED.content,
           category = EXCLUDED.category,
           status = EXCLUDED.status,
           is_public = EXCLUDED.is_public,
           share_token = EXCLUDED.share_token`,
        [doc.id, doc.title, body, doc.category, doc.shareToken]
      );
      messages_log.push(
        `seeded share-e2e-revoked '${doc.title}' (document 19) from committed fixture ${doc.bodyFile}`
      );
    }

    // ── document_assets for the figures document (PLAT-002) ───────────────
    // PLAT08-001: both attach blocks are document-world — skipped in
    // --no-documents mode (figureAssets is empty there anyway; the gate keeps
    // the intent explicit instead of relying on the empty array).
    if (!noDocuments) {
      for (const asset of figureAssets) {
        await sql.unsafe(
          `INSERT INTO document_assets (document_id, file_object_id)
           VALUES ($1, $2)
           ON CONFLICT (document_id, file_object_id) DO NOTHING`,
          [E2E_FIGURES_DOCUMENT_ID, asset.fileObjectId]
        );
      }
      messages_log.push(
        `attached ${figureAssets.length} document_assets rows to share-e2e-figures`
      );

      // ── document_assets for document 7 (PLAT-014) ─────────────────────────
      // REUSES the same three committed file_objects — no new blobs, no new
      // file_objects rows. Only the join rows are new: document_assets 3 → 6.
      for (const asset of figureAssets) {
        await sql.unsafe(
          `INSERT INTO document_assets (document_id, file_object_id)
           VALUES ($1, $2)
           ON CONFLICT (document_id, file_object_id) DO NOTHING`,
          [docId(7), asset.fileObjectId]
        );
      }
      messages_log.push(`attached ${figureAssets.length} document_assets rows to share-e2e-legacy`);
    }

    // ── LIB09-002 — search-corpus mode: author 181 docs, corpus-write ALL
    // 200 documents through the production pipeline, embed them through the
    // REAL fleet, and enforce the scenario constraints with live SQL. The
    // default path never enters this block (byte-identity contract).
    if (searchCorpus) {
      // (a) author documents 20..200 from the committed corpus definition.
      // PLAT10-001: research_type, status, and is_public come from the pure
      // rule searchCorpusFacets(n) — written by THIS insert (and its ON
      // CONFLICT update), never by an UPDATE pass after it, so a partially
      // seeded world can never carry half an overlay. Standing documents
      // 1-19 are untouched here: research_type NULL, status 'published',
      // is_public true.
      for (const doc of SEARCH_CORPUS_DOCUMENTS) {
        const facets = searchCorpusFacets(doc.n);
        await sql.unsafe(
          `INSERT INTO documents (id, title, content, category, research_type, status, is_public, created_at)
           VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, now())
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             content = EXCLUDED.content,
             category = EXCLUDED.category,
             research_type = EXCLUDED.research_type,
             status = EXCLUDED.status,
             is_public = EXCLUDED.is_public`,
          [
            docId(doc.n),
            doc.title,
            doc.body,
            doc.category,
            facets.researchType,
            facets.status,
            facets.isPublic,
          ]
        );
      }
      messages_log.push(
        `authored ${SEARCH_CORPUS_DOCUMENTS.length} search-corpus documents (n=20..200, categories research|transcript|digest verbatim, research_type/status/is_public from searchCorpusFacets)`
      );

      // (b) corpus write over EVERY document (the standing 19 byte-intact plus
      // the 181 authored). created_at_ms is a FIXED epoch per n — never the
      // DB row's now() — so passage/source ids are deterministic uuidv7s and
      // fresh-database re-runs reproduce identical id sets (AC-5).
      const corpusRows = await sql<{ id: string; title: string | null; content: string | null }[]>`
        SELECT id::text AS id, title, content FROM documents
      `;
      const epochById = new Map<string, number>();
      for (let n = 1; n <= E2E_DOCUMENT_COUNT + SEARCH_CORPUS_DOCUMENTS.length; n++) {
        epochById.set(docId(n), SEARCH_CORPUS_EPOCH_MS + n * 1000);
      }
      let writtenPassages = 0;
      for (const row of corpusRows) {
        const createdMs = epochById.get(row.id);
        if (createdMs === undefined) {
          throw new Error(
            `--search-corpus: document ${row.id} is outside the 200-document world (expected docId(1..200))`
          );
        }
        const written = await writeDocumentCorpus(
          sql,
          {
            id: row.id,
            title: row.title,
            content: row.content,
            created_at_ms: createdMs,
          },
          { embeddingMetaSource: 'seed:e2e:search-corpus' }
        );
        writtenPassages += written.passageCount;
      }
      messages_log.push(
        `corpus-wrote ${corpusRows.length} documents into ${writtenPassages} passages via writeDocumentCorpus`
      );

      // (c) REAL fleet embedding pass — embedRun fills every NULL passage one
      // committed row at a time; embedVerify measures the end state. Refuse
      // success on ANY null or wrong-dimension embedding (fail closed).
      const embedResult = await embedRun({ sql });
      const verify = await embedVerify({ sql });
      passagesCount = verify.total;
      embeddedPassages = verify.correctDimension;
      nullEmbeddingCount = verify.nullEmbeddings;
      if (verify.nullEmbeddings > 0 || verify.wrongDimension > 0) {
        throw new Error(
          `--search-corpus embedding pass incomplete: ${verify.nullEmbeddings} null and ${verify.wrongDimension} wrong-dimension embeddings remain (embedded ${embedResult.processed} this run) — never report a partial corpus as success`
        );
      }
      messages_log.push(
        `embedded all ${embeddedPassages}/${passagesCount} passages through the fleet embed role (1024-dim, nullEmbeddingCount 0)`
      );

      // (d) Live SQL constraint assertions — the corpus is only seeded when
      // the scenario invariants hold against the real rows.
      const sentenceRows = await sql<{ id: string }[]>`
        SELECT id::text AS id FROM documents WHERE content LIKE ${`%${SEARCH_CORPUS_SENTENCE}%`}
      `;
      if (sentenceRows.length !== 1 || sentenceRows[0]?.id !== E2E_LONG_FORM_DOCUMENT.id) {
        throw new Error(
          `--search-corpus constraint FAILED: the eleven-word sentence must appear in exactly one body (document 18, id ${E2E_LONG_FORM_DOCUMENT.id}) — found ${sentenceRows.length} rows [${sentenceRows.map((r) => r.id).join(', ')}]`
        );
      }
      const neighborRows = await sql<{ title: string | null; content: string | null }[]>`
        SELECT title, content FROM documents WHERE id = ${docId(SEARCH_CORPUS_NEIGHBOR_N)}::uuid
      `;
      const neighborText =
        `${neighborRows[0]?.title ?? ''}\n${neighborRows[0]?.content ?? ''}`.toLowerCase();
      const sharedWords = SEARCH_CORPUS_QUERY_WORDS.filter((word) =>
        neighborText.includes(word.toLowerCase())
      );
      if (sharedWords.length > 0) {
        throw new Error(
          `--search-corpus constraint FAILED: the neighbor document (n=${SEARCH_CORPUS_NEIGHBOR_N}) must share none of the five query words — found [${sharedWords.join(', ')}] in title or body`
        );
      }
      const paraphraseIds = SEARCH_CORPUS_PARAPHRASE_NS.map((n) => docId(n));
      const paraphraseCountRows = await sql.unsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n FROM documents WHERE id::text = ANY($1::text[])`,
        [paraphraseIds]
      );
      const paraphraseCount = paraphraseCountRows[0]?.n ?? 0;
      if (paraphraseCount < SEARCH_CORPUS_PARAPHRASE_NS.length) {
        throw new Error(
          `--search-corpus constraint FAILED: expected ${SEARCH_CORPUS_PARAPHRASE_NS.length} batching-paraphrase documents, found ${paraphraseCount}`
        );
      }
      const corpusCategoryRows = await sql<{ category: string }[]>`
        SELECT DISTINCT category FROM documents WHERE category IS NOT NULL
      `;
      const presentCategories = new Set(corpusCategoryRows.map((row) => row.category));
      for (const kind of SEARCH_CORPUS_CATEGORY_VALUES) {
        if (!presentCategories.has(kind)) {
          throw new Error(
            `--search-corpus constraint FAILED: documents.category must carry '${kind}' verbatim (found [${[...presentCategories].sort().join(', ')}])`
          );
        }
      }
      messages_log.push(
        'corpus constraints verified live: sentence exactly-once (document 18), zero-shared-words neighbor, paraphrases, verbatim categories'
      );

      // (e) PLAT10-001 — the facet overlay's own fail-closed constraint
      // block: the pinned chip chain, the cell's passage budget, the public
      // split, and the world vocabularies, all measured from the real rows.
      await assertSearchCorpusFacetWorld(sql);
      messages_log.push(
        'facet world verified live: 104|68|35|26|174|1, cell passages <= 100, 6 cell latency documents, research types deep,quick,web, statuses archived,draft,published'
      );
    }

    // PLAT-014: the report and fingerprint carry the REAL joined-row count
    // (documents 12 and 7 share the same three file_objects → 6), never a
    // figureAssets-length guess.
    // PLAT08-001: documents and categories follow the SAME measured-counts
    // rule in BOTH modes — the default run reproduces 19/6/17 byte-identically
    // from the seeded rows, and the --no-documents run answers 0/0/0 because
    // the rows are genuinely absent. Never a constant flipped by the flag.
    const documentAssetsRows = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM document_assets
    `;
    const documentAssetsCount = documentAssetsRows[0]?.n ?? 0;
    const documentsCountRows = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM documents
    `;
    const documentsCount = documentsCountRows[0]?.n ?? 0;
    if (searchCorpus && documentsCount !== E2E_DOCUMENT_COUNT + SEARCH_CORPUS_DOCUMENTS.length) {
      throw new Error(
        `--search-corpus constraint FAILED: expected ${
          E2E_DOCUMENT_COUNT + SEARCH_CORPUS_DOCUMENTS.length
        } documents, measured ${documentsCount}`
      );
    }
    // JS-sorted, never SQL-ordered: the default run's fingerprint input must
    // stay byte-identical to the pre-PLAT08-001 [...categorySet].sort() value
    // (a DB-collation ORDER BY could order differently than JS .sort()).
    const documentCategoryRows = await sql<{ category: string }[]>`
      SELECT DISTINCT category FROM documents WHERE category IS NOT NULL
    `;
    const documentCategories = documentCategoryRows.map((row) => row.category).sort();
    if (noDocuments) {
      messages_log.push(
        `no-documents mode: skipped the document world (${documentsCount} documents, ${documentAssetsCount} document_assets, ${documentCategories.length} categories)`
      );
    }

    // PLAT-002 reset cleanup: delete only blobs previously linked to the
    // figures document that NO file_objects row references anymore. Never
    // touches the blob root itself or any unrelated object.
    const currentHashes = new Set(figureAssets.map((a) => a.contentHash));
    for (const hash of priorFigureBlobHashes) {
      if (currentHashes.has(hash)) continue;
      const stillReferenced =
        await sql`SELECT 1 FROM file_objects WHERE content_hash = ${hash} LIMIT 1`;
      if (stillReferenced.length === 0) {
        blobStore.delete(hash);
        messages_log.push(`removed orphaned prior figures blob ${hash.slice(0, 12)}…`);
      }
    }

    // ── feed_items (5) ────────────────────────────────────────────────────
    for (let n = 1; n <= 5; n++) {
      const id = feedId(n);
      await sql.unsafe(
        `INSERT INTO feed_items (
           id, group_key, title, summary, content_type, item_count,
           creator_name, author_handle, viewed, published_at, discovered_at, created_at
         ) VALUES (
           $1::uuid, $2, $3, $4, 'article', 1,
           $5, $6, false, now() - ($7::int || ' hours')::interval, now(), now()
         )
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           summary = EXCLUDED.summary,
           group_key = EXCLUDED.group_key`,
        [
          id,
          `e2e-group-${n}`,
          `E2E Feed Item ${n}`,
          `Seeded What's New feed item ${n} for Sprint 24 e2e.`,
          `Creator ${n}`,
          `@creator${n}`,
          String(n),
        ]
      );
    }
    messages_log.push('seeded 5 feed_items');

    // ── creator_profiles (deterministic Aurora group referenced by sources) ─
    // Migration 0038 added real FKs; subscription_sources.creator_profile_id
    // references this row, so reset must re-seed it with the deterministic id.
    await sql.unsafe(
      `INSERT INTO creator_profiles (id, name, handle, canonical_type, platforms, created_at, updated_at)
       VALUES ($1::uuid, $2, $3, 'person', $4::jsonb, now(), now())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         handle = EXCLUDED.handle,
         canonical_type = EXCLUDED.canonical_type,
         platforms = EXCLUDED.platforms,
         updated_at = now()`,
      [
        E2E_SUBSCRIPTION_SOURCES[0].creatorProfileId,
        'E2E Creator Aurora',
        '@e2eaurora',
        JSON.stringify(['website', 'youtube']),
      ]
    );
    messages_log.push('seeded 1 creator_profile (Aurora group)');

    // ── subscriptions (sources + durable researched documents) ───────────
    for (const [index, source] of E2E_SUBSCRIPTION_SOURCES.entries()) {
      await sql.unsafe(
        `INSERT INTO subscription_sources (
           id, source_type, identifier, name, url, feed_url, config_json,
           auto_research, creator_profile_id, created_at, updated_at
         ) VALUES (
           $1::uuid, $2, $3, $4, $5, $5, $6::jsonb, $7, $8::uuid,
           now() - ($9::int || ' minutes')::interval, now()
         )
         ON CONFLICT (id) DO UPDATE SET
           source_type = EXCLUDED.source_type,
           identifier = EXCLUDED.identifier,
           name = EXCLUDED.name,
           url = EXCLUDED.url,
           feed_url = EXCLUDED.feed_url,
           config_json = EXCLUDED.config_json,
           auto_research = EXCLUDED.auto_research,
           creator_profile_id = EXCLUDED.creator_profile_id,
           updated_at = now()`,
        [
          source.id,
          source.sourceType,
          source.identifier,
          source.name,
          source.url,
          JSON.stringify(source.config),
          source.autoResearch,
          source.creatorProfileId,
          String(index),
        ]
      );
    }

    for (const [index, content] of E2E_SUBSCRIPTION_CONTENT.entries()) {
      await sql.unsafe(
        `INSERT INTO subscription_content (
           id, source_id, content_id, title, url, metadata_json, passed_filter,
           research_status, discovered_at, researched_at, document_id, in_feed,
           author_handle, content_category, ai_relevance_score, feed_item_id, created_at
         ) VALUES (
           $1::uuid, $2::uuid, $1::text, $3, $4, $5::jsonb, true,
           'researched', now() - ($6::int || ' hours')::interval,
           now() - ($6::int || ' hours')::interval, $7::uuid, true,
           '@e2e', $8, 0.9, $9::uuid, now()
         )
         ON CONFLICT (id) DO UPDATE SET
           source_id = EXCLUDED.source_id,
           title = EXCLUDED.title,
           url = EXCLUDED.url,
           metadata_json = EXCLUDED.metadata_json,
           research_status = EXCLUDED.research_status,
           document_id = EXCLUDED.document_id,
           content_category = EXCLUDED.content_category,
           ai_relevance_score = EXCLUDED.ai_relevance_score,
           feed_item_id = EXCLUDED.feed_item_id`,
        [
          content.id,
          content.sourceId,
          content.title,
          content.url,
          JSON.stringify({ description: content.description }),
          String(index + 1),
          // PLAT08-001: zero documents makes the deterministic docId(1..4)
          // values unsatisfiable under the migration-0038 FK — NULL them (the
          // same semantics its ON DELETE SET NULL expresses); the row stays.
          noDocuments ? null : content.documentId,
          content.category,
          feedId(index + 1),
        ]
      );
    }
    messages_log.push(
      `seeded ${E2E_SUBSCRIPTION_SOURCES.length} subscription_sources + ${E2E_SUBSCRIPTION_CONTENT.length} researched subscription_content rows`
    );

    for (const session of E2E_RESEARCH_SESSIONS) {
      await sql.unsafe(
        `INSERT INTO research_sessions (
           id, system, query, topic, status, max_iterations, current_iteration,
           coverage_score, findings, document_id, created_at, updated_at, completed_at
         ) VALUES (
           $1::uuid, 'deep', $2, $2, $3, $4, $5, $6,
           $7::jsonb, $8, now() - interval '20 minutes', now(),
           CASE WHEN $3 = 'completed' THEN now() ELSE NULL END
         )
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           max_iterations = EXCLUDED.max_iterations,
           current_iteration = EXCLUDED.current_iteration,
           coverage_score = EXCLUDED.coverage_score,
           findings = EXCLUDED.findings,
           document_id = EXCLUDED.document_id,
           updated_at = now(),
           completed_at = EXCLUDED.completed_at`,
        [
          session.id,
          session.topic,
          session.status,
          String(session.maxIterations),
          String(session.currentIteration),
          String(session.status === 'completed' ? 4.4 : 3.2),
          JSON.stringify(
            session.status === 'completed'
              ? 'Durable mobile data remains coherent across intermittent connectivity and relaunch.'
              : 'Research is actively evaluating resilient native request handling.'
          ),
          // PLAT08-001: the saved session's docId(5) is unsatisfiable with zero
          // documents under the migration-0038 FK — NULL it, keep the row.
          noDocuments ? null : session.documentId,
        ]
      );
    }
    for (const iteration of E2E_RESEARCH_ITERATIONS) {
      await sql.unsafe(
        `INSERT INTO research_iterations (
           id, system, session_id, iteration_number, status, coverage_score, summary, findings, sources, created_at
         ) VALUES ($1::uuid, 'deep', $2::uuid, $3, $4, $5, $6, $7::jsonb, $8::jsonb, now())
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           coverage_score = EXCLUDED.coverage_score,
           summary = EXCLUDED.summary,
           findings = EXCLUDED.findings`,
        [
          iteration.id,
          iteration.sessionId,
          String(iteration.number),
          iteration.status,
          String(iteration.coverage),
          iteration.summary,
          JSON.stringify(iteration.summary),
          JSON.stringify('sources' in iteration ? iteration.sources : []),
        ]
      );
    }
    messages_log.push(
      `seeded ${E2E_RESEARCH_SESSIONS.length} research_sessions + ${E2E_RESEARCH_ITERATIONS.length} research_iterations`
    );

    // ── assimilation sessions (pending reviewer plans) ───────────────────
    for (const session of E2E_ASSIMILATION_SESSIONS) {
      await sql.unsafe(
        `INSERT INTO assimilation_sessions (
           id, repository_url, repository_name, profile, status, current_iteration,
           max_iterations, plan_content, plan_summary, auto_approve, created_at, updated_at, completed_at
         ) VALUES ($1::uuid, $2, $3, 'standard', 'pending_approval', 0, 3, $4, $5, false, now(), now(), NULL)
         ON CONFLICT (id) DO UPDATE SET
           repository_url = EXCLUDED.repository_url,
           repository_name = EXCLUDED.repository_name,
           profile = EXCLUDED.profile,
           status = EXCLUDED.status,
           current_iteration = EXCLUDED.current_iteration,
           max_iterations = EXCLUDED.max_iterations,
           plan_content = EXCLUDED.plan_content,
           plan_summary = EXCLUDED.plan_summary,
           plan_feedback = NULL,
           auto_approve = EXCLUDED.auto_approve,
           updated_at = now(),
           completed_at = NULL`,
        [
          session.id,
          session.repositoryUrl,
          session.repositoryName,
          session.planContent,
          session.planSummary,
        ]
      );
    }
    messages_log.push(`seeded ${E2E_ASSIMILATION_SESSIONS.length} pending assimilation_sessions`);

    // ── improvement_requests (representative open + closed list states) ──
    for (const improvement of E2E_IMPROVEMENTS) {
      await sql.unsafe(
        `INSERT INTO improvement_requests (id, title, description, status, source_screen, created_at, updated_at, processed_at)
         VALUES ($1::uuid, $2, $3, $4, 'e2e-seed', now(), now(), CASE WHEN $4 = 'completed' THEN now() ELSE NULL END)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           status = EXCLUDED.status,
           processed_at = EXCLUDED.processed_at,
           updated_at = now()`,
        [improvement.id, improvement.title, improvement.description, improvement.status]
      );
    }
    messages_log.push('seeded 2 improvement_requests');

    // ── whats_new_reports (1 report with representative external findings) ─
    await sql.unsafe(
      `INSERT INTO whats_new_reports (
         id, period_start, period_end, days, focus,
         discovery_only, findings_count, discovery_count, release_count, trend_count,
         summary_json, findings_json, created_at
       ) VALUES (
         $1::uuid, now() - interval '7 days', now(), 7, 'e2e-seed',
         false, 6, 2, 2, 1,
         $2::jsonb, $3::jsonb, now()
       )
       ON CONFLICT (id) DO UPDATE SET
         findings_count = EXCLUDED.findings_count,
         discovery_count = EXCLUDED.discovery_count,
         release_count = EXCLUDED.release_count,
         trend_count = EXCLUDED.trend_count,
         summary_json = EXCLUDED.summary_json,
         findings_json = EXCLUDED.findings_json`,
      [
        whatsNewId(),
        JSON.stringify({ seed: true, feed_items: 5, version: E2E_SEED_VERSION }),
        JSON.stringify(E2E_WHATS_NEW_FINDINGS),
      ]
    );
    messages_log.push('seeded 1 whats_new_report');

    const seed_fingerprint = fingerprint({
      version: E2E_SEED_VERSION,
      // Alpha/Beta/Gamma + Streaming + Sprint 20 reference
      conversations: E2E_CONVERSATION_IDS.length + 2,
      messages: messageCount,
      // PLAT08-001: measured in both modes — the default run's values are
      // byte-identical to the pre-PLAT08 constants (19 / the sorted 17-category
      // list); the empty mode's fingerprint legitimately reflects the empty
      // world (0 documents, no categories, no figure_asset_hashes) so harnesses
      // can detect the mode from the fingerprint.
      documents: documentsCount,
      categories: documentCategories,
      feed_items: 5,
      subscription_sources: E2E_SUBSCRIPTION_SOURCES.length,
      subscription_content: E2E_SUBSCRIPTION_CONTENT.length,
      research_sessions: E2E_RESEARCH_SESSIONS.length,
      research_iterations: E2E_RESEARCH_ITERATIONS.length,
      assimilation_sessions: E2E_ASSIMILATION_SESSIONS.length,
      whats_new_reports: 1,
      document_assets: documentAssetsCount,
      figure_asset_hashes: figureAssets.map((a) => a.contentHash),
      conversation_ids: [
        ...E2E_CONVERSATION_IDS,
        E2E_STREAMING_CONVERSATION_ID,
        E2E_REFERENCE_CONVERSATION_ID,
      ],
    });

    return {
      ok: errors.length === 0,
      database: databaseNameFromUrl(databaseUrl),
      seed_version: E2E_SEED_VERSION,
      seed_fingerprint,
      conversations: E2E_CONVERSATION_IDS.length + 2,
      messages: messageCount,
      documents: documentsCount,
      categories: documentCategories.length,
      feed_items: 5,
      subscription_sources: E2E_SUBSCRIPTION_SOURCES.length,
      subscription_content: E2E_SUBSCRIPTION_CONTENT.length,
      research_sessions: E2E_RESEARCH_SESSIONS.length,
      research_iterations: E2E_RESEARCH_ITERATIONS.length,
      assimilation_sessions: E2E_ASSIMILATION_SESSIONS.length,
      whats_new_reports: 1,
      document_assets: documentAssetsCount,
      passages: passagesCount,
      embeddedPassages,
      nullEmbeddingCount,
      reset,
      messages_log,
      errors,
    };
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    return {
      ok: false,
      database: databaseNameFromUrl(databaseUrl),
      seed_version: E2E_SEED_VERSION,
      seed_fingerprint: '',
      conversations: 0,
      messages: 0,
      documents: 0,
      categories: 0,
      feed_items: 0,
      subscription_sources: 0,
      subscription_content: 0,
      research_sessions: 0,
      research_iterations: 0,
      assimilation_sessions: 0,
      whats_new_reports: 0,
      document_assets: 0,
      passages: 0,
      embeddedPassages: 0,
      nullEmbeddingCount: 0,
      reset,
      messages_log,
      errors,
    };
  } finally {
    await sql.end({ timeout: 5 }).catch(() => undefined);
  }
}
