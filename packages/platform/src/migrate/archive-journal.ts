import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { localRows, namedArchives, type ShareTarget } from '../web/share-state.ts';
import { ARCHIVE_CONFIG_PATH, createCfApi, parseJsonc } from './load/cf-api.ts';
import { MIGRATE_EXIT } from './source.ts';

export class ArchiveError extends Error {
  constructor(
    message: string,
    readonly exitCode: number = MIGRATE_EXIT.refused
  ) {
    super(message);
  }
}

type Param = string | number | null;
type Query = (sql: string, ...params: Param[]) => Promise<unknown[]>;

// Wrangler d1 execute takes SQL text only. Encode strings as UTF-8 hex so even
// persisted identifiers cannot introduce SQL syntax or statement separators.
function localStatement(sql: string, params: Param[]) {
  return sql.replace(/\?(\d+)/g, (_, index) => {
    const value = params[Number(index) - 1];
    if (value === null) return 'NULL';
    if (typeof value === 'string') return `CAST(X'${Buffer.from(value).toString('hex')}' AS TEXT)`;
    if (!Number.isSafeInteger(value)) throw new Error('Invalid query parameter');
    return String(value);
  });
}

function archive(target: ShareTarget) {
  const config = parseJsonc(readFileSync(ARCHIVE_CONFIG_PATH, 'utf8'));
  const [bucket] = z.array(z.object({ bucket_name: z.string().min(1) })).parse(config.r2_buckets);
  if (!bucket) throw new Error('Missing R2 configuration');
  if ('persistTo' in target && !('env' in target) && target.persistTo.trim()) {
    const query: Query = async (sql, ...params) =>
      localRows(target.persistTo, localStatement(sql, params));
    return { query, bucket: bucket.bucket_name, persistTo: target.persistTo };
  }
  const named = namedArchives().find(
    (entry) => 'env' in target && !('persistTo' in target) && entry.label === target.env
  );
  if (!named || named.bucketName === bucket.bucket_name)
    throw new ArchiveError('Unknown or refused archive');
  const api = createCfApi({ accountId: named.accountId });
  const query: Query = (sql, ...params) => api.rows(named.databaseId, sql, params);
  return { query, bucket: named.bucketName, api };
}

const count = z.int().nonnegative();
const timestamp = z.iso.datetime();
const statusRow = z.object({
  windowId: z.uuid().nullable(),
  windowStartedAt: timestamp.nullable(),
  startSeq: count.nullable(),
  pausedAt: timestamp.nullable(),
  lastSeq: count,
  rowCount: count,
  content: count,
  asset: count,
  share: count,
  'client-key': count,
});

// One statement sees a consistent boundary. AUTOINCREMENT remembers even a
// lost final row, which max(seq) alone would silently omit.
const endSeq = "coalesce((SELECT seq FROM sqlite_sequence WHERE name='mutation_journal'),0)";
const now = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
async function status(query: Query) {
  const [row] = await query(`SELECT c.window_id AS windowId, c.window_started_at AS windowStartedAt,
    c.window_start_seq AS startSeq, c.paused_at AS pausedAt, ${endSeq} AS lastSeq,
    count(j.seq) AS rowCount,
    count(*) FILTER (WHERE j.class='content') AS content,
    count(*) FILTER (WHERE j.class='asset') AS asset,
    count(*) FILTER (WHERE j.class='share') AS share,
    count(*) FILTER (WHERE j.class='client-key') AS "client-key"
    FROM (SELECT 1) LEFT JOIN archive_control c ON c.id=1
    LEFT JOIN mutation_journal j ON j.seq > c.window_start_seq`);
  const { content, asset, share, 'client-key': keys, ...state } = statusRow.parse(row);
  return { ...state, counts: { content, asset, share, 'client-key': keys } };
}

export type ArchiveStatus = Awaited<ReturnType<typeof status>>;

export async function readArchiveStatus(target: ShareTarget) {
  return status(archive(target).query);
}

export async function pauseArchive(target: ShareTarget) {
  const { query } = archive(target);
  await query(`INSERT INTO archive_control(id,paused_at) VALUES(1,${now})
    ON CONFLICT(id) DO UPDATE SET paused_at=excluded.paused_at WHERE paused_at IS NULL`);
  return status(query);
}

export async function resumeArchive(target: ShareTarget) {
  const { query } = archive(target);
  await query('UPDATE archive_control SET paused_at=NULL WHERE id=1 AND paused_at IS NOT NULL');
  return status(query);
}

export async function startJournal(target: ShareTarget, options: { replace?: string } = {}) {
  const { query } = archive(target);
  const id = randomUUID();
  const replace = options.replace ?? null;
  // Gate the replacement and read the end in the same write. A competing
  // start, pause or append cannot slip between admission and the new boundary.
  await query(
    `INSERT INTO archive_control(id,window_id,window_started_at,window_start_seq)
    SELECT 1,?1,${now},${endSeq} WHERE ?2 IS NULL OR EXISTS
      (SELECT 1 FROM archive_control WHERE id=1 AND window_id=?2)
    ON CONFLICT(id) DO UPDATE SET window_id=excluded.window_id,
      window_started_at=excluded.window_started_at, window_start_seq=excluded.window_start_seq
    WHERE paused_at IS NULL AND (window_id IS NULL OR
      (window_id=?2 AND window_start_seq <> excluded.window_start_seq))`,
    id,
    replace
  );
  const state = await status(query);
  if (state.pausedAt) throw new ArchiveError('ARCHIVE_PAUSED');
  if (!state.windowId) throw new ArchiveError('JOURNAL_NOT_STARTED');
  if (
    state.windowId !== id &&
    (state.startSeq !== state.lastSeq || (replace && replace !== state.windowId))
  ) {
    throw new ArchiveError(
      `JOURNAL_WINDOW_OPEN ${state.windowId} (${state.rowCount} rows). Use --replace with the current window id.`
    );
  }
  return state;
}
