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
import {
  readKnownAnswerFile,
  reportJson,
  reportLines,
  runKnownAnswerSearches,
} from '../../migrate/known-answers.ts';
import { isMigrateFailure, MIGRATE_EXIT, MigrateError } from '../../migrate/source.ts';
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
function flagValue(argv: readonly string[], flag: SearchesFlag): string {
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] as string;
    if (token === flag) {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new MigrateError(
          `${flag} needs a value — no search was run. Pass ${flag} <value> to holo migrate searches.`,
          MIGRATE_EXIT.refused
        );
      }
      return value;
    }
    if (token.startsWith(`${flag}=`)) {
      const value = token.slice(flag.length + 1);
      if (value === '') {
        throw new MigrateError(
          `${flag} needs a value — no search was run. Pass ${flag} <value> to holo migrate searches.`,
          MIGRATE_EXIT.refused
        );
      }
      return value;
    }
  }
  throw new MigrateError(
    `${flag} is required — no search was run. Pass ${flag} <value> to holo migrate searches.`,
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
  const run = await runKnownAnswerSearches({ snapshot, env, searches: entries });

  if (context.json) {
    process.stdout.write(`${JSON.stringify(reportJson(run), null, 2)}\n`);
  } else {
    for (const line of reportLines(run)) process.stdout.write(`${line}\n`);
  }

  return run.passed ? MIGRATE_EXIT.ok : MIGRATE_EXIT.notDone;
}

/**
 * The group's subcommand table.
 *
 * MOVE-010 creates it empty. Inventory (MOVE-001), blobs (MOVE-002), writers
 * (MOVE-003), snapshot (MOVE-004), export and rehearse (MOVE-005), parity
 * (MOVE-006), searches (MOVE-007), delta-time (MOVE-008), the LOAD reset
 * (LOAD-001), vectors (LOAD-005) and reembed (LOAD-006) each add one entry here
 * and keep the others.
 */
export const MIGRATE_SUBCOMMANDS: MigrateSubcommand[] = [
  {
    name: 'searches',
    summary:
      "run the operator's known-answer searches on the new archive and on the old system, and say which found their document",
    run: runSearches,
  },
];

/** The usage block, printed on `holo migrate`, `holo migrate --help` and a refusal. */
export function migrateUsageLines(): string[] {
  const lines = ['holo migrate — read the old system before anything moves.', ''];
  if (MIGRATE_SUBCOMMANDS.length === 0) {
    lines.push('  (no subcommands registered yet)');
  } else {
    for (const command of MIGRATE_SUBCOMMANDS) lines.push(`  ${command.name} — ${command.summary}`);
  }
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
  if (MIGRATE_SUBCOMMANDS.length === 0) return '(none registered)';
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
    process.stderr.write(`holo migrate: ${message}\n`);
    return isMigrateFailure(error) ? error.exitCode : MIGRATE_EXIT.notDone;
  }
}
