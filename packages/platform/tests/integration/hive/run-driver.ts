/**
 * HIVE-006 — the host side of `holo hive run` and the real commit, run under Bun
 * on the hive's host against a private world's own database.
 *
 * This is not a test file: vitest collects only `*.test.ts`, and `run-host.test.ts`
 * ships this program to the host and runs it there. Its whole point is that AC-3
 * drives the PRODUCT's own `host()` and `commitFinishedRun()` instead of a
 * re-implementation of them, so a green run is evidence about the shipped code.
 *
 *   bun run-driver.ts enqueue                 # stdin: the topic
 *   bun run-driver.ts wait <id> <within>
 *   bun run-driver.ts commit <localRunId>     # stdin: the report
 *
 * `DATABASE_URL` and `FULCRUM_ARCHIVE_URL` come from the world's `hive.env`,
 * which the caller exports before starting this program.
 */
import { consoleIo, host } from '../../../src/cli/commands/hive-run.ts';
import { createSql } from '../../../src/db/client.ts';
import { commitFinishedRun } from '../../../src/hive/commit-run.ts';

const io = consoleIo();

function say(value: unknown): void {
  io.out(JSON.stringify(value));
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function commit(localRunId: string): Promise<number> {
  const databaseUrl = (process.env.DATABASE_URL ?? '').trim();
  if (databaseUrl === '') {
    say({ error: 'database_url_not_set' });
    return 1;
  }
  const report = await io.readStdin();
  const sql = createSql(databaseUrl);
  try {
    const deliveryId = await commitFinishedRun(sql, { localRunId, report });
    say({ deliveryId });
    return 0;
  } catch (error) {
    say({ error: message(error) });
    return 1;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function main(): Promise<number> {
  const command = process.argv[2] ?? '';
  if (command === 'enqueue') {
    return host(['run', '--enqueue', '--json'], io);
  }
  if (command === 'wait') {
    const localRunId = process.argv[3] ?? '';
    const within = process.argv[4] ?? '';
    return host(['run', '--wait', localRunId, '--within', within, '--json'], io);
  }
  if (command === 'commit') {
    return commit(process.argv[3] ?? '');
  }
  say({ error: 'usage', usage: 'enqueue | wait <id> <within> | commit <localRunId>' });
  return 2;
}

process.exitCode = await main();
