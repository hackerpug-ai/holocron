/**
 * LOAD-004 — stage 30 of the rehearsal: every file object's bytes into the
 * rehearsal bucket, and proof of each one by reading it back and hashing it in
 * full.
 *
 * A successful `put` is not proof. R2 answers a put before anyone has read the
 * object back, so an uploader that stops there reports bytes it never checked:
 * a truncated object, a substituted object and a missing object all look the
 * same from the caller's side. This module therefore does exactly one thing per
 * file, in this order, and never reorders it:
 *
 * 1. the row's `content_hash` names the bytes: `<snapshot>/blobs/<aa>/<bb>/<hash>`
 *    (MOVE-010's layout, through `snapshotBlobPath`). No manifest is read and no
 *    path on the old system is consulted.
 * 2. the source file is hashed IN FULL and must equal the row's `content_hash`
 *    and `byte_size` before anything is sent. A changed file is refused by id
 *    (`HASH_MISMATCH <id>`) and nothing is put for it.
 * 3. the bytes go to `files/<content_hash>` — content-addressed, so a repeated
 *    upload of the same bytes is the same object, and a key can never begin with
 *    `deliveries/` (the delivery staging prefix) because a digest is 64
 *    lowercase hex characters and holds no separator.
 * 4. the object is read BACK through `wrangler r2 object get … --pipe` and hashed
 *    as it streams, so a 90 MB file is never held whole in memory. Only when that
 *    digest and length equal the row's is `file_objects.r2_key` written.
 *
 * Rerun behaviour is the same code path: a row that already has `r2_key` is not
 * trusted, it is read back. An object deleted by hand (gate step 26) fails that
 * read-back and is uploaded again, while every object that still reads back is
 * counted `already verified` (gate step 27). A row whose source is absent is
 * named `SOURCE_FILE_MISSING <id> <path>` and stays in the denominator, so the
 * summary can never read `uploaded 10 of 10` over a world of 11.
 *
 * The summary line is the one the gate reads:
 *
 * ```
 * uploaded <u> of <n>, [re-uploaded <r>, ]already verified <a>, verified <t> of <total>[, not uploaded <x>]
 * ```
 *
 * `<n>` counts the objects that needed an upload; `u + x = n`. `re-uploaded`
 * appears only when an object that already had a key failed its read-back. Any
 * refusal ends the run: the report says `not uploaded <x>` and the `MigrateError`
 * the caller receives carries `exitCode` 1 (`MIGRATE_EXIT.notDone`), which is the
 * number `holo migrate` exits with. Nothing is skipped and nothing exits 0.
 *
 * The stage is `r2-upload` at order 30. Its `verify` re-reads every object; it
 * never trusts `r2_key`, so a rerun on a complete bucket is the runner's own
 * `already complete — nothing changed`, and a rerun after one deleted object
 * uploads exactly that one.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatCount } from '../export.ts';
import { snapshotBlobPath } from '../snapshot-layout.ts';
import { MIGRATE_EXIT, MigrateError } from '../source.ts';
import type { Stage, StageContext, StageResult } from '../stages.ts';
import { type ArchiveTarget, archiveTarget, type CfApi, createCfApi } from './cf-api.ts';

/** This file → load → migrate → src → platform → repo root. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../../..');
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
/** The pinned wrangler the workspace installs. */
const WRANGLER_BIN = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');

/** The stage's name in the transcript and the checkpoint. */
export const R2_UPLOAD_STAGE_NAME = 'r2-upload';
/** Its position: after `d1-import` (20), before `embed-queue` (40). */
export const R2_UPLOAD_ORDER = 30;
/** The one prefix a migrated object is written under. */
export const FILES_KEY_PREFIX = 'files/';
/** The delivery staging prefix, which a migrated object never shares. */
export const DELIVERY_KEY_PREFIX = 'deliveries/';

/** A digest reaches a key or a path only in the shape BlobStore writes. */
const SHA256_HEX = /^[0-9a-f]{64}$/;
/** How long one object read may take before it is a failure. */
const WRANGLER_TIMEOUT_MS = 240_000;

/** Every row of `file_objects` this stage needs, and nothing else. */
const FILE_OBJECTS_STATEMENT = `SELECT id, content_hash, byte_size, r2_key
                                  FROM file_objects
                                 ORDER BY content_hash, id`;

/** The one statement that records a proven object against its row. */
const SET_R2_KEY_STATEMENT = 'UPDATE file_objects SET r2_key = ? WHERE id = ?';

/** One digest, and the length of the bytes that produced it. */
interface Digest {
  readonly sha256: string;
  /** How many bytes were hashed. */
  readonly bytes: number;
}

/** One `file_objects` row, as the destination holds it. */
type FileObjectRow = {
  readonly id: string;
  readonly content_hash: string | null;
  readonly byte_size: number | null;
  readonly r2_key: string | null;
};

/** Why one file object was not uploaded. The kind is the first word of its line. */
export type UploadRefusalKind =
  | 'SOURCE_FILE_MISSING'
  | 'HASH_MISMATCH'
  | 'READBACK_MISMATCH'
  | 'CONTENT_HASH_INVALID';

/** One file object this run did not upload, and the line it printed. */
export interface UploadRefusal {
  /** `file_objects.id`, so the row can be found again. */
  readonly id: string;
  readonly kind: UploadRefusalKind;
  /** The snapshot path the bytes were expected at, when the kind names one. */
  readonly path: string | null;
  /** The line as printed: the kind, the id, and the path when it has one. */
  readonly detail: string;
}

/** What one upload pass did, and the line the gate reads. */
export interface UploadReport {
  /** Objects this pass put and then proved by reading back. */
  readonly uploaded: number;
  /** Objects that needed an upload: `uploaded + notUploaded.length`. */
  readonly needed: number;
  /** Uploaded objects whose row already had a key that failed its read-back. */
  readonly reUploaded: number;
  /** Objects already in the bucket that read back as their row says. */
  readonly alreadyVerified: number;
  /** Objects proven this pass: `alreadyVerified + uploaded`. */
  readonly verified: number;
  /** Every `file_objects` row the destination held. */
  readonly total: number;
  /** Every object this pass refused, in the order it met them. */
  readonly notUploaded: readonly UploadRefusal[];
  /** The one summary line. */
  readonly line: string;
  /** 0 when every object was proven, `MIGRATE_EXIT.notDone` when one was not. */
  readonly exitCode: number;
}

/** What `uploadBlobs` is given. */
export interface UploadOptions {
  /** A client to reuse; one is created for the target's account when omitted. */
  readonly api?: CfApi;
  /** Where each refusal line goes; nothing is printed when omitted. */
  readonly log?: (line: string) => void;
}

/** One upload pass that refused at least one object. Its number is the exit code. */
export class UploadRefusedError extends MigrateError {
  constructor(readonly report: UploadReport) {
    super(report.line, MIGRATE_EXIT.notDone);
    this.name = 'UploadRefusedError';
  }
}

/** The key a file object's bytes live under: its content address, and nothing else. */
export function fileObjectKey(contentHash: string): string {
  if (!SHA256_HEX.test(contentHash)) {
    throw new MigrateError(
      `holo migrate: '${contentHash}' is not a SHA-256 hex digest, so it names no object`,
      MIGRATE_EXIT.notDone
    );
  }
  // 64 lowercase hex characters hold no `/`, so this key can never begin with
  // `deliveries/` or any other prefix: it is `files/<digest>` or it is refused.
  return `${FILES_KEY_PREFIX}${contentHash}`;
}

/** `byte_size` as a number, or null when the row makes no claim. */
function claimedBytes(value: number | null): number | null {
  if (value === null || value === undefined) return null;
  const bytes = Number(value);
  return Number.isFinite(bytes) ? bytes : null;
}

/** True for the refusal a key that is not in the bucket produces. */
function isMissingObject(text: string): boolean {
  return /NoSuchKey|does not exist|not found|no such object|\b404\b/i.test(text);
}

/** wrangler's own last words, without its log-file footer. */
function lastWranglerWords(text: string): string {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('🪵'))
    .slice(-4)
    .join(' | ');
}

/**
 * Reads one object back from the bucket and hashes it IN FULL as it streams.
 *
 * `--pipe` writes the object's bytes to stdout, so the digest is computed over
 * what the bucket actually returned rather than over what was sent. Returns null
 * when the bucket holds no such key; a refusal for any other reason is a
 * `could not check` failure, never a quiet "missing".
 */
function digestObject(bucket: string, key: string): Promise<Digest | null> {
  return new Promise((finish, fail) => {
    const target = `${bucket}/${key}`;
    const child = spawn(WRANGLER_BIN, ['r2', 'object', 'get', target, '--remote', '--pipe'], {
      cwd: ARCHIVE_DIR,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const hash = createHash('sha256');
    let bytes = 0;
    let stderr = '';
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const settle = (value: Digest | null, message?: string): void => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      if (message === undefined) {
        finish(value);
        return;
      }
      fail(new MigrateError(message, MIGRATE_EXIT.couldNotCheck));
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      hash.update(chunk);
    });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      settle(null, `CF_API_UNAVAILABLE: reading ${target} failed (${error.message})`);
    });
    child.on('close', (code) => {
      if (code === 0) {
        settle({ sha256: hash.digest('hex'), bytes });
        return;
      }
      if (isMissingObject(stderr)) {
        settle(null);
        return;
      }
      settle(
        null,
        `CF_API_UNAVAILABLE: wrangler r2 object get ${target} exited ${String(
          code ?? -1
        )}: ${lastWranglerWords(stderr)}`
      );
    });

    timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Already gone.
      }
      settle(
        null,
        `CF_API_UNAVAILABLE: reading ${target} did not finish in ${String(WRANGLER_TIMEOUT_MS)}ms`
      );
    }, WRANGLER_TIMEOUT_MS);
  });
}

/** Hashes one file of the snapshot's `blobs/` tree in full, as it streams. */
function digestFile(path: string): Promise<Digest> {
  return new Promise((finish, fail) => {
    const hash = createHash('sha256');
    let bytes = 0;
    const stream = createReadStream(path);
    stream.on('data', (chunk: string | Buffer) => {
      // No encoding is set on the stream, so a chunk is always bytes; the union is
      // the type `Readable` declares, and a string is folded to its own bytes.
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      bytes += buffer.length;
      hash.update(buffer);
    });
    stream.on('error', fail);
    stream.on('end', () => {
      finish({ sha256: hash.digest('hex'), bytes });
    });
  });
}

/** The one summary line, from counts a caller already has. */
export function uploadSummaryLine(counts: {
  readonly uploaded: number;
  readonly needed: number;
  readonly reUploaded: number;
  readonly alreadyVerified: number;
  readonly verified: number;
  readonly total: number;
  readonly notUploaded: number;
}): string {
  const parts = [`uploaded ${formatCount(counts.uploaded)} of ${formatCount(counts.needed)}`];
  if (counts.reUploaded > 0) parts.push(`re-uploaded ${formatCount(counts.reUploaded)}`);
  parts.push(`already verified ${formatCount(counts.alreadyVerified)}`);
  parts.push(`verified ${formatCount(counts.verified)} of ${formatCount(counts.total)}`);
  if (counts.notUploaded > 0) parts.push(`not uploaded ${formatCount(counts.notUploaded)}`);
  return parts.join(', ');
}

/**
 * Uploads every `file_objects` row of `target` from `snapshotDir`, and proves
 * each object by reading it back and hashing it in full.
 *
 * @throws UploadRefusedError (exit code 1) when any object was not uploaded — a
 *         missing source, a source whose bytes no longer match the row, or an
 *         object that did not read back as the row says. The error carries the
 *         report, so a caller can print the lines and the counts it already has.
 */
export async function uploadBlobs(
  snapshotDir: string,
  target: ArchiveTarget,
  options: UploadOptions = {}
): Promise<UploadReport> {
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const log = options.log ?? (() => {});
  const rows = await api.rows<FileObjectRow>(target.databaseId, FILE_OBJECTS_STATEMENT);

  const notUploaded: UploadRefusal[] = [];
  const refuse = (refusal: UploadRefusal): void => {
    notUploaded.push(refusal);
    log(refusal.detail);
  };

  let uploaded = 0;
  let needed = 0;
  let reUploaded = 0;
  let alreadyVerified = 0;

  for (const row of rows) {
    const id = String(row.id ?? '');
    const contentHash = typeof row.content_hash === 'string' ? row.content_hash : '';
    const size = claimedBytes(row.byte_size);
    const claimedKey = typeof row.r2_key === 'string' && row.r2_key !== '' ? row.r2_key : null;
    const validHash = SHA256_HEX.test(contentHash);

    // A key is a claim. Read the object back before believing any of it.
    if (validHash && claimedKey !== null) {
      const object = await digestObject(target.bucketName, claimedKey);
      if (
        object !== null &&
        object.sha256 === contentHash &&
        (size === null || object.bytes === size)
      ) {
        alreadyVerified += 1;
        continue;
      }
    }

    needed += 1;

    if (!validHash) {
      refuse({
        id,
        kind: 'CONTENT_HASH_INVALID',
        path: null,
        detail: `CONTENT_HASH_INVALID ${id}`,
      });
      continue;
    }

    const sourcePath = snapshotBlobPath(snapshotDir, contentHash);
    if (!existsSync(sourcePath)) {
      refuse({
        id,
        kind: 'SOURCE_FILE_MISSING',
        path: sourcePath,
        detail: `SOURCE_FILE_MISSING ${id} ${sourcePath}`,
      });
      continue;
    }

    // The bytes as they are now, before anything is sent. A file whose last byte
    // changed after the row's content_hash was taken is refused here.
    const source = await digestFile(sourcePath);
    if (source.sha256 !== contentHash || (size !== null && source.bytes !== size)) {
      refuse({ id, kind: 'HASH_MISMATCH', path: sourcePath, detail: `HASH_MISMATCH ${id}` });
      continue;
    }

    const key = fileObjectKey(contentHash);
    await api.r2Put(target.bucketName, key, sourcePath);

    // The put's answer is not proof: read the object back and hash it in full.
    const back = await digestObject(target.bucketName, key);
    if (back === null || back.sha256 !== contentHash || (size !== null && back.bytes !== size)) {
      refuse({
        id,
        kind: 'READBACK_MISMATCH',
        path: sourcePath,
        detail: `READBACK_MISMATCH ${id} ${key}`,
      });
      continue;
    }

    // Proven, so — and only now — the row names it.
    await api.batch(target.databaseId, [{ sql: SET_R2_KEY_STATEMENT, params: [key, id] }]);
    uploaded += 1;
    if (claimedKey !== null) reUploaded += 1;
  }

  const report: UploadReport = {
    uploaded,
    needed,
    reUploaded,
    alreadyVerified,
    verified: alreadyVerified + uploaded,
    total: rows.length,
    notUploaded,
    line: uploadSummaryLine({
      uploaded,
      needed,
      reUploaded,
      alreadyVerified,
      verified: alreadyVerified + uploaded,
      total: rows.length,
      notUploaded: notUploaded.length,
    }),
    exitCode: notUploaded.length === 0 ? MIGRATE_EXIT.ok : MIGRATE_EXIT.notDone,
  };

  if (report.exitCode !== MIGRATE_EXIT.ok) throw new UploadRefusedError(report);
  return report;
}

/**
 * True when every `file_objects` row names an object that reads back as the
 * row's own sha256 and byte size.
 *
 * The stage's `verify`, and the whole reason a rerun is cheap: `r2_key` is never
 * trusted, so an object deleted by hand fails here and the runner runs the stage
 * again instead of skipping it.
 */
export async function verifyUploads(
  target: ArchiveTarget,
  options: { readonly api?: CfApi } = {}
): Promise<boolean> {
  const api = options.api ?? createCfApi({ accountId: target.accountId });
  const rows = await api.rows<FileObjectRow>(target.databaseId, FILE_OBJECTS_STATEMENT);

  for (const row of rows) {
    const contentHash = typeof row.content_hash === 'string' ? row.content_hash : '';
    const claimedKey = typeof row.r2_key === 'string' && row.r2_key !== '' ? row.r2_key : null;
    if (claimedKey === null) return false;
    if (!SHA256_HEX.test(contentHash)) return false;
    // The boundary contract is content addressing: the key IS the digest.
    if (claimedKey !== fileObjectKey(contentHash)) return false;

    const size = claimedBytes(row.byte_size);
    const object = await digestObject(target.bucketName, claimedKey);
    if (object === null) return false;
    if (object.sha256 !== contentHash) return false;
    if (size !== null && object.bytes !== size) return false;
  }

  return true;
}

/** How a stage finds the archive its `env` names. */
export type TargetResolver = (env: string) => Promise<ArchiveTarget> | ArchiveTarget;

/**
 * The stage, bound to one way of resolving `env` to a target.
 *
 * The resolver is a parameter so a rehearsal of a throwaway stack can hand a
 * stage its own target — the same code path, the same bucket calls, without a
 * second implementation for tests. The registered stage resolves `env` through
 * `packages/archive/wrangler.jsonc`, which is how `holo migrate rehearse --env
 * <name>` names its archive.
 */
export function r2UploadStage(
  resolveTarget: TargetResolver = (env: string) => archiveTarget(env)
): Stage {
  return {
    name: R2_UPLOAD_STAGE_NAME,
    order: R2_UPLOAD_ORDER,
    async run(context: StageContext): Promise<StageResult> {
      const target = await resolveTarget(context.env);
      // Refusal lines are the operator's: they name the row and its path. The
      // summary is the runner's one line, returned rather than printed.
      const report = await uploadBlobs(context.snapshotDir, target, {
        log: (line: string) => process.stdout.write(`${line}\n`),
      });
      return {
        line: report.line,
        counts: {
          uploaded: report.uploaded,
          needed: report.needed,
          re_uploaded: report.reUploaded,
          already_verified: report.alreadyVerified,
          verified: report.verified,
          total: report.total,
          not_uploaded: report.notUploaded.length,
        },
      };
    },
    async verify(context: StageContext): Promise<boolean> {
      return verifyUploads(await resolveTarget(context.env));
    },
  };
}

/** The one stage `stage-list.ts` registers. */
export const R2_UPLOAD_STAGE: Stage = r2UploadStage();
