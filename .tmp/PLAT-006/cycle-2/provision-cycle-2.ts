/**
 * PLAT-006 cycle-2 DB provisioning (evidence artifact, NOT product code).
 *
 * The positive-case fixture (`share-e2e-long` with published_at) is provided by
 * PLAT-005's seed in a SIBLING worktree, which is not merged into this checkout.
 * This script establishes the same row against the shared nonprod Postgres so
 * the PLAT-006 verify commands have a real positive case. It also pins the
 * frozen comparator's created_at to the cutover capture instant (2026-08-02Z)
 * so articleHtml reproduces the committed 4026-byte sha256 baseline — the seed
 * sets created_at = now(), which is the pre-existing reason the live HTML
 * baseline only reproduces when the comparator's timestamp is pinned.
 */
import { createSql } from '../../../packages/platform/src/db/client';

const sql = createSql('postgres://127.0.0.1:5432/holocron_nonprod');

const content = [
  '# Edge Inference Cost Curves',
  '',
  'Serving frontier models at the edge trades latency for token cost. This long-form note charts the crossover points.',
  '',
  '## Batch vs streaming',
  '',
  'Batch inference amortizes weight reads; streaming amortizes nothing but hides time-to-first-token. The curves cross where queue depth exceeds the SLA window.',
  '',
  '## Quantization on small accelerators',
  '',
  'INT8 keeps quality within noise for draft tokens; FP8 buys headroom on the verify pass.',
  '',
  '## Fleet scheduling',
  '',
  'A two-tier fleet tracks the cost curve only if the burst tier drains within the batch window.',
].join('\n');

await sql`
  INSERT INTO documents (
    id, title, content, category, status, is_public, share_token,
    date, research_type, published_at, created_at
  ) VALUES (
    'e2e10000-0000-4000-8000-000000000001', 'Edge Inference Cost Curves', ${content},
    'research', 'published', true, 'share-e2e-long', '2026-03-12', 'experiment',
    '2026-03-12T00:00:00Z', '2026-03-01T00:00:00Z'
  )
  ON CONFLICT (id) DO UPDATE SET
    title = EXCLUDED.title, content = EXCLUDED.content, category = EXCLUDED.category,
    status = EXCLUDED.status, is_public = EXCLUDED.is_public, share_token = EXCLUDED.share_token,
    date = EXCLUDED.date, research_type = EXCLUDED.research_type,
    published_at = EXCLUDED.published_at, created_at = EXCLUDED.created_at
`;

// Pin the frozen comparator's created_at to the cutover capture instant.
await sql`
  UPDATE documents
  SET created_at = '2026-08-02T00:00:00Z'
  WHERE share_token = 'e2e-share-token-00000000-0000-4000-8000-000000000001'
`;

const rows = await sql`
  SELECT share_token, title, date, published_at, created_at
  FROM documents
  WHERE share_token IN (
    'share-e2e-long',
    'share-e2e-figures',
    'e2e-share-token-00000000-0000-4000-8000-000000000001'
  )
  ORDER BY share_token
`;
console.log(JSON.stringify(rows, null, 2));
await sql.end({ timeout: 5 });
