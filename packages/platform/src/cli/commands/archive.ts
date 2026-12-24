import { parseArgs } from 'node:util';
import {
  ArchiveError,
  type ArchiveStatus,
  collectJournal,
  pauseArchive,
  readArchiveStatus,
  resumeArchive,
  startJournal,
} from '../../migrate/archive-journal.ts';
import { MIGRATE_EXIT } from '../../migrate/source.ts';
import { type ShareTarget, shareEnvironments } from '../../web/share-state.ts';

const usage = `holo archive <verb> (--env <name> | --local) [--json]
  journal-start [--replace <window id>]  Start after the last journal entry
  pause                                 Stop archive writes
  resume                                Allow writes and keep the window
  status                                Show the window and its counts
  collect --out <new directory>         Check and export a paused window
Use HOLO_ARCHIVE_PERSIST_TO with --local. Production is refused.`;

function options(argv: readonly string[]) {
  const [verb, ...args] = argv;
  const parsed = parseArgs({
    args,
    tokens: true,
    options: {
      local: { type: 'boolean' },
      env: { type: 'string' },
      json: { type: 'boolean' },
      replace: { type: 'string' },
      out: { type: 'string' },
    },
  });
  const names = new Set(parsed.tokens.map((t) => (t.kind === 'option' ? t.name : null)));
  const flags = parsed.values;
  if (
    names.has(null) ||
    names.size !== parsed.tokens.length ||
    !!flags.local === (flags.env !== undefined) ||
    (flags.replace !== undefined && (verb !== 'journal-start' || !flags.replace.trim())) ||
    (flags.out !== undefined && (verb !== 'collect' || !flags.out.trim()))
  )
    return;
  let target: ShareTarget;
  if (flags.local) {
    const persistTo = process.env.HOLO_ARCHIVE_PERSIST_TO;
    if (!persistTo?.trim()) return;
    target = { persistTo };
  } else {
    if (!flags.env || !shareEnvironments().includes(flags.env)) return;
    target = { env: flags.env };
  }
  return { verb, target, ...flags };
}

function describeStatus(state: ArchiveStatus) {
  return [
    state.pausedAt ? `paused since ${state.pausedAt}` : 'live',
    state.windowId
      ? `window ${state.windowId} started ${state.windowStartedAt} at seq ${state.startSeq}`
      : 'no window',
    `last seq ${state.lastSeq}`,
    ...Object.entries(state.counts).map(([key, n]) => `${key} ${n}`),
  ].join('\n');
}

async function execute(input: NonNullable<ReturnType<typeof options>>) {
  const { verb, target, replace } = input;
  switch (verb) {
    case 'journal-start':
      return startJournal(target, { replace });
    case 'pause':
      return pauseArchive(target);
    case 'resume':
      return resumeArchive(target);
    case 'collect': {
      if (!input.out) throw new ArchiveError(usage);
      const { windowId, throughSeq, counts, notReconciled } = await collectJournal(
        target,
        input.out
      );
      return { windowId, throughSeq, counts, notReconciled };
    }
    case 'status':
      return readArchiveStatus(target);
    default:
      throw new ArchiveError(usage);
  }
}

// Never forward arbitrary arguments, schema diagnostics or transport errors.
function write(stream: NodeJS.WriteStream, message: string, code: number): Promise<number> {
  const secret = process.env.CLOUDFLARE_API_TOKEN;
  const text = secret ? message.replaceAll(secret, '[redacted]') : message;
  return new Promise((resolve) =>
    stream.write(`${text}\n`, (error) => resolve(error ? MIGRATE_EXIT.couldNotCheck : code))
  );
}

export async function runArchiveGroup(argv: readonly string[]): Promise<number> {
  if (argv.length === 1 && (argv[0] === '--help' || argv[0] === '-h'))
    return write(process.stdout, usage, MIGRATE_EXIT.ok);
  let input: ReturnType<typeof options>;
  try {
    input = options(argv);
  } catch {
    input = undefined;
  }
  if (!input) return write(process.stderr, usage, MIGRATE_EXIT.refused);
  try {
    const result = await execute(input);
    return write(
      process.stdout,
      input.json
        ? JSON.stringify(result)
        : 'throughSeq' in result
          ? `Collected ${result.counts.journal} journal rows through seq ${result.throughSeq} for window ${result.windowId}.`
          : describeStatus(result),
      MIGRATE_EXIT.ok
    );
  } catch (error) {
    const known = error instanceof ArchiveError;
    const message = known
      ? error.message
      : 'Could not access archive. Check D1, R2 and local permissions.';
    return write(
      process.stderr,
      `holo archive: ${message}`,
      known ? error.exitCode : MIGRATE_EXIT.couldNotCheck
    );
  }
}
