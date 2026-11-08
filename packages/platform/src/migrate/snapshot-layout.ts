/**
 * The snapshot directory contract every MOVE step reads and writes.
 *
 * A snapshot is ONE directory, so a copied dataset, the cluster it restores
 * into, the bytes it carries and the rehearsal record it produced are always
 * found together — and a half-written snapshot is a missing file, never a green
 * check over a directory that holds some other run's cluster:
 *
 * ```
 * <snapshot>/
 *   manifest.json            the counts, the watermark and what stayed behind
 *   pg/                      the restored Postgres 18 cluster (source.ts starts it)
 *   blobs/<aa>/<bb>/<sha256> the same layout BlobStore writes
 *   bundle/                  the export bundle
 *   rehearsal/<env>.json     one rehearsal record per environment
 * ```
 *
 * `manifest.json` is snake_case, like every `holo migrate --json` document
 * (lead ruling F2). It records what moved, what stayed behind ON PURPOSE (with a
 * reason) and the widest row of the two tables whose size decides whether a copy
 * fits — never an unknown dressed up as a count.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';

/** The manifest file's name inside a snapshot directory. */
export const SNAPSHOT_MANIFEST_FILE = 'manifest.json';

/** The restored cluster's directory inside a snapshot directory. */
export const SNAPSHOT_PG_DIR = 'pg';

/** The content-addressed blob directory inside a snapshot directory. */
export const SNAPSHOT_BLOBS_DIR = 'blobs';

/** The export bundle's directory inside a snapshot directory. */
export const SNAPSHOT_BUNDLE_DIR = 'bundle';

/** The per-environment rehearsal records' directory. */
export const SNAPSHOT_REHEARSAL_DIR = 'rehearsal';

/** Where the snapshot's data came from. */
export const SNAPSHOT_DATASETS = ['fixture', 'snapshot'] as const;

/** A digest reaches a path only in the shape BlobStore writes. */
const SHA256_HEX = /^[0-9a-f]{64}$/;

/** An environment name reaches a path only as one plain segment. */
const ENVIRONMENT_NAME = /^[a-z0-9][a-z0-9-]*$/;

/** One table the copy carries: its rows and the bytes it occupies. */
export const snapshotTableSchema = z.object({
  /** The table's name in `public`. */
  name: z.string().min(1),
  /** Row count — exact when the copy counted it, an estimate when it did not. */
  rows: z.number().int().nonnegative(),
  /** `pg_total_relation_size` at copy time. */
  bytes: z.number().int().nonnegative(),
});

/** One table left behind on purpose, with the reason a person reads. */
export const snapshotStaysSchema = z.object({
  name: z.string().min(1),
  bytes: z.number().int().nonnegative(),
  /** One plain sentence: why this table does not move. */
  reason: z.string().min(1),
});

/** The snapshot's own record of itself. */
export const snapshotManifestSchema = z.object({
  /** `fixture` for a lane's seeded world, `snapshot` for a copy of the old system. */
  dataset: z.enum(SNAPSHOT_DATASETS),
  /** The source this snapshot was read from — `ssh://holocron`, a URL, a path. */
  source: z.string().min(1),
  /** When the copy was taken, ISO 8601. */
  taken_at: z.iso.datetime(),
  /** Where the old system's own ordering had reached when the copy started. */
  watermark: z.string().min(1),
  /** Every table the copy carries. */
  tables: z.array(snapshotTableSchema),
  /** Every table left behind on purpose, and why. */
  stays: z.array(snapshotStaysSchema),
  /** Share tokens: how many still work, how many were withdrawn. */
  share_tokens: z.object({
    live: z.number().int().nonnegative(),
    withdrawn: z.number().int().nonnegative(),
  }),
  /** The widest row of the two tables whose size decides whether a copy fits. */
  largest_bytes: z.object({
    documents_content: z.number().int().nonnegative(),
    passages_text: z.number().int().nonnegative(),
  }),
  /** File objects: how many, and the bytes they total. */
  file_objects: z.object({
    count: z.number().int().nonnegative(),
    bytes: z.number().int().nonnegative(),
  }),
});

/** The manifest as TypeScript reads it. */
export type SnapshotManifest = z.infer<typeof snapshotManifestSchema>;

/** The directories and files one snapshot directory holds. */
export type SnapshotPaths = {
  root: string;
  manifest: string;
  pg: string;
  blobs: string;
  bundle: string;
  /** One rehearsal record per environment: `rehearsal/<env>.json`. */
  rehearsal: (environment: string) => string;
};

/** The path layout of a snapshot directory, resolved once. */
export function snapshotPaths(dir: string): SnapshotPaths {
  const root = resolve(dir);
  return {
    root,
    manifest: join(root, SNAPSHOT_MANIFEST_FILE),
    pg: join(root, SNAPSHOT_PG_DIR),
    blobs: join(root, SNAPSHOT_BLOBS_DIR),
    bundle: join(root, SNAPSHOT_BUNDLE_DIR),
    rehearsal: (environment: string) => {
      if (!ENVIRONMENT_NAME.test(environment)) {
        throw new Error(
          `snapshot rehearsal path: '${environment}' is not an environment name (one lowercase segment)`
        );
      }
      return join(root, SNAPSHOT_REHEARSAL_DIR, `${environment}.json`);
    },
  };
}

/** The path a blob's bytes live at: `blobs/<aa>/<bb>/<sha256>`, as BlobStore writes. */
export function snapshotBlobPath(dir: string, sha256: string): string {
  if (!SHA256_HEX.test(sha256)) {
    throw new Error(`snapshot blob path: '${sha256}' is not a SHA-256 hex digest`);
  }
  return join(resolve(dir), SNAPSHOT_BLOBS_DIR, sha256.slice(0, 2), sha256.slice(2, 4), sha256);
}

/** Validate a manifest, naming every field that is wrong. */
export function parseSnapshotManifest(value: unknown): SnapshotManifest {
  const parsed = snapshotManifestSchema.safeParse(value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`
    );
    throw new Error(
      `snapshot manifest is incomplete or invalid (${issues.length} issue(s)): ${issues.join('; ')}`
    );
  }
  return parsed.data;
}

/** Read and validate `<dir>/manifest.json`. */
export function readSnapshotManifest(dir: string): SnapshotManifest {
  const path = snapshotPaths(dir).manifest;
  if (!existsSync(path)) {
    throw new Error(`snapshot manifest not found: ${path}`);
  }
  return parseSnapshotManifest(JSON.parse(readFileSync(path, 'utf8')));
}

/** Write `<dir>/manifest.json` atomically, so a reader never sees half a copy. */
export function writeSnapshotManifest(dir: string, manifest: SnapshotManifest): string {
  const validated = parseSnapshotManifest(manifest);
  const path = snapshotPaths(dir).manifest;
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.tmp-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(validated, null, 2)}\n`, 'utf8');
  renameSync(temporary, path);
  return path;
}
