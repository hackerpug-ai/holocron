/**
 * MOVE-004 — `holo migrate snapshot`: one consistent copy of the old system's
 * content tables and its file bytes, taken onto this machine.
 *
 * The snapshot is the instant every later MOVE step reads (the rehearsal, the
 * counts, the known-answer searches, the catch-up timing), so this module is
 * where the three rules that make it one instant live:
 *
 * - **Refuse first, create nothing.** MOVE-003's `assertNoWriters()` runs before
 *   anything else, so a source that is being written exits 3 with the refusal
 *   that ends `Nothing was copied.` and leaves no directory behind. A `<dir>`
 *   that already holds a `manifest.json` is refused (exit 2), and so is a `<dir>`
 *   that holds anything else at all: `lstat` of the destination — a file, another
 *   run's directory, a symlink — is an occupied path and is never written into,
 *   emptied or replaced.
 * - **Build privately.** The operator owns a mode-0700 workspace beside the
 *   destination. A directory lock serializes snapshot builders there. Pin the
 *   destination parent, workspace and new staging directory until publication;
 *   the staging display name is never the root of a write, and a failure keeps
 *   the directory instead of cleaning it up.
 * - **Publish without replacing.** Only after the child postmaster exits and
 *   its port goes silent, rename the verified source in the locked workspace
 *   to the destination in one kernel no-replace operation.
 * - **Keep every failure.** A copy that fails is left exactly where it is and
 *   named from its held descriptor. Nothing in this module traverses, unlinks
 *   or removes staging contents or the staging directory: a directory this run
 *   created can still gain entries it does not own (a cluster it launched, a
 *   same-uid writer), so holding the inode never establishes ownership of what
 *   is inside it.
 * - **One dump, one snapshot.** The eight content tables' ROWS leave the source
 *   in ONE `pg_dump --data-only` with a `-t` per table, straight into
 *   `pg_restore` on a private Postgres 18 cluster under `<dir>/pg` — so every
 *   table comes from the same instant, and no dump file is ever written (for
 *   `ssh://` both dumps run inside the database container and their stdout is
 *   piped over SSH, so no credential and no dump file leaves the host).
 * - **Copy nothing but content.** Queue bookkeeping (~114 GB of the old
 *   database) and every other table stay behind; each is recorded in
 *   `manifest.json` `stays` with its bytes and a one-line reason.
 *
 * The SCHEMA is the source's own, in a second pass: the `public` schema — the
 * `vector` extension, every function, every table with its indexes, triggers,
 * checks and foreign keys — is dumped schema-only and restored first, and the
 * eight tables' rows land in it afterwards. That is what makes a table-limited
 * content dump restorable at all: a `-t` dump carries no `CREATE EXTENSION`, no
 * trigger functions, and it carries foreign keys whose referenced tables it
 * deliberately does not copy (`citations.session_id → research_sessions`,
 * `chat_messages.voice_session_id → voice_sessions`), which could never be
 * created against a target that holds only the eight tables. Restoring the
 * source's own schema first means none of those objects is invented here. Every
 * table that stays behind is then dropped, with `CASCADE`, so the snapshot's
 * cluster holds exactly the eight tables it copied — and the foreign key into a
 * table that stayed behind goes with it, instead of being kept as a claim about
 * rows this snapshot does not hold. The dump SELECTS `public` rather than
 * excluding the source's other schemas by name, so the objects that belong to no
 * schema at all — the sync engine's DDL event trigger, whose function lives in
 * `zero_0` — leave with them; the extensions `public` is declared with are named
 * from the source's own catalog.
 *
 * The file bytes come from MOVE-002: `checkBlobs()` finds and hashes each file
 * object, `streamBlobs()` streams exactly those objects as one tar, and every
 * copied file is hashed AGAIN after the copy — a copy that does not hash to its
 * `content_hash` fails the snapshot with exit 1, naming the id.
 *
 * The printed counts come from the RESTORED cluster, never from the source, so
 * the numbers a person reads are the copy's numbers.
 */
import { type ChildProcess, execFile, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { json } from 'node:stream/consumers';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { z } from 'zod';
import { checkBlobs, formatBytes, streamBlobs } from './blobs.ts';
import { formatCount } from './export.ts';
import { pgTool, REQUIRED_PG_MAJOR } from './local-cluster.ts';
import { firstLine, sleep } from './proc.ts';
import {
  parseSnapshotManifest,
  SNAPSHOT_MANIFEST_FILE,
  type SnapshotManifest,
  type SnapshotPaths,
  snapshotPaths,
  snapshotStaysSchema,
} from './snapshot-layout.ts';
import {
  MIGRATE_EXIT,
  MigrateError,
  type MigrateSource,
  OLD_SYSTEM_CONTAINER,
  OLD_SYSTEM_DATABASE,
  openSource,
  QUEUE_BOOKKEEPING_TABLES,
  SNAPSHOT_DATABASE,
} from './source.ts';
import { assertNoWriters, quietLine } from './writers.ts';

/**
 * The content tables this snapshot copies, in the order a person reads them.
 *
 * Eight tables, because these are the ones the archive's content is made of:
 * the documents and their attachments, the evidence graph behind them, the file
 * objects whose bytes travel beside them, and the citations and chat history a
 * snapshot keeps a copy of (the archive has no table for those two yet).
 */
export const SNAPSHOT_TABLES = [
  'documents',
  'document_assets',
  'sources',
  'passages',
  'citations',
  'file_objects',
  'conversations',
  'chat_messages',
] as const;

/** The label each copied table prints under, in the operator's words. */
export const SNAPSHOT_TABLE_LABELS: Readonly<Record<string, string>> = {
  documents: 'documents',
  sources: 'sources',
  passages: 'passages',
  document_assets: 'attachments',
  file_objects: 'file objects',
  citations: 'citations',
};

/** One table the copy carries: its name, its rows and its bytes. */
type SnapshotTable = SnapshotManifest['tables'][number];

/** One table left behind on purpose: its name, its bytes and its reason. */
type SnapshotStays = SnapshotManifest['stays'][number];

/** The one reason every queue bookkeeping table stays behind. */
export const QUEUE_STAYS_REASON = 'queue bookkeeping';

/** The one reason every other table stays behind. */
export const OTHER_STAYS_REASON = 'not a content table; the snapshot copies content tables only';

/** How `holo migrate snapshot` is spelled. */
export const SNAPSHOT_USAGE =
  'holo migrate snapshot [--source <ssh://host|postgres://…>] [--blobs <dir>] --to <dir>';

/** How long one dump|restore pass may take before it is stopped and reported. */
const DUMP_TIMEOUT_MS = 3_600_000;

/** The flags this subcommand takes. */
const SNAPSHOT_FLAGS: readonly string[] = ['--source', '--blobs', '--to'];

/** A digest reaches a path only in the shape `BlobStore` writes. */
const SHA256_HEX = /^[0-9a-f]{64}$/i;

/** An SSH alias reaches `ssh` as one plain argument. */
const SSH_ALIAS = /^[A-Za-z0-9_][A-Za-z0-9._@-]*$/;

/** A table name reaches a `DROP TABLE` only as one plain identifier. */
const TABLE_NAME = /^[a-z0-9_]+$/;

/** An extension name reaches `pg_dump -e` only as one plain pattern. */
const EXTENSION_NAME = /^[A-Za-z0-9_]+$/;

/** The moments a snapshot proof can observe; see `SnapshotObserver`. */
export type SnapshotMilestone =
  | 'before-stage-mkdir'
  | 'acquired'
  | 'postmaster-launched'
  | 'writing-manifest'
  | 'stopping-after-failure'
  | 'copy-complete'
  | 'about-to-publish';

/**
 * A lifecycle observer for a proof that has to time a race against the copy.
 *
 * It reports the chosen leaf before mkdir, acquisition, child launch, the last ownership
 * check before writing the manifest, copy completion, and confirmed shutdown
 * before publication. Production callers omit it.
 */
export type SnapshotObserver = (
  milestone: SnapshotMilestone,
  staging: string
) => void | Promise<void>;

/** What one snapshot copy is given. */
export type SnapshotOptions = {
  /** The directory the snapshot is written to (`--to`). */
  readonly to: string;
  /** The reader's shape: `ssh://holocron` by default, or a `postgres://` URL. */
  readonly source?: string;
  /** Where the old system's bytes sit (`--blobs`). */
  readonly blobs?: string;
  /** The window the writer check watches; MOVE-003's own default when absent. */
  readonly watchSeconds?: number;
  /** Where each line goes; stdout by default. */
  readonly print?: (line: string) => void;
  /** A proof's race hook; see `SnapshotObserver`. Omitted in production. */
  readonly observe?: SnapshotObserver;
};

/** The bytes one snapshot copied, and the check that made them trustworthy. */
export type SnapshotBlobReport = {
  /** How many file objects were copied. */
  readonly count: number;
  /** How many bytes those objects claim, from the restored cluster. */
  readonly bytes: number;
  /** How many copied files hashed to their own `content_hash`. */
  readonly hashed: number;
};

/** What one snapshot produced. */
export type SnapshotReport = {
  /** The snapshot root, absolute. */
  readonly root: string;
  /** `fixture` for a lane's world, `snapshot` for a copy of the old system. */
  readonly dataset: 'fixture' | 'snapshot';
  /** The source this copy was read from, with any credential redacted. */
  readonly source: string;
  /** When the copy was taken, ISO 8601. */
  readonly takenAt: string;
  /** Where the old system's own ordering had reached when the copy started. */
  readonly watermark: string;
  /** Every table the copy carries, counted on the restored cluster. */
  readonly tables: readonly SnapshotTable[];
  /** Every table left behind on purpose, with its bytes and its reason. */
  readonly stays: readonly SnapshotStays[];
  /** Share tokens: how many still work, how many were withdrawn. */
  readonly shareTokens: { readonly live: number; readonly withdrawn: number };
  /** The widest row of the two tables whose size decides whether a copy fits. */
  readonly largestBytes: { readonly documentsContent: number; readonly passagesText: number };
  /** The file objects the copy carries. */
  readonly fileObjects: SnapshotBlobReport;
};

/**
 * Every extension installed in the source's `public` schema, as `pg_dump -e`
 * patterns.
 *
 * Read from the source's own catalog, never written down here: `vector` is what
 * makes a `vector(1536)` column restorable, and an extension this run does not
 * name would leave the snapshot's schema unable to describe the tables it
 * copies. `plpgsql` is the one extension `pg_dump` never dumps, and an extension
 * installed outside `public` belongs to a schema this snapshot does not copy.
 */
async function publicExtensions(source: MigrateSource): Promise<string[]> {
  const rows = await source.query<{ extname: unknown }>(
    `select e.extname::text as extname
       from pg_extension e
       join pg_namespace n on n.oid = e.extnamespace
      where n.nspname = 'public'
        and e.extname <> 'plpgsql'
      order by e.extname`
  );
  const names: string[] = [];
  for (const row of rows) {
    const name = String(row.extname);
    if (!EXTENSION_NAME.test(name)) {
      throw new MigrateError(
        `the old system holds an extension named '${name}', which is not a plain name, so this run will not name it by pattern`,
        MIGRATE_EXIT.refused
      );
    }
    names.push(name);
  }
  return names;
}

/** A URL's credential never reaches a file this run writes. */
function redactedSpec(spec: string): string {
  if (!spec.startsWith('postgres://') && !spec.startsWith('postgresql://')) return spec;
  try {
    const url = new URL(spec);
    if (url.password.length > 0) url.password = '***';
    return url.toString();
  } catch {
    return 'postgres://(a URL this run cannot read)';
  }
}

const DIRECTORY = fsConstants.O_RDONLY | fsConstants.O_DIRECTORY | fsConstants.O_NOFOLLOW;
const READ_FILE = fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK;
const NEW_FILE =
  fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_NOFOLLOW;
const WORKSPACE = '.holocron-snapshot-work';
export const SNAPSHOT_STAGING_MARKER = '.snap-';
export const SNAPSHOT_STAGING_OWNER_FILE = '.snapshot-owner';

type FileId = { dev: bigint; ino: bigint };

function sameFile(a: FileId, b: FileId): boolean {
  return a.dev === b.dev && a.ino === b.ino;
}

/** A pathname for a held directory, not for the directory entry used to open it.
 * PostgreSQL and tar require pathnames. Never fall back to a mutable name. */
function directoryReference(fd: number): string {
  const st = fstatSync(fd, { bigint: true });
  const ref =
    process.platform === 'darwin' ? `/.vol/${st.dev}/${st.ino}` : `/proc/${process.pid}/fd/${fd}`;
  if (!st.isDirectory() || !sameFile(st, statSync(ref, { bigint: true }))) {
    throw new Error('filesystem does not provide a stable reference to the open directory');
  }
  return ref;
}

function readRegular(file: string, limit: number): string {
  const named = lstatSync(file, { bigint: true });
  if (!named.isFile()) throw new Error('not a regular file');
  const fd = openSync(file, READ_FILE);
  try {
    const opened = fstatSync(fd, { bigint: true });
    if (!opened.isFile() || !sameFile(named, opened) || opened.size > limit) {
      throw new Error('file changed or is too large');
    }
    return readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
}

function writeNew(file: string, text: string): void {
  const fd = openSync(file, NEW_FILE, 0o600);
  try {
    writeFileSync(fd, text);
  } finally {
    closeSync(fd);
  }
}

function occupied(root: string): MigrateError {
  return new MigrateError(
    `${root} already holds something this run did not create. Nothing was copied; name a new directory with --to, or move the existing one aside.`,
    MIGRATE_EXIT.refused
  );
}

/** Only an actual directory containing an actual regular manifest gets a date. */
function existingSnapshotTakenAt(paths: SnapshotPaths): string | null {
  const named = lstatSync(paths.root, { throwIfNoEntry: false, bigint: true });
  if (!named) return null;
  if (!named.isDirectory()) throw occupied(paths.root);
  let fd: number | undefined;
  try {
    fd = openSync(paths.root, DIRECTORY);
    if (!sameFile(named, fstatSync(fd, { bigint: true }))) throw occupied(paths.root);
    const manifest = JSON.parse(
      readRegular(join(directoryReference(fd), SNAPSHOT_MANIFEST_FILE), 4 * 1024 * 1024)
    );
    if (
      typeof manifest?.taken_at === 'string' &&
      /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(manifest.taken_at)
    ) {
      return manifest.taken_at;
    }
  } catch {
    // Missing, special, changed or unreadable is occupied, never free.
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  throw occupied(paths.root);
}

type SnapshotOwnership = {
  readonly root: string;
  readonly staging: string;
  readonly parentFd: number;
  readonly workspaceFd: number;
  readonly stageFd: number;
  readonly work: string;
};

/** Operations Node does not expose. Fds 3, 4 and 5 are inherited open descriptions;
 * no helper reopens the staging path. The source leaf is inside the locked private
 * namespace. The destination parent is never a cleanup target, and nothing here
 * removes or traverses a staging tree. */
const DIRECTORY_OP = String.raw`
import ctypes, errno, fcntl, os, stat, sys
op, leaf, dest = sys.argv[1:]
parent, workspace, stage = 3, 4, 5

def named(fd, name, opened):
    return os.path.samestat(os.stat(name, dir_fd=fd, follow_symlinks=False), os.fstat(opened))

if op == "lock":
    fcntl.flock(workspace, fcntl.LOCK_EX | fcntl.LOCK_NB)
elif op == "location":
    if sys.platform == "darwin":
        resolved = fcntl.fcntl(stage, 50, bytes(1024)).split(b"\0")[0]
    else:
        resolved = os.readlink(b"/proc/self/fd/5")
    # The kernel's text is only a location while it still names this open
    # directory. A stale name, Linux's " (deleted)" marker or a same-name
    # replacement must all answer unknown, never the old name.
    if not os.path.samestat(os.lstat(resolved), os.fstat(stage)):
        sys.exit("the resolved path no longer names the held directory")
    decoded = resolved.decode("utf-8", errors="strict")
    if decoded.encode("utf-8") != resolved:
        sys.exit("the resolved path cannot be represented as UTF-8")
    sys.stdout.buffer.write(resolved + b"\0")
elif op == "publish":
    if not named(parent, ".holocron-snapshot-work", workspace) or not named(workspace, leaf, stage):
        raise ValueError("working directory was moved")
    marker = os.open(".snapshot-owner", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=stage)
    try:
        if not stat.S_ISREG(os.fstat(marker).st_mode) or os.read(marker, 128) != os.fsencode(leaf):
            raise ValueError("unexpected staging owner")
    finally:
        os.close(marker)
    libc = ctypes.CDLL(None, use_errno=True)
    rename, excl = (libc.renameatx_np, 4) if sys.platform == "darwin" else (libc.renameat2, 1)
    source_name, target_name = os.fsencode(leaf), os.fsencode(dest)
    result = rename(workspace, source_name, parent, target_name, excl)
    if result != 0:
        code = ctypes.get_errno()
        if code in (errno.EEXIST, errno.ENOTEMPTY): sys.exit(17)
        raise OSError(code, os.strerror(code))
    if not named(parent, dest, stage): raise ValueError("publication could not be confirmed")
else:
    raise ValueError("unknown operation")
`;

function dirOp(
  op: string,
  parent: number,
  space: number,
  stage: number,
  leaf: string,
  dest: string
): string {
  const result = spawnSync('python3', ['-I', '-c', DIRECTORY_OP, op, leaf, dest], {
    stdio: ['ignore', 'pipe', 'pipe', parent, space, stage],
    timeout: 120_000,
  });
  if (!result.error && result.status === 0) {
    // `location` writes the exact path bytes and one NUL terminator, so a live
    // name keeps any leading or trailing whitespace it really has.
    const written = Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.alloc(0);
    const terminator = written.indexOf(0);
    return (terminator < 0 ? written : written.subarray(0, terminator)).toString('utf8');
  }
  if (op === 'publish' && result.status === 17) throw occupied(dest);
  const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString('utf8') : '';
  throw new Error(
    'could not ' +
      op +
      ' the private snapshot directory: ' +
      (result.error?.message ?? stderr.trim().split('\n').at(-1) ?? 'helper failed')
  );
}

/** The stable source namespace for mkdir/unlink/rename is private to the operator.
 * Do not adopt an unrecognised directory or use a parent writable by other users
 * unless the sticky bit protects its entries. Keep the marker/empty workspace
 * for later runs; we never remove a public entry to tidy up an empty namespace. */
async function acquireSnapshotRoot(
  paths: SnapshotPaths,
  observe?: SnapshotObserver
): Promise<SnapshotOwnership> {
  if (basename(paths.root) === WORKSPACE) throw occupied(paths.root);
  const parent = dirname(paths.root);
  mkdirSync(parent, { recursive: true });
  const fds: number[] = [];
  /** The leaf this run tried to create: a name, not proof of anything. */
  let attempted: string | undefined;
  /** Set only once the held descriptor has passed every check. From then on a
   * message names the descriptor's own location, never the attempted name. */
  let validated: SnapshotOwnership | undefined;
  const hold = (path: string): number => {
    const fd = openSync(path, DIRECTORY);
    fds.push(fd);
    return fd;
  };
  try {
    const parentFd = hold(parent);
    const st = fstatSync(parentFd);
    const uid = process.geteuid?.();
    if ((st.uid !== uid && st.uid !== 0) || ((st.mode & 0o022) !== 0 && !(st.mode & 0o1000))) {
      throw new Error('choose a private parent directory for the snapshot');
    }
    const spacePath = join(directoryReference(parentFd), WORKSPACE);
    let created = false;
    try {
      mkdirSync(spacePath, { mode: 0o700 });
      created = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const workspaceFd = hold(spacePath);
    const spaceStat = fstatSync(workspaceFd);
    if (spaceStat.uid !== uid || (spaceStat.mode & 0o777) !== 0o700)
      throw new Error('workspace is not private');
    const space = directoryReference(workspaceFd);
    dirOp('lock', parentFd, workspaceFd, workspaceFd, '', '');
    const marker = join(space, SNAPSHOT_STAGING_OWNER_FILE);
    if (created) writeNew(marker, 'holocron-snapshot-work/v1\n');
    if (readRegular(marker, 128) !== 'holocron-snapshot-work/v1\n')
      throw new Error('unrecognised workspace');
    const leaf = SNAPSHOT_STAGING_MARKER + randomBytes(16).toString('hex');
    const path = join(space, leaf);
    attempted = join(parent, WORKSPACE, leaf);
    if (observe) await observe('before-stage-mkdir', attempted);
    mkdirSync(path, { mode: 0o700 });
    const stageFd = hold(path);
    const work = directoryReference(stageFd);
    // Prove the directory before the first byte lands in it: a directory, this
    // user's, exactly private, empty, and the very inode the leaf name names. A
    // failed check rejects the suspect entry without altering it — no marker is
    // written into something this run cannot vouch for.
    const stage = fstatSync(stageFd, { bigint: true });
    if (!stage.isDirectory()) throw new Error('the new staging entry is not a directory');
    if (uid === undefined || Number(stage.uid) !== uid)
      throw new Error('the new staging directory belongs to another user');
    if (Number(stage.mode & 0o7777n) !== 0o700)
      throw new Error('the new staging directory is not exactly private');
    if (readdirSync(work).length !== 0) throw new Error('the new staging directory is not empty');
    const entry = lstatSync(path, { throwIfNoEntry: false, bigint: true });
    if (entry === undefined || !sameFile(entry, stage))
      throw new Error('the new staging directory is not the entry that was created');
    const ownership: SnapshotOwnership = {
      root: paths.root,
      parentFd,
      workspaceFd,
      stageFd,
      staging: attempted,
      work,
    };
    validated = ownership;
    writeNew(join(work, SNAPSHOT_STAGING_OWNER_FILE), leaf);
    return ownership;
  } catch (error) {
    // While the validated descriptor is still open, ask the kernel where it is
    // now. A failure before validation names only the attempted path, marked as
    // unverified: it is never reopened, inspected or removed.
    const where = validated === undefined ? null : retainedNote(validated);
    for (const fd of fds.reverse()) closeSync(fd);
    throw new MigrateError(
      'cannot acquire a private directory beside ' +
        paths.root +
        ': ' +
        message(error) +
        (where !== null
          ? ` ${where}`
          : attempted === undefined
            ? ''
            : ` Attempted path ${attempted} is unverified; nothing was reopened or removed.`) +
        ' Nothing was copied.',
      MIGRATE_EXIT.refused
    );
  }
}

/** The held directory's current name, or null when the kernel cannot resolve
 * one that still names it. Never falls back to the path this run acquired
 * under: a move or a same-name replacement can leave that pointing elsewhere. */
function retainedAt(o: SnapshotOwnership): string | null {
  try {
    return dirOp('location', o.parentFd, o.workspaceFd, o.stageFd, '', '');
  } catch {
    return null;
  }
}

function assertStagingOwnership(o: SnapshotOwnership, phase: string): void {
  const named = lstatSync(o.staging, { throwIfNoEntry: false, bigint: true });
  if (named && sameFile(named, fstatSync(o.stageFd, { bigint: true }))) return;
  throw new MigrateError(
    `${o.staging} no longer names the acquired directory ${phase}.`,
    MIGRATE_EXIT.refused
  );
}

function publishSnapshotRoot(o: SnapshotOwnership): void {
  assertStagingOwnership(o, 'before publication');
  try {
    dirOp('publish', o.parentFd, o.workspaceFd, o.stageFd, basename(o.staging), basename(o.root));
    if (!sameFile(lstatSync(o.root, { bigint: true }), fstatSync(o.stageFd, { bigint: true }))) {
      throw new Error('published path no longer names the snapshot');
    }
  } catch (e) {
    throw new MigrateError(
      `could not publish to ${o.root}: ${message(e)}`,
      e instanceof MigrateError ? e.exitCode : MIGRATE_EXIT.notDone
    );
  }
}

/** Every failure after acquisition keeps its copy and says where it is.
 *
 * The name comes from the held descriptor, while it is still open, and only when
 * the kernel's answer still names that directory. When it cannot, the note says
 * the location is unknown and never presents the acquisition name — which a move
 * or a same-name replacement can leave pointing at something else — as the place
 * the copy was kept. */
function retainedNote(o: SnapshotOwnership): string {
  const at = retainedAt(o);
  return at === null
    ? `Copy retained; current location unknown (acquired as ${o.staging}).`
    : `Copy retained at ${at} (acquired as ${o.staging}).`;
}

/** Reserve a kernel-selected loopback port. PostgreSQL still has to bind it. */
async function loopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = createServer();
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const address = socket.address();
      socket.close((error) => {
        if (error || !address || typeof address === 'string') reject(error ?? new Error('no port'));
        else resolve(address.port);
      });
    });
  });
}

type Probe = 'accepting' | 'starting' | 'silent' | 'unknown';
function probePort(port: number): Probe {
  const result = spawnSync(
    pgTool('pg_isready'),
    ['-h', '127.0.0.1', '-p', String(port), '-t', '2'],
    {
      timeout: 5000,
      stdio: 'ignore',
    }
  );
  if (result.error || result.signal) return 'unknown';
  return (['accepting', 'starting', 'silent'] as const)[result.status ?? -1] ?? 'unknown';
}

/** A non-Postgres listener can also make pg_isready report no response.
 * Only a refused loopback connection proves the port has stopped listening. */
function portRefusesConnection(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    const finish = (refused: boolean) => {
      socket.destroy();
      resolve(refused);
    };
    socket.once('error', (error: NodeJS.ErrnoException) => finish(error.code === 'ECONNREFUSED'));
    socket.once('connect', () => finish(false));
    socket.setTimeout(2000, () => finish(false));
  });
}

type SnapshotCluster = { url: string; stop: () => Promise<void> };

/** A catchable signal is a request to unwind, not permission to exit early.
 * Keep listening through shutdown so a second interrupt cannot skip the proof. */
class SnapshotInterruption {
  private readonly controller = new AbortController();
  readonly signal = this.controller.signal;
  private received?: NodeJS.Signals;
  private firstFailure: 'signal' | 'ordinary' | undefined;
  postmaster: 'not launched' | 'unconfirmed' | 'stopped' = 'not launched';
  private readonly interrupt = (name: NodeJS.Signals) => {
    if (this.signal.aborted) return;
    this.received = name;
    this.controller.abort(
      new MigrateError(`Snapshot interrupted by ${name}.`, name === 'SIGINT' ? 130 : 143)
    );
  };

  constructor() {
    process.on('SIGINT', this.interrupt);
    process.on('SIGTERM', this.interrupt);
  }

  /** Classify the first failure before awaiting cleanup. Later catches carry
   * that same error, possibly with additional evidence about the stop. */
  beginRecovery(error: unknown): unknown {
    if (this.firstFailure) return error;
    this.firstFailure = this.signal.aborted ? 'signal' : 'ordinary';
    return this.signal.aborted ? this.signal.reason : error;
  }

  failure(error: unknown): unknown {
    const failure = this.beginRecovery(error);
    if (!this.received) return failure;
    const status = {
      'not launched': 'No private postmaster was launched.',
      unconfirmed: 'Private postmaster stop could not be confirmed.',
      stopped: 'Private postmaster stopped; its loopback port is closed.',
    }[this.postmaster];
    const late =
      this.firstFailure === 'ordinary' ? `${this.received} also arrived during shutdown. ` : '';
    return withFailureNote(failure, late + status);
  }

  dispose(): void {
    process.off('SIGINT', this.interrupt);
    process.off('SIGTERM', this.interrupt);
  }
}

/** Cancel only the work registered by this invocation. The caller must still
 * wait for it to settle before releasing any directory descriptor it uses. */
function onAbort(signal: AbortSignal, cancel: () => void): () => void {
  if (signal.aborted) cancel();
  else signal.addEventListener('abort', cancel, { once: true });
  return () => signal.removeEventListener('abort', cancel);
}

async function initSnapshotCluster(pg: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  // Unlike spawnSync, this leaves the event loop free to receive an interrupt.
  // Wait for initdb's close callback after signalling it, and never let initdb
  // clean up the partial data directory on a failed or interrupted bootstrap.
  await new Promise<void>((resolve, reject) => {
    const child = execFile(
      pgTool('initdb'),
      ['-D', pg, '-U', 'postgres', '--auth=trust', '-E', 'UTF8', '--locale=C', '--no-clean'],
      { timeout: 120_000 },
      (error, _stdout, stderr) => {
        detach();
        if (error) {
          reject(new Error(`private initdb failed: ${firstLine(stderr || error.message)}`));
        } else {
          resolve();
        }
      }
    );
    const detach = onAbort(signal, () => child.kill('SIGTERM'));
  });
  signal.throwIfAborted();
}

/** Start postgres directly, rather than asking pg_ctl to detach a server.
 * The ChildProcess is the launch identity: only signal it, and wait for its
 * actual exit. A pidfile never supplies a PID to signal. */
async function launchCluster(
  o: SnapshotOwnership,
  interruption: SnapshotInterruption,
  observe?: SnapshotObserver
): Promise<SnapshotCluster> {
  const { signal } = interruption;
  signal.throwIfAborted();
  mkdirSync(join(o.work, 'pg'), { mode: 0o700 });
  const pgFd = openSync(join(o.work, 'pg'), DIRECTORY);
  let owned: ChildProcess | undefined;
  const onExit = () => {
    owned?.kill('SIGINT');
  };
  let unwatch: (() => void) | undefined;
  const detach = () => {
    process.removeListener('exit', onExit);
    unwatch?.();
    closeSync(pgFd);
  };
  let stop: (() => Promise<void>) | undefined;
  try {
    const pg = directoryReference(pgFd);
    await initSnapshotCluster(pg, signal);
    if (readRegular(join(pg, 'PG_VERSION'), 128).trim() !== REQUIRED_PG_MAJOR) {
      throw new Error(`private snapshot requires PostgreSQL ${REQUIRED_PG_MAJOR}`);
    }
    const port = await loopbackPort();
    signal.throwIfAborted();
    const log = openSync(join(pg, 'postgres.log'), NEW_FILE, 0o600);
    let child: ChildProcess;
    // From this point the run owns a live child. Nothing is ever deleted from
    // this directory, so the only way out is the child's own confirmed exit.
    try {
      child = spawn(
        pgTool('postgres'),
        ['-D', pg, '-p', String(port), '-h', '127.0.0.1', '-c', 'unix_socket_directories='],
        {
          // A terminal interrupt goes to the builder, which owns shutdown.
          detached: true,
          stdio: ['ignore', log, log],
        }
      );
    } finally {
      closeSync(log);
    }
    owned = child;
    interruption.postmaster = 'unconfirmed';
    const started = once(child, 'spawn');
    const ended = new Promise<boolean>((resolve) => {
      child.once('exit', (code) => resolve(code === 0));
      child.once('error', () => resolve(false));
    });
    process.once('exit', onExit);
    let ready = false;
    const identityMatches = (): boolean => {
      try {
        const pidFile = readRegular(join(pg, 'postmaster.pid'), 8192).split('\n');
        return Number(pidFile[0]) === child.pid && Number(pidFile[3]) === port;
      } catch {
        return false;
      }
    };
    const stopAndConfirm = async () => {
      const consistent = !ready || identityMatches();
      // Do not signal a recycled PID. libuv reaps this child and marks the
      // handle exited before any JS callback can send it another signal.
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGINT');
      let timer: ReturnType<typeof setTimeout> | undefined;
      const clean = await Promise.race([
        ended,
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), 60_000);
        }),
      ]);
      clearTimeout(timer);
      if (
        !clean ||
        !consistent ||
        probePort(port) !== 'silent' ||
        !(await portRefusesConnection(port))
      ) {
        child.unref();
        throw new MigrateError(
          'Private postmaster could not be confirmed stopped.',
          MIGRATE_EXIT.notDone
        );
      }
      interruption.postmaster = 'stopped';
    };
    let stopping: Promise<void> | undefined;
    stop = () => (stopping ??= stopAndConfirm());
    const stopOnce = stop;
    // Start the bounded shutdown even if a read is pending. The ordinary
    // unwind path awaits this same result; it never signals a pidfile PID.
    unwatch = onAbort(signal, () => {
      void stopOnce().catch(() => {});
    });
    await started;
    signal.throwIfAborted();
    await observe?.('postmaster-launched', o.staging);
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline && child.exitCode === null && child.signalCode === null) {
      signal.throwIfAborted();
      const status = probePort(port);
      if (status === 'unknown') {
        throw new MigrateError('Private postmaster readiness is unknown', MIGRATE_EXIT.notDone);
      }
      if (status === 'accepting' && identityMatches()) {
        ready = true;
        return {
          url: `postgres://postgres@127.0.0.1:${port}/postgres`,
          stop: async () => {
            try {
              await stopOnce();
            } finally {
              detach();
            }
          },
        };
      }
      await sleep(100);
    }
    throw new Error('Private postmaster did not start');
  } catch (error) {
    // A failed stop is a second fact about the same failure: it never replaces
    // the startup or readiness reason, and it never reclassifies its exit code.
    let failure = interruption.beginRecovery(error);
    try {
      if (stop) await stop();
    } catch (stopError) {
      failure = withStopWarning(failure, stopError);
    } finally {
      detach();
    }
    throw failure;
  }
}

/** Attach an independent recovery fact without reclassifying the failure. */
function withFailureNote(error: unknown, note: string): unknown {
  if (error instanceof MigrateError) {
    return new MigrateError(`${error.message} ${note}`, error.exitCode, error.sqlState);
  }
  if (error instanceof Error) {
    const exitCode = (error as { exitCode?: unknown }).exitCode;
    const code = (error as { code?: unknown }).code;
    const wrapped = new Error(`${error.message} ${note}`, { cause: error });
    return Object.assign(
      wrapped,
      typeof exitCode === 'number' ? { exitCode } : {},
      typeof code === 'string' ? { code } : {}
    );
  }
  return new Error(`${String(error)} ${note}`);
}

/** Keep the failure that stopped the run, and add an unconfirmed stop as a
 * second, independent fact. The stop's own exit code never replaces the
 * original failure's classification. */
function withStopWarning(error: unknown, stopError: unknown): unknown {
  const warning = `additionally, private postmaster stop could not be confirmed: ${message(stopError)}`;
  return withFailureNote(error, warning);
}

/**
 * Every table this snapshot leaves behind, with its bytes and its reason.
 *
 * The list is the source's own table list (`tableSizes()`), minus the eight the
 * copy carries: a table the source adds tomorrow stays behind and is named here,
 * never silently copied.
 */
async function staysBehind(source: MigrateSource): Promise<SnapshotStays[]> {
  const copied = new Set<string>(SNAPSHOT_TABLES);
  const queue = new Set(QUEUE_BOOKKEEPING_TABLES);
  return (await source.tableSizes())
    .filter((size) => !copied.has(size.table))
    .map((size) => ({
      name: size.table,
      bytes: size.bytes,
      reason: queue.has(size.table) ? QUEUE_STAYS_REASON : OTHER_STAYS_REASON,
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

/** The old system's own clock, read just before the content dump starts. */
async function readWatermark(source: MigrateSource): Promise<string> {
  const rows = await source.query<{ at: unknown }>('select now() as at');
  const at = rows[0]?.at;
  if (at === undefined || at === null || String(at).length === 0) {
    throw new MigrateError(
      `cannot read the old system's clock, so the snapshot would carry no watermark: ${redactedSpec(source.spec)}`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return String(at);
}

// Cancellation owns a reader, never the database it reads. Some shared MOVE
// readers block in synchronous file opens/hashes; others wait on an SSH/tar
// child. A separate process group lets the builder cancel either without
// abandoning a promise, losing a signal, or closing the operator's database.
const READ_TIMEOUT_MS = 300_000;
const READABLE_SOURCE = /^(?:postgres(?:ql)?|ssh):\/\//;
const readerJob = z.object({
  source: z.string().regex(READABLE_SOURCE),
  operation: z.enum(['inventory', 'extensions', 'blob-index', 'tar']),
  blobs: z.string().optional(),
  ids: z.array(z.string()).optional(),
});
type ReaderJob = z.infer<typeof readerJob>;
const inventory = z.object({ stays: z.array(snapshotStaysSchema), watermark: z.string().min(1) });
const blobIndex = z.array(z.object({ id: z.string(), sha256: z.string() }));

function boundedSourceUrl(spec: string): string {
  if (spec.startsWith('ssh://')) return spec;
  const url = new URL(spec);
  // Bound the server's statement as well as the local read. A disconnected
  // client must not leave a count or a lock wait running on the source.
  url.searchParams.set('statement_timeout', String(READ_TIMEOUT_MS));
  url.searchParams.set('client_connection_check_interval', '1000');
  return url.toString();
}

async function serveSourceRead(): Promise<void> {
  const job = readerJob.parse(await json(process.stdin));
  const spec = boundedSourceUrl(job.source);
  const source = await openSource(spec, { timeoutMs: READ_TIMEOUT_MS });
  try {
    switch (job.operation) {
      case 'inventory':
        process.stdout.write(
          JSON.stringify({
            stays: await staysBehind(source),
            watermark: await readWatermark(source),
          })
        );
        break;
      case 'extensions':
        process.stdout.write(JSON.stringify(await publicExtensions(source)));
        break;
      case 'blob-index':
        process.stdout.write(JSON.stringify(await checkedBlobIndex(source, job.blobs)));
        break;
      case 'tar':
        if (!job.ids) throw new Error('missing blob IDs for the source tar');
        await pipeline(
          Readable.from(streamBlobs(source, job.ids, { blobs: job.blobs })),
          process.stdout,
          { end: false }
        );
        break;
    }
  } finally {
    await source.close();
  }
}

const readerEntry = fileURLToPath(import.meta.url);
const readerFlag = '--snapshot-source-reader';
if (process.argv[1] === readerEntry && process.argv[2] === readerFlag) {
  void serveSourceRead().catch((error: unknown) => {
    // A failure opening the client itself may leave a socket alive. Once the
    // diagnostic is flushed, exit this read-only helper, not the builder.
    const code = error instanceof MigrateError ? error.exitCode : MIGRATE_EXIT.couldNotCheck;
    process.stderr.write(message(error), () => process.exit(code));
  });
}

async function* sourceRead(job: ReaderJob, signal: AbortSignal): AsyncGenerator<Buffer> {
  signal.throwIfAborted();
  if (!READABLE_SOURCE.test(job.source)) {
    throw new MigrateError(
      'a snapshot source cannot be dumped; --source names ssh://holocron or a postgres:// URL',
      MIGRATE_EXIT.refused
    );
  }
  const runtime = process.versions.bun
    ? []
    : ['--experimental-transform-types', '--disable-warning=ExperimentalWarning'];
  const child = spawn(process.execPath, [...runtime, readerEntry, readerFlag], {
    detached: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let detail = '';
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    detail = (detail + chunk).slice(-8192);
  });
  // Observe spawn/pipe failures before writing (including a late EPIPE).
  const closed = new Promise<number | null>((resolve) => {
    child.once('error', (error) => {
      detail = error.message;
    });
    child.once('close', resolve);
  });
  child.stdin.on('error', () => {});
  const cancelReader = () => {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') child.kill('SIGKILL');
      }
    }
    child.stdin.destroy();
    child.stdout.destroy();
    child.stderr.destroy();
    child.unref();
  };
  const lifetime = AbortSignal.any([signal, AbortSignal.timeout(READ_TIMEOUT_MS)]);
  let detach = () => {};
  const aborted = new Promise<null>((resolve) => {
    detach = onAbort(lifetime, () => {
      cancelReader();
      resolve(null);
    });
  });
  try {
    child.stdin.end(JSON.stringify(job));
    for await (const chunk of child.stdout) {
      lifetime.throwIfAborted();
      yield Buffer.from(chunk);
    }
    const code = await Promise.race([closed, aborted]);
    lifetime.throwIfAborted();
    if (code !== 0) {
      throw new MigrateError(
        detail.replaceAll(boundedSourceUrl(job.source), redactedSpec(job.source)) ||
          `snapshot ${job.operation} reader failed`,
        code && code > 0 ? code : MIGRATE_EXIT.couldNotCheck
      );
    }
  } catch (error) {
    signal.throwIfAborted();
    if (lifetime.aborted) {
      throw new MigrateError(
        `timed out reading snapshot ${job.operation}`,
        MIGRATE_EXIT.couldNotCheck
      );
    }
    throw error;
  } finally {
    detach();
    // No staging descriptor was passed to this reader. On abort do not
    // wait for a stuck kernel read or an inherited pipe to finish closing.
    cancelReader();
  }
}

async function readMetadata<T>(
  job: ReaderJob,
  signal: AbortSignal,
  schema: z.ZodType<T>
): Promise<T> {
  return schema.parse(await json(Readable.from(sourceRead(job, signal))));
}

/** One `pg_dump | pg_restore` pass, and what a person should read if it fails. */
type CopyPass = {
  /** What this pass copies, in the operator's words. */
  readonly what: string;
  /** The dump's own arguments, after the format flags. */
  readonly dumpArgs: readonly string[];
  /** The restore's own arguments, after `--dbname` and the shared flags. */
  readonly restoreArgs: readonly string[];
  /** The exit code a failure of this pass reports. */
  readonly failureExit: number;
};

/**
 * The whole `public` schema — extension, functions, tables, indexes, triggers,
 * checks and foreign keys — as one archive on stdout.
 *
 * `--schema=public` SELECTS the one schema this snapshot copies, rather than
 * excluding the source's others by name. The difference is what makes the
 * restore possible: `pg_dump` also emits objects that belong to no schema at
 * all, and the old system's sync engine installs a DDL **event trigger** whose
 * function lives in `zero_0`. An `-N zero_0` exclusion drops the schema but
 * keeps the event trigger, so the restore aborted with `schema "zero_0" does not
 * exist`; selecting `public` drops every global object with it. The extensions
 * are named explicitly because `--schema` alone would leave the `vector` type
 * the copied tables are declared with uncreated.
 *
 * `--clean --if-exists` on the restore is the other half: selecting a schema
 * makes `pg_dump` emit `CREATE SCHEMA public`, and the target database this run
 * just created already holds one. The drop is a no-op on every other object,
 * because the target is empty.
 */
function schemaPass(extensions: readonly string[]): CopyPass {
  return {
    what: "the old system's schema",
    dumpArgs: [
      '--schema-only',
      '--no-publications',
      '--no-subscriptions',
      '--schema=public',
      ...extensions.flatMap((extension) => ['-e', extension]),
    ],
    restoreArgs: ['--clean', '--if-exists'],
    failureExit: MIGRATE_EXIT.notDone,
  };
}

/** The eight content tables' ROWS, from one snapshot, as one archive on stdout. */
const CONTENT_PASS: CopyPass = {
  what: "the old system's content tables",
  dumpArgs: [
    '--data-only',
    '--no-large-objects',
    ...SNAPSHOT_TABLES.flatMap((table) => ['-t', table]),
  ],
  // The rows arrive before the tables their foreign keys point at are dropped,
  // and after the schema's own foreign keys exist: `--disable-triggers` is what
  // lets a content-only copy land in a schema that also describes the tables
  // this snapshot deliberately does not carry.
  restoreArgs: ['--disable-triggers'],
  failureExit: MIGRATE_EXIT.notDone,
};

/** The command that dumps one pass, as an archive on stdout. */
function dumpCommand(
  source: MigrateSource,
  pass: CopyPass
): { file: string; args: string[]; what: string } {
  const common = ['-Fc', '--no-owner', '--no-privileges', ...pass.dumpArgs];
  if (source.form === 'ssh') {
    const alias = source.spec.slice('ssh://'.length);
    if (!SSH_ALIAS.test(alias)) {
      throw new MigrateError(
        `malformed source '${source.spec}': an ssh:// source names one host alias`,
        MIGRATE_EXIT.refused
      );
    }
    // `$POSTGRES_USER` is expanded by the container's own shell, so no
    // credential crosses the wire and no dump file is left on the host.
    const remote =
      'export PATH=/usr/local/bin:$PATH; ' +
      `docker exec -i ${OLD_SYSTEM_CONTAINER} sh -c ` +
      `'pg_dump ${common.join(' ')} -U "$POSTGRES_USER" -d ${OLD_SYSTEM_DATABASE}'`;
    return {
      file: 'ssh',
      args: ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', alias, remote],
      what: pass.what,
    };
  }
  if (source.form !== 'postgres') {
    throw new MigrateError(
      `a ${source.form} source cannot be dumped; --source names ssh://holocron or a postgres:// URL`,
      MIGRATE_EXIT.refused
    );
  }
  return {
    file: pgTool('pg_dump'),
    args: [...common, '--dbname', source.spec],
    what: pass.what,
  };
}

/**
 * One `pg_dump` piped straight into one `pg_restore`.
 *
 * Nothing is written to disk between the two: a dump file would be a second copy
 * of content this run must not keep, and for `ssh://` it would be a dump file on
 * the laptop.
 */
function runCopyPass(
  source: MigrateSource,
  targetUrl: string,
  pass: CopyPass,
  signal: AbortSignal
): Promise<void> {
  signal.throwIfAborted();
  const dump = dumpCommand(source, pass);
  const dumpChild = spawn(dump.file, dump.args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const restoreChild = spawn(
    pgTool('pg_restore'),
    [
      '--dbname',
      targetUrl,
      '--no-owner',
      '--no-privileges',
      '--single-transaction',
      ...pass.restoreArgs,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] }
  );

  const streams = [
    { child: dumpChild, name: 'pg_dump', stderr: '' },
    { child: restoreChild, name: 'pg_restore', stderr: '' },
  ];
  for (const entry of streams) {
    entry.child.stderr.setEncoding('utf8');
    entry.child.stderr.on('data', (chunk: string) => {
      entry.stderr += chunk;
    });
    // A process that exits before reading its input closes the pipe mid-write;
    // that EPIPE is the refusal already reported through stderr, not a crash.
    entry.child.stdin?.on('error', () => {});
  }
  dumpChild.stdout.pipe(restoreChild.stdin);

  const closed = streams.map(
    (entry) =>
      new Promise<number>((done) => {
        entry.child.on('error', (error) => {
          entry.stderr += error.message;
          done(-1);
        });
        entry.child.on('close', (code) => done(code ?? -1));
      })
  );

  return new Promise<void>((finish, fail) => {
    const terminate = () => {
      for (const { child } of streams) {
        child.kill('SIGKILL');
        child.stdin?.destroy();
        child.stdout?.destroy();
        child.stderr.destroy();
        child.unref();
      }
    };
    const timer = setTimeout(() => {
      terminate();
      fail(new MigrateError(`timed out copying ${pass.what}`, pass.failureExit));
    }, DUMP_TIMEOUT_MS);
    const cancel = onAbort(signal, () => {
      clearTimeout(timer);
      terminate();
      fail(signal.reason);
    });

    void Promise.all(closed).then(([dumpCode, restoreCode]) => {
      clearTimeout(timer);
      cancel();
      if (signal.aborted) {
        fail(signal.reason);
        return;
      }
      if (dumpCode !== 0) {
        fail(
          new MigrateError(
            `cannot read ${pass.what}: ${firstLine(streams[0]?.stderr ?? '')} (${dump.file} exit ${String(dumpCode)})`,
            MIGRATE_EXIT.couldNotCheck
          )
        );
        return;
      }
      if (restoreCode !== 0) {
        fail(
          new MigrateError(
            `the copy did not restore (${pass.what}): ${firstLine(streams[1]?.stderr ?? '')} (pg_restore exit ${String(restoreCode)})`,
            pass.failureExit
          )
        );
        return;
      }
      finish();
    });
  });
}

/** Decode only regular, content-addressed members. Each mkdir/open is relative
 * to its held parent; tar never gets to resolve an output path. Hash the stored
 * bytes through the open file, not the network stream. */
const UNPACK = `
import hashlib, os, re, shutil, sys, tarfile
def child_dir(parent, name):
    try:
        os.mkdir(name, mode=0o700, dir_fd=parent)
    except FileExistsError:
        pass
    return os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)

with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as archive:
    for item in archive:
        parts = item.name.split("/")
        if len(parts) != 3 or not item.isfile(): sys.exit("unexpected tar member")
        a, b, digest = parts
        # BSD tar may emit AppleDouble metadata on macOS. Never extract it.
        if digest.startswith("._") and re.fullmatch("[0-9a-f]{64}", digest[2:]) and [a,b] == [digest[2:4],digest[4:6]]:
            continue
        if not re.fullmatch("[0-9a-f]{64}", digest) or a != digest[:2] or b != digest[2:4]:
            sys.exit("invalid blob name")
        first = child_dir(3, a)
        try:
            second = child_dir(first, b)
            try:
                fd = os.open(digest, os.O_RDWR | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=second)
                with os.fdopen(fd, "w+b") as stored, archive.extractfile(item) as body:
                    shutil.copyfileobj(body, stored)
                    stored.seek(0)
                    sha = hashlib.sha256()
                    for block in iter(lambda: stored.read(1 << 20), b""):
                        sha.update(block)
                    if sha.hexdigest() != digest: sys.exit("blob hash mismatch")
                    print(digest)
            finally:
                os.close(second)
        finally:
            os.close(first)
# tar's end marker can arrive before the producer exits. Keep stdin open
# until EOF so its final status, not an early EPIPE, decides the copy.
while sys.stdin.buffer.read(1 << 20):
    pass
`;

async function extractTar(
  chunks: AsyncGenerator<Buffer>,
  dirFd: number,
  signal: AbortSignal
): Promise<Set<string>> {
  signal.throwIfAborted();
  const child = spawn('python3', ['-I', '-c', UNPACK], {
    stdio: ['pipe', 'pipe', 'pipe', dirFd],
  });
  const closed = once(child, 'close');
  const hashes: Buffer[] = [];
  let diagnostic = '';
  child.stderr?.on('data', (chunk: Buffer) => {
    diagnostic = (diagnostic + chunk.toString('utf8')).slice(-1024);
  });
  if (!child.stdout || !child.stdin) throw new Error('no pipes for the blob copy');
  child.stdout.on('data', (chunk: Buffer) => hashes.push(chunk));
  try {
    const [, [code]] = await Promise.all([
      pipeline(Readable.from(chunks), child.stdin, { signal }),
      closed,
    ]);
    if (code !== 0) throw new Error('invalid archive member or copied bytes');
    return new Set(Buffer.concat(hashes).toString('ascii').trim().split('\n'));
  } catch (error) {
    child.kill('SIGTERM');
    await closed.catch(() => undefined);
    signal.throwIfAborted();
    if (error instanceof MigrateError) throw error;
    const last = diagnostic.trim().split('\n').at(-1) ?? '';
    const reason = ['unexpected tar member', 'invalid blob name', 'blob hash mismatch'].includes(
      last
    )
      ? last
      : (/^[A-Za-z]+Error(?:: \[Errno \d+\])?/.exec(last)?.[0] ?? 'archive stream interrupted');
    throw new MigrateError(
      `the content-addressed bytes did not copy faithfully: ${reason}`,
      MIGRATE_EXIT.notDone
    );
  }
}

/** An error's own message, whatever it was thrown as. */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Every table the restored cluster holds in `public`. */
async function publicTables(targetUrl: string): Promise<string[]> {
  const sql = postgres(targetUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const rows = await sql.unsafe<{ relname: string }[]>(
      `select c.relname::text as relname
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
        order by c.relname`
    );
    return rows.map((row) => String(row.relname));
  } finally {
    await sql.end({ timeout: 5 }).catch(() => undefined);
  }
}

/**
 * Drop every table the snapshot does not carry, so the cluster holds exactly the
 * eight tables it copied.
 *
 * `CASCADE` is the point: the schema restored moments ago carries foreign keys
 * from the copied tables into tables that stay behind (`citations.session_id →
 * research_sessions`), and a snapshot that kept them would be claiming rows it
 * does not hold. The foreign keys that stay inside the copy survive untouched.
 */
async function dropStaysBehind(targetUrl: string): Promise<string[]> {
  const keep = new Set<string>(SNAPSHOT_TABLES);
  const present = await publicTables(targetUrl);
  const drop = present.filter((table) => !keep.has(table));
  for (const table of drop) {
    if (!TABLE_NAME.test(table)) {
      throw new MigrateError(
        `the restored cluster holds a table named '${table}', which is not a plain identifier, so it will not be dropped`,
        MIGRATE_EXIT.notDone
      );
    }
  }

  const missing = [...SNAPSHOT_TABLES].filter((table) => !present.includes(table));
  if (missing.length > 0) {
    throw new MigrateError(
      `the copy did not restore the content tables this snapshot copies (missing: ${missing.join(', ')})`,
      MIGRATE_EXIT.notDone
    );
  }

  if (drop.length > 0) {
    const sql = postgres(targetUrl, { max: 1, prepare: false, onnotice: () => {} });
    try {
      await sql.begin(async (tx) => {
        for (const table of drop) await tx.unsafe(`drop table if exists public."${table}" cascade`);
      });
    } finally {
      await sql.end({ timeout: 5 }).catch(() => undefined);
    }
  }

  const left = await publicTables(targetUrl);
  if (left.length !== SNAPSHOT_TABLES.length) {
    throw new MigrateError(
      `the snapshot's cluster holds ${String(left.length)} tables after the copy, not ${String(SNAPSHOT_TABLES.length)}: ${left.join(', ')}`,
      MIGRATE_EXIT.notDone
    );
  }
  return drop;
}

async function checkedBlobIndex(
  source: MigrateSource,
  blobs: string | undefined
): Promise<z.infer<typeof blobIndex>> {
  const options = blobs === undefined ? {} : { blobs };
  const checked = await checkBlobs(source, options);
  const missing = checked.objects.filter((object) => !object.found);
  if (missing.length > 0) {
    const first = missing[0];
    const name = first?.originalName ?? '(unnamed)';
    throw new MigrateError(
      `file object ${first?.id ?? '(unknown)'} "${name}" has no bytes to copy (${formatCount(missing.length)} of ${formatCount(checked.objects.length)} file objects have none), so the snapshot would be missing content`,
      MIGRATE_EXIT.notDone
    );
  }

  return checked.objects.map(({ id, sha256 }) => ({ id, sha256 }));
}

/** Copy every checked file object's bytes, then hash every copied file again. */
async function copyBlobs(
  source: MigrateSource,
  paths: SnapshotPaths,
  blobs: string | undefined,
  signal: AbortSignal
): Promise<{ count: number; hashed: number; ids: readonly string[] }> {
  const location = { source: source.spec, blobs };
  const objects = await readMetadata({ ...location, operation: 'blob-index' }, signal, blobIndex);
  signal.throwIfAborted();
  const ids = objects.map((object) => object.id);
  mkdirSync(paths.blobs, { mode: 0o700 });
  const fd = openSync(paths.blobs, DIRECTORY);
  try {
    const hashes = ids.length
      ? await extractTar(sourceRead({ ...location, operation: 'tar', ids }, signal), fd, signal)
      : new Set<string>();
    for (const object of objects) {
      if (!SHA256_HEX.test(object.sha256) || !hashes.has(object.sha256.toLowerCase())) {
        throw new MigrateError(
          `file object ${object.id} did not copy faithfully`,
          MIGRATE_EXIT.notDone
        );
      }
    }
    if (hashes.size !== new Set(objects.map((object) => object.sha256.toLowerCase())).size) {
      throw new MigrateError('the copy contains unexpected file objects', MIGRATE_EXIT.notDone);
    }
    return { count: ids.length, hashed: ids.length, ids };
  } finally {
    closeSync(fd);
  }
}

/** What the restored cluster says about itself. */
type RestoredCounts = {
  readonly tables: readonly SnapshotTable[];
  readonly shareTokens: { readonly live: number; readonly withdrawn: number };
  readonly largestBytes: { readonly documentsContent: number; readonly passagesText: number };
  readonly fileObjects: { readonly count: number; readonly bytes: number };
};

/** Count every copied table on the restored cluster — the numbers a person reads. */
async function countRestored(targetUrl: string): Promise<RestoredCounts> {
  const reader = await openSource(boundedSourceUrl(targetUrl));
  try {
    const tables: SnapshotTable[] = [];
    for (const table of SNAPSHOT_TABLES) {
      const rows = await reader.query<{ n: unknown; bytes: unknown }>(
        `select count(*)::bigint as n,
                pg_total_relation_size(to_regclass('public."${table}"'))::bigint as bytes
           from public."${table}"`
      );
      tables.push({
        name: table,
        rows: Number(rows[0]?.n ?? 0),
        bytes: Number(rows[0]?.bytes ?? 0),
      });
    }

    const shares = await reader.query<{ live: unknown; withdrawn: unknown }>(
      `select count(*) filter (where share_token is not null and coalesce(is_public, false))::bigint as live,
              count(*) filter (where share_token is not null and not coalesce(is_public, false))::bigint as withdrawn
         from documents`
    );
    const largest = await reader.query<{ documents_content: unknown; passages_text: unknown }>(
      `select coalesce((select max(octet_length(content)) from documents), 0)::bigint as documents_content,
              coalesce((select max(octet_length(text)) from passages), 0)::bigint as passages_text`
    );
    const files = await reader.query<{ n: unknown; bytes: unknown }>(
      `select count(*)::bigint as n, coalesce(sum(byte_size), 0)::bigint as bytes from file_objects`
    );

    return {
      tables,
      shareTokens: {
        live: Number(shares[0]?.live ?? 0),
        withdrawn: Number(shares[0]?.withdrawn ?? 0),
      },
      largestBytes: {
        documentsContent: Number(largest[0]?.documents_content ?? 0),
        passagesText: Number(largest[0]?.passages_text ?? 0),
      },
      fileObjects: { count: Number(files[0]?.n ?? 0), bytes: Number(files[0]?.bytes ?? 0) },
    };
  } finally {
    await reader.close();
  }
}

/** One table's count, by name, from the restored cluster's own table list. */
function rowsOf(tables: readonly SnapshotTable[], name: string): number {
  return tables.find((table) => table.name === name)?.rows ?? 0;
}

/** The human output, line by line. */
export function snapshotLines(report: SnapshotReport): string[] {
  const lines: string[] = [];
  const rows = report.tables;
  for (const table of ['documents', 'sources', 'passages', 'document_assets'] as const) {
    const label = SNAPSHOT_TABLE_LABELS[table] ?? table;
    lines.push(`${label} ${formatCount(rowsOf(rows, table))}`);
  }
  lines.push(
    `file objects ${formatCount(report.fileObjects.count)} — bytes copied, every sha256 matches`
  );
  lines.push(`citations ${formatCount(rowsOf(rows, 'citations'))}`);
  lines.push(
    `chat history ${formatCount(rowsOf(rows, 'conversations'))} conversations, ${formatCount(rowsOf(rows, 'chat_messages'))} messages`
  );
  lines.push(
    `share tokens ${formatCount(report.shareTokens.live + report.shareTokens.withdrawn)} — ${formatCount(report.shareTokens.live)} live, ${formatCount(report.shareTokens.withdrawn)} withdrawn`
  );
  lines.push(
    `largest document body ${formatCount(report.largestBytes.documentsContent)} bytes; largest passage ${formatCount(report.largestBytes.passagesText)} bytes`
  );

  const queue = report.stays.filter((stay) => stay.reason === QUEUE_STAYS_REASON);
  if (queue.length > 0) {
    const bytes = queue.reduce((total, stay) => total + stay.bytes, 0);
    lines.push(
      `stays behind: ${QUEUE_STAYS_REASON} ${formatBytes(bytes)} — records of background jobs the old system ran; the new archive runs none of them (${queue.map((stay) => stay.name).join(', ')})`
    );
  }
  const other = report.stays.filter((stay) => stay.reason !== QUEUE_STAYS_REASON);
  if (other.length > 0) {
    const bytes = other.reduce((total, stay) => total + stay.bytes, 0);
    lines.push(
      `stays behind: ${formatCount(other.length)} other tables ${formatBytes(bytes)} — ${OTHER_STAYS_REASON}`
    );
  }

  lines.push(`snapshot ready: ${report.root} (dataset ${report.dataset})`);
  return lines;
}

/** The `--json` document: snake_case keys, per lead ruling F2. */
export function snapshotJson(report: SnapshotReport): Record<string, unknown> {
  const tables: Record<string, number> = {};
  for (const table of report.tables) tables[table.name] = table.rows;
  return {
    ok: true,
    snapshot: report.root,
    dataset: report.dataset,
    source: report.source,
    taken_at: report.takenAt,
    watermark: report.watermark,
    tables,
    stays: report.stays.map((stay) => ({
      name: stay.name,
      bytes: stay.bytes,
      reason: stay.reason,
    })),
    share_tokens: { live: report.shareTokens.live, withdrawn: report.shareTokens.withdrawn },
    largest_bytes: {
      documents_content: report.largestBytes.documentsContent,
      passages_text: report.largestBytes.passagesText,
    },
    file_objects: { count: report.fileObjects.count, bytes: report.fileObjects.bytes },
    blobs: { copied: report.fileObjects.count, hashed: report.fileObjects.hashed },
  };
}

/** What one call needs once the writer check and the used-directory check passed. */
type CopyRequest = {
  readonly source: MigrateSource;
  readonly blobs: string | undefined;
  readonly dataset: 'fixture' | 'snapshot';
  readonly sourceSpec: string;
  readonly takenAt: string;
  readonly watermark: string;
  readonly stays: readonly SnapshotStays[];
  readonly print: (line: string) => void;
  /** A proof's race hook; omitted in production. */
  readonly observe?: SnapshotObserver;
};

/**
 * Build the snapshot in the staging directory: the private cluster, the schema
 * and the one content dump, the checked bytes, and the manifest that records all
 * of it — then stop the cluster, prove it stopped, and publish the directory at
 * the destination.
 *
 * The copy uses the open staging directory, even if its display name moves.
 * Phase checks report a move early; they do not authorize writes. A failure
 * keeps everything the run wrote, wherever it is, and stops only the child
 * postmaster this call launched — nothing is traversed, unlinked or removed.
 */
async function copyInto(
  request: CopyRequest,
  ownership: SnapshotOwnership,
  interruption: SnapshotInterruption
): Promise<SnapshotReport> {
  const paths = snapshotPaths(ownership.work);
  const { signal } = interruption;

  let cluster: SnapshotCluster | null = null;
  try {
    assertStagingOwnership(ownership, 'before starting its private cluster');
    cluster = await launchCluster(ownership, interruption, request.observe);
    signal.throwIfAborted();
    const targetUrl = `${cluster.url.slice(0, cluster.url.lastIndexOf('/'))}/${SNAPSHOT_DATABASE}`;

    const admin = postgres(cluster.url, { max: 1, prepare: false, onnotice: () => {} });
    try {
      await admin.unsafe(`CREATE DATABASE "${SNAPSHOT_DATABASE}"`);
    } finally {
      await admin.end({ timeout: 5 }).catch(() => undefined);
    }

    await runCopyPass(
      request.source,
      targetUrl,
      schemaPass(
        await readMetadata(
          { source: request.source.spec, operation: 'extensions' },
          signal,
          z.array(z.string().regex(EXTENSION_NAME))
        )
      ),
      signal
    );
    assertStagingOwnership(ownership, 'before copying the content tables');
    await runCopyPass(request.source, targetUrl, CONTENT_PASS, signal);
    signal.throwIfAborted();
    await dropStaysBehind(targetUrl);

    assertStagingOwnership(ownership, 'before copying the file bytes');
    const blobs = await copyBlobs(request.source, paths, request.blobs, signal);
    signal.throwIfAborted();
    const restored = await countRestored(targetUrl);

    const manifest: SnapshotManifest = {
      dataset: request.dataset,
      source: request.sourceSpec,
      taken_at: request.takenAt,
      watermark: request.watermark,
      tables: [...restored.tables],
      stays: [...request.stays],
      share_tokens: { ...restored.shareTokens },
      largest_bytes: {
        documents_content: restored.largestBytes.documentsContent,
        passages_text: restored.largestBytes.passagesText,
      },
      file_objects: { count: restored.fileObjects.count, bytes: restored.fileObjects.bytes },
    };
    assertStagingOwnership(ownership, 'before writing its manifest');
    await request.observe?.('writing-manifest', ownership.staging);
    signal.throwIfAborted();
    writeNew(paths.manifest, `${JSON.stringify(parseSnapshotManifest(manifest), null, 2)}\n`);
    if (request.observe !== undefined) {
      await request.observe('copy-complete', ownership.staging);
    }

    // The data directory moves with the publish, so the postmaster must be gone
    // first — and confirmed gone, not merely asked to stop.
    const finished = cluster;
    cluster = null;
    try {
      await finished.stop();
    } catch (stopError) {
      if (!signal.aborted) throw stopError;
      throw withStopWarning(interruption.beginRecovery(signal.reason), stopError);
    }
    if (request.observe !== undefined) {
      await request.observe('about-to-publish', ownership.staging);
    }
    signal.throwIfAborted();
    publishSnapshotRoot(ownership);

    const report: SnapshotReport = {
      root: ownership.root,
      dataset: request.dataset,
      source: request.sourceSpec,
      takenAt: request.takenAt,
      watermark: request.watermark,
      tables: restored.tables,
      stays: request.stays,
      shareTokens: restored.shareTokens,
      largestBytes: restored.largestBytes,
      fileObjects: {
        count: restored.fileObjects.count,
        bytes: restored.fileObjects.bytes,
        hashed: blobs.hashed,
      },
    };

    for (const line of snapshotLines(report)) request.print(line);
    return report;
  } catch (error) {
    let failure = interruption.beginRecovery(error);
    // Stop the cluster this call started: a postmaster is this run's, never the
    // source's, and it must exit before anything reports. The copy itself stays
    // exactly where it is — no failure path traverses or removes it. An
    // unconfirmed stop is reported beside the original failure, never instead of
    // it, and never reclassifies it.
    if (cluster !== null) {
      try {
        try {
          await request.observe?.('stopping-after-failure', ownership.staging);
        } finally {
          await cluster.stop();
        }
      } catch (stopError) {
        failure = withStopWarning(failure, stopError);
      }
    }
    throw failure;
  }
}

/**
 * Take one snapshot, refusing before anything is created while the source is
 * being written, while the directory already holds one, or while the directory
 * holds anything at all this run did not put there.
 */
export async function takeSnapshot(options: SnapshotOptions): Promise<SnapshotReport> {
  const paths = snapshotPaths(options.to);
  const print = options.print ?? ((line: string) => process.stdout.write(`${line}\n`));
  const source = await openSource(options.source);
  let interruption: SnapshotInterruption | undefined;
  try {
    // Refuse FIRST: nothing below creates a directory, so a writer leaves no
    // directory for the operator to clean up.
    const writers =
      options.watchSeconds === undefined
        ? await assertNoWriters(source)
        : await assertNoWriters(source, { watchSeconds: options.watchSeconds });
    print(quietLine(writers.watchedSeconds));

    const taken = existingSnapshotTakenAt(paths);
    if (taken !== null) {
      throw new MigrateError(
        `${paths.root} already holds a snapshot taken at ${taken}. Nothing was copied; name a different --to for a new snapshot.`,
        MIGRATE_EXIT.refused
      );
    }

    // Only the private staging directory this run created is ever written into.
    // An occupied destination — a file, another run's directory, a symlink — is
    // refused here, before a row is read, and the kernel's no-replace rename
    // refuses it again at publication.
    const ownership = await acquireSnapshotRoot(paths, options.observe);
    interruption = new SnapshotInterruption();
    try {
      if (options.observe !== undefined) {
        await options.observe('acquired', ownership.staging);
      }
      const dataset: 'fixture' | 'snapshot' = source.form === 'ssh' ? 'snapshot' : 'fixture';
      interruption.signal.throwIfAborted();
      const { stays, watermark } = await readMetadata(
        { source: source.spec, operation: 'inventory' },
        interruption.signal,
        inventory
      );

      return await copyInto(
        {
          source,
          blobs: options.blobs,
          dataset,
          sourceSpec: redactedSpec(source.spec),
          takenAt: new Date().toISOString(),
          watermark,
          stays,
          print,
          ...(options.observe === undefined ? {} : { observe: options.observe }),
        },
        ownership,
        interruption
      );
    } catch (error) {
      // A failure after acquisition keeps the copy, and names it from the held
      // descriptor while that descriptor is still open. Nothing is removed.
      const note = retainedNote(ownership);
      // The CLI prints the propagated error. Do not print a second recovery
      // location or re-raise the OS signal before the caller can report it.
      throw withFailureNote(interruption.failure(error), note);
    } finally {
      closeSync(ownership.stageFd);
      closeSync(ownership.workspaceFd);
      closeSync(ownership.parentFd);
    }
  } finally {
    try {
      await source.close();
    } finally {
      interruption?.dispose();
    }
  }
}

/** One flag's value: `--name value`, or a refusal naming the flag. */
function flagValue(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new MigrateError(
      `holo migrate snapshot: ${flag} needs a value. ${SNAPSHOT_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }
  return value;
}

/** Every token that is neither a flag this subcommand takes nor its value is refused. */
function assertOnlyKnownFlags(argv: readonly string[]): void {
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) continue;
    if (SNAPSHOT_FLAGS.includes(token)) {
      index += 1;
      continue;
    }
    throw new MigrateError(
      `holo migrate snapshot: '${token}' is not a flag this subcommand takes. ${SNAPSHOT_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }
}

/** Run `holo migrate snapshot …` and return its exit code. */
export async function runSnapshotCommand(argv: readonly string[], json: boolean): Promise<number> {
  assertOnlyKnownFlags(argv);
  const to = flagValue(argv, '--to');
  if (to === undefined) {
    throw new MigrateError(
      `holo migrate snapshot: --to names the directory the snapshot is written to. ${SNAPSHOT_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }

  const report = await takeSnapshot({
    to,
    source: flagValue(argv, '--source'),
    blobs: flagValue(argv, '--blobs'),
    ...(json ? {} : { print: (line: string) => process.stdout.write(`${line}\n`) }),
  });

  if (json) process.stdout.write(`${JSON.stringify(snapshotJson(report), null, 2)}\n`);
  return MIGRATE_EXIT.ok;
}
