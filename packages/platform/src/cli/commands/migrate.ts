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
import { runExportCommand } from '../../migrate/export.ts';
import { runRehearseCommand } from '../../migrate/rehearse.ts';
import { isMigrateFailure, MIGRATE_EXIT } from '../../migrate/source.ts';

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
    // A subcommand may carry a sentence MOVE-011 already wrote in the group's own
    // words — `holo migrate: production is never read …` — so the group's prefix is
    // added only when the message does not already name the group.
    process.stderr.write(
      message.startsWith('holo migrate: ') ? `${message}\n` : `holo migrate: ${message}\n`
    );
    return isMigrateFailure(error) ? error.exitCode : MIGRATE_EXIT.notDone;
  }
}
