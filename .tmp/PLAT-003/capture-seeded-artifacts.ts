// PLAT-003 seeded-value artifact capture.
// Boots the REAL platform service (harness) against REAL Postgres, seeds the
// live_public_article_pair fixture, performs each AC's scenario action, and
// writes the observed api_response to .tmp/PLAT-003/AC-N-seeded-artifact.json.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { createSql } from '../../packages/platform/src/db/client';
import { startLiveService } from '../../packages/platform/tests/integration/service/harness';

const DATABASE_URL = 'postgres://127.0.0.1:5432/holocron_nonprod';
const EVIDENCE = '.tmp/PLAT-003';
const GOLDEN = 'packages/platform/tests/fixtures/public-article/convex-era.html';
const CONTENT =
  '# Public article\n\nA byte-comparable article body with [a link](https://example.com).';

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

type Capture = {
  scenario: string;
  request: { method: string; url: string; headers: Record<string, string> };
  status: number;
  headers: Record<string, string>;
  body: unknown;
};

const sql = createSql(DATABASE_URL);
const runSuffix = crypto.randomUUID().slice(0, 8);
const publicToken = `sprint16-public-article-${runSuffix}`;
const privateToken = `sprint16-private-article-${runSuffix}`;
const unknownToken = `sprint16-missing-article-${runSuffix}`;

await sql`
  INSERT INTO documents (id, title, content, category, status, date, research_type, is_public, share_token)
  VALUES (${crypto.randomUUID()}::uuid, 'Public article', ${CONTENT}, 'gate', 'published', '2026-07-18T12:00:00Z', 'test', true, ${publicToken}),
         (${crypto.randomUUID()}::uuid, 'Private article', ${CONTENT}, 'gate', 'draft', '2026-07-18T12:00:00Z', 'test', false, ${privateToken})
`;

const service = await startLiveService({ databaseUrl: DATABASE_URL });

async function capture(
  scenario: string,
  path: string,
  headers: Record<string, string>
): Promise<Capture> {
  const response = await fetch(`${service.baseUrl}${path}`, { headers });
  const text = await response.text();
  const headerBag: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headerBag[key] = key === 'set-cookie' ? value : value;
  });
  let body: unknown = text;
  if ((headerBag['content-type'] ?? '').startsWith('application/json')) {
    body = JSON.parse(text);
  }
  return { scenario, request: { method: 'GET', url: path, headers }, status: response.status, headers: headerBag, body };
}

// AC-1 — JSON representation of the public token
const ac1 = await capture('SC-PLAT-003-1', `/article/${publicToken}`, { Accept: 'application/json' });

// AC-2 — incumbent HTML representation (no Accept, then text/html)
const ac2NoAccept = await capture('SC-PLAT-003-2', `/article/${publicToken}`, {});
const ac2TextHtml = await capture('SC-PLAT-003-2', `/article/${publicToken}`, { Accept: 'text/html' });
const golden = readFileSync(GOLDEN);
const goldenSha = sha256(golden);
const ac2Summary = {
  golden_byte_length: golden.length,
  golden_sha256: goldenSha,
  responses: [ac2NoAccept, ac2TextHtml].map((capture) => {
    const bytes = Buffer.from(String(capture.body ?? ''), 'utf8');
    return {
      request_headers: capture.request.headers,
      status: capture.status,
      content_type: capture.headers['content-type'],
      first_line: bytes.toString('utf8').split('\n')[0],
      byte_length: bytes.length,
      sha256: sha256(bytes),
      sha256_matches_golden: sha256(bytes) === goldenSha,
      byte_length_matches_golden: bytes.length === golden.length,
    };
  }),
};

// AC-3 — private + unknown tokens in both representations
const ac3PrivateJson = await capture('SC-PLAT-003-3', `/article/${privateToken}`, { Accept: 'application/json' });
const ac3UnknownJson = await capture('SC-PLAT-003-3', `/article/${unknownToken}`, { Accept: 'application/json' });
const ac3PrivateHtml = await capture('SC-PLAT-003-3', `/article/${privateToken}`, { Accept: 'text/html' });
const ac3UnknownHtml = await capture('SC-PLAT-003-3', `/article/${unknownToken}`, { Accept: 'text/html' });

// AC-4 — anonymous success + cookie-independence headers
const ac4Json = await capture('SC-PLAT-003-4', `/article/${publicToken}`, { Accept: 'application/json' });
const ac4Html = await capture('SC-PLAT-003-4', `/article/${publicToken}`, { Accept: 'text/html' });

// Stored-row proof for AC-1 (content comes from Postgres, not a static response)
const stored = await sql<{ title: string; content: string }[]>`
  SELECT title, content FROM documents WHERE share_token = ${publicToken} LIMIT 1
`;

writeFileSync(`${EVIDENCE}/AC-1-seeded-artifact.json`, JSON.stringify({
  stored_row: stored[0],
  response: ac1,
  must_observe: {
    status_200: ac1.status === 200,
    content_type_starts_application_json: (ac1.headers['content-type'] ?? '').startsWith('application/json'),
    title_equals_public_article: (ac1.body as { title?: string }).title === 'Public article',
    content_equals_stored_raw_markdown: (ac1.body as { content?: string }).content === stored[0]?.content,
    no_doctype_in_json_body: !String(JSON.stringify(ac1.body)).includes('<!DOCTYPE html>'),
  },
}, null, 2));

writeFileSync(`${EVIDENCE}/AC-2-seeded-artifact.json`, JSON.stringify(ac2Summary, null, 2));

const ac3Summary = [ac3PrivateJson, ac3UnknownJson, ac3PrivateHtml, ac3UnknownHtml].map((capture) => ({
  request_url: capture.request.url,
  request_headers: capture.request.headers,
  status: capture.status,
  content_type: capture.headers['content-type'],
  body_preview: String(JSON.stringify(capture.body)).slice(0, 120),
}));
writeFileSync(`${EVIDENCE}/AC-3-seeded-artifact.json`, JSON.stringify({
  responses: ac3Summary,
  must_observe: {
    all_404: ac3Summary.every((entry) => entry.status === 404),
    json_errors_not_found: [ac3PrivateJson, ac3UnknownJson].every(
      (capture) => (capture.body as { error?: string }).error === 'not_found'
    ),
    html_matches_not_found_document: [ac3PrivateHtml, ac3UnknownHtml].every(
      (capture) => capture.status === 404 && String(capture.body).startsWith('<!DOCTYPE html>')
    ),
  },
}, null, 2));

writeFileSync(`${EVIDENCE}/AC-4-seeded-artifact.json`, JSON.stringify({
  requests_sent_no_authorization_no_cookie: true,
  json: {
    status: ac4Json.status,
    set_cookie_header: ac4Json.headers['set-cookie'] ?? null,
    vary_header: ac4Json.headers['vary'] ?? null,
    parsed_title: (ac4Json.body as { title?: string }).title,
  },
  html: {
    status: ac4Html.status,
    set_cookie_header: ac4Html.headers['set-cookie'] ?? null,
    vary_header: ac4Html.headers['vary'] ?? null,
    starts_with_doctype: String(ac4Html.body).startsWith('<!DOCTYPE html>'),
  },
}, null, 2));

await service.stop();
await sql`DELETE FROM documents WHERE share_token IN (${publicToken}, ${privateToken})`;
await sql.end({ timeout: 5 });
console.log('captured: AC-1..AC-4 seeded artifacts');
