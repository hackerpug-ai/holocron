/**
 * MOVE-011 — the stage runner: one rehearsal, in `order`, resumable.
 *
 * A stage is a named unit of a rehearsal:
 *
 * ```ts
 * { name, order, run(ctx), verify(ctx) }
 * ```
 *
 * `run` does the work and returns one plain summary line (and its counts), which
 * the runner prints as `<name>: <line>`. `verify` asks the DESTINATION whether
 * that stage's result is present — it is the only thing that decides whether a
 * stage may be skipped.
 *
 * The runner:
 *
 * - sorts the registered stages by `order`, so the order the stage records land
 *   in never changes the run order;
 * - calls `verify(ctx)` before `run` on every run, including a rerun, and prints
 *   `<name>: already complete — nothing changed` only when that verify passes;
 * - writes `<snapshot>/rehearsal/<env>.json` after each stage through a temporary
 *   file and a rename, so a kill during the write leaves the previous checkpoint
 *   whole.
 *
 * The checkpoint is a log, never an input: a stage killed mid-run leaves no
 * record, and a stage whose output was deleted is rebuilt even though the log
 * still names it. After a kill the rerun therefore starts at the first stage
 * whose `verify` fails.
 *
 * The runner never waits for embedding; `rehearse` (MOVE-005) is its only caller.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { BundleReader } from './bundle.ts';
import type { ClusterStopReceipt } from './local-cluster.ts';
import type { SourceClusterLifecycleListener } from './source.ts';
import { STAGES } from './stage-list.ts';

/** What every stage is given. */
export interface StageContext {
  /** The snapshot directory the rehearsal fills. */
  readonly snapshotDir: string;
  /** The named environment the rehearsal writes to. */
  readonly env: string;
  /** The snapshot's bundle, already verified against its manifest. */
  readonly bundle: BundleReader;
  /** Optional lifecycle observer receiving checked cluster start/stop receipts. */
  readonly onClusterLifecycle?: SourceClusterLifecycleListener;
}

/** What `run` reports back: one plain line, and its counts when it has any. */
export interface StageResult {
  readonly line: string;
  readonly counts?: Readonly<Record<string, number>>;
}

/** One rehearsal stage. */
export interface Stage {
  /** The name the transcript and the checkpoint use. */
  readonly name: string;
  /** The position in the run. Lower runs first; registration order never decides. */
  readonly order: number;
  run(ctx: StageContext): Promise<StageResult>;
  verify(ctx: StageContext): Promise<boolean>;
}

/** Where a stage's line goes. Defaults to stdout. */
export type StagePrinter = (line: string) => void;

/** What `runStages` is given. */
export interface RunStagesOptions extends StageContext {
  /** The stages to run; the registration array by default. */
  readonly stages?: readonly Stage[];
  /** Where each line goes; stdout by default. */
  readonly print?: StagePrinter;
}

/** What one pass of the runner did. */
export interface StageRunReport {
  /** The stages whose `run` this pass called, in run order. */
  readonly ran: readonly string[];
  /** The stages whose `verify` passed and whose `run` was skipped. */
  readonly alreadyComplete: readonly string[];
  /** The checkpoint file this pass kept up to date. */
  readonly checkpointPath: string;
  /** Checked cluster stop receipts emitted by stages during this pass, when any ran. */
  readonly clusterStopReceipts?: readonly ClusterStopReceipt[];
}

/** One stage's record in the checkpoint. */
export interface StageCheckpointRecord {
  readonly name: string;
  readonly order: number;
  readonly line: string;
  readonly counts: Readonly<Record<string, number>>;
  /** True when a verify pass skipped the stage; the line is then the skip line. */
  readonly already_complete: boolean;
  readonly recorded_at: string;
}

/** `<snapshot>/rehearsal/<env>.json` — a log of what each stage reported. */
export interface StageCheckpoint {
  readonly env: string;
  readonly updated_at: string;
  readonly stages: readonly StageCheckpointRecord[];
}

/** The one directory the checkpoint lives in, inside the snapshot. */
export const CHECKPOINT_DIR = 'rehearsal';

/** The line a stage prints when its verify says the destination already has it. */
export const ALREADY_COMPLETE_LINE = 'already complete — nothing changed';

/** The checkpoint file a rehearsal of `env` keeps inside `snapshotDir`. */
export function checkpointPath(snapshotDir: string, env: string): string {
  return path.join(snapshotDir, CHECKPOINT_DIR, `${env}.json`);
}

/** Refuses two stages that share a name: the checkpoint keys each record by name. */
function assertDistinctNames(stages: readonly Stage[]): void {
  const seen = new Set<string>();
  for (const stage of stages) {
    if (seen.has(stage.name)) {
      throw new Error(`the stage list registers ${stage.name} twice; a stage name is unique`);
    }
    seen.add(stage.name);
  }
}

/**
 * The checkpoint as it stands on disk.
 *
 * A file that does not parse is reported rather than silently replaced: a
 * rehearsal that cannot read its own log should say so, and the verify still
 * decides what runs.
 */
function readCheckpoint(file: string): StageCheckpoint | undefined {
  if (!existsSync(file)) return undefined;
  const text = readFileSync(file, 'utf8');
  try {
    return JSON.parse(text) as StageCheckpoint;
  } catch (error) {
    throw new Error(`the rehearsal checkpoint ${file} is not JSON: ${(error as Error).message}`);
  }
}

/**
 * Writes the checkpoint through a temporary file and a rename.
 *
 * `rename` inside one directory is atomic on every filesystem this runs on, so a
 * kill during the write leaves the previous checkpoint whole and never a
 * half-written one.
 */
function writeCheckpoint(file: string, checkpoint: StageCheckpoint): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${String(process.pid)}.${Date.now()}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(checkpoint, null, 2)}\n`, 'utf8');
  renameSync(temporary, file);
}

/** The checkpoint with `record` merged in: one record per stage, latest wins. */
function withRecord(
  env: string,
  previous: StageCheckpoint | undefined,
  record: StageCheckpointRecord
): StageCheckpoint {
  const kept = (previous?.stages ?? []).filter((entry) => entry.name !== record.name);
  const stages = [...kept, record].sort((left, right) => left.order - right.order);
  return { env, updated_at: record.recorded_at, stages };
}

/**
 * Runs one rehearsal pass: `verify` then `run`, stage by stage, in `order`.
 *
 * Every stage is verified on every pass, including a rerun after a kill; a
 * passing verify skips the stage and prints the skip line, a failing one runs it
 * and fills the gap.
 */
export async function runStages(options: RunStagesOptions): Promise<StageRunReport> {
  const stages = options.stages ?? STAGES;
  assertDistinctNames(stages);
  const print = options.print ?? ((line: string) => process.stdout.write(`${line}\n`));
  const file = checkpointPath(options.snapshotDir, options.env);
  const observedReceipts: ClusterStopReceipt[] = [];
  const onClusterLifecycle: SourceClusterLifecycleListener = (event) => {
    if (event.type === 'stopped') {
      observedReceipts.push(event.receipt);
    }
    options.onClusterLifecycle?.(event);
  };
  const ctx: StageContext = {
    snapshotDir: options.snapshotDir,
    env: options.env,
    bundle: options.bundle,
    onClusterLifecycle,
  };

  const ran: string[] = [];
  const alreadyComplete: string[] = [];

  for (const stage of [...stages].sort((left, right) => left.order - right.order)) {
    const recordedAlreadyComplete = await stage.verify(ctx);
    const recordedAt = new Date().toISOString();
    if (recordedAlreadyComplete) {
      print(`${stage.name}: ${ALREADY_COMPLETE_LINE}`);
      alreadyComplete.push(stage.name);
      writeCheckpoint(
        file,
        withRecord(options.env, readCheckpoint(file), {
          name: stage.name,
          order: stage.order,
          line: ALREADY_COMPLETE_LINE,
          counts: {},
          already_complete: true,
          recorded_at: recordedAt,
        })
      );
      continue;
    }

    const result = await stage.run(ctx);
    print(`${stage.name}: ${result.line}`);
    ran.push(stage.name);
    writeCheckpoint(
      file,
      withRecord(options.env, readCheckpoint(file), {
        name: stage.name,
        order: stage.order,
        line: result.line,
        counts: result.counts ?? {},
        already_complete: false,
        recorded_at: recordedAt,
      })
    );
  }

  return {
    ran,
    alreadyComplete,
    checkpointPath: file,
    ...(observedReceipts.length > 0 ? { clusterStopReceipts: observedReceipts } : {}),
  };
}
