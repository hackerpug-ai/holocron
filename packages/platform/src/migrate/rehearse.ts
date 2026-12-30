/**
 * MOVE-005 — `holo migrate rehearse`: the snapshot through every registered stage.
 *
 * The rehearsal is the one caller of MOVE-011's stage runner. It owns:
 *
 * - the argument grammar (`--dataset`, `--snapshot`, `--env`) and its refusals,
 *   each of which happens before a cluster starts or a network call is made;
 * - the abandonment guard, even for callers that supply their own stages;
 * - the dataset guard: a snapshot copied from the fixture world is never replayed
 *   into a stack expecting the real one, nor the reverse, so a rehearsal cannot
 *   quietly fill the rehearsal archive with the wrong rows;
 * - the deferred bundle: the export stage is the one that CREATES the bundle, so
 *   the runner is handed a reader that opens it the first time a later stage asks
 *   for it — and never before export has written it;
 * - the last line, which names what is still going on. The `embed-queue` stage
 *   only queues jobs, and the rehearsal Worker's cron makes the vectors, so this
 *   command never says `rehearsal complete` and never says a passage is embedded.
 */
import { lstatSync } from 'node:fs';
import { type BundleReader, openBundle } from './bundle.ts';
import { PRODUCTION_REFUSAL } from './destination.ts';
import {
  readSnapshotManifest,
  SNAPSHOT_DATASETS,
  type SnapshotManifest,
  snapshotPaths,
} from './snapshot-layout.ts';
import { MIGRATE_EXIT, MigrateError, type SourceClusterLifecycleListener } from './source.ts';
import { runStages, type Stage, type StagePrinter, type StageRunReport } from './stages.ts';
import { abandonmentPath, restartAdvice } from './way-back/abandon.ts';

/** The world a snapshot came from, as its own `manifest.json` spells it. */
export type SnapshotDataset = SnapshotManifest['dataset'];

/** How `holo migrate rehearse` is spelled. */
export const REHEARSE_USAGE =
  'holo migrate rehearse --dataset <fixture|snapshot> --snapshot <dir> --env <name>';

/** The one line a finished rehearsal ends with. Never `rehearsal complete`. */
export function rehearsalCopiedLine(env: string): string {
  return `rehearsal copied — vectors are made in the background; holo migrate vectors --env ${env} says when every passage has one`;
}

/**
 * The refusal for a snapshot taken from a different world.
 *
 * Both halves of the sentence are the snapshot's own: it says which world it came
 * from, and that is the only word an operator needs to pick the right `--dataset`.
 */
export function datasetRefusal(actual: SnapshotDataset): string {
  return `this snapshot was taken from the ${actual} world (dataset ${actual})`;
}

/**
 * The bundle, opened the first time a stage asks for it.
 *
 * The runner gives every stage one `ctx.bundle`, and the export stage is the one
 * that creates it: on a first rehearsal the bundle does not exist yet. Opening it
 * eagerly would refuse a run that has nothing wrong with it; opening it on first
 * use lets the export write it and every later stage read exactly what the export
 * wrote — through `openBundle`, so each part is checked against its sha256.
 */
export function deferredBundle(dir: string): BundleReader {
  let opened: BundleReader | null = null;
  const reader = (): BundleReader => (opened ??= openBundle(dir));
  return {
    get dir(): string {
      return reader().dir;
    },
    get manifest() {
      return reader().manifest;
    },
    rows: (table) => reader().rows(table),
    count: (table) => reader().count(table),
  };
}

/** What one rehearsal is given. */
export interface RehearseOptions {
  /** The snapshot directory to rehearse. */
  readonly snapshotDir: string;
  /** The world the operator says the snapshot came from. */
  readonly dataset: SnapshotDataset;
  /** The named archive environment the load stages write to. */
  readonly env: string;
  /** Where the stage lines go; the command prints them, a caller may capture them. */
  readonly print?: StagePrinter;
  /** The stages to run; the registration array by default. */
  readonly stages?: readonly Stage[];
  /** Optional lifecycle observer receiving checked cluster start/stop receipts. */
  readonly onClusterLifecycle?: SourceClusterLifecycleListener;
}

/**
 * Rehearse one snapshot: refuse the wrong dataset, then run every stage in order.
 *
 * The dataset check reads the snapshot's own `manifest.json` — no cluster, no
 * network, no write — so a refusal leaves the environment exactly as it was.
 */
export async function rehearse(options: RehearseOptions): Promise<StageRunReport> {
  const paths = snapshotPaths(options.snapshotDir);
  const mark = abandonmentPath(paths, options.env);
  if (lstatSync(mark, { throwIfNoEntry: false })) {
    throw new MigrateError(
      `Copy abandoned (${mark}). ${restartAdvice(options.env)}`,
      MIGRATE_EXIT.refused
    );
  }
  const snapshot = readSnapshotManifest(paths.root);
  if (snapshot.dataset !== options.dataset) {
    throw new MigrateError(datasetRefusal(snapshot.dataset), MIGRATE_EXIT.refused);
  }
  return runStages({
    snapshotDir: paths.root,
    env: options.env,
    bundle: deferredBundle(paths.bundle),
    ...(options.print === undefined ? {} : { print: options.print }),
    ...(options.stages === undefined ? {} : { stages: options.stages }),
    ...(options.onClusterLifecycle === undefined
      ? {}
      : { onClusterLifecycle: options.onClusterLifecycle }),
  });
}

/** One flag's value: `--name value`, or a refusal naming the flag. */
function flagValue(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new MigrateError(
      `holo migrate rehearse: ${flag} needs a value. ${REHEARSE_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }
  return value;
}

/** The flags this subcommand understands, so anything else is named rather than ignored. */
const REHEARSE_FLAGS: readonly string[] = ['--dataset', '--snapshot', '--env'];

/** Every token that is neither a flag nor a flag's value is refused. */
function assertOnlyKnownFlags(argv: readonly string[]): void {
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) continue;
    if (REHEARSE_FLAGS.includes(token)) {
      index += 1;
      continue;
    }
    throw new MigrateError(
      `holo migrate rehearse: '${token}' is not a flag this subcommand takes. ${REHEARSE_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }
}

/**
 * Run `holo migrate rehearse …` and return its exit code.
 *
 * The `--env` refusal comes first, and it is MOVE-011's own sentence: production is
 * the top-level configuration of the archive's `wrangler.jsonc`, so a rehearsal
 * that names no environment would be naming production by omission. Nothing is
 * read and nothing is contacted before that refusal.
 */
export async function runRehearseCommand(argv: readonly string[], json: boolean): Promise<number> {
  assertOnlyKnownFlags(argv);

  const env = flagValue(argv, '--env');
  if (env === undefined || env.trim() === '') {
    throw new MigrateError(PRODUCTION_REFUSAL, MIGRATE_EXIT.refused);
  }

  const snapshotDir = flagValue(argv, '--snapshot');
  if (snapshotDir === undefined) {
    throw new MigrateError(
      `holo migrate rehearse: --snapshot names the snapshot directory to rehearse. ${REHEARSE_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }

  const dataset = flagValue(argv, '--dataset');
  if (dataset === undefined) {
    throw new MigrateError(
      `holo migrate rehearse: --dataset says which world the snapshot came from (${SNAPSHOT_DATASETS.join(' or ')}). ${REHEARSE_USAGE}`,
      MIGRATE_EXIT.refused
    );
  }
  if (!(SNAPSHOT_DATASETS as readonly string[]).includes(dataset)) {
    throw new MigrateError(
      `holo migrate rehearse: --dataset '${dataset}' is not one of ${SNAPSHOT_DATASETS.join(', ')}`,
      MIGRATE_EXIT.refused
    );
  }

  const report = await rehearse({
    snapshotDir,
    dataset: dataset as SnapshotDataset,
    env,
  });

  if (json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          ok: true,
          env,
          dataset,
          snapshot: snapshotDir,
          checkpoint: report.checkpointPath,
          ran: report.ran,
          already_complete: report.alreadyComplete,
          copy: 'copied',
          vectors: 'made in the background',
        },
        null,
        2
      )}\n`
    );
    return MIGRATE_EXIT.ok;
  }

  process.stdout.write(`${rehearsalCopiedLine(env)}\n`);
  return MIGRATE_EXIT.ok;
}
