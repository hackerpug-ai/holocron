import { MIGRATE_EXIT } from '../source.ts';

export const WAY_BACK_STEPS = [
  {
    name: 'journal',
    sentence:
      'Confirm the archive is the truth and has an open journal window matching the restored copy.',
  },
  {
    name: 'pause',
    sentence:
      'Pause writes at both doors and check that each gives the moving message while reads still work.',
  },
  {
    name: 'collect',
    sentence: 'Collect the whole journal and its files or name the missing class of changes.',
  },
  {
    name: 'reconcile',
    sentence: 'Apply the changes together on the restored copy and keep the versions they replace.',
  },
  {
    name: 'verify',
    sentence:
      'Compare the copy with the collection and check every withdrawal and revoked key by name at the old system’s own door.',
  },
  {
    name: 'authority',
    sentence:
      'Name the old system the truth and open it for writes while archive writes stay paused.',
  },
] as const;

export type WayBackStep = (typeof WAY_BACK_STEPS)[number];
export function stepLine(step: WayBackStep) {
  return `${WAY_BACK_STEPS.indexOf(step) + 1}. ${step.name} — ${step.sentence}`;
}

export const rollBackUsage = 'holo migrate roll-back --old <dir> (--env <name> | --local) [--json]';
export const collectionNotice =
  'Each completed collection stays under <old>/way-back/<window> even if a later step fails. Keep these copies private because they contain documents, share tokens and key hashes. Remove the collection directories once the return is verified and you no longer need them for recovery or review. Keep transcript.json for retries.';
const guide = {
  steps: WAY_BACK_STEPS,
  kept: 'Saved and updated documents, figure files and their bytes, shares, withdrawals, key revocations and delivered research documents with their sources and figures come back.',
  not_kept:
    'Research requests, delivery records and chats do not come back. Meaning search on returned text waits for the old system to rebuild it.',
  failure:
    'If a step fails before authority changes, the archive stays the truth. Both doors return to their previous state. If a door cannot reopen, follow the command shown. Fix the cause and rerun the same command. After authority changes, rerun to finish opening the old door. Keep archive writes paused.',
  command: rollBackUsage,
  collections: collectionNotice,
  requirements:
    'Use a restored copy and a non-production archive. Set HOLO_ARCHIVE_KEY with archive:read and archive:write. For --local set HOLO_ARCHIVE_PERSIST_TO and run the local archive door.',
  separate_commands: [
    'holo archive journal-start',
    'holo archive pause',
    'holo archive collect',
    'holo old-system pause',
    'holo old-system verify',
    'holo old-system resume',
  ],
};

export function printWayBack(argv: readonly string[], json: boolean) {
  if (argv.length) {
    const error = 'Usage: holo migrate way-back [--json]';
    process.stderr.write(`${json ? JSON.stringify({ error }) : error}\n`);
    return MIGRATE_EXIT.refused;
  }
  const text = json
    ? JSON.stringify(guide)
    : [
        ...guide.steps.map(stepLine),
        '',
        guide.kept,
        guide.not_kept,
        guide.failure,
        guide.collections,
        '',
        guide.command,
        guide.requirements,
        '',
        'Separate commands (reconcile and authority run only through roll-back)',
        ...guide.separate_commands,
      ].join('\n');
  process.stdout.write(`${text}\n`);
  return MIGRATE_EXIT.ok;
}
