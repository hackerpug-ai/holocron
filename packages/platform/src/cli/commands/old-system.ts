import { parseArgs } from 'node:util';
import { z } from 'zod';
import { resolveRequiredDatabaseTarget } from '../../db/connection.ts';
import { loadScopedKeysFromEnv } from '../../http/middleware/scoped-key.ts';
import { ArchiveError } from '../../migrate/archive-journal.ts';
import { MIGRATE_EXIT } from '../../migrate/source.ts';
import {
  pauseOldSystem,
  prepareOldSystem,
  readOldSystemStatus,
  resumeOldSystem,
} from '../../way-back/old-system-pause.ts';
import { safeIdentifier } from '../../way-back/revoked-keys.ts';
import { verifyInForce } from '../../way-back/verify-in-force.ts';

const usage = `holo old-system prepare|pause|resume|status [--json]
holo old-system verify --collection <dir> --door <origin> [--json]
Set DATABASE_URL to a local PostgreSQL database. Verify also requires HOLO_KEY_RN.`;
const verbSchema = z.enum(['prepare', 'pause', 'resume', 'status', 'verify']);

function localTarget() {
  const {
    databaseUrl,
    databaseTarget: { host, database, effective_port },
  } = resolveRequiredDatabaseTarget();
  const url = new URL(databaseUrl);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(host) ||
    url.hash ||
    !/^\/[A-Za-z0-9_.-]+$/.test(url.pathname) ||
    [...url.searchParams.keys()].some(
      (key) => !['sslmode', 'connect_timeout', 'application_name'].includes(key)
    )
  )
    return;
  // Bound only the operator's connection. A failed lock acquisition rolls the
  // whole transaction back, freeing writers queued behind this switch.
  url.searchParams.set('lock_timeout', '3000');
  const secrets = Object.values(loadScopedKeysFromEnv());
  return {
    url: url.href,
    database: safeIdentifier(`${host}:${effective_port}/${database}`, databaseUrl, secrets),
    secrets,
  };
}

async function output(text: string, code: number) {
  return new Promise<number>((resolve) => {
    process.stdout.write(`${text}\n`, (error) =>
      resolve(error ? MIGRATE_EXIT.couldNotCheck : code)
    );
  });
}

export async function runOldSystemGroup(argv: readonly string[]): Promise<number> {
  const json = argv.includes('--json');
  const failure = (error: string, code: number = MIGRATE_EXIT.refused) =>
    output(json ? JSON.stringify({ error }) : error, code);
  if (argv.length <= 2 && ['-h', '--help'].includes(argv.at(-1) ?? ''))
    return output(usage, MIGRATE_EXIT.ok);
  let target: ReturnType<typeof localTarget>;
  let verb: z.infer<typeof verbSchema>;
  let verification: { door: string; collectionDir: string; doorKey: string } | undefined;
  try {
    verb = verbSchema.parse(argv[0]);
    const parsed = parseArgs({
      args: argv.slice(1),
      tokens: true,
      options: {
        json: { type: 'boolean' },
        collection: { type: 'string' },
        door: { type: 'string' },
      },
    });
    if (parsed.tokens.length !== Number(json) + (verb === 'verify' ? 2 : 0)) return failure(usage);
    if (verb === 'verify') {
      const { collection, door } = parsed.values;
      const doorKey = process.env.HOLO_KEY_RN;
      if (!collection?.trim() || collection.startsWith('-') || !door || !doorKey?.trim())
        return failure(usage);
      verification = { collectionDir: collection, door, doorKey };
    }
  } catch {
    return failure(usage);
  }
  try {
    target = localTarget();
  } catch {
    target = undefined;
  }
  if (!target) return failure('DATABASE_URL must name a local PostgreSQL database.');
  const { url, database, secrets } = target;
  try {
    if (verb === 'verify') {
      if (!verification) return failure(usage);
      const report = await verifyInForce({ ...verification, databaseUrl: url });
      const withdrawals = report.checked.filter((item) => item.kind === 'withdrawal').length;
      const revocations = report.checked.length - withdrawals;
      const lines = report.checked.map((item) =>
        [item.kind, item.label, item.subjectId, item.state.replaceAll('_', ' '), item.found].join(
          '  '
        )
      );
      if (report.reason) lines.push(report.reason);
      lines.push(
        `${withdrawals} withdrawals, ${revocations} revocations. Verdict ${report.verdict.replaceAll('_', ' ')}.`
      );
      const exit = {
        in_force: MIGRATE_EXIT.ok,
        not_in_force: MIGRATE_EXIT.notDone,
        could_not_check: MIGRATE_EXIT.couldNotCheck,
      };
      return output(
        json ? JSON.stringify({ ...report, withdrawals, revocations }) : lines.join('\n'),
        exit[report.verdict]
      );
    }
    const result =
      verb === 'status'
        ? await readOldSystemStatus(url, secrets)
        : {
            ...(await {
              prepare: prepareOldSystem,
              pause: pauseOldSystem,
              resume: resumeOldSystem,
            }[verb](url)),
            revokedKeys: undefined,
          };
    const text = [
      database,
      result.prepared ? `prepared (${result.systemId})` : 'unprepared',
      result.paused ? `paused since ${result.pausedAt}` : 'not paused',
    ].join('  ');
    const lines = [text];
    if (result.revokedKeys) {
      for (const key of result.revokedKeys)
        lines.push(`${key.name}  ${key.revokedAt}  ${key.refused ? 'refused' : 'not refused'}`);
      lines.push(`${result.revokedKeys.length} revoked keys`);
    }
    return output(
      json ? JSON.stringify({ database, ...result }) : lines.join('\n'),
      MIGRATE_EXIT.ok
    );
  } catch (error) {
    if (error instanceof ArchiveError) return failure(error.message);
    if (error instanceof Error && 'code' in error && error.code === '55P03') {
      return failure(
        `LOCK_TIMEOUT on ${database}. Wait for the active transaction to finish and retry.`,
        MIGRATE_EXIT.couldNotCheck
      );
    }
    if (error instanceof Error && error.message.startsWith('Old system is not prepared.')) {
      return failure(`${database} is not prepared. Run holo old-system prepare first.`);
    }
    return failure(
      `Could not complete ${verb} on ${database}. Check PostgreSQL and the way-back tables.`,
      MIGRATE_EXIT.couldNotCheck
    );
  }
}
