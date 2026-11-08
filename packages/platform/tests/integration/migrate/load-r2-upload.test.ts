/**
 * LOAD-004 — the `r2-upload` stage: every file object's bytes into the
 * rehearsal bucket, and proof of each one by reading it back and hashing it in
 * full.
 *
 * Three cases, each driving real services on a private stack this file builds
 * for itself through LOAD-001's factory, and each reading the bucket back with
 * the pinned wrangler CLI:
 *
 * - `LOAD-R2-VERIFIED` uploads 11 real files from the working tree, reads every
 *   object back through `wrangler r2 object get … --pipe` and digests that
 *   stream with `shasum -a 256` — a tool the uploader does not use, so the
 *   digest the case compares is computed outside the code under test. It then
 *   deletes one object and asks the stage's own `verify`, which must say false
 *   until a rerun restores it.
 * - `LOAD-R2-CORRUPT` flips the last byte of one file after the row's
 *   `content_hash` was taken. Nothing may be put for it, its `r2_key` stays
 *   NULL, the other ten upload, and the run ends `not uploaded 1` at exit 1.
 * - `LOAD-R2-MISSING-SOURCE` moves one file out of the `blobs/` tree, then puts
 *   it back, then deletes one verified object: the three runs must print
 *   `not uploaded 1`, `already verified 10`, and `re-uploaded 1`, in that order,
 *   and the missing file is never dropped from the denominator.
 *
 * Gating (never a skip): without `PLATFORM_IT=1` each case throws its named
 * refusal, so an unset gate is a failed task rather than a green no-op.
 *
 * Every case writes its own log under `.tmp/LOAD-004/<cycle>/<case>.log`, so the
 * read-backs the evidence gate asks for exist on disk as well as in the runner's
 * output. A log never holds a credential: nothing here prints one.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/load-r2-upload.test.ts \
 *     -t "LOAD-R2-VERIFIED"
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { openBundle, writeBundle } from '../../../src/migrate/bundle.ts';
import { type ArchiveTarget, type CfApi, createCfApi } from '../../../src/migrate/load/cf-api.ts';
import {
  fileObjectKey,
  R2_UPLOAD_STAGE,
  R2_UPLOAD_STAGE_NAME,
  r2UploadStage,
  type UploadReport,
  uploadBlobs,
} from '../../../src/migrate/load/r2-upload.ts';
import { snapshotBlobPath } from '../../../src/migrate/snapshot-layout.ts';
import { STAGES } from '../../../src/migrate/stage-list.ts';
import type { StageContext } from '../../../src/migrate/stages.ts';
import { createPrivateStack, type PrivateStack } from './harness/private-stack.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
/** This file → migrate → integration → tests → platform → repo root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
/** The pinned wrangler the workspace installs. */
const WRANGLER_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';

/** This cycle's scratch root, so a rerun writes its own set of logs. */
const CYCLE = process.env.LOAD004_CYCLE ?? 'cycle-1';
const TMP_ROOT = join(REPO_ROOT, '.tmp', 'LOAD-004', CYCLE);

/** The order the stage must carry: after `d1-import` (20), before `embed-queue` (40). */
const R2_UPLOAD_ORDER = 30;
/** How many real files the world holds. */
const WORLD_FILES = 11;

/**
 * The 11 real files the world is built from: the 6 PNGs at the top of
 * `packages/mobile/assets` and the 5 SVGs in `packages/web/public`. Their bytes
 * are already in the working tree, so the fixture computes each digest from the
 * file itself rather than from anything this task authored.
 */
const FIXTURE_FILES: readonly { readonly path: string; readonly mime: string }[] = [
  { path: 'packages/mobile/assets/android-icon-background.png', mime: 'image/png' },
  { path: 'packages/mobile/assets/android-icon-foreground.png', mime: 'image/png' },
  { path: 'packages/mobile/assets/android-icon-monochrome.png', mime: 'image/png' },
  { path: 'packages/mobile/assets/favicon.png', mime: 'image/png' },
  { path: 'packages/mobile/assets/icon.png', mime: 'image/png' },
  { path: 'packages/mobile/assets/splash-icon.png', mime: 'image/png' },
  { path: 'packages/web/public/file.svg', mime: 'image/svg+xml' },
  { path: 'packages/web/public/globe.svg', mime: 'image/svg+xml' },
  { path: 'packages/web/public/next.svg', mime: 'image/svg+xml' },
  { path: 'packages/web/public/vercel.svg', mime: 'image/svg+xml' },
  { path: 'packages/web/public/window.svg', mime: 'image/svg+xml' },
];

/** One case's log: the read-backs land on stdout AND under `.tmp/LOAD-004/`. */
type CaseLog = (line: string) => void;

function openCaseLog(name: string): CaseLog {
  mkdirSync(TMP_ROOT, { recursive: true });
  const file = join(TMP_ROOT, `${name}.log`);
  writeFileSync(file, `# LOAD-004 ${name} — ${new Date().toISOString()}\n`);
  return (line: string) => {
    console.log(line);
    appendFileSync(file, `${line}\n`);
  };
}

/** A case without `PLATFORM_IT=1` fails closed with its own words, never skips. */
function requirePlatformIt(testName: string): void {
  if (!PLATFORM_IT) {
    throw new Error(
      `LOAD-004 ${testName} refuses to run without PLATFORM_IT=1 (never in CI, never skipped)`
    );
  }
}

/** One object, read back from the bucket and digested outside this codebase. */
interface ObjectRead {
  /** True when wrangler fetched the object; false when the bucket has no such key. */
  readonly present: boolean;
  /** The sha256 `shasum -a 256` printed over the streamed bytes. */
  readonly sha256: string;
  /** How many bytes came back. */
  readonly bytes: number;
  /** wrangler's own last words when the read failed. */
  readonly detail: string;
}

/**
 * Reads one object back with `wrangler r2 object get <bucket>/<key> --remote
 * --pipe` and digests the streamed bytes with `shasum -a 256`.
 *
 * The digest is deliberately computed by a separate process: a second
 * implementation of SHA-256 over the bytes that actually came back, so a
 * truncated or substituted object cannot read as verified here.
 */
function readObject(bucket: string, key: string): Promise<ObjectRead> {
  const get = spawn(
    WRANGLER_BIN,
    ['r2', 'object', 'get', `${bucket}/${key}`, '--remote', '--pipe'],
    {
      cwd: ARCHIVE_DIR,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  const shasum = spawn('shasum', ['-a', '256'], { stdio: ['pipe', 'pipe', 'pipe'] });

  let bytes = 0;
  let wranglerErr = '';
  let shasumOut = '';

  // Both children are waited for independently: `shasum` finishes as soon as
  // wrangler closes its stdout, while wrangler's own exit can land afterwards,
  // so listening for one inside the other's handler can miss an event entirely.
  const exited = new Promise<number | null>((done) => {
    get.on('close', (code) => {
      done(code);
    });
    get.on('error', (error) => {
      wranglerErr += error.message;
      shasum.stdin?.end();
      done(null);
    });
  });
  const digested = new Promise<void>((done) => {
    shasum.on('close', () => {
      done();
    });
    shasum.on('error', () => {
      done();
    });
  });

  get.stdout?.on('data', (chunk: Buffer) => {
    bytes += chunk.length;
  });
  get.stdout?.pipe(shasum.stdin);
  get.stderr?.setEncoding('utf8');
  get.stderr?.on('data', (chunk: string) => {
    wranglerErr += chunk;
  });
  shasum.stdout.setEncoding('utf8');
  shasum.stdout.on('data', (chunk: string) => {
    shasumOut += chunk;
  });

  return Promise.all([exited, digested]).then(([code]) => {
    const digest = shasumOut.trim().split(/\s+/)[0] ?? '';
    const detail = wranglerErr
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '')
      .slice(-3)
      .join(' | ');
    return { present: code === 0, sha256: digest, bytes, detail };
  });
}

/** `sha256` of a buffer, as every line of this file spells a digest. */
function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** One file of the world: its row, and where its bytes live in the snapshot. */
interface WorldFile {
  readonly id: string;
  readonly contentHash: string;
  readonly byteSize: number;
  readonly originalName: string;
  readonly mimeType: string;
  /** `<snapshot>/blobs/<aa>/<bb>/<content_hash>`. */
  readonly blobPath: string;
}

/** The world one case starts from: a snapshot tree and its rows. */
interface World {
  readonly snapshotDir: string;
  readonly bundleDir: string;
  readonly files: readonly WorldFile[];
}

/**
 * Builds `snapshot_blobs_world`: the 11 real files copied into the snapshot's
 * content-addressed `blobs/` tree, and 11 matching `file_objects` rows written
 * through LOAD-001's D1 REST client with `r2_key` NULL.
 */
async function buildWorld(stack: PrivateStack, api: CfApi, label: string): Promise<World> {
  const snapshotDir = join(TMP_ROOT, label, 'snapshot');
  rmSync(snapshotDir, { recursive: true, force: true });
  mkdirSync(snapshotDir, { recursive: true });

  const files: WorldFile[] = [];
  for (const [index, fixture] of FIXTURE_FILES.entries()) {
    const bytes = readFileSync(join(REPO_ROOT, fixture.path));
    const contentHash = sha256(bytes);
    const blobPath = snapshotBlobPath(snapshotDir, contentHash);
    mkdirSync(dirname(blobPath), { recursive: true });
    writeFileSync(blobPath, bytes);
    files.push({
      id: `file-object-${String(index + 1).padStart(2, '0')}`,
      contentHash,
      byteSize: bytes.length,
      originalName: basename(fixture.path),
      mimeType: fixture.mime,
      blobPath,
    });
  }

  // `content_hash` is unique in the catalog, so two of these files sharing bytes
  // would make the world impossible; say so instead of writing a bad fixture.
  const distinct = new Set(files.map((file) => file.contentHash));
  if (distinct.size !== files.length) {
    throw new Error(
      `the fixture's ${String(files.length)} files hold only ${String(distinct.size)} distinct contents`
    );
  }

  const takenAt = '2026-11-08T00:00:00.000Z';
  await api.batch(
    stack.databaseId,
    files.map((file) => ({
      sql: `INSERT INTO file_objects
              (id, content_hash, mime_type, byte_size, r2_key, original_name, created_at)
            VALUES (?, ?, ?, ?, NULL, ?, ?)`,
      params: [file.id, file.contentHash, file.mimeType, file.byteSize, file.originalName, takenAt],
    }))
  );

  // A real bundle, so the `StageContext` this file hands a stage is a real one:
  // `openBundle` checks every part against the manifest it wrote.
  const bundleDir = join(snapshotDir, 'bundle');
  writeBundle(bundleDir, {
    taken_at: takenAt,
    rows: {
      documents: [],
      document_assets: [],
      sources: [],
      passages: [],
      file_objects: [],
    },
  });

  return { snapshotDir, bundleDir, files };
}

/** The context a stage is given, with the snapshot's own bundle opened for it. */
function stageContext(world: World, env: string): StageContext {
  return { snapshotDir: world.snapshotDir, env, bundle: openBundle(world.bundleDir) };
}

/** One row's catalog identity, read back through the same bound-parameter client. */
interface FileObjectRow {
  readonly id: string;
  readonly content_hash: string;
  readonly byte_size: number | null;
  readonly r2_key: string | null;
}

/** Every `file_objects` row, ordered by id, as the destination holds it now. */
async function readFileObjects(api: CfApi, databaseId: string): Promise<FileObjectRow[]> {
  return api.rows<FileObjectRow>(
    databaseId,
    'SELECT id, content_hash, byte_size, r2_key FROM file_objects ORDER BY id'
  );
}

/** What one run of the uploader produced, whether it returned or refused. */
interface Attempt {
  /** The summary line when the run returned; null when it refused. */
  readonly line: string | null;
  /** The exit code the `holo migrate` group maps from the failure's own number. */
  readonly exitCode: number;
  /** The summary line either way — a refusal carries it as its message. */
  readonly message: string;
  /** Every line the uploader printed, in order. */
  readonly lines: readonly string[];
  /** The counts, when the run reported them. */
  readonly report: UploadReport | null;
}

/**
 * Runs the uploader once and folds both endings into one shape.
 *
 * A refusal is a `MigrateError`, whose own `exitCode` is what
 * `runMigrateGroup` returns to `holo.ts` — so `exitCode === 1` here is the same
 * number the process would exit with, not a label this test invented.
 */
async function attempt(
  snapshotDir: string,
  target: ArchiveTarget,
  api: CfApi,
  log: CaseLog
): Promise<Attempt> {
  const lines: string[] = [];
  const collect = (line: string): void => {
    lines.push(line);
    log(line);
  };
  try {
    const report = await uploadBlobs(snapshotDir, target, { api, log: collect });
    return { line: report.line, exitCode: report.exitCode, message: report.line, lines, report };
  } catch (error) {
    const failure = error as Error & { exitCode?: number; report?: UploadReport };
    const exitCode = typeof failure.exitCode === 'number' ? failure.exitCode : -1;
    return {
      line: null,
      exitCode,
      message: failure.message,
      lines,
      report: failure.report ?? null,
    };
  }
}

/** Every stack this file built, so a failed case still deletes its resources. */
const builtStacks = new Set<PrivateStack>();

/** Builds one throwaway stack and remembers it for the sweep in `afterAll`. */
async function buildStack(label: string): Promise<PrivateStack> {
  const runId = `${label}_${process.pid.toString(36)}_${Date.now().toString(36)}`;
  const stack = await createPrivateStack(runId);
  builtStacks.add(stack);
  return stack;
}

/** Deletes a stack and forgets it, so the sweep never deletes twice. */
async function dropStack(stack: PrivateStack): Promise<void> {
  await stack.destroy();
  builtStacks.delete(stack);
}

/** True for the refusal a missing object produces, which a cleanup may ignore. */
function isMissingObject(message: string): boolean {
  return /not found|does not exist|NoSuchKey|no such object|\b404\b/i.test(message);
}

/**
 * Deletes every object a case's uploader put, so the factory can delete the
 * empty bucket it created.
 *
 * LOAD-001's `destroy()` deletes a bucket but does not empty one, and a case that
 * uploaded bytes must leave the account as it found it. Every content address of
 * the world is named here; a key that is already absent is not a failure, and
 * `destroy()` is what reports a bucket that is somehow still not empty, so this
 * cleanup never throws over the real assertion that failed above it.
 */
async function emptyBucket(
  stack: PrivateStack,
  api: CfApi,
  world: World,
  log: CaseLog
): Promise<void> {
  for (const file of world.files) {
    const key = fileObjectKey(file.contentHash);
    try {
      await api.r2Delete(stack.bucketName, key);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!isMissingObject(message)) log(`cleanup: ${stack.bucketName}/${key} → ${message}`);
    }
  }
}

afterAll(async () => {
  for (const stack of [...builtStacks]) await dropStack(stack);
}, 900_000);

describe('LOAD-004', () => {
  it('LOAD-R2-VERIFIED every file object is uploaded and each object reads back as its row’s sha256', async () => {
    requirePlatformIt('LOAD-R2-VERIFIED');
    const log = openCaseLog('LOAD-R2-VERIFIED');
    const stack = await buildStack('verified');
    log(
      `private stack: d1=${stack.databaseName} id=${stack.databaseId} bucket=${stack.bucketName}`
    );
    const api = createCfApi({ accountId: stack.accountId });
    let world: World | null = null;

    try {
      world = await buildWorld(stack, api, 'verified');
      log(
        `${String(world.files.length)} files under ${join(world.snapshotDir, 'blobs')}, ${String(
          world.files.length
        )} rows in file_objects, bucket ${stack.bucketName} created empty`
      );
      expect(world.files.length, 'the world holds 11 real files').toBe(WORLD_FILES);

      // TC-4 — the stage is registered, at order 30, after every stage that runs
      // before it. This reads the same array the runner reads.
      const ordered = [...STAGES].sort((left, right) => left.order - right.order);
      log(`stage list → ${ordered.map((stage) => `${stage.name}@${stage.order}`).join(', ')}`);
      const registered = ordered.find((stage) => stage.name === R2_UPLOAD_STAGE_NAME);
      if (registered === undefined) throw new Error('stage-list.ts registers no r2-upload');
      expect(registered.order, 'r2-upload runs at order 30').toBe(R2_UPLOAD_ORDER);
      const position = ordered.indexOf(registered);
      for (const earlier of ordered.filter((stage) => stage.order < R2_UPLOAD_ORDER)) {
        expect(position, `${earlier.name} runs before r2-upload`).toBeGreaterThan(
          ordered.indexOf(earlier)
        );
      }
      const importAt = ordered.findIndex((stage) => stage.name === 'd1-import');
      log(`d1-import registered at → ${importAt < 0 ? '(not yet registered)' : String(importAt)}`);
      if (importAt >= 0) {
        expect(position, 'r2-upload is listed after d1-import').toBeGreaterThan(importAt);
      }
      expect(R2_UPLOAD_STAGE.name, 'the exported stage is the registered one').toBe(
        R2_UPLOAD_STAGE_NAME
      );
      expect(R2_UPLOAD_STAGE.order).toBe(R2_UPLOAD_ORDER);

      // The upload itself, through the function the stage calls.
      const report = await uploadBlobs(world.snapshotDir, stack.target, { api, log });
      log(`upload summary → ${report.line} (exit ${String(report.exitCode)})`);
      expect(report.exitCode, 'a complete upload exits 0').toBe(0);
      expect(report.line, 'the summary names every count').toBe(
        'uploaded 11 of 11, already verified 0, verified 11 of 11'
      );

      // TC-2 — every object read back and digested by `shasum`, outside the uploader.
      const rows = await readFileObjects(api, stack.databaseId);
      expect(rows.length, 'the destination holds 11 file object rows').toBe(WORLD_FILES);
      for (const file of world.files) {
        // The key is the frozen literal `files/<content_hash>` of AC-1 and TC-3, spelled
        // here rather than taken from `fileObjectKey`, which lives in the module under
        // test. A key the uploader computes can only agree with itself, so reading back
        // at its own helper would let a wrong prefix (`objects/…`) read as green.
        const key = 'files/' + file.contentHash;
        const object = await readObject(stack.bucketName, key);
        const row = rows.find((entry) => entry.id === file.id);
        log(
          `read back ${stack.bucketName}/${key} → present=${String(object.present)} ` +
            `sha256=${object.sha256 === '' ? '(none)' : object.sha256} bytes=${String(
              object.bytes
            )} | row ${file.id} content_hash=${file.contentHash} byte_size=${String(
              row?.byte_size
            )}`
        );
        expect(object.present, `${key} is in the bucket`).toBe(true);
        expect(object.sha256, `${file.id} reads back as its own content hash`).toBe(
          file.contentHash
        );
        expect(object.bytes, `${file.id} reads back at the row's byte_size`).toBe(file.byteSize);
      }

      // TC-3 — every r2_key is the content address, and nothing sits under staging.
      for (const row of rows) {
        log(`file_objects ${row.id} → r2_key=${String(row.r2_key)}`);
        // `files/` followed by the row's `content_hash`, as AC-1 and TC-3 freeze it. The
        // literal is the assertion: comparing against `fileObjectKey` would let any
        // consistent prefix pass, which is exactly how a wrong key space stays invisible.
        const expected = 'files/' + row.content_hash;
        expect(row.r2_key, `${row.id} names its object 'files/<content_hash>'`).toBe(expected);
        expect(String(row.r2_key).startsWith('deliveries/'), 'never the staging prefix').toBe(
          false
        );
      }
      const nulls = rows.filter((row) => row.r2_key === null);
      expect(
        nulls.map((row) => row.id),
        'no row is left without a key'
      ).toEqual([]);

      // TC-5 — one object deleted by hand: the stage's verify must fail.
      const dropped = world.files[0];
      if (dropped === undefined) throw new Error('the world holds no file');
      const droppedKey = fileObjectKey(dropped.contentHash);
      await api.r2Delete(stack.bucketName, droppedKey);
      log(`deleted ${stack.bucketName}/${droppedKey}`);
      const stage = r2UploadStage(() => stack.target);
      const context = stageContext(world, stack.run);
      const verifyAfterDelete = await stage.verify(context);
      log(`stage r2-upload verify after one deleted object → ${String(verifyAfterDelete)}`);
      expect(verifyAfterDelete, 'verify is false after one object is deleted').toBe(false);

      // TC-6 — the stage's own run repairs exactly that one object.
      const rerun = await stage.run(context);
      log(`stage r2-upload run → ${rerun.line} (counts ${JSON.stringify(rerun.counts)})`);
      expect(rerun.line, 'the rerun re-uploads the dropped object').toBe(
        'uploaded 1 of 1, re-uploaded 1, already verified 10, verified 11 of 11'
      );
      const verifyAfterRerun = await stage.verify(context);
      log(`stage r2-upload verify after the rerun → ${String(verifyAfterRerun)}`);
      expect(verifyAfterRerun, 'verify is true after the rerun').toBe(true);

      const restored = await readObject(stack.bucketName, droppedKey);
      log(
        `read back ${stack.bucketName}/${droppedKey} after the rerun → present=${String(
          restored.present
        )} sha256=${restored.sha256} bytes=${String(restored.bytes)}`
      );
      expect(restored.present).toBe(true);
      expect(restored.sha256).toBe(dropped.contentHash);
      expect(restored.bytes).toBe(dropped.byteSize);
    } finally {
      if (world !== null) await emptyBucket(stack, api, world, log);
      await dropStack(stack);
    }
  }, 1_800_000);

  it('LOAD-R2-CORRUPT a file whose bytes changed is refused by id, puts nothing and fails the run', async () => {
    requirePlatformIt('LOAD-R2-CORRUPT');
    const log = openCaseLog('LOAD-R2-CORRUPT');
    const stack = await buildStack('corrupt');
    log(
      `private stack: d1=${stack.databaseName} id=${stack.databaseId} bucket=${stack.bucketName}`
    );
    const api = createCfApi({ accountId: stack.accountId });
    let world: World | null = null;

    try {
      world = await buildWorld(stack, api, 'corrupt');

      // The world's own bytes are copied in; change one file AFTER its row's
      // content_hash was taken, exactly as a corrupted export would.
      const corrupt = world.files[3];
      if (corrupt === undefined) throw new Error('the world holds no fourth file');
      const original = readFileSync(corrupt.blobPath);
      const changed = Buffer.from(original);
      const last = changed[changed.length - 1];
      if (last === undefined) throw new Error(`${corrupt.id} has no bytes`);
      changed[changed.length - 1] = last ^ 0xff;
      writeFileSync(corrupt.blobPath, changed);
      log(
        `flipped the last byte of ${corrupt.id} at ${corrupt.blobPath}: ` +
          `${String(corrupt.byteSize)} bytes, was ${corrupt.contentHash}, now ${sha256(changed)}`
      );

      const first = await attempt(world.snapshotDir, stack.target, api, log);
      log(`run 1 → exit ${String(first.exitCode)}: ${first.message}`);
      expect(first.exitCode, 'the run exits 1').toBe(1);
      expect(first.line, 'a refused run prints no success line').toBeNull();

      // TC-7 — one line, naming the file object.
      const mismatches = first.lines.filter((line) => line.startsWith('HASH_MISMATCH'));
      log(`HASH_MISMATCH lines → ${JSON.stringify(mismatches)}`);
      expect(mismatches, 'exactly one file is refused, and it is named').toEqual([
        `HASH_MISMATCH ${corrupt.id}`,
      ]);
      expect(first.message, 'the summary counts every object that needed an upload').toBe(
        'uploaded 10 of 11, already verified 0, verified 10 of 11, not uploaded 1'
      );

      // TC-8 — ten objects in the bucket: one per uploaded file, and none for the
      // refused one. Every content address of the world is read back.
      let present = 0;
      for (const file of world.files) {
        const key = fileObjectKey(file.contentHash);
        const object = await readObject(stack.bucketName, key);
        log(
          `read back ${stack.bucketName}/${key} → ${
            object.present
              ? `present sha256=${object.sha256} bytes=${String(object.bytes)}`
              : 'absent'
          }`
        );
        if (object.present) {
          present += 1;
          expect(object.sha256, `${file.id} holds its own bytes`).toBe(file.contentHash);
        } else {
          expect(file.id, 'the only absent object is the refused one').toBe(corrupt.id);
        }
      }
      expect(present, 'exactly 10 objects are in the bucket').toBe(WORLD_FILES - 1);

      // TC-9 — the refused row keeps no key; the other ten name theirs.
      const rows = await readFileObjects(api, stack.databaseId);
      for (const row of rows) {
        log(`file_objects ${row.id} → r2_key=${String(row.r2_key)}`);
        if (row.id === corrupt.id) {
          expect(row.r2_key, 'the refused file is left without a key').toBeNull();
        } else {
          expect(row.r2_key).toBe(fileObjectKey(row.content_hash));
        }
      }
    } finally {
      if (world !== null) await emptyBucket(stack, api, world, log);
      await dropStack(stack);
    }
  }, 1_800_000);

  it('LOAD-R2-MISSING-SOURCE a missing file is named and a rerun repairs only what is missing', async () => {
    requirePlatformIt('LOAD-R2-MISSING-SOURCE');
    const log = openCaseLog('LOAD-R2-MISSING-SOURCE');
    const stack = await buildStack('missing');
    log(
      `private stack: d1=${stack.databaseName} id=${stack.databaseId} bucket=${stack.bucketName}`
    );
    const api = createCfApi({ accountId: stack.accountId });
    let world: World | null = null;

    try {
      world = await buildWorld(stack, api, 'missing');

      // One file moved out of the blobs/ tree, so its row names bytes that are not
      // there. The source directory is this snapshot's own `blobs/`, never the
      // old system.
      const held = world.files[7];
      if (held === undefined) throw new Error('the world holds no eighth file');
      const away = join(world.snapshotDir, 'held', `${held.contentHash}`);
      mkdirSync(dirname(away), { recursive: true });
      renameSync(held.blobPath, away);
      log(`moved ${held.id} out of the blobs tree: ${held.blobPath} → ${away}`);

      // Run 1: named, counted, exit 1 — never dropped from the denominator.
      const first = await attempt(world.snapshotDir, stack.target, api, log);
      log(`run 1 → exit ${String(first.exitCode)}: ${first.message}`);
      expect(first.exitCode, 'a missing source fails the run').toBe(1);
      expect(first.lines, 'the missing file is named with its id and path').toContain(
        `SOURCE_FILE_MISSING ${held.id} ${held.blobPath}`
      );
      expect(first.message, 'the summary counts it against the total').toBe(
        'uploaded 10 of 11, already verified 0, verified 10 of 11, not uploaded 1'
      );
      expect(
        `${first.message}\n${first.lines.join('\n')}`,
        'a missing source never reads as a complete upload'
      ).not.toContain('uploaded 10 of 10');

      // Run 2: the file is back, so only it needs an upload.
      renameSync(away, held.blobPath);
      log(`put ${held.id} back at ${held.blobPath}`);
      const second = await attempt(world.snapshotDir, stack.target, api, log);
      log(`run 2 → exit ${String(second.exitCode)}: ${second.message}`);
      expect(second.exitCode, 'the repaired run exits 0').toBe(0);
      expect(second.line, 'the repaired run prints its summary').toBe(
        'uploaded 1 of 1, already verified 10, verified 11 of 11'
      );

      // Run 3: one verified object deleted from the bucket, so its row's key no
      // longer describes anything. `verify` must re-read, not trust the key.
      const dropped = world.files[0];
      if (dropped === undefined) throw new Error('the world holds no first file');
      const droppedKey = fileObjectKey(dropped.contentHash);
      await api.r2Delete(stack.bucketName, droppedKey);
      log(`deleted ${stack.bucketName}/${droppedKey}`);
      const third = await attempt(world.snapshotDir, stack.target, api, log);
      log(`run 3 → exit ${String(third.exitCode)}: ${third.message}`);
      expect(third.exitCode, 'the third run succeeds').toBe(0);
      expect(third.message, 'the deleted object is re-uploaded, not skipped').toBe(
        'uploaded 1 of 1, re-uploaded 1, already verified 10, verified 11 of 11'
      );
      expect(third.message, 'the deleted object is not counted as already verified').not.toContain(
        'already verified 11'
      );

      // Every row ends with a key that describes a real object.
      const unkeyed = await api.rows<{ n: number }>(
        stack.databaseId,
        'SELECT count(*) AS n FROM file_objects WHERE r2_key IS NULL'
      );
      const unkeyedCount = Number(unkeyed[0]?.n ?? -1);
      log(`SELECT count(*) FROM file_objects WHERE r2_key IS NULL → ${String(unkeyedCount)}`);
      expect(unkeyedCount, 'no row is left without a key').toBe(0);
    } finally {
      if (world !== null) await emptyBucket(stack, api, world, log);
      await dropStack(stack);
    }
  }, 1_800_000);
});
