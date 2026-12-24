import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';
import {
  ARCHIVE_CONFIG_PATH,
  createCfApi,
  parseJsonc,
  readArchiveConfig,
} from '../migrate/load/cf-api.ts';

export type ShareTarget = { persistTo: string } | { env: string };

// One snapshot and one row per token. An attachment still counts if its file
// record is missing, in which case the checker sees a null hash.
// Wrangler renders BLOBs as strings in --json. Check storage types in D1
// without filtering out a malformed link and silently undercounting it.
// octet_length reads the record size without materializing oversize content
// as a BLOB (which would refuse the entire query on local D1).
const SHARE_SQL = `SELECT d.id, d.title, d.updated_at, d.share_token, d.is_public,
  (typeof(d.id) = 'text' AND typeof(d.share_token) = 'text'
    AND typeof(d.title) IN ('text', 'null') AND typeof(d.content) IN ('text', 'null')) AS valid_text,
  coalesce(octet_length(d.content), 0) AS body_bytes,
  (SELECT json_group_array(json_object('id', a.file_object_id, 'content_hash', f.content_hash))
     FROM document_assets a LEFT JOIN file_objects f ON f.id = a.file_object_id
    WHERE a.document_id = d.id) AS figures
  FROM documents d WHERE d.share_token IS NOT NULL ORDER BY d.id`;

const figureList = z.array(
  z.object({
    id: z.string().min(1),
    content_hash: z.string().min(1).nullable(),
  })
);

const shareRows = z.array(
  z
    .object({
      id: z.string().min(1),
      title: z.string().nullable(),
      updated_at: z.string().nullable(),
      share_token: z
        .string()
        .min(1)
        .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u),
      is_public: z.int().nullable(),
      valid_text: z.literal(1),
      body_bytes: z.int().nonnegative(),
      figures: z.string(),
    })
    .transform((row) => ({
      documentId: row.id,
      title: row.title ?? '',
      updatedAt: row.updated_at,
      token: row.share_token,
      state: row.is_public === 1 ? ('live' as const) : ('withdrawn' as const),
      bodyBytes: row.body_bytes,
      figures: figureList.parse(JSON.parse(row.figures)),
    }))
);

export type ShareLink = z.infer<typeof shareRows>[number];

// The top-level binding is used only with Wrangler --local. Exclude its
// database id even if an environment accidentally points back at production.
function defaultDatabase() {
  const config = parseJsonc(readFileSync(ARCHIVE_CONFIG_PATH, 'utf8'));
  return z
    .array(
      z.object({
        binding: z.string().min(1),
        database_id: z.string().min(1),
      })
    )
    .nonempty()
    .parse(config.d1_databases)[0];
}

export function namedArchives() {
  const config = readArchiveConfig();
  const production = defaultDatabase()?.database_id;
  return Object.values(config.environments).filter(
    (target) => target.label !== 'production' && target.databaseId !== production
  );
}

export function shareEnvironments(): string[] {
  return namedArchives()
    .map((target) => target.label)
    .sort();
}

export function localRows(persistTo: string, sql: string): unknown[] {
  const archiveDir = dirname(ARCHIVE_CONFIG_PATH);
  const binding = defaultDatabase()?.binding;
  if (!binding || !persistTo.trim()) throw new Error('Missing local D1 target');
  const result = spawnSync(
    resolve(archiveDir, '../../node_modules/.bin/wrangler'),
    [
      'd1',
      'execute',
      binding,
      '--local',
      '--persist-to',
      resolve(persistTo),
      '--json',
      '--command',
      sql,
    ],
    {
      cwd: archiveDir,
      encoding: 'utf8',
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      timeout: 240_000,
      maxBuffer: 64 * 1024 * 1024,
    }
  );
  if (result.status !== 0 || result.error) throw new Error('Local D1 query failed');
  const [answer] = z
    .tuple([z.object({ success: z.literal(true), results: z.array(z.unknown()) })])
    .parse(JSON.parse(result.stdout));
  return answer.results;
}

/** Internal rows include whole tokens. Only the CLI's opt-in path may print them. */
export async function readShareState(target: ShareTarget): Promise<ShareLink[]> {
  if ('persistTo' in target) return shareRows.parse(localRows(target.persistTo, SHARE_SQL));
  const archive = namedArchives().find((entry) => entry.label === target.env);
  if (!archive) throw new Error('Unknown archive environment');
  const api = createCfApi({ accountId: archive.accountId });
  return shareRows.parse(await api.rows(archive.databaseId, SHARE_SQL));
}
