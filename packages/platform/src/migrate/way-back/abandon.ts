import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { localRows, namedArchives, type ShareTarget } from '../../web/share-state.ts';
import {
  type ArchiveStatus,
  pauseArchive,
  readArchiveStatus,
  resumeArchive,
} from '../archive-journal.ts';
import { checkBlobs } from '../blobs.ts';
import { type BundleReader, DocumentRowSchema, MANIFEST_FILE, openBundle } from '../bundle.ts';
import { createCfApi } from '../load/cf-api.ts';
import { readSnapshotManifest, type SnapshotPaths, snapshotPaths } from '../snapshot-layout.ts';
import { MIGRATE_EXIT, openSource } from '../source.ts';

const usage =
  'holo migrate abandon --snapshot <dir> (--env <name> | --local) [--source <old system>] [--blobs <dir>] [--clear] [--json]. Use HOLO_ARCHIVE_PERSIST_TO with --local. Production is refused.';

function options(argv: readonly string[]) {
  const { values, tokens } = parseArgs({
    args: [...argv],
    tokens: true,
    options: {
      local: { type: 'boolean' },
      env: { type: 'string' },
      snapshot: { type: 'string' },
      source: { type: 'string' },
      blobs: { type: 'string' },
      clear: { type: 'boolean' },
    },
  });
  const flags = new Set(tokens.map((t) => (t.kind === 'option' ? t.name : null)));
  if (
    flags.has(null) ||
    flags.size !== tokens.length ||
    !!values.local === (values.env !== undefined) ||
    !values.snapshot?.trim() ||
    Object.values(values).some((v) => typeof v === 'string' && !v.trim())
  )
    return;
  let target: ShareTarget;
  if (values.local) {
    const persistTo = process.env.HOLO_ARCHIVE_PERSIST_TO;
    if (!persistTo?.trim()) return;
    target = { persistTo: resolve(persistTo) };
  } else {
    if (!values.env || !namedArchives().some((entry) => entry.label === values.env)) return;
    target = { env: values.env };
  }
  const paths = snapshotPaths(values.snapshot);
  const env = values.env ?? 'local';
  return {
    target,
    paths,
    env,
    checkpoint: paths.rehearsal(env),
    mark: abandonmentPath(paths, env),
    source: values.source ?? paths.root,
    blobs: values.blobs,
    clear: values.clear,
  };
}

type Options = NonNullable<ReturnType<typeof options>>;

export function abandonmentPath(paths: SnapshotPaths, env: string) {
  return paths.rehearsal(env).replace(/\.json$/, '.abandoned.json');
}

function targetFlag(env: string) {
  return env === 'local' ? '--local' : `--env ${env}`;
}

export function restartAdvice(env: string) {
  const empty =
    env === 'local'
      ? 'Point HOLO_ARCHIVE_PERSIST_TO at a new local archive'
      : env === 'rehearsal'
        ? 'Empty the rehearsal archive with holo migrate reset --env rehearsal'
        : `Have the operator empty the ${env} archive separately`;
  return `${empty}, then run holo migrate abandon --snapshot <dir> ${targetFlag(env)} --clear.`;
}

const checkpointSchema = z.object({
  env: z.string(),
  stages: z.array(z.object({ name: z.string().min(1) })),
});

function finishedStages({ checkpoint, env }: Options) {
  if (!existsSync(checkpoint)) return [];
  const record = checkpointSchema.parse(JSON.parse(readFileSync(checkpoint, 'utf8')));
  if (record.env !== env) throw new Error('Wrong rehearsal checkpoint');
  return record.stages.map((stage) => stage.name);
}

function writeMark(file: string, mark: object) {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temp, `${JSON.stringify(mark, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, file);
}

// An explicit URL needs its own byte store. A snapshot directory owns both
// halves. Never let startCluster initialize a missing old database.
async function checkOld(input: Options, bundle: BundleReader | undefined) {
  const snapshot = readSnapshotManifest(input.paths.root);
  const expected = snapshot.tables.find((table) => table.name === 'documents')?.rows;
  const files = snapshot.file_objects.count;
  const fileRows = snapshot.tables.find((table) => table.name === 'file_objects')?.rows;
  if (
    expected === undefined ||
    (fileRows !== undefined && fileRows !== files) ||
    (bundle &&
      (bundle.manifest.taken_at !== snapshot.taken_at ||
        bundle.count('documents') !== expected ||
        bundle.count('file_objects') !== files))
  ) {
    throw new Error('Inconsistent snapshot');
  }
  const spec = input.source;
  if (!/^(ssh|postgres|postgresql):\/\//.test(spec) && !existsSync(join(spec, 'pg', 'PG_VERSION')))
    throw new Error('Missing cluster');
  const source = await openSource(spec);
  try {
    const documents = await source.query<{ id: string }>('SELECT id::text AS id FROM documents');
    const blobs =
      input.blobs ?? (source.form === 'snapshot' ? snapshotPaths(spec).blobs : undefined);
    if (files > 0 && blobs && !statSync(blobs, { throwIfNoEntry: false })) {
      const missing = bundle?.rows('file_objects').map((file) => `missing file ${file.id}`);
      return {
        gaps: missing ?? [`missing file directory for ${quantity(files, 'file')}`],
        counts: { documents: documents.length, files: 0 },
      };
    }
    const report = await checkBlobs(source, { blobs });
    const gaps: string[] = [];
    if (documents.length !== expected)
      gaps.push(`documents: expected ${expected}, found ${documents.length}`);
    if (report.fileObjects !== files)
      gaps.push(`files: expected ${files}, found ${report.fileObjects}`);
    if (bundle) {
      const ids = new Set(documents.map((doc) => doc.id));
      for (const doc of bundle.rows('documents')) {
        if (!ids.has(doc.id)) gaps.push(`missing document ${doc.id}`);
      }
      const byId = new Map(report.objects.map((file) => [file.id, file]));
      for (const file of bundle.rows('file_objects')) {
        const old = byId.get(file.id);
        if (!old) gaps.push(`missing file ${file.id}`);
        else if (file.sha256 !== old.sha256) gaps.push(`changed file ${file.id}`);
      }
    }
    for (const file of report.objects) {
      if (!file.matches)
        gaps.push(`${file.found ? 'altered' : 'missing'} bytes for file ${file.id}`);
    }
    if (report.bytes !== snapshot.file_objects.bytes)
      gaps.push(`expected ${snapshot.file_objects.bytes} file bytes, verified ${report.bytes}`);
    return { gaps, counts: { documents: documents.length, files: report.matched } };
  } finally {
    await source.close();
  }
}

type Query = (sql: string) => Promise<unknown[]>;
function archiveReader(target: ShareTarget): Query {
  if ('persistTo' in target) return async (sql) => localRows(target.persistTo, sql);
  const named = namedArchives().find((entry) => entry.label === target.env);
  if (!named) throw new Error('Unknown archive');
  const api = createCfApi({ accountId: named.accountId });
  return (sql) => api.rows(named.databaseId, sql);
}

const count = z.int().nonnegative();
const countsSchema = z.object({
  documents: count,
  file_objects: count,
  document_assets: count,
  sources: count,
  passages: count,
});
async function archiveCounts(query: Query) {
  const [row] = await query(`SELECT (SELECT count(*) FROM documents) AS documents,
    (SELECT count(*) FROM file_objects) AS file_objects,
    (SELECT count(*) FROM document_assets) AS document_assets,
    (SELECT count(*) FROM sources) AS sources,
    (SELECT count(*) FROM passages) AS passages`);
  return countsSchema.parse(row);
}

const document = DocumentRowSchema.pick({
  id: true,
  title: true,
  content: true,
  is_public: true,
  share_token: true,
});

// Copy imports also append to the journal. Only the active window is evidence,
// and even with no window every document must match the verified export.
async function archiveOnly(query: Query, total: number, bundle: BundleReader | undefined) {
  if (!bundle) return total;
  const copied = new Map(bundle.rows('documents').map((row) => [row.id, row]));
  let changed = 0;
  // Keep large bodies below the local Wrangler output buffer. Offsets are
  // generated here and the archive is paused throughout the scan.
  const pageSize = 16;
  for (let offset = 0; offset < total; offset += pageSize) {
    const rows = z.array(document).parse(
      await query(`SELECT id,title,content,is_public,share_token
      FROM documents ORDER BY rowid LIMIT ${pageSize} OFFSET ${offset}`)
    );
    if (rows.length !== Math.min(pageSize, total - offset))
      throw new Error('Incomplete document scan');
    for (const row of rows) {
      const source = copied.get(row.id);
      if (
        !source ||
        source.title !== row.title ||
        source.content !== row.content ||
        source.is_public !== row.is_public ||
        source.share_token !== row.share_token
      )
        changed++;
    }
  }
  return changed;
}

function quantity(n: number, noun: string) {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

function changesMessage(
  state: ArchiveStatus,
  changed: number,
  env: string,
  missingBundle: boolean
) {
  const flag = targetFlag(env);
  const advice =
    state.windowId && state.rowCount
      ? ` If only the copy wrote in this window, use holo archive journal-start --replace ${state.windowId} ${flag} after resuming.`
      : '';
  return (
    `Refused abandonment. Found ${quantity(state.rowCount, 'journal row')} in the current window and ${quantity(changed, 'archive-only document')}.` +
    (missingBundle ? ' No bundle proves where the documents came from.' : '') +
    ` Keep the archive and see holo migrate way-back.${advice}`
  );
}

function answer(code: number, message: string, details: object = {}) {
  return { code, message, details };
}

function readMark({ mark, env }: Options) {
  return z
    .object({ env: z.literal(env), abandoned_at: z.iso.datetime() })
    .parse(JSON.parse(readFileSync(mark, 'utf8')));
}

const resumeFailed = new Error(
  'Could not confirm that archive writes resumed. Check holo archive status before retrying.'
);

async function reopen(target: ShareTarget) {
  const state = await resumeArchive(target).catch(() => undefined);
  if (!state || state.pausedAt) throw resumeFailed;
}

async function clearMark(input: Options) {
  const { target, env, mark, checkpoint } = input;
  if (!existsSync(mark)) return answer(MIGRATE_EXIT.refused, 'No abandonment mark for this copy.');
  const record = readMark(input);
  const counts = await archiveCounts(archiveReader(target));
  if (Object.values(counts).some((n) => n > 0)) {
    return answer(MIGRATE_EXIT.refused, `The archive still holds data. ${restartAdvice(env)}`, {
      archive: counts,
    });
  }
  // Keep the guard until the old checkpoint is gone and writes are open.
  // Repeating either step after an interruption is safe.
  rmSync(checkpoint, { force: true });
  await reopen(target);
  unlinkSync(mark);
  return answer(
    MIGRATE_EXIT.ok,
    'Abandonment mark and stage record cleared. Archive writes are open.',
    { cleared: true, env: record.env }
  );
}

async function abandon(input: Options) {
  const { target, paths, env, mark } = input;
  if (existsSync(mark)) {
    const { abandoned_at } = readMark(input);
    return answer(MIGRATE_EXIT.ok, `Copy already abandoned since ${abandoned_at}.`, {
      already_abandoned: true,
      abandoned_at,
    });
  }
  const before = await readArchiveStatus(target);
  const stages = finishedStages(input);
  const bundle = existsSync(join(paths.bundle, MANIFEST_FILE))
    ? openBundle(paths.bundle)
    : undefined;
  const { counts: old_system, gaps } = await checkOld(input, bundle);
  if (gaps.length)
    return answer(MIGRATE_EXIT.notDone, `Old system incomplete. ${gaps.join('. ')}`, {
      gaps,
    });

  const paused = await pauseArchive(target);
  if (!paused.pausedAt) throw new Error('Pause failed');
  let marked = false;
  try {
    const query = archiveReader(target);
    const archive = await archiveCounts(query);
    const changed = await archiveOnly(query, archive.documents, bundle);
    if (
      paused.rowCount ||
      (paused.startSeq !== null && paused.startSeq !== paused.lastSeq) ||
      changed
    ) {
      const message = changesMessage(paused, changed, env, !bundle && changed > 0);
      return answer(MIGRATE_EXIT.refused, message, {
        journal_rows: paused.rowCount,
        archive_only_documents: changed,
      });
    }
    const end = await readArchiveStatus(target);
    if (
      end.pausedAt !== paused.pausedAt ||
      end.lastSeq !== paused.lastSeq ||
      end.windowId !== paused.windowId
    )
      throw new Error('Archive moved during check');
    const record = { env, abandoned_at: new Date().toISOString(), stages, archive, old_system };
    writeMark(mark, record);
    marked = true;
    return answer(
      MIGRATE_EXIT.ok,
      `The old system is the truth. Checked ${quantity(old_system.documents, 'document')} and ${quantity(old_system.files, 'file')}, all present.\n` +
        `Partial copy abandoned with ${quantity(archive.documents, 'document')} and ${quantity(archive.file_objects, 'file')}. Archive writes are paused.`,
      record
    );
  } finally {
    if (!marked && !before.pausedAt) await reopen(target);
  }
}

async function execute(argv: readonly string[]) {
  let input: Options | undefined;
  try {
    input = options(argv);
  } catch {
    // parseArgs diagnostics can include a source URL with credentials.
  }
  if (!input) return answer(MIGRATE_EXIT.refused, usage);
  try {
    return input.clear ? await clearMark(input) : await abandon(input);
  } catch (error) {
    if (error === resumeFailed) return answer(MIGRATE_EXIT.couldNotCheck, resumeFailed.message);
    return answer(
      MIGRATE_EXIT.couldNotCheck,
      'Could not verify the snapshot, old system or archive. Check the archive pause and retry.'
    );
  }
}

// Report only after cleanup: failing to restore a pause must replace the
// provisional refusal, not append a second result to a JSON response.
export async function runAbandonCommand(argv: readonly string[], json: boolean) {
  const { code, message, details } = await execute(argv);
  const ok = code === MIGRATE_EXIT.ok;
  const text = json ? JSON.stringify({ ok, message, ...details }) : message;
  const stream = ok ? process.stdout : process.stderr;
  return new Promise<number>((resolve) => {
    stream.write(`${text}\n`, (error) => resolve(error ? MIGRATE_EXIT.couldNotCheck : code));
  });
}
