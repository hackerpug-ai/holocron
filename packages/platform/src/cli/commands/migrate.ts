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

import { archiveTarget, readArchiveConfig } from '../../migrate/load/cf-api.ts';
import { resetArchive } from '../../migrate/load/reset.ts';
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
    name: 'reset',
    summary:
      'empty the rehearsal archive again, so a load run can start twice (--env rehearsal only).',
    run: runReset,
  },
];

/** The one environment a reset may empty. Every other name is refused. */
const RESET_ENVIRONMENT = 'rehearsal';

/**
 * MOVE-011's sentence for a call with no `--env`. It is repeated here rather
 * than imported because that task's `destination.ts` is landed separately and
 * the wording is the contract, not the module.
 */
const PRODUCTION_SENTENCE =
  'holo migrate: production is never read or written by a rehearsal command; pass --env <rehearsal stack>';

/** The refusal gate step 8 asserts, printed before any request is built. */
export const RESET_REFUSAL = 'holo migrate reset: only the rehearsal archive can be emptied';

/** A count as a person reads it: thousands separators, `0` stays `0`. */
function humanCount(count: number): string {
  return count.toLocaleString('en-US');
}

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
    process.stderr.write(`${PRODUCTION_SENTENCE}\n`);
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
        `rehearsal archive emptied: documents ${humanCount(counts.documents)}, passages ${humanCount(
          counts.passages
        )}, file objects ${humanCount(counts.fileObjects)}, vectors ${humanCount(counts.vectors)}\n`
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
