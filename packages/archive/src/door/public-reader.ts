import type { DoorDatabase } from './auth';

type Env = {
  readonly DB: DoorDatabase;
  readonly FILES: {
    get(key: string): Promise<{
      body: ReadableStream<Uint8Array>;
      size: number;
      httpMetadata?: { contentType?: string };
    } | null>;
  };
};

type ArticleRow = {
  title: string | null;
  content: string | null;
  category: string | null;
  date: string | null;
  created_at: string;
  research_type: string | null;
  published_at: string | null;
  updated_at: string | null;
};

type FigureRow = { r2_key: string | null; mime_type: string | null };

// Match the public reader's token grammar (packages/web/lib/share-token.ts).
// D1 still checks the exact, case-sensitive token and visibility on every read.
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SHARE_TOKEN = new RegExp(`^(?:mcp-|share-)?${UUID}$|^share-[a-z0-9]+-[a-z0-9]+$`, 'i');

const ARTICLE_SQL = `
  SELECT title, content, category, date, created_at, research_type, published_at, updated_at
  FROM documents
  WHERE share_token = ? AND is_public = 1
  LIMIT 1`;

// A missing catalog row is lost data if the live document lists this attachment.
const FIGURE_SQL = `
  SELECT f.r2_key, f.mime_type
  FROM documents d
  JOIN document_assets a ON a.document_id = d.id
  LEFT JOIN file_objects f ON f.id = a.file_object_id
  WHERE d.share_token = ? AND d.is_public = 1 AND a.file_object_id = ?
  LIMIT 1`;

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function notFound(figure: boolean): Response {
  const message = figure ? 'article asset not found' : 'article not found';
  return json({ error: 'not_found', message }, 404);
}

async function article(db: DoorDatabase, token: string): Promise<Response> {
  const row = await db.prepare(ARTICLE_SQL).bind(token).first<ArticleRow>();
  if (!row) return notFound(false);
  return json({
    title: row.title ?? '',
    content: row.content ?? '',
    category: row.category ?? '',
    date: row.date || undefined,
    createdAt: new Date(row.created_at).getTime(),
    researchType: row.research_type || undefined,
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : undefined,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  });
}

async function figure(env: Env, token: string, id: string): Promise<Response> {
  const row = await env.DB.prepare(FIGURE_SQL).bind(token, id).first<FigureRow>();
  if (!row) return notFound(true);

  // An imported file has no key until its upload has been verified.
  const object = row.r2_key ? await env.FILES.get(row.r2_key) : null;
  if (!object || object.size === 0) return json({ error: 'figure_bytes_missing' }, 500);

  return new Response(object.body, {
    headers: {
      'Content-Type':
        row.mime_type || object.httpMetadata?.contentType || 'application/octet-stream',
      'Content-Length': String(object.size),
      'Cache-Control': 'no-store',
    },
  });
}

/** LOC-001 — only a service binding selecting this named entrypoint can call it. */
export const PublicReader = {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'GET') {
      return new Response(null, {
        status: 405,
        headers: { Allow: 'GET', 'Cache-Control': 'no-store' },
      });
    }
    const match = /^\/article\/([^/]*)(?:\/assets\/([^/]+))?$/.exec(new URL(request.url).pathname);
    if (!match) return notFound(false);
    const [, token, id] = match;
    if (!SHARE_TOKEN.test(token)) return notFound(id !== undefined);

    try {
      return id === undefined ? await article(env.DB, token) : await figure(env, token, id);
    } catch {
      // Neither the request URL nor a binding diagnostic belongs in a response or log.
      return json({ error: 'archive_unavailable' }, 503);
    }
  },
} satisfies ExportedHandler<Env>;
