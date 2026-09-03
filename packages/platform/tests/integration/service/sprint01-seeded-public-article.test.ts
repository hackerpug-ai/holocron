/**
 * PLAT-002 — Sprint 01 seeded public article: three real PNG assets on the
 * figures document (`share-e2e-figures`), zero on the plain negative control
 * (`share-e2e-plain`).
 *
 * Every layer is real, none mocked:
 *   - seed      → real `holo seed:e2e --reset --json` Bun subprocess with an
 *                 isolated writable HOLO_BLOB_ROOT
 *   - joins     → real Postgres (holocron_nonprod) documents ⋈ document_assets
 *                 ⋈ file_objects
 *   - bytes     → real BlobStore filesystem files compared against the three
 *                 committed fixtures in packages/platform/src/db/fixtures
 *   - HTTP      → real Hono service child (`startLiveService`) serving
 *                 /article/:shareToken/assets/:fileObjectId
 *
 * Run (per AC):
 *   PLATFORM_IT=1 DATABASE_URL="postgres://127.0.0.1:5432/holocron_nonprod" \
 *     pnpm vitest run --project integration \
 *     packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts \
 *     -t 'PLAT-002 AC-1'
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../../src/db/client';
import { E2E_ORIGIN_BASE_URL } from '../../../src/db/seed-e2e';
import { type LiveService, PLATFORM_IT, REPO_ROOT, startLiveService } from './harness';

const itLive = PLATFORM_IT ? it : it.skip;
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://127.0.0.1:5432/holocron_nonprod';

/** Suite-local isolated blob root: wiped per run, then shared verbatim by the
 * seed CLI subprocess and the live Hono service child env. */
const BLOB_ROOT = resolve('.tmp/sprint-01-figures/blob-root');

const FIGURES_TOKEN = 'share-e2e-figures';
const PLAIN_TOKEN = 'share-e2e-plain';
const FIGURES_DOC_ID = '00000000-0000-4000-8000-b0000000000c';
const PLAIN_DOC_ID = '00000000-0000-4000-8000-b0000000000b';

const FIXTURES_DIR = resolve(REPO_ROOT, 'packages/platform/src/db/fixtures');
const FIXTURE_FILES = [
  'e2e-chart-2400x1600.png',
  'e2e-figure-a-1200x800.png',
  'e2e-figure-b-1200x800.png',
] as const;
const EXPECTED_DIMENSIONS: Record<(typeof FIXTURE_FILES)[number], [number, number]> = {
  'e2e-chart-2400x1600.png': [2400, 1600],
  'e2e-figure-a-1200x800.png': [1200, 800],
  'e2e-figure-b-1200x800.png': [1200, 800],
};

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Read width/height straight out of the PNG IHDR header. */
function pngDimensions(bytes: Buffer): [number, number] {
  expect(bytes.subarray(0, 8).toString('hex'), 'PNG signature').toBe('89504e470d0a1a0a');
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

/** BlobStore content-addressed relative path (aa/bb/<sha>). */
function blobRelativePath(sha256Hex: string): string {
  return join(sha256Hex.slice(0, 2), sha256Hex.slice(2, 4), sha256Hex);
}

/** Every file under the isolated blob root, recursively, sorted. */
function listBlobFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk(root);
  return out.sort();
}

type SeedReport = {
  ok?: boolean;
  database?: string;
  seed_fingerprint?: string;
  documents?: number;
  document_assets?: number;
  reset?: boolean;
  errors?: string[];
};

type AssetJoinRow = {
  document_id: string;
  file_object_id: string;
  content_hash: string;
  mime_type: string | null;
  byte_size: number | null;
  original_name: string | null;
};

/** Run the REAL seed:e2e CLI against the shared DB + the isolated blob root. */
function runSeedE2e(): { status: number | null; report: SeedReport; combined: string } {
  const r = spawnSync(
    'bun',
    [resolve(REPO_ROOT, 'packages/platform/src/cli/holo.ts'), 'seed:e2e', '--reset', '--json'],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 120_000,
      env: { ...process.env, DATABASE_URL, HOLO_BLOB_ROOT: BLOB_ROOT },
    }
  );
  const stdout = r.stdout ?? '';
  const combined = `${stdout}${r.stderr ?? ''}`;
  const body = stdout.includes('{') ? stdout.slice(stdout.indexOf('{')) : stdout;
  return { status: r.status, report: JSON.parse(body) as SeedReport, combined };
}

/** Token-scoped join across documents, document_assets and file_objects. */
async function figuresAssetJoin(sql: Sql): Promise<AssetJoinRow[]> {
  return sql<AssetJoinRow[]>`
    SELECT a.document_id, a.file_object_id, f.content_hash, f.mime_type, f.byte_size, f.original_name
    FROM document_assets a
    JOIN documents d ON d.id::text = a.document_id
    JOIN file_objects f ON f.id::text = a.file_object_id
    WHERE d.share_token = ${FIGURES_TOKEN} AND d.is_public = true
    ORDER BY f.content_hash
  `;
}

describe('PLAT-002: seeded figures document carries three real PNG assets', () => {
  let sql: Sql | undefined;
  let service: LiveService | undefined;
  let firstReport: SeedReport | undefined;
  let firstJoin: AssetJoinRow[] = [];
  let fixturesByHash: Map<string, { name: string; bytes: Buffer }> = new Map();

  /** Narrow the beforeAll-created Postgres handle inside live tests. */
  function requireSql(): Sql {
    if (!sql) throw new Error('sql handle missing (beforeAll must run with PLATFORM_IT=1)');
    return sql;
  }

  /** Narrow the beforeAll-started live service inside live tests. */
  function requireService(): LiveService {
    if (!service) throw new Error('live service missing (beforeAll must run with PLATFORM_IT=1)');
    return service;
  }

  beforeAll(async () => {
    if (!PLATFORM_IT) return;
    sql = createSql(DATABASE_URL);
    rmSync(BLOB_ROOT, { recursive: true, force: true });
    mkdirSync(BLOB_ROOT, { recursive: true });

    // Committed fixtures must exist with the contracted dimensions (STRICTLY
    // one 2400x1600 PNG + two 1200x800 PNGs, real nonempty bytes).
    fixturesByHash = new Map();
    for (const name of FIXTURE_FILES) {
      const bytes = readFileSync(join(FIXTURES_DIR, name));
      expect(bytes.length, `${name} must be nonempty`).toBeGreaterThan(0);
      const [w, h] = pngDimensions(bytes);
      expect([w, h], `${name} IHDR dimensions`).toEqual(EXPECTED_DIMENSIONS[name]);
      fixturesByHash.set(sha256(bytes), { name, bytes });
    }

    // Seed #1 — the real CLI, real Postgres, real isolated blob root.
    const first = runSeedE2e();
    expect(first.status, `seed:e2e #1 must exit 0: ${first.combined}`).toBe(0);
    expect(first.report.ok, `seed:e2e #1 report ok: ${first.combined}`).toBe(true);
    firstReport = first.report;
    firstJoin = await figuresAssetJoin(sql);

    service = await startLiveService({
      databaseUrl: DATABASE_URL,
      extraEnv: { HOLO_BLOB_ROOT: BLOB_ROOT },
    });
  }, 240_000);

  afterAll(async () => {
    await service?.stop();
    await sql?.end({ timeout: 5 });
  });

  it('refuses skip-to-green without PLATFORM_IT=1', () => {
    if (PLATFORM_IT) {
      expect(DATABASE_URL).toContain('holocron_nonprod');
      return;
    }
    throw new Error('set PLATFORM_IT=1 to run this live article suite — refusing skip-to-green');
  });

  itLive(
    'PLAT-002 AC-1: seed writes 3 document_assets rows and 3 fixture-equal blobs for share-e2e-figures',
    async () => {
      const rows = await figuresAssetJoin(requireSql());
      expect(rows.length, 'document_asset_row_count').toBe(3);
      expect(new Set(rows.map((r) => r.content_hash)).size, 'distinct_content_hash_count').toBe(3);

      for (const row of rows) {
        const fixture = fixturesByHash.get(row.content_hash);
        if (!fixture) {
          throw new Error(
            `db content_hash ${row.content_hash} is not one of the committed fixtures`
          );
        }

        const blobPath = join(BLOB_ROOT, blobRelativePath(row.content_hash));
        expect(existsSync(blobPath), `blob_file_present ${row.content_hash}`).toBe(true);
        const blobBytes = readFileSync(blobPath);
        expect(blobBytes.length, `nonzero blob bytes for ${row.content_hash}`).toBeGreaterThan(0);

        // byte sizes: db byte_size == real blob length == committed fixture length
        expect(row.byte_size, 'file_objects.byte_size').toBe(blobBytes.length);
        expect(blobBytes.length, 'byte_length_match (blob vs fixture)').toBe(fixture.bytes.length);

        // digests: real blob SHA-256 == fixture SHA-256 == db content_hash
        expect(sha256(blobBytes), 'digest_match (blob vs fixture)').toBe(sha256(fixture.bytes));
        expect(row.content_hash, 'digest_match (db content_hash vs fixture)').toBe(
          sha256(fixture.bytes)
        );
        expect(row.mime_type, 'file_objects.mime_type is image/png').toBe('image/png');
        expect(row.document_id, 'assets belong to the figures document').toBe(FIGURES_DOC_ID);
      }

      // The real --json report must carry the asset count (MUST: report + fingerprint).
      expect(firstReport?.document_assets, 'seed --json document_assets').toBe(3);
      expect(firstReport?.documents, 'corpus remains 17 documents').toBe(17);
    },
    240_000
  );

  itLive(
    'PLAT-002 AC-2: figures document carries 5 captioned images (3 local + 2 remote); plain carries none',
    async () => {
      const db = requireSql();
      const figures = await db<{ content: string }[]>`
        SELECT content FROM documents WHERE id = ${FIGURES_DOC_ID}::uuid
      `;
      const content = figures[0]?.content ?? '';

      // raw marker count first: exactly 5 `![` occurrences, no sixth marker
      const rawMarkerCount = content.split('![').length - 1;
      expect(rawMarkerCount, 'figures_image_marker_count (raw ![ markers)').toBe(5);

      const imageNodes = [...content.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g)];
      expect(imageNodes.length, 'parsed image nodes').toBe(5);
      for (const node of imageNodes) {
        expect(
          (node[1] ?? '').trim().length,
          'every image node has nonempty caption text'
        ).toBeGreaterThan(0);
      }

      // FIX-SEED-ASSET-PATHS (forced companion, supervisor-approved): document-
      // relative sources are BARE fileObjectIds — the web reader's resolveAssetSrc
      // joins any relative src onto /d/<token>/assets, so an "assets/"-prefixed
      // src would double into /d/<token>/assets/assets/<id> and 404.
      const local = imageNodes.filter((n) => (n[2] ?? '') && !/^https?:\/\//.test(n[2] ?? ''));
      // FIX-FIXTURE-REMOTE: the two non-blob figures are absolute URLs against
      // the origin's own asset route (loopback), no longer dead example.com.
      const remote = imageNodes.filter((n) => /^https?:\/\//.test(n[2] ?? ''));
      expect(local.length, 'local_asset_destination_count').toBe(3);
      expect(remote.length, 'remote_https_destination_count').toBe(2);
      for (const node of remote) {
        expect(node[2] ?? '', 'no figure may point at the dead example.com host').not.toMatch(
          /^https?:\/\/example\.com\//
        );
        expect(
          new URL(node[2] ?? '').origin,
          'absolute figures must use the documented loopback origin base'
        ).toBe(E2E_ORIGIN_BASE_URL);
        expect(
          node[2] ?? '',
          'absolute figures must use the origin asset route path shape'
        ).toMatch(
          new RegExp(
            `^${E2E_ORIGIN_BASE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/article/${FIGURES_TOKEN}/assets/[0-9a-f-]+$`
          )
        );
      }

      // local destinations reference exactly the ids persisted in document_assets
      // (FIX-SEED-ASSET-PATHS: the relative src IS the bare fileObjectId)
      const rows = await figuresAssetJoin(db);
      expect(new Set(local.map((n) => n[2] ?? ''))).toEqual(
        new Set(rows.map((r) => r.file_object_id))
      );

      // the two absolute figures reuse exactly the persisted in-measure ids
      // (never the #wide chart's id, keeping the one full-bleed figure unique)
      const wideRow = rows.find((r) => r.original_name === 'e2e-chart-2400x1600.png');
      expect(wideRow, 'the #wide chart fixture must be among the persisted assets').toBeTruthy();
      for (const node of remote) {
        const remoteId = (node[2] ?? '').split('/assets/').at(-1) ?? '';
        expect(
          rows.map((r) => r.file_object_id),
          'absolute figure id must be a persisted asset'
        ).toContain(remoteId);
        expect(remoteId, 'absolute figures must never reuse the #wide chart').not.toBe(
          wideRow?.file_object_id
        );
      }

      // one local image title carries the committed #wide full-bleed marker
      const wideTitles = local.filter((n) => (n[3] ?? '').includes('#wide'));
      expect(wideTitles.length, 'exactly one local image title carries #wide').toBe(1);

      // plain negative control: zero renderable images, zero assets. The one
      // raw `![` marker in the body is the embedded WEB-005 hostile
      // `javascript:` image payload (FIX-HOSTILE-FIXTURE-RESCOPE) — the
      // worker's sanitiser must strip it (proven by the web golden suite),
      // so it must never become a second asset or figure.
      const plain = await db<{ content: string }[]>`
        SELECT content FROM documents WHERE id = ${PLAIN_DOC_ID}::uuid
      `;
      const plainContent = plain[0]?.content ?? '';
      expect(
        plainContent.split('![').length - 1,
        'plain hostile marker count (raw javascript: payload)'
      ).toBe(1);
      expect(plainContent.includes('#wide'), 'plain body carries no #wide marker').toBe(false);
      const plainAssets = await db<{ n: number }[]>`
        SELECT count(*)::int AS n FROM document_assets WHERE document_id = ${PLAIN_DOC_ID}
      `;
      expect(plainAssets[0]?.n, 'plain_asset_row_count').toBe(0);
    },
    120_000
  );

  itLive(
    'PLAT-002 AC-3: origin serves all 3 assets as 200 image/png with fixture-equal bytes',
    async () => {
      const db = requireSql();
      const live = requireService();
      const rows = await figuresAssetJoin(db);
      expect(rows.length, 'three joined asset ids').toBe(3);

      for (const row of rows) {
        const fixture = fixturesByHash.get(row.content_hash);
        if (!fixture) {
          throw new Error(
            `db content_hash ${row.content_hash} is not one of the committed fixtures`
          );
        }

        const res = await fetch(
          `${live.baseUrl}/article/${FIGURES_TOKEN}/assets/${row.file_object_id}`
        );
        expect(res.status, `asset ${row.file_object_id} HTTP status`).toBe(200);
        const contentType = res.headers.get('content-type') ?? '';
        expect(
          contentType.startsWith('image/png'),
          `content-type must begin image/png (got ${contentType})`
        ).toBe(true);

        const body = Buffer.from(await res.arrayBuffer());
        expect(body.length, 'response body must be nonzero').toBeGreaterThan(0);
        expect(body.equals(fixture.bytes), 'response bytes equal committed fixture').toBe(true);
        expect(sha256(body), 'response digest equals committed fixture digest').toBe(
          row.content_hash
        );
        expect(body.length, 'response length equals committed fixture length').toBe(
          fixture.bytes.length
        );
      }
    },
    120_000
  );

  itLive(
    'PLAT-002 AC-4: second reset converges (same ids/hashes, 3 blobs) and cross-token asset request returns 404',
    async () => {
      const db = requireSql();
      const live = requireService();

      // capture the first-run state: blob-root file set
      const beforeFiles = listBlobFiles(BLOB_ROOT);
      const beforeSet = new Set(beforeFiles.map((p) => relative(BLOB_ROOT, p)));
      expect(beforeFiles.length, 'first-run fixture blob count').toBe(3);

      // run the real reset seed a second time
      const second = runSeedE2e();
      expect(second.status, `second seed:e2e must exit 0: ${second.combined}`).toBe(0);
      expect(second.report.ok, second.combined).toBe(true);

      // both reports: documents = 17 and document_assets = 3
      expect(firstReport?.documents, 'first report documents').toBe(17);
      expect(firstReport?.document_assets, 'first report document_assets').toBe(3);
      expect(second.report.documents, 'second report documents').toBe(17);
      expect(second.report.document_assets, 'second report document_assets').toBe(3);

      // same 3 asset ids and content hashes across runs
      const rowsAfter = await figuresAssetJoin(db);
      expect(rowsAfter.length, 'document_assets still exactly 3').toBe(3);
      expect(
        rowsAfter.map((r) => [r.file_object_id, r.content_hash]).sort(),
        'same asset ids and content hashes after second reset'
      ).toEqual(firstJoin.map((r) => [r.file_object_id, r.content_hash]).sort());

      // blob root: exactly the 3 referenced fixture blobs, nothing added, nothing removed
      const afterFiles = listBlobFiles(BLOB_ROOT);
      const afterSet = new Set(afterFiles.map((p) => relative(BLOB_ROOT, p)));
      expect(afterFiles.length, 'no fourth fixture blob').toBe(3);
      expect(
        [...afterSet].sort(),
        'blob file set unchanged across resets (no unrelated blob removed)'
      ).toEqual([...beforeSet].sort());
      for (const row of rowsAfter) {
        expect(
          afterSet.has(blobRelativePath(row.content_hash)),
          `referenced fixture blob present ${row.content_hash}`
        ).toBe(true);
      }

      // cross-token asset access fails closed: figures asset id under plain token
      const firstAsset = rowsAfter.at(0);
      if (!firstAsset) throw new Error('document_assets join unexpectedly empty');
      const res = await fetch(
        `${live.baseUrl}/article/${PLAIN_TOKEN}/assets/${firstAsset.file_object_id}`
      );
      expect(res.status, 'cross-token asset request must be 404').toBe(404);
      const body = Buffer.from(await res.arrayBuffer());
      const crossContentType = res.headers.get('content-type') ?? '';
      expect(
        crossContentType.startsWith('image/'),
        `cross-token response must not be image bytes (got ${crossContentType})`
      ).toBe(false);
      expect(
        body.subarray(0, 8).toString('hex'),
        'no PNG signature may leak on a cross-token request'
      ).not.toBe('89504e470d0a1a0a');
    },
    240_000
  );
});
