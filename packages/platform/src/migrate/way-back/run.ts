import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { doorUrl, readArchiveConfig } from '../../cli/commands/clients.ts';
import { createSql } from '../../db/client.ts';
import {
  archiveRefusal,
  pauseOldSystem,
  resumeOldSystem,
} from '../../way-back/old-system-pause.ts';
import { safeIdentifier } from '../../way-back/revoked-keys.ts';
import { verifyInForce } from '../../way-back/verify-in-force.ts';
import { namedArchives, type ShareTarget } from '../../web/share-state.ts';
import {
  ArchiveError,
  collectJournal,
  openCollection,
  pauseArchive,
  readArchiveStatus,
  resumeArchive,
} from '../archive-journal.ts';
import { DoorRefusedError, openDoor } from '../known-answers.ts';
import { ClusterRefusedError, pgTool } from '../local-cluster.ts';
import { MIGRATE_EXIT, MigrateError } from '../source.ts';
import { startOldDoor } from './old-door.ts';
import {
  type OldSide,
  openOldSide,
  readServingSide,
  requireOpenCopy,
  setServingSide,
} from './old-side.ts';
import { type Collection, reconcile } from './reconcile.ts';
import {
  collectionNotice,
  rollBackUsage,
  stepLine,
  WAY_BACK_STEPS,
  type WayBackStep,
} from './steps.ts';
import { compareWithCollection } from './verify.ts';

type Door = { url: string; key: string; name: 'archive' | 'old system' };
type Input = { dir: string; target: ShareTarget; archive: Door };
const usage = `${rollBackUsage}. Use a restored copy and a non-production archive. Set HOLO_ARCHIVE_KEY with archive:read and archive:write and, for --local, HOLO_ARCHIVE_PERSIST_TO.`;

function options(argv: readonly string[]): Input | undefined {
  const { values, tokens } = parseArgs({
    args: [...argv],
    tokens: true,
    options: { old: { type: 'string' }, env: { type: 'string' }, local: { type: 'boolean' } },
  });
  const key = process.env.HOLO_ARCHIVE_KEY?.trim();
  if (
    !key ||
    !values.old?.trim() ||
    tokens.length !== 2 ||
    !!values.local === (values.env !== undefined)
  )
    return;
  const config = readArchiveConfig();
  let target: ShareTarget;
  let url: string;
  if (values.local) {
    const path = process.env.HOLO_ARCHIVE_PERSIST_TO;
    if (!path?.trim()) return;
    target = { persistTo: resolve(path) };
    url = doorUrl({ kind: 'local' }, config);
  } else {
    const name = values.env;
    if (!name || !namedArchives().some((entry) => entry.label === name)) return;
    target = { env: name };
    url = doorUrl({ kind: 'environment', name }, config);
    const address = new URL(url);
    if (
      address.protocol !== 'https:' ||
      address.origin === new URL(doorUrl({ kind: 'production' }, config)).origin
    )
      return;
  }
  return { dir: resolve(values.old), target, archive: { name: 'archive', url, key } };
}

// Only messages constructed here may reach the terminal or the transcript.
class Stop extends Error {
  constructor(
    message: string,
    readonly code: number = MIGRATE_EXIT.notDone
  ) {
    super(message);
  }
}

const moving = archiveRefusal(new Error('ARCHIVE_PAUSED'))?.body;
const refusal = z.object({ code: z.string(), message: z.string() });
async function probe(door: Door, preflight = false) {
  const denied = new Stop(
    `The ${door.name} key needs archive:read and archive:write.`,
    preflight ? MIGRATE_EXIT.refused : MIGRATE_EXIT.notDone
  );
  const unreadable = new Stop(
    `Could not check the ${door.name} door.`,
    preflight ? MIGRATE_EXIT.couldNotCheck : MIGRATE_EXIT.notDone
  );
  try {
    const { client } = await openDoor(door.url, door.key);
    try {
      const ask = async (name: string, args: Record<string, unknown>) => {
        const result = await client.request(
          { method: 'tools/call', params: { name, arguments: args } },
          CallToolResultSchema
        );
        if (!result.isError) return { data: result.structuredContent };
        const first = result.content[0];
        if (first?.type !== 'text') throw unreadable;
        const error = refusal.parse(JSON.parse(first.text));
        if (error.code === 'KEY_SCOPE_MISSING') throw denied;
        return { error };
      };
      const read = await ask('list_documents', { limit: 1 });
      if (!Array.isArray(read.data?.documents)) throw unreadable;
      // No title or body, and a fresh id: an open door answers NOT_FOUND.
      const { error: answer } = await ask('update_document', { documentId: randomUUID() });
      if (!answer) throw unreadable;
      if (answer.code === 'NOT_FOUND') return null;
      if (moving && answer.code === moving.code && answer.message === moving.message)
        return answer.message;
      throw unreadable;
    } finally {
      await client.close();
    }
  } catch (error) {
    if (error instanceof Stop) throw error;
    if (error instanceof DoorRefusedError && error.refusals.length) throw denied;
    throw unreadable;
  }
}

async function closed(door: Door) {
  const message = await probe(door);
  if (!message) throw new Stop(`The ${door.name} door is still open for writes.`);
  return `${door.name} door — ${message}`;
}

const logSchema = z.object({
  window_id: z.uuid(),
  // True means the return must preserve an operator's pause on that door.
  before: z.object({ archive: z.boolean(), old_system: z.boolean() }),
  status: z.enum(['running', 'failed', 'complete']),
  steps: z.array(
    z.object({
      name: z.enum(WAY_BACK_STEPS.map((step) => step.name)),
      line: z.string(),
      recorded_at: z.iso.datetime(),
      details: z.array(z.string()),
    })
  ),
});
type Log = z.infer<typeof logSchema>;
type Report = { code: number; message: string; steps: Log['steps'] };

function writeLog(dir: string, log: Log) {
  const file = join(dir, 'transcript.json');
  const tmp = `${file}.${randomUUID()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(log, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  renameSync(tmp, file);
}

function readLog(dir: string, windowId: string) {
  const file = join(dir, 'transcript.json');
  if (!existsSync(file)) return;
  const log = logSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  if (log.window_id !== windowId || log.steps.some((s, i) => s.name !== WAY_BACK_STEPS[i]?.name))
    throw new Stop('The previous transcript does not match this window.');
  return log;
}

function failure(error: unknown, fallback: string) {
  if (error instanceof Stop) return error;
  if (error instanceof MigrateError && error.sqlState && /^[0-9A-Z]{5}$/.test(error.sqlState))
    return new Stop(`The restored database refused the change (SQLSTATE ${error.sqlState}).`);
  if (error instanceof ArchiveError) {
    if (error.message.startsWith('ARCHIVE_CHANGED') || error.message === 'ARCHIVE_NOT_PAUSED')
      return new Stop('The archive window or pause changed. Check both doors and retry.');
    const kinds = Array.from(
      error.message.matchAll(/missing (asset|client-key|share|content|journal)\b/g),
      (match) => match[1]
    );
    if (kinds.length)
      return new Stop(`Incomplete collection, missing ${[...new Set(kinds)].join(', ')}.`);
  }
  return new Stop(fallback);
}

async function restore(input: Input, copy: OldSide, log: Log) {
  const advice: string[] = [];
  if (!log.before.old_system) {
    try {
      if ((await resumeOldSystem(copy.databaseUrl)).paused) throw new Error();
    } catch {
      advice.push(
        'Could not reopen the old system door. Run holo old-system resume against the copy.'
      );
    }
  }
  if (!log.before.archive) {
    try {
      if ((await resumeArchive(input.target)).pausedAt) throw new Error();
    } catch {
      const flag = 'env' in input.target ? `--env ${input.target.env}` : '--local';
      advice.push(`Could not reopen the archive door. Run holo archive resume ${flag}.`);
    }
  }
  if (!advice.length) log.status = 'failed';
  return advice;
}

type OldDoor = Awaited<ReturnType<typeof startOldDoor>>;
type Print = (line: string) => void;

async function verify(
  copy: OldSide,
  door: OldDoor,
  collection: Collection,
  clean: (value: string) => string
) {
  const { differences } = await compareWithCollection(copy, collection);
  const report = await verifyInForce({
    collectionDir: collection.dir,
    databaseUrl: copy.databaseUrl,
    door: door.origin,
    doorKey: door.keys.rn,
  });
  const checks = report.checked.map((item) =>
    clean(`${item.kind} ${item.label} (${item.subjectId}) ${item.state} — ${item.found}`)
  );
  if (report.reason) checks.push(clean(report.reason));
  for (const item of differences) checks.push(clean(`${item.kind} ${item.id} — ${item.found}`));
  if (differences.length || report.verdict !== 'in_force')
    throw new Stop(
      `Comparison found ${differences.length} differences. Door verdict ${report.verdict}.\n${checks.join('\n')}`
    );
  return checks;
}

async function readReturnState(input: Input, copy: OldSide) {
  const { target, archive } = input;
  const archiveStatus = await readArchiveStatus(target);
  const { windowId } = archiveStatus;
  const serving = await readServingSide(copy);
  if (
    !windowId ||
    archiveStatus.startSeq === null ||
    !archiveStatus.windowStartedAt ||
    serving.windowId !== windowId
  )
    throw new Stop('journal — No matching open archive window on this copy.', MIGRATE_EXIT.refused);
  const paused = await probe(archive, true);
  const state = await requireOpenCopy(copy);
  const finishing = serving.side === 'old-system';
  if (finishing) {
    if (!archiveStatus.pausedAt || !paused)
      throw new Stop(
        'authority — The old system is the truth. Pause the archive before continuing.'
      );
  } else if (Boolean(paused) !== Boolean(archiveStatus.pausedAt)) {
    // A door serving another, already paused archive would also give the
    // moving answer after we paused the selected window.
    throw new Stop(
      'pause — The archive door and the selected window disagree about the pause. Check the target.'
    );
  }
  return { archiveStatus, windowId, serving, state, finishing };
}

async function runSteps(
  input: Input,
  copy: OldSide,
  openOldDoor: () => Promise<OldDoor>,
  checkLock: () => Promise<void>,
  print: Print
): Promise<Report> {
  const { target, archive } = input;
  const beforeStartup = await readReturnState(input, copy);
  const { windowId } = beforeStartup;
  const directory = join(input.dir, 'way-back', windowId);
  for (const path of [join(input.dir, 'way-back'), directory]) {
    const entry = lstatSync(path, { throwIfNoEntry: false });
    if (entry && !entry.isDirectory())
      throw new Stop('journal — Unsafe transcript directory.', MIGRATE_EXIT.refused);
  }
  const prior = readLog(directory, windowId);
  if (beforeStartup.finishing) {
    if (!prior || prior.status === 'complete')
      return {
        code: 0,
        steps: prior?.steps ?? [],
        message: `The old system is already the truth for window ${windowId}. Nothing changed.`,
      };
    if (prior.status !== 'running' || prior.steps.at(-1)?.name !== 'verify')
      throw new Stop(
        'authority — Cannot confirm the interrupted return. Keep archive writes paused.'
      );
  }

  // A completed return only needs the copy and archive authority checks above.
  const door = await openOldDoor();
  // Starting the temporary door may take time while an operator changes the pauses.
  const current = await readReturnState(input, copy);
  const { archiveStatus, serving, state, finishing } = current;
  if (
    current.windowId !== windowId ||
    serving.side !== beforeStartup.serving.side ||
    serving.changedAt !== beforeStartup.serving.changedAt
  )
    throw new Stop(
      'Window or serving side changed during old system door startup. Retry the return.'
    );
  const old: Door = { name: 'old system', url: `${door.origin}/mcp`, key: door.keys.mcp };
  const log: Log =
    finishing && prior
      ? prior
      : {
          window_id: windowId,
          status: 'running',
          steps: [],
          before:
            prior?.status === 'running'
              ? {
                  archive:
                    prior.before.archive ||
                    (archiveStatus.pausedAt !== null &&
                      archiveStatus.pausedAt !== beforeStartup.archiveStatus.pausedAt),
                  old_system:
                    prior.before.old_system ||
                    (state.paused && state.pausedAt !== beforeStartup.state.pausedAt),
                }
              : { archive: Boolean(archiveStatus.pausedAt), old_system: state.paused },
        };
  const finish = (step: WayBackStep, details: string[]) => {
    const line = stepLine(step);
    log.steps.push({ name: step.name, line, recorded_at: new Date().toISOString(), details });
    if (step.name === 'authority') log.status = 'complete';
    writeLog(directory, log);
    print(line);
    for (const detail of details) print(detail);
  };
  let pauses: { archive: string; old: string } | undefined;
  let collection: Collection | undefined;
  let reconciled: Collection | undefined;
  let verified: Collection | undefined;
  let changed = finishing;
  let attempted = finishing;
  let started = false;
  const secrets = [
    archive.key,
    door.keys.rn,
    door.keys.mcp,
    process.env.CLOUDFLARE_API_TOKEN ?? '',
  ];
  const clean = (text: string) => safeIdentifier(text, copy.databaseUrl, secrets);
  for (const step of WAY_BACK_STEPS) {
    if (finishing && step.name !== 'authority') continue;
    try {
      await checkLock();
      switch (step.name) {
        case 'journal': {
          mkdirSync(directory, { recursive: true, mode: 0o700 });
          finish(step, [`Archive window ${windowId} is open.`]);
          started = true;
          break;
        }
        case 'pause': {
          const archiveState = await pauseArchive(target);
          if (!archiveState.pausedAt || archiveState.windowId !== windowId)
            throw new Stop('Archive window changed or did not pause.');
          const oldState = await pauseOldSystem(copy.databaseUrl);
          if (!oldState.pausedAt) throw new Stop('Old system door is still open.');
          finish(step, [await closed(archive), await closed(old)]);
          pauses = { archive: archiveState.pausedAt, old: oldState.pausedAt };
          break;
        }
        case 'collect': {
          if (!pauses || (await requireOpenCopy(copy)).pausedAt !== pauses.old)
            throw new Stop('The old system pause changed before collection.');
          const name = `collection-${randomUUID()}`;
          const path = join(directory, name);
          await collectJournal(target, path);
          collection = await openCollection(path);
          if (
            collection.manifest.windowId !== windowId ||
            collection.manifest.pausedAt !== pauses.archive
          )
            throw new Stop('Archive window or pause changed.');
          finish(step, [
            `${name} holds ${collection.manifest.counts.journal} journal entries.`,
            collectionNotice,
          ]);
          break;
        }
        case 'reconcile': {
          if (!collection) throw new Stop('Missing collection.');
          const result = await reconcile(copy, collection);
          await checkLock();
          if (!result.ok)
            throw new Stop(
              `Conflicting edits on the old system for ${result.conflicts.map((doc) => clean(doc.id)).join(', ')}. Resolve them and retry.`
            );
          reconciled = collection;
          finish(step, [`${result.waitingForMeaningSearch} documents await meaning search.`]);
          break;
        }
        case 'verify': {
          if (!reconciled) throw new Stop('Reconciliation has not passed.');
          const checks = await verify(copy, door, reconciled, clean);
          verified = reconciled;
          finish(step, checks);
          break;
        }
        case 'authority': {
          if (!changed) {
            if (!verified || !pauses) throw new Stop('Verification has not passed.');
            const { manifest } = verified;
            await closed(archive);
            await closed(old);
            const current = await readArchiveStatus(target);
            const side = await readServingSide(copy).catch(() => {
              throw new Stop('Could not read the serving side on the restored copy.');
            });
            if (
              side.side !== 'archive' ||
              side.windowId !== windowId ||
              current.windowId !== windowId ||
              current.lastSeq !== manifest.throughSeq ||
              current.pausedAt !== manifest.pausedAt ||
              (await requireOpenCopy(copy)).pausedAt !== pauses.old
            )
              throw new Stop('Window, pause or serving side changed. Retry the return.');
            await checkLock();
            attempted = true;
            const result = await setServingSide(copy, 'old-system', windowId);
            if (result.side !== 'old-system' || result.windowId !== windowId)
              throw new Stop('Authority change was not confirmed.');
            changed = true;
          }
          if ((await requireOpenCopy(copy)).paused) await resumeOldSystem(copy.databaseUrl);
          if (await probe(old)) throw new Stop('Old system door is still closed.');
          finish(step, []);
          break;
        }
      }
    } catch (error) {
      const reason = failure(
        error,
        `Could not complete ${step.name} on the restored copy or archive.`
      );
      let message = `${step.name} — ${reason.message}`;
      // The preflight established archive authority. A lost database must not
      // prevent recovery unless setServingSide may have committed without a reply.
      const side = await readServingSide(copy).catch(() => (attempted ? null : serving));
      if (changed || side?.side === 'old-system') {
        message +=
          ' The old system is the truth. Keep the archive paused. Retry roll-back or run holo old-system resume on the copy.';
      } else if (side?.windowId === windowId) {
        message += ' The archive is still the truth.';
        if (started) {
          // The copy may have been unpaused before we started our temporary
          // server. Remove that listener before restoring the two write flags.
          await door.stop();
          const advice = await restore(input, copy, log);
          if (advice.length) message += ` ${advice.join(' ')}`;
          try {
            writeLog(directory, log);
          } catch {
            message += ' Could not save the transcript.';
          }
        }
      } else message += ' Cannot confirm authority. Check both doors before resuming writes.';
      return { code: reason.code, message, steps: log.steps };
    }
  }
  return { code: 0, steps: log.steps, message: 'The old system is the truth again.' };
}

async function execute(input: Input, print: Print) {
  const copy = await openOldSide(input.dir).catch((error) => {
    // Do not stop a cluster another process started. A stale pid file alone
    // is not evidence of an active server; let Postgres handle it at startup.
    if (
      error instanceof ClusterRefusedError &&
      spawnSync(pgTool('pg_ctl'), ['-D', join(input.dir, 'pg'), 'status'], { stdio: 'ignore' })
        .status === 0
    )
      throw new Stop(
        'The snapshot copy already has Postgres running. Check its owner and wait for an active return to finish. Only for a confirmed abandoned copy, run pg_ctl -D "<copy>/pg" -m fast -w stop before retrying.',
        MIGRATE_EXIT.couldNotCheck
      );
    throw error;
  });
  // Hold a session lock on its own connection. Losing it must not reject the
  // caller while the step loop is still restoring the doors.
  const lock = createSql(copy.databaseUrl, { max: 1 });
  let session: Awaited<ReturnType<typeof lock.reserve>> | undefined;
  try {
    // Keep the same backend even if collection outlasts the pool's connection lifetime.
    session = await lock.reserve();
    const [row] = await session`SELECT pg_backend_pid() AS pid,
      pg_try_advisory_lock(hashtext('holo migrate roll-back')) AS held`;
    if (!row?.held)
      throw new Stop('A return is already running on this copy.', MIGRATE_EXIT.refused);
    const checkLock = async () => {
      // Observe the reserved backend from the copy. Its own socket may be gone.
      const held = await copy.sql`SELECT 1 FROM pg_locks
        WHERE pid = ${row.pid} AND locktype = 'advisory' AND granted`.catch(() => null);
      if (!held?.length)
        throw new Stop('Lost the restored database connection or its roll-back lock.');
    };
    let door: OldDoor | undefined;
    const openOldDoor = async () => {
      door = await startOldDoor(copy);
      return door;
    };
    try {
      return await runSteps(input, copy, openOldDoor, checkLock, print);
    } finally {
      await door?.stop();
    }
  } finally {
    try {
      session?.release();
      await lock.end({ timeout: 5 });
    } finally {
      await copy.close();
    }
  }
}

export async function runRollBackCommand(argv: readonly string[], json: boolean) {
  let input: Input | undefined;
  try {
    input = options(argv);
  } catch {
    /* Parser diagnostics may quote a credential. */
  }
  let result: Report;
  try {
    if (!input) throw new Stop(usage, MIGRATE_EXIT.refused);
    if (!import.meta.main && existsSync(join(input.dir, 'pg'))) {
      // Give the snapshot a single owner from before openOldSide starts
      // Postgres until copy.close finishes. Only the CLI holds the pipe open.
      const owner = spawn(
        process.execPath,
        [import.meta.filename, ...argv, ...(json ? ['--json'] : [])],
        {
          // A terminal hangup or group kill must leave the owner alive to
          // observe EOF and shut down its private Postgres.
          detached: true,
          stdio: ['pipe', 'inherit', 'inherit'],
        }
      );
      const [code] = await once(owner, 'close');
      return typeof code === 'number' ? code : MIGRATE_EXIT.couldNotCheck;
    }
    result = await execute(input, (line) => {
      if (!json) process.stdout.write(`${line}\n`);
    });
  } catch (error) {
    const refused = error instanceof MigrateError && error.exitCode === MIGRATE_EXIT.refused;
    const reason =
      error instanceof Stop
        ? error
        : refused
          ? new Stop('Use a directory made by restoreOldSide.', MIGRATE_EXIT.refused)
          : new Stop(
              'Could not read the restored copy, archive or previous transcript.',
              MIGRATE_EXIT.couldNotCheck
            );
    result = { code: reason.code, message: reason.message, steps: [] };
  }
  const { code, message, steps } = result;
  const ok = code === MIGRATE_EXIT.ok;
  const stream = ok ? process.stdout : process.stderr;
  const text = json ? JSON.stringify({ ok, message, steps }) : message;
  return new Promise<number>((resolve) =>
    stream.write(`${text}\n`, (error) => resolve(error ? MIGRATE_EXIT.couldNotCheck : code))
  );
}

if (import.meta.main) {
  // SIGKILL cannot run the CLI's finally blocks. On EOF this owner exits
  // normally, invoking startCluster's own synchronous exit hook even during
  // startup or after the temporary HTTP listener has been stopped.
  process.stdin.once('end', () => process.exit(MIGRATE_EXIT.couldNotCheck));
  process.stdin.resume();
  const args = process.argv.slice(2);
  const json = args.at(-1) === '--json';
  process.exit(await runRollBackCommand(json ? args.slice(0, -1) : args, json));
}
