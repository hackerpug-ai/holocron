/**
 * M-431 / M-504 test-only evidence retention & coordinated teardown helper for
 * AC-4 (private fixture PostgreSQL log retention before root deletion + checked
 * shutdown enforcement) and F1 (transcript/door-log retention + preservation on
 * failed teardown).
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { DoorClosureReceipt } from '../../../../archive/tests/harness/door-harness.ts';
import type { ClusterStopReceipt } from '../../../src/migrate/local-cluster.ts';

export interface RedactionEvidence {
  readonly checked: true;
  readonly redacted: boolean;
  readonly matchCount: number;
  readonly rules: readonly string[];
}

export interface FixtureLifetimeSummary {
  readonly phase: string;
  readonly lifetimeId: string | null;
  readonly closed: boolean;
  readonly stopReceipt: ClusterStopReceipt | null;
}

const REDACTION_PATTERNS: readonly { readonly name: string; readonly regex: RegExp }[] = [
  {
    name: 'postgres-url-credentials',
    regex: /\b(postgres(?:ql)?:\/\/[^:@/\s]+:)([^@/\s]+)(@)/gi,
  },
  {
    name: 'bearer-token',
    regex: /\b(Bearer\s+)(?!Bearer\b)([A-Za-z0-9._~+/-]+=*)/gi,
  },
  {
    name: 'holo-key-assignment',
    regex: /\b(HOLO_KEY_[A-Z0-9_]+=)(\S+)/g,
  },
  {
    name: 'secret-field',
    regex: /\b(secret:\s*)(\S+)/gi,
  },
];

/** Scrubs credential patterns while proving whether any substitution occurred. */
export function redactEvidenceText(
  text: string,
  extraSecrets: readonly string[] = []
): { readonly text: string; readonly evidence: RedactionEvidence } {
  let out = text;
  let matchCount = 0;
  const rules: string[] = [];

  for (const { name, regex } of REDACTION_PATTERNS) {
    let hits = 0;
    out = out.replace(regex, (...args) => {
      hits += 1;
      const prefix = String(args[1] ?? '');
      const suffix = name === 'postgres-url-credentials' ? String(args[3] ?? '') : '';
      return `${prefix}[REDACTED]${suffix}`;
    });
    if (hits > 0) {
      matchCount += hits;
      rules.push(name);
    }
  }

  let extraHits = 0;
  for (const secret of extraSecrets) {
    if (!secret || secret.length < 4 || !out.includes(secret)) continue;
    const parts = out.split(secret);
    extraHits += parts.length - 1;
    out = parts.join('[REDACTED]');
  }
  if (extraHits > 0) {
    matchCount += extraHits;
    rules.push('explicit-secrets');
  }

  return { text: out, evidence: { checked: true, redacted: matchCount > 0, matchCount, rules } };
}

function redactOptionalText(
  value: string | null | undefined,
  extraSecrets?: readonly string[]
): string | null {
  if (value === undefined || value === null) return null;
  return redactEvidenceText(value, extraSecrets).text;
}

function redactClusterReceipt(
  receipt: ClusterStopReceipt | null,
  extraSecrets?: readonly string[]
): ClusterStopReceipt | null {
  if (receipt === null) return null;
  return {
    ...receipt,
    stopError: redactOptionalText(receipt.stopError, extraSecrets),
    statusError: redactOptionalText(receipt.statusError, extraSecrets),
    stopStderr: redactEvidenceText(receipt.stopStderr, extraSecrets).text,
  };
}

function redactDoorReceipt(
  receipt: DoorClosureReceipt | Record<string, unknown> | null | undefined,
  extraSecrets?: readonly string[]
): DoorClosureReceipt | Record<string, unknown> | null {
  if (!receipt) return null;
  const copy: Record<string, unknown> = { ...receipt };
  if (typeof copy.error === 'string') {
    copy.error = redactEvidenceText(copy.error, extraSecrets).text;
  }
  return copy;
}

/** Reads the run-owned evidence retention directory from explicit option or env. */
export function resolveEvidenceDir(
  explicit?: string,
  envValue: string | undefined = process.env.HOLO_WAY_BACK_EVIDENCE_DIR
): string | undefined {
  const raw = explicit !== undefined ? explicit : envValue;
  const trimmed = raw?.trim();
  return trimmed ? resolve(trimmed) : undefined;
}

function safeRealPath(target: string): string {
  return existsSync(target)
    ? realpathSync(target)
    : join(safeRealPath(dirname(target)), basename(target));
}

function isInsideDir(parent: string, candidate: string): boolean {
  const rel = relative(safeRealPath(parent), safeRealPath(candidate));
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

export function assertSafeRetentionDir(evidenceDir: string, sourceRoot: string): string {
  const resolved = resolve(evidenceDir);
  const stat = lstatSync(resolved, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink()) {
    throw new Error(`refusing retention into symlink directory: ${resolved}`);
  }
  if (stat && !stat.isDirectory()) {
    throw new Error(`refusing retention into non-directory path: ${resolved}`);
  }
  if (!stat) mkdirSync(resolved, { recursive: true, mode: 0o700 });
  if (isInsideDir(sourceRoot, resolved)) {
    throw new Error(
      `refusing retention directory ${resolved} inside ephemeral sourceRoot ${sourceRoot}`
    );
  }
  return resolved;
}

function fsyncDirBestEffort(dirPath: string): void {
  let fd: number | undefined;
  try {
    fd = openSync(dirPath, 'r');
    fsyncSync(fd);
  } catch {
    // Some filesystems do not allow fsync on a read-only directory descriptor.
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // Ignore close error on read-only directory descriptor.
      }
    }
  }
}

/**
 * Atomically writes, fsyncs, renames, and verifies read-back bytes on disk
 * before returning the persisted bytes.
 */
function writeAtomicDurable(filePath: string, bytes: Buffer | string): Buffer {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const expected = typeof bytes === 'string' ? Buffer.from(bytes, 'utf8') : bytes;
  const tmp = `${filePath}.${randomUUID()}.tmp`;
  const fd = openSync(tmp, 'wx', 0o600);
  try {
    writeFileSync(fd, expected);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, filePath);
  fsyncDirBestEffort(dir);
  const persisted = readFileSync(filePath);
  if (!persisted.equals(expected)) {
    throw new Error(`read-back verification failed for retained file ${filePath}`);
  }
  return persisted;
}

const sha256Hex = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

export interface RetainedPostgresLogReceipt {
  readonly format: 'holocron-fixture-pg-log/v1';
  readonly fixtureId: string;
  readonly label: string;
  readonly sourceRoot: string;
  readonly sourceLogPath: string;
  readonly retainedLogPath: string;
  readonly sourceSha256: string;
  readonly sourceByteLength: number;
  readonly retainedSha256: string;
  readonly retainedByteLength: number;
  readonly retainedReadBackVerified: true;
  readonly redaction: RedactionEvidence;
  readonly lifetimes: readonly FixtureLifetimeSummary[];
  readonly allLifetimesClosed: boolean;
  readonly postmasterPidPresent: boolean;
  readonly testFailed: boolean;
  readonly rootDeleted: boolean;
  readonly preservedReason: string | null;
  readonly retainedAt: string;
}

export interface RetainPostgresLogParams {
  readonly fixtureId: string;
  readonly label: string;
  readonly sourceRoot: string;
  readonly pgDir: string;
  readonly evidenceDir: string;
  readonly lifetimes: readonly FixtureLifetimeSummary[];
  readonly allLifetimesClosed: boolean;
  readonly postmasterPidPresent: boolean;
  readonly testFailed?: boolean;
  readonly rootDeleted: boolean;
  readonly preservedReason: string | null;
  readonly extraSecrets?: readonly string[];
}

/**
 * Safely retains `<pgDir>/postgres.log` (fsynced + read-back verified) and
 * `postgres-log-receipt.json` before deletion. Refuses symlinks/non-regular files.
 */
export function retainPrivatePostgresLog(
  params: RetainPostgresLogParams
): RetainedPostgresLogReceipt {
  const safeBase = assertSafeRetentionDir(params.evidenceDir, params.sourceRoot);
  const destDir = join(safeBase, params.fixtureId);
  if (lstatSync(destDir, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error(`refusing retention into symlink destination: ${destDir}`);
  }
  mkdirSync(destDir, { recursive: true, mode: 0o700 });

  const sourceLogPath = join(params.pgDir, 'postgres.log');
  const logStat = lstatSync(sourceLogPath, { throwIfNoEntry: false });
  if (!logStat) throw new Error(`missing private fixture PostgreSQL log at ${sourceLogPath}`);
  if (logStat.isSymbolicLink() || !logStat.isFile()) {
    throw new Error(`refusing to retain non-regular or symlink PostgreSQL log at ${sourceLogPath}`);
  }

  const rawBytes = readFileSync(sourceLogPath);
  const { text: redactedText, evidence: redaction } = redactEvidenceText(
    rawBytes.toString('utf8'),
    params.extraSecrets
  );
  const targetBytes = redaction.redacted ? Buffer.from(redactedText, 'utf8') : rawBytes;
  const retainedLogPath = join(destDir, 'postgres.log');
  const persistedBytes = writeAtomicDurable(retainedLogPath, targetBytes);

  const sanitizedLifetimes = params.lifetimes.map((item) => ({
    ...item,
    stopReceipt: redactClusterReceipt(item.stopReceipt, params.extraSecrets),
  }));

  const receipt: RetainedPostgresLogReceipt = {
    format: 'holocron-fixture-pg-log/v1',
    fixtureId: params.fixtureId,
    label: params.label,
    sourceRoot: params.sourceRoot,
    sourceLogPath,
    retainedLogPath,
    sourceSha256: sha256Hex(rawBytes),
    sourceByteLength: rawBytes.byteLength,
    retainedSha256: sha256Hex(persistedBytes),
    retainedByteLength: persistedBytes.byteLength,
    retainedReadBackVerified: true,
    redaction,
    lifetimes: sanitizedLifetimes,
    allLifetimesClosed: params.allLifetimesClosed,
    postmasterPidPresent: params.postmasterPidPresent,
    testFailed: params.testFailed ?? false,
    rootDeleted: params.rootDeleted,
    preservedReason: redactOptionalText(params.preservedReason, params.extraSecrets),
    retainedAt: new Date().toISOString(),
  };

  writeAtomicDurable(
    join(destDir, 'postgres-log-receipt.json'),
    `${JSON.stringify(receipt, null, 2)}\n`
  );
  return receipt;
}

export interface FinalizeAbandonFixtureParams {
  readonly fixtureId: string;
  readonly label: string;
  readonly sourceRoot: string;
  readonly pgDir: string;
  readonly evidenceDir?: string;
  readonly requireRetention?: boolean;
  readonly testFailed?: boolean;
  readonly lifetimes: readonly FixtureLifetimeSummary[];
  readonly disposeProxy: () => Promise<void>;
  readonly disposeArchive: () => void;
  readonly removeRoot?: (root: string) => void;
  readonly extraSecrets?: readonly string[];
}

export interface AbandonFixtureTeardownResult {
  readonly rootDeleted: boolean;
  readonly preservedReason: string | null;
  readonly receipt: RetainedPostgresLogReceipt | null;
}

/**
 * Coordinates AC-4 teardown in strict order:
 * 1. `proxy.dispose()`
 * 2. Verify all tracked lifetimes closed cleanly and `postmaster.pid` is absent
 * 3. Enforce mandatory retention when requested; retain `postgres.log` (fsynced +
 *    read-back verified) + receipt when `evidenceDir` is set
 * 4. Delete `sourceRoot` ONLY when checks succeeded and either `evidenceDir`
 *    retained the log or the test passed cleanly
 * 5. Dispose `archive` ONLY when no teardown/proxy/retention error occurred
 */
export async function finalizeAbandonFixture(
  params: FinalizeAbandonFixtureParams
): Promise<AbandonFixtureTeardownResult> {
  const errors: string[] = [];

  try {
    await params.disposeProxy();
  } catch (error) {
    errors.push(`proxy.dispose failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  const unclosed = params.lifetimes.filter(
    (item) => !item.closed || (item.stopReceipt !== null && !item.stopReceipt.closed)
  );
  const allLifetimesClosed = unclosed.length === 0;
  if (!allLifetimesClosed) {
    const details = unclosed.map(
      (item) =>
        `${item.phase}:${item.lifetimeId ?? 'unknown'}(${item.stopReceipt?.reason ?? 'unclosed'})`
    );
    errors.push(`unclosed private PostgreSQL lifetime(s): ${details.join(', ')}`);
  }

  const postmasterPidPresent = existsSync(join(params.pgDir, 'postmaster.pid'));
  if (postmasterPidPresent) {
    errors.push(`postmaster.pid still present in ${params.pgDir}`);
  }

  if (params.requireRetention && params.evidenceDir === undefined) {
    errors.push(
      'mandatory AC-4 private PostgreSQL log retention requires HOLO_WAY_BACK_EVIDENCE_DIR'
    );
  }

  let receipt: RetainedPostgresLogReceipt | null = null;
  if (params.evidenceDir !== undefined) {
    try {
      receipt = retainPrivatePostgresLog({
        fixtureId: params.fixtureId,
        label: params.label,
        sourceRoot: params.sourceRoot,
        pgDir: params.pgDir,
        evidenceDir: params.evidenceDir,
        lifetimes: params.lifetimes,
        allLifetimesClosed,
        postmasterPidPresent,
        testFailed: params.testFailed ?? false,
        rootDeleted: false,
        preservedReason: errors.length > 0 ? errors.join('; ') : null,
        extraSecrets: params.extraSecrets,
      });
    } catch (error) {
      errors.push(
        `private PostgreSQL log retention failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  // If the test failed and no separate evidenceDir retained postgres.log,
  // preserve sourceRoot on disk without throwing a spurious teardown error.
  const preserveForFailedTestWithoutDir =
    errors.length === 0 && params.testFailed === true && params.evidenceDir === undefined;

  let rootDeleted = false;
  if (errors.length === 0 && !preserveForFailedTestWithoutDir) {
    const remove =
      params.removeRoot ?? ((dir: string) => rmSync(dir, { recursive: true, force: true }));
    remove(params.sourceRoot);
    rootDeleted = true;
    if (receipt !== null && params.evidenceDir !== undefined) {
      const updated: RetainedPostgresLogReceipt = {
        ...receipt,
        rootDeleted: true,
        preservedReason: null,
      };
      writeAtomicDurable(
        join(resolve(params.evidenceDir), params.fixtureId, 'postgres-log-receipt.json'),
        `${JSON.stringify(updated, null, 2)}\n`
      );
      receipt = updated;
    }
  }

  if (errors.length === 0) {
    try {
      params.disposeArchive();
    } catch (error) {
      errors.push(
        `archive.dispose failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  if (errors.length > 0) {
    const redactedErrors = redactEvidenceText(errors.join('; '), params.extraSecrets).text;
    throw new Error(
      `AC-4 fixture teardown failed (sourceRoot preserved at ${params.sourceRoot}): ${redactedErrors}`
    );
  }

  return {
    rootDeleted,
    preservedReason: preserveForFailedTestWithoutDir
      ? 'test failed without HOLO_WAY_BACK_EVIDENCE_DIR; preserved private fixture root and postgres.log'
      : null,
    receipt,
  };
}

export interface FinalizeWayBackRootParams {
  readonly fixtureId: string;
  readonly sourceRoot: string;
  readonly evidenceDir?: string;
  readonly doorLogs?: string;
  readonly doorClosureReceipt?: DoorClosureReceipt | Record<string, unknown> | null;
  readonly teardownFailed: boolean;
  readonly teardownError?: string | null;
  readonly extraSecrets?: readonly string[];
  readonly removeRoot?: (root: string) => void;
}

export interface WayBackRootTeardownResult {
  readonly rootDeleted: boolean;
  readonly preservedReason: string | null;
  readonly retainedReceiptPath: string | null;
}

function findTranscriptFiles(root: string): string[] {
  const found: string[] = [];
  if (!existsSync(root)) return found;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name === 'transcript.json') found.push(full);
    }
  };
  walk(root);
  return found;
}

/** Retains way-back transcripts and door logs before deletion; preserves root on teardown failure. */
export function finalizeWayBackRoot(params: FinalizeWayBackRootParams): WayBackRootTeardownResult {
  const errors: string[] = [];
  if (params.teardownFailed) {
    errors.push(params.teardownError ?? 'way-back fixture teardown failed');
  }

  let retainedReceiptPath: string | null = null;
  if (params.evidenceDir !== undefined) {
    try {
      const safeBase = assertSafeRetentionDir(params.evidenceDir, params.sourceRoot);
      const destDir = join(safeBase, params.fixtureId);
      mkdirSync(destDir, { recursive: true, mode: 0o700 });

      const transcripts = findTranscriptFiles(params.sourceRoot).map((file) => {
        const rel = relative(params.sourceRoot, file);
        const raw = readFileSync(file);
        const { text, evidence } = redactEvidenceText(raw.toString('utf8'), params.extraSecrets);
        const targetBytes = evidence.redacted ? Buffer.from(text, 'utf8') : raw;
        const persisted = writeAtomicDurable(join(destDir, 'transcripts', rel), targetBytes);
        return {
          relativePath: rel,
          sourceSha256: sha256Hex(raw),
          retainedSha256: sha256Hex(persisted),
          retainedReadBackVerified: true,
          redaction: evidence,
        };
      });

      let doorLogRedaction: RedactionEvidence | null = null;
      let doorLogSha256: string | null = null;
      if (params.doorLogs !== undefined) {
        const { text, evidence } = redactEvidenceText(params.doorLogs, params.extraSecrets);
        const persisted = writeAtomicDurable(join(destDir, 'door.log'), Buffer.from(text, 'utf8'));
        doorLogRedaction = evidence;
        doorLogSha256 = sha256Hex(persisted);
      }

      retainedReceiptPath = join(destDir, 'way-back-receipt.json');
      writeAtomicDurable(
        retainedReceiptPath,
        `${JSON.stringify(
          {
            format: 'holocron-way-back-fixture-evidence/v1',
            fixtureId: params.fixtureId,
            sourceRoot: params.sourceRoot,
            teardownFailed: params.teardownFailed,
            teardownError: redactOptionalText(params.teardownError, params.extraSecrets),
            doorClosureReceipt: redactDoorReceipt(params.doorClosureReceipt, params.extraSecrets),
            doorLogSha256,
            doorLogRedaction,
            transcripts,
            rootDeleted: false,
            preservedReason: redactOptionalText(
              errors.length > 0 ? errors.join('; ') : null,
              params.extraSecrets
            ),
            retainedAt: new Date().toISOString(),
          },
          null,
          2
        )}\n`
      );
    } catch (error) {
      errors.push(
        `way-back evidence retention failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  let rootDeleted = false;
  if (errors.length === 0) {
    const remove =
      params.removeRoot ?? ((dir: string) => rmSync(dir, { recursive: true, force: true }));
    remove(params.sourceRoot);
    rootDeleted = true;
    if (retainedReceiptPath !== null) {
      const current = JSON.parse(readFileSync(retainedReceiptPath, 'utf8')) as Record<
        string,
        unknown
      >;
      writeAtomicDurable(
        retainedReceiptPath,
        `${JSON.stringify({ ...current, rootDeleted: true, preservedReason: null }, null, 2)}\n`
      );
    }
  }

  return {
    rootDeleted,
    preservedReason: redactOptionalText(
      errors.length > 0 ? errors.join('; ') : null,
      params.extraSecrets
    ),
    retainedReceiptPath,
  };
}
