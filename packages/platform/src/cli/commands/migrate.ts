/**
 * holo migrate — the operator's command group for moving the old system's
 * content to the new archive.
 *
 * The group parses its own arguments. `holo.ts` hands `migrate …` here before
 * its global parser runs, exactly as it hands `clients` to its own group,
 * because every migrate subcommand's flags belong to this group and the global
 * parser rejects every flag it does not know.
 *
 * This file owns the grammar and the exit codes; each feature task adds ONE
 * entry to `MIGRATE_SUBCOMMANDS` (lead ruling F3: twelve writers this sprint,
 * each keeping the others). What the group guarantees:
 *
 * - `holo migrate` alone prints the registered subcommands, one plain sentence
 *   each, and exits 2. It never reaches holo.ts's `unknown command:` path,
 *   because `migrate` is handed off before the global parser runs.
 * - An unregistered subcommand prints
 *   `holo migrate: unknown subcommand '<name>'. Known: <list>.` and exits 2.
 * - Exit codes (lead ruling F2): 0 done or read, 1 checked and not done, 2
 *   refused or malformed request, 3 the old system is being written, 4 could
 *   not check. An error's own `exitCode` is what decides — never the wording of
 *   a message.
 * - `--json` is the group's own global flag; a subcommand receives it as
 *   `context.json` and writes snake_case keys (lead ruling F2).
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { blobsCommand } from '../../migrate/blobs.ts';
import { runDeltaTimeCommand } from '../../migrate/delta-time.ts';
import { PRODUCTION_REFUSAL } from '../../migrate/destination.ts';
import { formatCount, runExportCommand } from '../../migrate/export.ts';
import { inventoryCommand } from '../../migrate/inventory.ts';
import {
  readKnownAnswerFile,
  reportLines,
  reportJson as reportSearchesJson,
  runKnownAnswerSearches,
} from '../../migrate/known-answers.ts';
import {
  ARCHIVE_CONFIG_PATH,
  archiveTarget,
  parseJsonc,
  readArchiveConfig,
} from '../../migrate/load/cf-api.ts';
import {
  MISSING_KEY_SENTENCE,
  NON_REHEARSAL_SENTENCE,
  OPENAI_KEY_NAME,
  rebuildIntoNewIndex,
  SECOND_PROVIDER,
} from '../../migrate/load/rebuild-index.ts';
import {
  type CompletenessReport,
  readEmbeddingSpace,
  verifyVectorCompleteness,
} from '../../migrate/load/reembed.ts';
import { resetArchive } from '../../migrate/load/reset.ts';
import { checkParity, parityJson, parityLines } from '../../migrate/parity.ts';
import { runRehearseCommand } from '../../migrate/rehearse.ts';
import { withSearchRowsReport } from '../../migrate/search-rows.ts';
import { runSnapshotCommand } from '../../migrate/snapshot.ts';
import { isMigrateFailure, MIGRATE_EXIT, MigrateError, openSource } from '../../migrate/source.ts';
import {
  DEFAULT_WATCH_SECONDS,
  describeReport,
  findWriters,
  reportJson,
} from '../../migrate/writers.ts';
/** What one subcommand receives: its own arguments, and the group's `--json`. */
export type MigrateContext = {
  /** Every argument after the subcommand's name, `--json` removed. */
  argv: readonly string[];
  /** True when the operator asked for `--json`. */
  json: boolean;
};

/** One entry in the group's subcommand table. */
export type MigrateSubcommand = {
  /** The word the operator types after `migrate`. */
  name: string;
  /** One plain sentence: what this subcommand reads or does. */
  summary: string;
  /** Run it; the number returned is the process exit code. */
  run(context: MigrateContext): Promise<number> | number;
};

/** The flags `holo migrate searches` takes, each with the sentence its absence earns. */
const SEARCHES_FLAGS = ['--snapshot', '--env', '--searches'] as const;

type SearchesFlag = (typeof SEARCHES_FLAGS)[number];

/** One flag's value, or the refusal that names it. */
function flagValue(
  argv: readonly string[],
  flag: SearchesFlag | '--candidates',
  command = 'searches'
): string {
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] as string;
    if (token === flag) {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new MigrateError(
          `${flag} needs a value — no search was run. Pass ${flag} <value> to holo migrate ${command}.`,
          MIGRATE_EXIT.refused
        );
      }
      return value;
    }
    if (token.startsWith(`${flag}=`)) {
      const value = token.slice(flag.length + 1);
      if (value === '') {
        throw new MigrateError(
          `${flag} needs a value — no search was run. Pass ${flag} <value> to holo migrate ${command}.`,
          MIGRATE_EXIT.refused
        );
      }
      return value;
    }
  }
  throw new MigrateError(
    `${flag} is required — no search was run. Pass ${flag} <value> to holo migrate ${command}.`,
    MIGRATE_EXIT.refused
  );
}

/**
 * MOVE-007 — `holo migrate searches`.
 *
 * Runs the operator's known-answer searches on the new archive through its door
 * and on the old system through its own search code, in one run, and exits by
 * what it found: 0 passed, 1 checked and not passed, 2 a malformed request or a
 * missing `--env`, 4 the run could not check (the door refused the key, or the
 * fleet's `embed` role does not answer).
 */
async function runSearches(context: MigrateContext): Promise<number> {
  // `--env` is checked first: it is the flag whose absence the group's contract
  // names, and a run that cannot name a door has nothing to do with a snapshot.
  const env = flagValue(context.argv, '--env');
  const snapshot = flagValue(context.argv, '--snapshot');
  const file = flagValue(context.argv, '--searches');

  const entries = readKnownAnswerFile(file);
  const run = await runKnownAnswerSearches({
    snapshot,
    env,
    searches: entries,
    approvalPath: join(homedir(), 'known-answers-approval.txt'),
  });

  if (context.json) {
    process.stdout.write(`${JSON.stringify(reportSearchesJson(run), null, 2)}\n`);
  } else {
    for (const line of reportLines(run)) process.stdout.write(`${line}\n`);
  }

  return run.passed ? MIGRATE_EXIT.ok : MIGRATE_EXIT.notDone;
}

/**
 * MOVE-012's reader and draft, exposed through the operator CLI. Candidates
 * come from a named planner-authored file; this command invents none and never
 * writes the owner's approval record.
 */
async function runSearchRows(context: MigrateContext): Promise<number> {
  const draft = context.argv.includes('--draft');
  const hasCandidates = context.argv.some(
    (token) => token === '--candidates' || token.startsWith('--candidates=')
  );
  if (draft && !hasCandidates) {
    throw new MigrateError(
      '--draft requires --candidates <file> naming the planner-drafted queries and documents — no row was written.',
      MIGRATE_EXIT.refused
    );
  }
  if (hasCandidates && !draft) {
    throw new MigrateError(
      '--candidates requires --draft — no row was written.',
      MIGRATE_EXIT.refused
    );
  }
  const candidatesFile = draft ? flagValue(context.argv, '--candidates', 'search-rows') : null;
  const snapshot = flagValue(context.argv, '--snapshot', 'search-rows');
  const file = flagValue(context.argv, '--searches', 'search-rows');

  return withSearchRowsReport(
    {
      snapshot,
      searchesFile: file,
      candidatesFile,
      approvalPath: join(homedir(), 'known-answers-approval.txt'),
      approvalDisplayPath: '~/known-answers-approval.txt',
    },
    ({ lines, exitCode }) => {
      if (context.json) {
        process.stdout.write(`${JSON.stringify({ lines, exit_code: exitCode }, null, 2)}\n`);
      } else {
        for (const line of lines) process.stdout.write(`${line}\n`);
      }
      return exitCode;
    }
  );
}

/**
 * The flags `holo migrate parity` takes. `--snapshot` and `--env` are required;
 * `--searches` names MOVE-007's known-answer file, and without it the move stays
 * not done saying which file to pass.
 */
const PARITY_FLAGS = ['--snapshot', '--env', '--searches'] as const;

type ParityFlag = (typeof PARITY_FLAGS)[number];

/** What `holo migrate parity` was asked for, before any store is read. */
type ParityOptions = {
  /** `--env`: the archive environment. Production is the absent name. */
  env: string | null;
  /** `--snapshot`: the snapshot directory whose restored cluster is the source. */
  snapshot: string | null;
  /** `--searches`: the operator's known-answer file, or null when none was passed. */
  searches: string | null;
};

/**
 * Parse `parity`'s flags.
 *
 * A malformed request is a refusal (exit 2) naming the flag, and nothing here
 * reaches a store: the environment, the snapshot and the search file are all
 * decided from the arguments before a cluster starts or a request is built.
 */
function parseParityArgs(argv: readonly string[]): {
  options: ParityOptions;
  problem: string | null;
} {
  const options: ParityOptions = { env: null, snapshot: null, searches: null };
  const assign = (flag: ParityFlag, value: string): void => {
    if (flag === '--env') options.env = value;
    else if (flag === '--snapshot') options.snapshot = value;
    else options.searches = value;
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] as string;
    if (token.startsWith('--') && token.includes('=')) {
      const name = token.slice(0, token.indexOf('='));
      const value = token.slice(token.indexOf('=') + 1);
      if (!(PARITY_FLAGS as readonly string[]).includes(name)) {
        return { options, problem: `unknown flag: ${name}` };
      }
      if (value === '') return { options, problem: `${name} needs a value` };
      assign(name as ParityFlag, value);
      continue;
    }
    if ((PARITY_FLAGS as readonly string[]).includes(token)) {
      const value = argv[index + 1];
      if (value === undefined || value === '' || value.startsWith('--')) {
        return { options, problem: `${token} needs a value` };
      }
      assign(token as ParityFlag, value);
      index += 1;
      continue;
    }
    return { options, problem: `unknown flag: ${token}` };
  }

  return { options, problem: null };
}

/**
 * `holo migrate parity --snapshot <dir> --env <name> [--searches <file>] [--json]`
 * — MOVE-006: the move's verdict.
 *
 * Every count is read from the stores themselves at the moment of the command:
 * the snapshot's restored Postgres on one side, and the named environment's own
 * D1, R2 bucket and Vectorize index on the other. Exit codes (lead ruling F2): 0
 * the move is done, 1 checked and not done, 2 refused or malformed (including no
 * `--env`), 4 could not check (a refused door key, an unreachable fleet `embed`
 * role, or an unreadable store) — a refusal is never reported as not done.
 */
async function runParity(context: MigrateContext): Promise<number> {
  const { options, problem } = parseParityArgs(context.argv);
  if (problem !== null) {
    process.stderr.write(`holo migrate parity: ${problem}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (options.env === null) {
    process.stderr.write(`${PRODUCTION_REFUSAL}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (options.snapshot === null) {
    process.stderr.write(
      'holo migrate parity: --snapshot names the snapshot directory whose restored cluster is the source. Pass --snapshot <dir> --env <name> [--searches <file>] [--json].\n'
    );
    return MIGRATE_EXIT.refused;
  }

  try {
    const report = await checkParity({
      snapshot: options.snapshot,
      env: options.env,
      searches: options.searches,
    });
    if (context.json) {
      process.stdout.write(`${JSON.stringify(parityJson(report), null, 2)}\n`);
    } else {
      for (const line of parityLines(report)) process.stdout.write(`${line}\n`);
    }
    return report.done ? MIGRATE_EXIT.ok : MIGRATE_EXIT.notDone;
  } catch (error) {
    // A refusal keeps its own sentence and number — the door's, the fleet's,
    // production's — so a run that could not check never reads as not done.
    if (isMigrateFailure(error)) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new MigrateError(message, MIGRATE_EXIT.couldNotCheck);
  }
}

/**
 * The group's subcommand table.
 *
 * This table is the one place a subcommand registers: a new subcommand is one
 * entry here, and nothing else in the group needs to learn its name. The usage
 * block and the unknown-subcommand refusal both read this list, so an entry
 * added here is listed and accepted without a second edit.
 */
export const MIGRATE_SUBCOMMANDS: MigrateSubcommand[] = [
  inventoryCommand,
  blobsCommand,
  {
    name: 'writers',
    summary:
      'watch the old system’s database and name the process writing it, or say no one is writing it',
    run: runWriters,
  },
  {
    name: 'snapshot',
    summary:
      'copy the old system’s content tables and file bytes into one snapshot directory, refusing while anything writes',
    run: ({ argv, json }) => runSnapshotCommand(argv, json),
  },
  {
    name: 'reset',
    summary:
      'empty the rehearsal archive again, so a load run can start twice (--env rehearsal only).',
    run: runReset,
  },
  {
    name: 'vectors',
    summary:
      'say whether every migrated passage has a vector of its own in the rehearsal index (--env rehearsal only)',
    run: runVectors,
  },
  {
    name: 'reembed',
    summary:
      'WITHDRAWN 2026-11-09 by owner ruling: the OpenAI rebuild into a NEW index is not a live path — Cloudflare Workers AI is the only embedding provider; kept for the record (--env rehearsal only)',
    run: runReembed,
  },
  {
    name: 'export',
    summary:
      'write the import bundle from a snapshot — every moving table, no creation writer, every share link unchanged',
    run: ({ argv, json }) => runExportCommand(argv, json),
  },
  {
    name: 'rehearse',
    summary:
      'run every registered copy stage against one named archive environment, and say what is still running',
    run: ({ argv, json }) => runRehearseCommand(argv, json),
  },
  {
    name: 'parity',
    summary:
      'print each moving content type’s source and destination counts side by side, and hold the move at not done while anything differs (--env rehearsal only)',
    run: runParity,
  },
  {
    name: 'search-rows',
    summary:
      'read the known-answer rows, or draft two meaning-alone rows from --candidates <file> for the owner to approve',
    run: runSearchRows,
  },
  {
    name: 'searches',
    summary:
      "run the operator's known-answer searches on the new archive and on the old system, and say which found their document",
    run: runSearches,
  },
  {
    name: 'delta-time',
    summary:
      'time the cutover’s catch-up copy — the window replayed through the delta import, its files, its vectors and the counts — against the 10-minute pause (--env rehearsal only)',
    run: ({ argv, json }) => runDeltaTimeCommand(argv, json),
  },
];

/** The one environment a reset may empty. Every other name is refused. */
const RESET_ENVIRONMENT = 'rehearsal';

/** The refusal gate step 8 asserts, printed before any request is built. */
export const RESET_REFUSAL = 'holo migrate reset: only the rehearsal archive can be emptied';

/** The refusal gate step 19 asserts: only one archive may be checked. */
export const VECTORS_REFUSAL = 'holo migrate vectors: only the rehearsal archive can be checked';

/** `--env <name>` / `--env=<name>`, or the reason the arguments are unreadable. */
function resetEnvironment(argv: readonly string[]): { env: string | null; problem: string | null } {
  let env: string | null = null;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] as string;
    if (token === '--env') {
      const value = argv[index + 1];
      if (value === undefined || value === '') return { env: null, problem: '--env needs a name' };
      env = value;
      index += 1;
    } else if (token.startsWith('--env=')) {
      const value = token.slice('--env='.length);
      if (value === '') return { env: null, problem: '--env needs a name' };
      env = value;
    } else {
      return { env, problem: `unknown flag: ${token}` };
    }
  }
  return { env, problem: null };
}

/**
 * `holo migrate reset --env <name>` — the one command that empties the rehearsal
 * archive, and the one command that refuses every other environment before a
 * request is built.
 *
 * Exit codes (lead ruling F2): 0 emptied, 2 refused or malformed, 4 could not
 * check (a missing or wrong credential), 1 checked and not done (a step was
 * refused while the archive still holds something).
 */
async function runReset(context: MigrateContext): Promise<number> {
  const { env, problem } = resetEnvironment(context.argv);
  if (problem !== null) {
    process.stderr.write(`holo migrate reset: ${problem}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (env === null) {
    process.stderr.write(`${PRODUCTION_REFUSAL}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (env !== RESET_ENVIRONMENT) {
    // Refuse before any request: not even wrangler.jsonc is read for this name.
    process.stderr.write(`${RESET_REFUSAL}\n`);
    return MIGRATE_EXIT.refused;
  }

  try {
    const target = archiveTarget(RESET_ENVIRONMENT, readArchiveConfig());
    const counts = await resetArchive(target, {
      log: (line) => process.stderr.write(`${line}\n`),
    });
    if (context.json) {
      process.stdout.write(
        `${JSON.stringify({
          documents: counts.documents,
          passages: counts.passages,
          file_objects: counts.fileObjects,
          vectors: counts.vectors,
        })}\n`
      );
    } else {
      process.stdout.write(
        `rehearsal archive emptied: documents ${formatCount(
          counts.documents
        )}, passages ${formatCount(counts.passages)}, file objects ${formatCount(
          counts.fileObjects
        )}, vectors ${formatCount(counts.vectors)}\n`
      );
    }
    return MIGRATE_EXIT.ok;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // A missing or refused credential means nothing was checked; any other
    // refusal means the archive was checked and is not empty.
    const code = (error as { code?: unknown }).code;
    const exitCode =
      code === 'CF_API_AUTH' || code === 'CF_API_UNAVAILABLE'
        ? MIGRATE_EXIT.couldNotCheck
        : MIGRATE_EXIT.notDone;
    throw new MigrateError(message, exitCode);
  }
}

/** The one environment a vector check may read: the same archive a reset may empty. */
const VECTORS_ENVIRONMENT = 'rehearsal';

/** The flags `holo migrate vectors` takes. */
const VECTORS_FLAGS = ['--env', '--config'] as const;

/** What `holo migrate vectors` was asked for, before a store is read. */
type VectorsOptions = {
  /** `--env`: the archive environment. Only `rehearsal` is accepted. */
  env: string | null;
  /** `--config`: a run-owned archive config naming a private stack; the tracked one when absent. */
  config: string | null;
};

/**
 * Parse `vectors`' flags.
 *
 * `--config` exists for the same reason `reembed` has one: a private stack's ids
 * live in a run-owned copy of the archive config, and the tracked
 * `wrangler.jsonc` is never edited to point at a throwaway. It does not widen what
 * may be checked — `--env` still has to be `rehearsal`, and the refusal below is
 * unchanged — so a run reads only the archive the config it was given calls the
 * rehearsal archive, and the operator's own stack is never silently substituted.
 *
 * A malformed request is a refusal (exit 2) naming the flag, and nothing here
 * reaches a network: the environment and the config are decided from the
 * arguments before any request is built.
 */
function parseVectorsArgs(argv: readonly string[]): {
  options: VectorsOptions;
  problem: string | null;
} {
  const options: VectorsOptions = { env: null, config: null };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] as string;
    const name =
      token.startsWith('--') && token.includes('=') ? token.slice(0, token.indexOf('=')) : token;
    if (!(VECTORS_FLAGS as readonly string[]).includes(name)) {
      return { options, problem: `unknown flag: ${token}` };
    }
    let value: string | undefined;
    if (name !== token) {
      value = token.slice(name.length + 1);
    } else {
      const next = argv[index + 1];
      if (next === undefined || next === '' || next.startsWith('--')) {
        return { options, problem: `${name} needs a value` };
      }
      value = next;
      index += 1;
    }
    if (value === '') return { options, problem: `${name} needs a value` };
    if (name === '--env') options.env = value;
    else options.config = value;
  }
  return { options, problem: null };
}

/**
 * One resource identity a parsed archive config declares, and who owns it.
 *
 * The point of the list is a comparison, not a rendering: a private stack's own
 * D1 id must not equal anything the tracked file already names, and this is the
 * shape that makes "anything" answerable without prose.
 */
export interface ConfigIdentity {
  /** The block that declares it: `production` for the top level, else the env's name. */
  readonly environment: string;
  /** The binding field that carried it. */
  readonly kind: 'database_id' | 'database_name' | 'bucket_name' | 'index_name';
  /** The value itself, printed in a refusal. */
  readonly value: string;
}

/** A parsed JSONC object, as `parseJsonc` hands it back. */
type ConfigObject = Record<string, unknown>;

function configObject(value: unknown): ConfigObject | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as ConfigObject)
    : undefined;
}

function firstConfigObject(value: unknown): ConfigObject | undefined {
  return Array.isArray(value) ? configObject(value[0]) : undefined;
}

function configString(block: ConfigObject | undefined, key: string): string | null {
  const value = block?.[key];
  return typeof value === 'string' && value !== '' ? value : null;
}

/**
 * Every D1 id, D1 name, bucket name and index name a parsed archive config
 * declares, tagged with the block that owns it.
 *
 * The tracked file's production resources live at the TOP LEVEL — wrangler
 * inherits no binding into an environment, so production restates nothing — and
 * `readArchiveConfig` drops that block entirely because it only returns
 * environments carrying a load target. A comparison that used that reader would
 * therefore let a `--config` point `env.rehearsal` at the production database and
 * see no shared identity at all. This reads the raw parsed object instead:
 * the top-level block as `production`, then every named environment.
 */
export function configIdentities(config: ConfigObject): ConfigIdentity[] {
  const identities: ConfigIdentity[] = [];
  const collect = (environment: string, block: ConfigObject | undefined): void => {
    if (block === undefined) return;
    const database = firstConfigObject(block.d1_databases);
    const bucket = firstConfigObject(block.r2_buckets);
    const index = firstConfigObject(block.vectorize);
    const pairs: readonly (readonly [ConfigIdentity['kind'], string | null])[] = [
      ['database_id', configString(database, 'database_id')],
      ['database_name', configString(database, 'database_name')],
      ['bucket_name', configString(bucket, 'bucket_name')],
      ['index_name', configString(index, 'index_name')],
    ];
    for (const [kind, value] of pairs) {
      if (value !== null) identities.push({ environment, kind, value });
    }
  };
  collect('production', config);
  for (const [environment, raw] of Object.entries(configObject(config.env) ?? {})) {
    collect(environment, configObject(raw));
  }
  return identities;
}

/** The four identities a private rehearsal stack has to name for itself. */
const PRIVATE_STACK_BINDINGS: readonly ConfigIdentity['kind'][] = [
  'database_id',
  'database_name',
  'bucket_name',
  'index_name',
];

/**
 * The refusal for a `--config` that is not a run-owned private stack, or null.
 *
 * `--config` exists so a rehearsal can point the CLI at a throwaway stack. It is
 * NOT a way to re-label the shared archive as private, and a block named
 * `rehearsal` proves nothing on its own — the defect this closes is exactly a
 * config that says `rehearsal` and resolves to preview. So the check is over the
 * resolved identities, before any read: every D1 id, database name, bucket name
 * and index name under `env.rehearsal` must be absent from every identity the
 * tracked config already declares — production's top-level block, preview and the
 * shared rehearsal archive. A missing binding refuses too, because a config that
 * leaves one out is not naming its own four resources.
 *
 * Returns a sentence instead of throwing: the caller turns it into the group's
 * refused exit (2), before a client is built.
 */
export function privateStackRefusal(
  override: ConfigObject,
  tracked: ConfigObject,
  configPath: string
): string | null {
  const environments = configObject(override.env) ?? {};
  if (configObject(environments[VECTORS_ENVIRONMENT]) === undefined) {
    return `holo migrate vectors: ${configPath} declares no env.rehearsal — --config may only name a private stack this run owns`;
  }
  const own = configIdentities(override).filter(
    (identity) => identity.environment === VECTORS_ENVIRONMENT
  );
  for (const kind of PRIVATE_STACK_BINDINGS) {
    if (!own.some((identity) => identity.kind === kind)) {
      return `holo migrate vectors: ${configPath}'s env.rehearsal declares no ${kind} — a private stack names its own D1, bucket and index, so this run would fall back to a shared archive`;
    }
  }
  const shared = configIdentities(tracked);
  for (const identity of own) {
    const match = shared.find((candidate) => candidate.value === identity.value);
    if (match !== undefined) {
      return `holo migrate vectors: ${configPath}'s env.rehearsal reuses the shared ${match.environment} archive's ${identity.kind} (${identity.value}) — --config may only name resources this run created, never production, preview or the shared rehearsal stack`;
    }
  }
  return null;
}

/**
 * `holo migrate vectors --json` — the report as the group's snake_case keys.
 *
 * Every field the human lines carry is here, and the verdict's own reason token
 * and retry advice beside it: the `--json` format used to omit the settle
 * entirely, so a script saw `complete: false` with no way to tell a timed-out poll
 * from a missing vector, and a human saw the wait named only in passing. Both
 * formats now read the one `CompletenessReport` `vectorReport` built.
 */
export function vectorsReportJson(report: CompletenessReport): Record<string, unknown> {
  return {
    archive: report.archive,
    database: report.database,
    index: report.index,
    space: report.spaceId,
    namespace: report.namespace,
    passages: report.passages,
    vectors: report.vectors,
    missing: report.missing,
    extra: report.extra,
    jobs_by_status: report.jobsByStatus,
    local_fleet_embedding_calls: report.localFleetEmbeddingCalls,
    local_fleet_window_start: report.localFleetWindowStart,
    local_fleet_window_end: report.localFleetWindowEnd,
    vector_count: report.vectorCount,
    processed_up_to_mutation: report.processedUpToMutation,
    settled: report.settled,
    settled_after_ms: report.settledAfterMs,
    complete: report.complete,
    reason: report.reason,
    recheck: report.recheck,
    exit_code: report.exitCode,
  };
}

/**
 * `holo migrate vectors` without `--json` — the report's own lines, in order.
 *
 * The array the report built, not a second rendering of it: the summary line, the
 * retry advice when the poll did not settle, the interval, the figure and the
 * verdict. Nothing is re-derived here, so the two formats cannot disagree.
 */
export function vectorsReportLines(report: CompletenessReport): readonly string[] {
  return report.lines;
}

/**
 * The CLI's ONE output site for `holo migrate vectors`.
 *
 * Both formats leave through here and nowhere else: the report's own lines in
 * human mode, the serialized object in JSON mode, one write per line. It used to
 * write human mode twice — a `print` callback inside `verifyVectorCompleteness`
 * emitted every line as the report was assembled, and the returned report's lines
 * were printed again — so the retry advice and the verdict arrived duplicated.
 * `verifyVectorCompleteness` is still given no `print` here: the report is an
 * object first, and the operator sees it once.
 */
export function emitVectorsReport(
  report: CompletenessReport,
  format: { readonly json: boolean },
  write: (text: string) => void = (text) => process.stdout.write(text)
): void {
  if (format.json) {
    write(`${JSON.stringify(vectorsReportJson(report), null, 2)}\n`);
    return;
  }
  for (const line of vectorsReportLines(report)) write(`${line}\n`);
}

/**
 * `holo migrate vectors --env <name> [--config <path>]` — the vectors the new
 * archive made for itself (LOAD-005).
 *
 * The report compares exact passage ids, never counts, and it refuses before any
 * request when it was not pointed at the rehearsal archive: production and
 * preview are never read by a rehearsal command, and a call with no `--env` gets
 * MOVE-011's own sentence. Exit codes (lead ruling F2): 0 every passage has its
 * own vector and the index was observed settled, 1 checked and not complete (a
 * missing or extra id, a local-fleet call, or a poll that timed out), 2 refused or
 * malformed, 4 could not check (a missing credential, an unreadable index, an
 * unreachable Postgres).
 */
async function runVectors(context: MigrateContext): Promise<number> {
  const { options, problem } = parseVectorsArgs(context.argv);
  if (problem !== null) {
    process.stderr.write(`holo migrate vectors: ${problem}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (options.env === null) {
    process.stderr.write(`${PRODUCTION_REFUSAL}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (options.env !== VECTORS_ENVIRONMENT) {
    // Refuse before any request: not even wrangler.jsonc is read for this name.
    process.stderr.write(`${VECTORS_REFUSAL}\n`);
    return MIGRATE_EXIT.refused;
  }

  try {
    const tracked = readArchiveConfig();
    let config = tracked;
    if (options.config !== null) {
      // A `--config` must name a run-owned stack. Check the RESOLVED identities of
      // its `env.rehearsal` against every identity the tracked file declares before
      // anything is read: a block labelled rehearsal that points at preview,
      // production or the shared rehearsal archive is the mislabelled target this
      // command exists to refuse, not a private stack. The tracked config itself is
      // still the operator's normal path — this branch only runs when `--config`
      // was given, so `holo migrate vectors --env rehearsal` is unchanged.
      let override: ConfigObject;
      let trackedRaw: ConfigObject;
      try {
        override = parseJsonc(readFileSync(options.config, 'utf8'));
        trackedRaw = parseJsonc(readFileSync(ARCHIVE_CONFIG_PATH, 'utf8'));
      } catch {
        process.stderr.write(
          `holo migrate vectors: ${options.config} is not a readable JSONC archive config — nothing was read. Pass a run-owned copy of packages/archive/wrangler.jsonc.\n`
        );
        return MIGRATE_EXIT.refused;
      }
      const refusal = privateStackRefusal(override, trackedRaw, options.config);
      if (refusal !== null) {
        process.stderr.write(`${refusal}\n`);
        return MIGRATE_EXIT.refused;
      }
      config = readArchiveConfig(options.config);
    }
    const target = archiveTarget(VECTORS_ENVIRONMENT, config);
    const space = readEmbeddingSpace();
    const report = await verifyVectorCompleteness(target, { space });
    // One output site: the report's own lines, or the same report as JSON. Nothing
    // inside `verifyVectorCompleteness` prints for this command, so no line — the
    // retry advice included — can reach the operator twice.
    emitVectorsReport(report, { json: context.json });
    return report.exitCode;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = (error as { code?: unknown }).code;
    const exitCode =
      code === 'CF_API_AUTH' || code === 'CF_API_UNAVAILABLE'
        ? MIGRATE_EXIT.couldNotCheck
        : MIGRATE_EXIT.notDone;
    throw new MigrateError(message, isMigrateFailure(error) ? error.exitCode : exitCode);
  }
}

// ── reembed (LOAD-006) ─────────────────────────────────────────────────────

/** The one environment a rebuild may act on: the same archive a reset may empty. */
const REEMBED_ENVIRONMENT = 'rehearsal';

/** What `holo migrate reembed` was asked for. */
type ReembedOptions = {
  /** `--env`: the archive to rebuild. Production and preview are refused. */
  env: string | null;
  /** `--provider`: the second provider. Only `openai` exists. */
  provider: string;
  /** `--into`: the NEW index's name. */
  into: string | null;
  /** `--force-primary-failure`: act as if the first provider failed parity. */
  forcePrimaryFailure: boolean;
  /** `--config`: the archive config to read the target from, for a private stack. */
  config: string | null;
};

/**
 * Parse `reembed`'s flags.
 *
 * A malformed request is a refusal (exit 2) naming what is missing, and nothing
 * here reaches the network: the target, the key and the parity precondition are
 * all decided from the arguments and the runner's environment before any request
 * is built.
 */
function parseReembedArgs(argv: readonly string[]): {
  options: ReembedOptions;
  problem: string | null;
} {
  const options: ReembedOptions = {
    env: null,
    provider: SECOND_PROVIDER,
    into: null,
    forcePrimaryFailure: false,
    config: null,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] as string;
    const needsValue = (name: string): { value: string | null; problem: string | null } => {
      const value = argv[index + 1];
      if (value === undefined || value === '' || value.startsWith('--')) {
        return { value: null, problem: `${name} needs a value` };
      }
      index += 1;
      return { value, problem: null };
    };

    if (token === '--force-primary-failure') {
      options.forcePrimaryFailure = true;
      continue;
    }
    if (token.startsWith('--') && /=(.*)$/.test(token)) {
      const [name, value] = [
        token.slice(0, token.indexOf('=')),
        token.slice(token.indexOf('=') + 1),
      ];
      if (value === '') return { options, problem: `${name} needs a value` };
      if (name === '--env') options.env = value;
      else if (name === '--provider') options.provider = value;
      else if (name === '--into') options.into = value;
      else if (name === '--config') options.config = value;
      else return { options, problem: `unknown flag: ${name}` };
      continue;
    }
    if (token === '--env' || token === '--provider' || token === '--into' || token === '--config') {
      const { value, problem } = needsValue(token);
      if (problem !== null) return { options, problem };
      if (token === '--env') options.env = value;
      else if (token === '--provider') options.provider = value as string;
      else if (token === '--into') options.into = value;
      else options.config = value;
      continue;
    }
    return { options, problem: `unknown flag: ${token}` };
  }
  return { options, problem: null };
}

/**
 * `holo migrate reembed --env rehearsal --provider openai --into <index>` — the
 * rebuild of last resort when meaning-search parity fails with the first
 * provider (LOAD-006).
 *
 * WITHDRAWN 2026-11-09 by owner ruling (`SPRINT.md`, owner answer 7): Cloudflare
 * Workers AI is the only embedding provider, so this is not a live path. The
 * subcommand stays registered and its behaviour is unchanged, for the record.
 *
 * Every refusal happens before any request: a missing environment, an
 * environment that is not the rehearsal archive, a provider this rebuild cannot
 * use, a missing `--into`, a missing key, and a parity failure nobody reported.
 * The key is read from the runner's environment and is never printed, stored or
 * echoed back. Exit codes (lead ruling F2): 0 every passage is in the new index,
 * 1 the index could be read and does not hold them, 2 refused or malformed, 4
 * could not check (a missing credential, an unreadable index, an unreachable
 * provider or Postgres).
 */
async function runReembed(context: MigrateContext): Promise<number> {
  const { options, problem } = parseReembedArgs(context.argv);
  if (problem !== null) {
    process.stderr.write(`holo migrate reembed: ${problem}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (options.env === null) {
    process.stderr.write(`${PRODUCTION_REFUSAL}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (options.env !== REEMBED_ENVIRONMENT) {
    // Refuse before any request: not even wrangler.jsonc is read for this name.
    process.stderr.write(`${NON_REHEARSAL_SENTENCE}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (options.provider !== SECOND_PROVIDER) {
    process.stderr.write(
      `holo migrate reembed: '${options.provider}' is not a provider this rebuild can use (only ${SECOND_PROVIDER})\n`
    );
    return MIGRATE_EXIT.refused;
  }
  if (options.into === null) {
    process.stderr.write(
      'holo migrate reembed: --into <index> is required: the rebuild writes a NEW index and never the one it reads\n'
    );
    return MIGRATE_EXIT.refused;
  }
  const apiKey = process.env[OPENAI_KEY_NAME];
  if (apiKey === undefined || apiKey === '') {
    process.stderr.write(`${MISSING_KEY_SENTENCE}\n`);
    return MIGRATE_EXIT.refused;
  }
  if (!options.forcePrimaryFailure) {
    // The rebuild answers a failed parity, and this task cannot see a parity
    // verdict: an operator who has one says so with the flag rather than this
    // command quietly assuming it.
    process.stderr.write(
      'holo migrate reembed: parity with the first provider has not been reported as failed; pass --force-primary-failure to run the rebuild anyway\n'
    );
    return MIGRATE_EXIT.refused;
  }

  try {
    const config =
      options.config === null ? readArchiveConfig() : readArchiveConfig(options.config);
    const target = archiveTarget(REEMBED_ENVIRONMENT, config);
    const report = await rebuildIntoNewIndex(target, {
      provider: SECOND_PROVIDER,
      newIndex: options.into,
      apiKey,
      print: context.json ? () => {} : (line: string) => process.stdout.write(`${line}\n`),
    });
    if (context.json) {
      process.stdout.write(
        `${JSON.stringify({
          archive: target.label,
          index: report.indexName,
          dimensions: report.dimensions,
          passages: report.passages,
          rebuilt: report.rebuilt,
          missing: report.missing,
          extra: report.extra,
          local_fleet_embedding_calls: report.localFleetEmbeddingCalls,
          exit_code: report.exitCode,
        })}\n`
      );
    }
    return report.exitCode;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = (error as { code?: unknown }).code;
    const exitCode =
      code === 'CF_API_AUTH' || code === 'CF_API_UNAVAILABLE'
        ? MIGRATE_EXIT.couldNotCheck
        : MIGRATE_EXIT.notDone;
    const resolved = isMigrateFailure(error) ? error.exitCode : exitCode;
    if (message.startsWith('holo migrate reembed: ')) {
      // The rebuild's own sentences already name this command; printing rather
      // than rethrowing is what keeps the operator from reading the prefix twice.
      process.stderr.write(`${message}\n`);
      return resolved;
    }
    throw new MigrateError(message, resolved);
  }
}

/** What `holo migrate writers` reads from its own arguments. */
type WritersOptions = {
  /** `--source`: the reader's shape, defaulting to the old system over SSH. */
  source: string | undefined;
  /** `--watch`: the window in whole seconds. */
  watchSeconds: number;
};

/**
 * Parse `writers`' flags.
 *
 * A malformed request is refused with the group's own exit code (2) and a
 * sentence naming what is missing; the window is never silently defaulted when
 * the operator typed something else.
 */
function parseWritersArgs(argv: readonly string[]): WritersOptions {
  let source: string | undefined;
  let watchSeconds = DEFAULT_WATCH_SECONDS;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--source' || token === '--watch') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new MigrateError(
          `malformed request: ${token} needs a value (writers: --source <spec>, --watch <seconds>)`,
          MIGRATE_EXIT.refused
        );
      }
      if (token === '--source') {
        source = value;
      } else {
        const seconds = Number(value);
        if (!Number.isInteger(seconds) || seconds < 1) {
          throw new MigrateError(
            `malformed --watch '${value}': a window is a whole number of seconds, 1 or more`,
            MIGRATE_EXIT.refused
          );
        }
        watchSeconds = seconds;
      }
      index += 1;
      continue;
    }
    throw new MigrateError(
      `malformed request: writers does not know '${token}' (writers: --source <spec>, --watch <seconds>)`,
      MIGRATE_EXIT.refused
    );
  }

  return { source, watchSeconds };
}

/**
 * `holo migrate writers [--source <spec>] [--watch <seconds>]`.
 *
 * Reads the source twice across the window and answers with the rows changed,
 * the process that changed them and the jobs it wrote. Exit 3 while anything
 * writes, 0 when nothing did, 4 when the old system could not be reached — the
 * number comes from the error's own `exitCode`, never from the wording.
 */
async function runWriters(context: MigrateContext): Promise<number> {
  const options = parseWritersArgs(context.argv);
  const source = await openSource(options.source);
  try {
    const report = await findWriters(source, { watchSeconds: options.watchSeconds });
    const text = context.json
      ? `${JSON.stringify(reportJson(report))}\n`
      : `${describeReport(report).join('\n')}\n`;
    process.stdout.write(text);
    return report.writing ? MIGRATE_EXIT.writing : MIGRATE_EXIT.ok;
  } finally {
    await source.close();
  }
}

/** The usage block, printed on `holo migrate`, `holo migrate --help` and a refusal. */
export function migrateUsageLines(): string[] {
  const lines = ['holo migrate — read the old system before anything moves.', ''];
  for (const command of MIGRATE_SUBCOMMANDS) lines.push(`  ${command.name} — ${command.summary}`);
  lines.push('');
  lines.push(
    "Every read runs inside a read-only transaction on the old system, so Postgres itself refuses a write: 'cannot execute INSERT in a read-only transaction'."
  );
  lines.push(
    'reads only: the old system’s Postgres over ssh://holocron (or the snapshot or URL a subcommand names)'
  );
  lines.push(
    'writes: nothing on the old system; a subcommand writes only inside the run directory it names'
  );
  return lines;
}

/** The names a refusal lists, so the operator sees what does exist. */
function knownSubcommands(): string {
  return MIGRATE_SUBCOMMANDS.map((command) => command.name).join(', ');
}

/** Remove the group's own `--json` and report whether it was asked for. */
function splitJson(argv: readonly string[]): { argv: string[]; json: boolean } {
  const rest: string[] = [];
  let json = false;
  for (const token of argv) {
    if (token === '--json') json = true;
    else rest.push(token);
  }
  return { argv: rest, json };
}

/**
 * Run the `holo migrate` group and return the process exit code.
 *
 * The caller — `holo.ts` `main()` — exits with this number; nothing here calls
 * `process.exit`, so the group is testable and a signal path still unwinds.
 */
export async function runMigrateGroup(argv: readonly string[]): Promise<number> {
  const { argv: args, json } = splitJson(argv);
  const first = args[0];

  if (first === undefined || first === '--help' || first === '-h' || first === 'help') {
    const help = first === '--help' || first === '-h' || first === 'help';
    for (const line of migrateUsageLines()) process.stderr.write(`${line}\n`);
    return help ? MIGRATE_EXIT.ok : MIGRATE_EXIT.refused;
  }

  const command = MIGRATE_SUBCOMMANDS.find((entry) => entry.name === first);
  if (command === undefined) {
    process.stderr.write(
      `holo migrate: unknown subcommand '${first}'. Known: ${knownSubcommands()}.\n`
    );
    for (const line of migrateUsageLines()) process.stderr.write(`${line}\n`);
    return MIGRATE_EXIT.refused;
  }

  try {
    return await command.run({ argv: args.slice(1), json });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // A subcommand may carry a sentence MOVE-011 already wrote in the group's own
    // words — `holo migrate: production is never read …` — so the group's prefix is
    // added only when the message does not already name the group.
    process.stderr.write(
      message.startsWith('holo migrate: ') ? `${message}\n` : `holo migrate: ${message}\n`
    );
    return isMigrateFailure(error) ? error.exitCode : MIGRATE_EXIT.notDone;
  }
}
