import { parseArgs } from 'node:util';
import { z } from 'zod';
import { resolveRequiredDatabaseTarget } from '../../db/connection.ts';
import { loadScopedKeysFromEnv } from '../../http/middleware/scoped-key.ts';
import { MIGRATE_EXIT } from '../../migrate/source.ts';
import {
  pauseOldSystem,
  prepareOldSystem,
  readOldSystemStatus,
  resumeOldSystem,
} from '../../way-back/old-system-pause.ts';
import { safeLabel } from '../../way-back/revoked-keys.ts';

const usage = `holo old-system prepare|pause|resume|status [--json]
Set DATABASE_URL to a local PostgreSQL database.`;
const verbSchema = z.enum(['prepare', 'pause', 'resume', 'status']);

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
    database: safeLabel(`${host}:${effective_port}/${database}`, databaseUrl, secrets),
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
  let target;
  let verb;
  try {
    verb = verbSchema.parse(argv[0]);
    const parsed = parseArgs({
      args: argv.slice(1),
      tokens: true,
      options: { json: { type: 'boolean' } },
    });
    if (parsed.tokens.length !== Number(json)) return failure(usage);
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
