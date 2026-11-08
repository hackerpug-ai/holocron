/**
 * MOVE-002 — `holo migrate blobs`: where every file object's bytes sit, and
 * whether each one's byte size and sha256 still equal its `file_objects` row.
 *
 * The old system's 1,155 file objects are not where the live server looks: its
 * `HOLO_BLOB_ROOT` is an empty release-tree directory, while the Docker volume
 * `holocron-blobs` — mounted by no container — holds 503.5 MB, the exact byte
 * total of `file_objects.byte_size`. So this check searches both places, and it
 * joins bytes to rows by the row's own `content_hash`:
 *
 * - A local directory (`--blobs <dir>`) is read directly at the layout
 *   `BlobStore` writes — `<aa>/<bb>/<sha256>` (blob/store.ts:39-60) — and each
 *   file's sha256 is computed from its bytes.
 * - `ssh://<alias>` is hashed WHERE THE BYTES SIT, on the host: one throwaway
 *   container mounts the volume `:ro`, runs with `--rm` and `--pull=never`, and
 *   prints `sha256sum` and `stat` for every file. No byte crosses the network,
 *   and no image is ever pulled. The live server's own mount is hashed the same
 *   way inside the container that is already running.
 *
 * Nothing here writes: no `BlobStore` is constructed (its constructor creates
 * its root directory), no row is inserted or updated, and every place is opened
 * read-only. A check that created a directory would be a check that changed the
 * thing it measured.
 *
 * Every row is counted. An object whose bytes are nowhere is reported
 * `found: false`, named by id, and named again in the summary — never skipped,
 * never folded into "the rest is complete".
 *
 * Exit codes (lead ruling F2, the group's own table):
 *   0 every object found and matching
 *   1 an object missing or altered, named by id
 *   2 a malformed request (no `--blobs` for a source that cannot say where)
 *   4 the old system cannot be reached, or its bytes cannot be listed
 *
 * `--json` is snake_case (lead ruling F2): per object `id`, `byte_size`,
 * `sha256`, `found`, `matches` and `found_in`.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { sha256Hex } from '../blob/utils.ts';
import type { MigrateContext, MigrateSubcommand } from '../cli/commands/migrate.ts';
import {
  MIGRATE_EXIT,
  MigrateError,
  type MigrateSource,
  OLD_SYSTEM_CONTAINER,
  openSource,
  type SourceRow,
} from './source.ts';

/** The Docker volume on the old system that holds the bytes, mounted by no container. */
export const OLD_SYSTEM_BLOB_VOLUME = 'holocron-blobs';

/** The container the live server runs in, whose blob root is the empty release-tree directory. */
export const LIVE_SERVER_CONTAINER = 'holocron-production-mastra-1';

/** The live server's `HOLO_BLOB_ROOT`, measured empty on 2026-11-05. */
export const LIVE_SERVER_BLOB_ROOT = '/var/lib/holocron/blobs';

/** Where the volume is mounted inside the throwaway container. */
const CONTAINER_MOUNT = '/blobs';

/** A digest reaches a path only in the shape `BlobStore` writes (store.ts:43-45). */
const CONTENT_HASH = /^[0-9a-f]{64}$/;

/** An image reference reaches a remote shell only as one plain token. */
const IMAGE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._/:@-]*$/;

/** A blob root reaches a remote shell only as a plain absolute path. */
const ABSOLUTE_PATH = /^\/[A-Za-z0-9._/-]*$/;

/** How long one listing on the host may take: 503.5 MB of sha256sum, then stat. */
const HOST_TIMEOUT_MS = 300_000;

/** The bytes one object holds, and the sha256 of those bytes. */
export type BlobDigest = {
  /** The file's length in bytes. */
  readonly byteSize: number;
  /** The sha256 of the file's bytes, lowercase hex. */
  readonly sha256: string;
};

/** One place the old system might keep bytes, and how it is searched. */
export type BlobPlace = {
  /** What a person calls it: `Docker volume holocron-blobs on holocron`. */
  readonly name: string;
  /** How an `also searched:` line names it: a path. */
  readonly label: string;
  /**
   * The bytes of one content-addressed object, or null when this place holds
   * none. Never invents a digest: a place that cannot list its files throws.
   */
  digest(contentHash: string): Promise<BlobDigest | null>;
};

/** One file object, checked. */
export type BlobCheck = {
  /** `file_objects.id`. */
  readonly id: string;
  /** `file_objects.original_name`, so a person can read the line. */
  readonly originalName: string | null;
  /** `file_objects.byte_size` — what the row says the bytes should be. */
  readonly byteSize: number | null;
  /** `file_objects.content_hash` — what the row says the sha256 should be. */
  readonly sha256: string;
  /** True when some place held bytes for this object. */
  readonly found: boolean;
  /** True when the bytes were found AND their length and sha256 equal the row's. */
  readonly matches: boolean;
  /** The place that held the bytes, or null when none did. */
  readonly foundIn: string | null;
  /** The length of the bytes that were found, or null. */
  readonly foundByteSize: number | null;
  /** The sha256 of the bytes that were found, or null. */
  readonly foundSha256: string | null;
};

/** One place searched, and how many of the rows it held bytes for. */
export type BlobPlaceReport = {
  /** What a person calls it. */
  readonly name: string;
  /** The path the `also searched:` line names. */
  readonly label: string;
  /** How many file objects had bytes in this place. */
  readonly found: number;
};

/** The whole check: every row, every place, and the one verdict. */
export type BlobReport = {
  /** The source the rows came from — `ssh://holocron`, a URL, a snapshot path. */
  readonly source: string;
  /** How many `file_objects` rows were checked. */
  readonly fileObjects: number;
  /** How many of them had bytes somewhere. */
  readonly found: number;
  /** How many of them matched in both byte size and sha256. */
  readonly matched: number;
  /** The byte total the rows claim, over the objects that matched. */
  readonly bytes: number;
  /** The byte total every row claims, whether or not the bytes were found. */
  readonly claimedBytes: number;
  /** The place that held bytes for the most objects, or null when none held any. */
  readonly foundIn: string | null;
  /** Every place searched, in the order they were searched. */
  readonly places: BlobPlaceReport[];
  /** Every object, in the order a person reads them. */
  readonly objects: BlobCheck[];
};

/** `1,155` — the numbers a person reads in the summary. */
const COUNT = new Intl.NumberFormat('en-US');

/** `503.5 MB` — decimal units, one place, so gate step 1 matches the byte total. */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

/** The path one object's bytes live at, exactly as `BlobStore` lays them out. */
function blobRelativePath(contentHash: string): string {
  return join(contentHash.slice(0, 2), contentHash.slice(2, 4), contentHash);
}

/** The first twelve characters of a digest and `…` — enough to compare by eye. */
function shortDigest(sha256: string | null): string {
  if (sha256 === null) return '(none)';
  return `${sha256.slice(0, 12)}…`;
}

/** A directory on this machine, read at the layout `BlobStore` writes. */
function localPlace(dir: string): BlobPlace {
  const root = resolve(dir);
  if (!existsSync(root)) {
    throw new MigrateError(
      `--blobs ${root} does not exist, so there is nothing to read; name the directory that holds the bytes`,
      MIGRATE_EXIT.refused
    );
  }
  return {
    name: root,
    label: root,
    digest: async (contentHash) => {
      if (!CONTENT_HASH.test(contentHash)) return null;
      const path = join(root, blobRelativePath(contentHash));
      if (!existsSync(path)) return null;
      const bytes = readFileSync(path);
      return { byteSize: bytes.length, sha256: sha256Hex(bytes) };
    },
  };
}

/** One finished process: its exit, its stdout and its stderr. */
type ProcessResult = { code: number; stdout: string; stderr: string };

/** Run one command with `input` on its stdin, and collect both streams. */
function run(
  command: string,
  args: readonly string[],
  input: string,
  timeoutMs: number
): Promise<ProcessResult> {
  return new Promise((resolveRun) => {
    const child = spawn(command, [...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result: ProcessResult): void => {
      if (settled) return;
      settled = true;
      resolveRun(result);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({
        code: -1,
        stdout,
        stderr: `${stderr}\n${command} did not finish within ${timeoutMs}ms`,
      });
    }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      finish({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    // A remote that exits before reading stdin closes it mid-write; that EPIPE
    // is the refusal already reported through stderr, not a crash.
    child.stdin.on('error', () => {});
    child.on('close', (code) => {
      clearTimeout(timer);
      finish({ code: code ?? -1, stdout, stderr });
    });
    child.stdin.end(input);
  });
}

/** The first non-empty stderr line: what a person reads first. */
function firstLine(stderr: string): string {
  const line = stderr
    .split('\n')
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0);
  return line ?? 'no output';
}

/** The one script the host runs: every file's sha256, then every file's size. */
function listingScript(root: string): string {
  if (!ABSOLUTE_PATH.test(root)) {
    throw new MigrateError(
      `the blob root '${root}' is not a plain absolute path, so it will not be searched`,
      MIGRATE_EXIT.refused
    );
  }
  return [
    `find ${root} -type f -exec sha256sum {} +`,
    `find ${root} -type f -exec stat -c '%s %n' {} +`,
  ].join('\n');
}

/**
 * One listing, keyed by the content-addressed file name.
 *
 * `sha256sum` prints `<64 hex>  <path>`; `stat` prints `<bytes> <path>`. A file
 * present in only one of the two passes is dropped: a digest without a size
 * cannot be compared, and inventing one would be a check that lies.
 */
export function parseHostListing(output: string): Map<string, BlobDigest> {
  const sizes = new Map<string, number>();
  const digests = new Map<string, string>();
  for (const raw of output.split('\n')) {
    const line = raw.trim();
    if (line.length === 0) continue;
    const digest = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line);
    if (digest?.[1] !== undefined && digest[2] !== undefined) {
      digests.set(digest[2].trim(), digest[1]);
      continue;
    }
    const size = /^(\d+)\s+(.+)$/.exec(line);
    if (size?.[1] !== undefined && size[2] !== undefined) {
      sizes.set(size[2].trim(), Number(size[1]));
    }
  }
  const listing = new Map<string, BlobDigest>();
  for (const [path, sha256] of digests) {
    const byteSize = sizes.get(path);
    if (byteSize === undefined) continue;
    const name = path.slice(path.lastIndexOf('/') + 1);
    if (listing.has(name)) continue;
    listing.set(name, { byteSize, sha256 });
  }
  return listing;
}

/** Run one script on the old system's host over the operator's SSH alias. */
async function runOnHost(
  alias: string,
  remoteCommand: string,
  input: string,
  timeoutMs: number
): Promise<string> {
  const result = await run(
    'ssh',
    ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', alias, remoteCommand],
    input,
    timeoutMs
  );
  if (result.code === 255) {
    throw new MigrateError(
      `cannot reach the old system: ssh ${alias} failed (${firstLine(result.stderr)}). Nothing was read.`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  if (result.code !== 0) {
    throw new MigrateError(
      `cannot check the old system's bytes: ${firstLine(result.stderr)} (ssh ${alias} exit ${result.code})`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return result.stdout;
}

/**
 * An image already on the host, so the throwaway container pulls nothing.
 *
 * The database container's own image is used: it is on the host by definition,
 * and `--pull=never` turns a missing image into a refusal, never a download.
 */
async function imageOnHost(alias: string, timeoutMs: number): Promise<string> {
  const output = await runOnHost(
    alias,
    `export PATH=/usr/local/bin:$PATH; docker inspect ${OLD_SYSTEM_CONTAINER} --format '{{.Config.Image}}'`,
    '',
    timeoutMs
  );
  const image = output.trim();
  if (image.length === 0 || !IMAGE_REFERENCE.test(image)) {
    throw new MigrateError(
      `cannot check the old system's bytes: no usable image on ${alias} ('${image || '(empty)'}')`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
  return image;
}

/** A place on the old system's host, listed once and searched from memory. */
function hostPlace(
  alias: string,
  name: string,
  label: string,
  root: string,
  command: string,
  timeoutMs: number
): BlobPlace {
  let listing: Promise<Map<string, BlobDigest>> | null = null;
  const list = (): Promise<Map<string, BlobDigest>> => {
    if (listing === null) {
      listing = runOnHost(alias, command, listingScript(root), timeoutMs)
        .then(parseHostListing)
        .catch((error: unknown) => {
          listing = null;
          throw error;
        });
    }
    return listing;
  };
  return {
    name,
    label,
    digest: async (contentHash) => {
      if (!CONTENT_HASH.test(contentHash)) return null;
      return (await list()).get(contentHash) ?? null;
    },
  };
}

/** The Docker volume `holocron-blobs`, mounted `:ro` in a throwaway container. */
async function volumePlace(alias: string, timeoutMs: number): Promise<BlobPlace> {
  const image = await imageOnHost(alias, timeoutMs);
  return hostPlace(
    alias,
    `Docker volume ${OLD_SYSTEM_BLOB_VOLUME} on ${alias}`,
    CONTAINER_MOUNT,
    CONTAINER_MOUNT,
    'export PATH=/usr/local/bin:$PATH; ' +
      `docker run --rm -i --pull=never -v ${OLD_SYSTEM_BLOB_VOLUME}:${CONTAINER_MOUNT}:ro ${image} sh -s`,
    timeoutMs
  );
}

/** The live server's own blob root, inside the container that is already running. */
function liveServerPlace(alias: string, timeoutMs: number): BlobPlace {
  return hostPlace(
    alias,
    `${LIVE_SERVER_BLOB_ROOT} on ${alias}`,
    LIVE_SERVER_BLOB_ROOT,
    LIVE_SERVER_BLOB_ROOT,
    `export PATH=/usr/local/bin:$PATH; docker exec -i ${LIVE_SERVER_CONTAINER} sh -s`,
    timeoutMs
  );
}

/** Every place to search, in the order they are searched, for one source. */
async function placesFor(
  source: MigrateSource,
  options: { blobs?: string; timeoutMs?: number }
): Promise<BlobPlace[]> {
  const timeoutMs = options.timeoutMs ?? HOST_TIMEOUT_MS;
  if (options.blobs !== undefined) return [localPlace(options.blobs)];
  if (source.form !== 'ssh') {
    throw new MigrateError(
      `a ${source.form} source cannot say where the old system keeps its bytes; name the directory with --blobs <dir>`,
      MIGRATE_EXIT.refused
    );
  }
  const alias = source.spec.slice('ssh://'.length);
  // The live mount first: when it is empty — today's measured state — the line
  // saying so sits beside the volume that does hold the bytes, never instead of it.
  return [liveServerPlace(alias, timeoutMs), await volumePlace(alias, timeoutMs)];
}

/** One `file_objects` row as the check reads it. */
type FileObjectRecord = SourceRow & {
  id: string;
  content_hash: string;
  byte_size: number | string | null;
  original_name: string | null;
};

/** `file_objects.byte_size`, whatever shape the reader handed back. */
function expectedBytes(row: FileObjectRecord): number | null {
  if (row.byte_size === null || row.byte_size === undefined) return null;
  const bytes = Number(row.byte_size);
  return Number.isFinite(bytes) ? bytes : null;
}

/**
 * Check every `file_objects` row's bytes against the row itself.
 *
 * Reads only: the rows come through the migration reader (a read-only
 * transaction), and every place is opened read-only.
 */
export async function checkBlobs(
  source: MigrateSource,
  options: { blobs?: string; timeoutMs?: number } = {}
): Promise<BlobReport> {
  const rows = await source.query<FileObjectRecord>(
    `select id::text as id, content_hash, byte_size, original_name
       from file_objects
      order by original_name nulls last, id`
  );
  const places = await placesFor(source, options);
  const foundByPlace = new Map<string, number>(places.map((place) => [place.name, 0]));
  const objects: BlobCheck[] = [];

  for (const row of rows) {
    const contentHash = String(row.content_hash ?? '');
    const claimed = expectedBytes(row);
    let foundIn: string | null = null;
    let digest: BlobDigest | null = null;
    for (const place of places) {
      const found = await place.digest(contentHash);
      if (found === null) continue;
      foundIn = place.name;
      digest = found;
      foundByPlace.set(place.name, (foundByPlace.get(place.name) ?? 0) + 1);
      break;
    }
    const matches =
      digest !== null &&
      claimed !== null &&
      digest.byteSize === claimed &&
      digest.sha256.toLowerCase() === contentHash.toLowerCase();
    objects.push({
      id: String(row.id),
      originalName: row.original_name ?? null,
      byteSize: claimed,
      sha256: contentHash,
      found: digest !== null,
      matches,
      foundIn,
      foundByteSize: digest?.byteSize ?? null,
      foundSha256: digest?.sha256 ?? null,
    });
  }

  const matched = objects.filter((object) => object.matches);
  const placesReport: BlobPlaceReport[] = places.map((place) => ({
    name: place.name,
    label: place.label,
    found: foundByPlace.get(place.name) ?? 0,
  }));
  const best = placesReport.reduce<BlobPlaceReport | null>(
    (winner, place) => (winner === null || place.found > winner.found ? place : winner),
    null
  );

  return {
    source: source.spec,
    fileObjects: objects.length,
    found: objects.filter((object) => object.found).length,
    matched: matched.length,
    bytes: matched.reduce((total, object) => total + (object.byteSize ?? 0), 0),
    claimedBytes: objects.reduce((total, object) => total + (object.byteSize ?? 0), 0),
    foundIn: best !== null && best.found > 0 ? best.name : null,
    places: placesReport,
    objects,
  };
}

/** The one line that names an object and what is wrong with it. */
function objectLine(object: BlobCheck, places: readonly BlobPlaceReport[]): string {
  const name = object.originalName === null ? '(unnamed)' : object.originalName;
  if (!object.found) {
    const searched = places.map((place) => place.label).join(', ') || '(no place named)';
    return `${object.id} "${name}" — no bytes found in ${searched}`;
  }
  if (object.byteSize === null) {
    return `${object.id} "${name}" — the row holds no byte size, so its size cannot be checked`;
  }
  const size =
    object.foundByteSize === object.byteSize
      ? ''
      : `, size ${COUNT.format(object.foundByteSize ?? 0)} is not ${COUNT.format(object.byteSize)}`;
  return `${object.id} "${name}" — sha256 does not match (expected ${shortDigest(object.sha256)}, found ${shortDigest(object.foundSha256)}${size})`;
}

/** The human output, line by line. */
export function blobReportLines(report: BlobReport): string[] {
  const lines: string[] = [`holo migrate blobs — reading ${report.source}`];
  lines.push(`file objects: ${COUNT.format(report.fileObjects)}`);
  if (report.foundIn !== null) lines.push(`found in: ${report.foundIn}`);
  for (const place of report.places) {
    if (place.name === report.foundIn) continue;
    lines.push(
      `also searched: ${place.label} — ${COUNT.format(place.found)} of ${COUNT.format(report.fileObjects)}`
    );
  }
  for (const object of report.objects) {
    if (object.matches) continue;
    lines.push(objectLine(object, report.places));
  }
  lines.push(`the rows claim ${COUNT.format(report.claimedBytes)} bytes`);

  if (report.fileObjects === 0) {
    lines.push('0 file objects: nothing to check');
  } else if (report.matched === report.fileObjects) {
    lines.push(
      `${COUNT.format(report.fileObjects)} file objects: bytes found for ${COUNT.format(report.found)} of ${COUNT.format(report.fileObjects)}, every sha256 matches (${formatBytes(report.bytes)})`
    );
  } else {
    lines.push(
      `${COUNT.format(report.fileObjects)} file objects: bytes found for ${COUNT.format(report.found)} of ${COUNT.format(report.fileObjects)}, ${COUNT.format(report.fileObjects - report.matched)} not matching`
    );
  }
  return lines;
}

/** The `--json` document: snake_case keys, per lead ruling F2. */
export function blobReportJson(report: BlobReport): Record<string, unknown> {
  return {
    source: report.source,
    file_objects: report.fileObjects,
    found: report.found,
    matched: report.matched,
    bytes: report.bytes,
    claimed_bytes: report.claimedBytes,
    found_in: report.foundIn,
    places: report.places.map((place) => ({
      name: place.name,
      label: place.label,
      found: place.found,
    })),
    objects: report.objects.map((object) => ({
      id: object.id,
      byte_size: object.byteSize,
      sha256: object.sha256,
      found: object.found,
      matches: object.matches,
      found_in: object.foundIn,
    })),
  };
}

/**
 * Stream the checked bytes of `ids` as ONE tar stream, for the snapshot to copy.
 *
 * The caller names the place the bytes were checked in — `--blobs <dir>` for a
 * local directory, or the old system's own volume for an `ssh://` source, read
 * out of the same read-only throwaway container the check used. One tar stream,
 * because a copy that brackets thousands of reads with its own framing is a copy
 * that half-finished looks finished.
 */
export async function* streamBlobs(
  source: MigrateSource,
  ids: readonly string[],
  options: { blobs?: string; timeoutMs?: number } = {}
): AsyncGenerator<Buffer> {
  const wanted = ids.filter((id) => /^[0-9a-fA-F][0-9a-fA-F-]{35}$/.test(id));
  if (wanted.length !== ids.length) {
    throw new MigrateError(
      'streamBlobs names file objects by id, and one of them is not a uuid',
      MIGRATE_EXIT.refused
    );
  }
  if (wanted.length === 0) return;
  const rows = await source.query<{ content_hash: string }>(
    `select content_hash from file_objects where id::text in (${wanted
      .map((id) => `'${id}'`)
      .join(', ')})`
  );
  const paths = rows
    .map((row) => String(row.content_hash))
    .filter((hash) => CONTENT_HASH.test(hash))
    .map(blobRelativePath);
  if (paths.length === 0) return;

  const timeoutMs = options.timeoutMs ?? HOST_TIMEOUT_MS;
  let commandFile = 'tar';
  let commandArgs: string[] = [];
  if (options.blobs !== undefined) {
    const local = localPlace(options.blobs);
    commandArgs = ['-cf', '-', '-C', local.label, ...paths];
  } else {
    if (source.form !== 'ssh') {
      throw new MigrateError(
        `a ${source.form} source cannot say where the old system keeps its bytes; name the directory with --blobs <dir>`,
        MIGRATE_EXIT.refused
      );
    }
    const alias = source.spec.slice('ssh://'.length);
    const image = await imageOnHost(alias, timeoutMs);
    const tar = ['tar', '-cf', '-', '-C', CONTAINER_MOUNT, ...paths].join(' ');
    commandFile = 'ssh';
    commandArgs = [
      '-o',
      'BatchMode=yes',
      '-o',
      'ConnectTimeout=15',
      alias,
      `export PATH=/usr/local/bin:$PATH; docker run --rm -i --pull=never -v ${OLD_SYSTEM_BLOB_VOLUME}:${CONTAINER_MOUNT}:ro ${image} ${tar}`,
    ];
  }

  const child = spawn(commandFile, commandArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    stderr += chunk;
  });
  const exited = new Promise<number>((resolveExit) => {
    child.on('error', (error) => {
      stderr += error.message;
      resolveExit(-1);
    });
    child.on('close', (code) => resolveExit(code ?? -1));
  });
  let completed = false;
  try {
    for await (const chunk of child.stdout) {
      yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    }
    completed = true;
  } finally {
    // A consumer that stopped reading gets no half-written tar: the stream is
    // ended and the tar process is stopped before this generator returns.
    if (!completed) child.kill('SIGTERM');
  }
  const code = await exited;
  if (completed && code !== 0) {
    throw new MigrateError(
      `cannot stream the checked bytes: ${firstLine(stderr)} (${commandFile} exit ${code})`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
}

/** `usage: holo migrate blobs [--source <spec>] [--blobs <dir>] [--json]`. */
function blobsUsage(): string {
  return 'usage: holo migrate blobs [--source <spec>] [--blobs <dir>] [--json]';
}

/** Read `--source` and `--blobs`; anything else is a malformed request. */
function parseBlobsArgs(argv: readonly string[]): { source?: string; blobs?: string } {
  const parsed: { source?: string; blobs?: string } = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) break;
    const readValue = (flag: string): string => {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new MigrateError(`holo migrate blobs: ${flag} needs a value`, MIGRATE_EXIT.refused);
      }
      index += 1;
      return value;
    };
    if (token === '--source') {
      parsed.source = readValue('--source');
    } else if (token === '--blobs') {
      parsed.blobs = readValue('--blobs');
    } else {
      throw new MigrateError(
        `holo migrate blobs: unknown argument '${token}'. ${blobsUsage()}`,
        MIGRATE_EXIT.refused
      );
    }
  }
  return parsed;
}

/** The `blobs` subcommand the `holo migrate` group registers. */
export const blobsCommand: MigrateSubcommand = {
  name: 'blobs',
  summary: "find every file object's bytes and check each one's byte size and sha256 (reads only)",
  async run(context: MigrateContext): Promise<number> {
    const args = parseBlobsArgs(context.argv);
    // `openSource` fails closed with the group's own exit code when the old
    // system cannot be reached; nothing is opened until the request makes sense.
    const source = await openSource(args.source);
    try {
      const report = await checkBlobs(source, { blobs: args.blobs });
      if (context.json) {
        process.stdout.write(`${JSON.stringify(blobReportJson(report), null, 2)}\n`);
      } else {
        for (const line of blobReportLines(report)) process.stdout.write(`${line}\n`);
      }
      return report.matched === report.fileObjects ? MIGRATE_EXIT.ok : MIGRATE_EXIT.notDone;
    } finally {
      await source.close();
    }
  },
};
