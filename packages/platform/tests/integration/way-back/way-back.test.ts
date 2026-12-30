import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { afterEach, aroundAll, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import {
  connectClient,
  createLocalArchive,
} from '../../../../archive/tests/harness/door-harness.ts';
import { holo } from '../../../../archive/tests/harness/holo-cli.ts';
import {
  pauseArchive,
  readArchiveStatus,
  resumeArchive,
  startJournal,
} from '../../../src/migrate/archive-journal.ts';
import { pgTool } from '../../../src/migrate/local-cluster.ts';
import { takeSnapshot } from '../../../src/migrate/snapshot.ts';
import { startOldDoor } from '../../../src/migrate/way-back/old-door.ts';
import {
  type OldSide,
  openOldSide,
  readServingSide,
  restoreOldSide,
  setServingSide,
} from '../../../src/migrate/way-back/old-side.ts';
import { WAY_BACK_STEPS } from '../../../src/migrate/way-back/steps.ts';
import { pauseOldSystem, readOldSystemState } from '../../../src/way-back/old-system-pause.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { createSuiteOutcomeTracker } from './fixture-evidence.ts';
import { type RollbackWorld, withRollbackWorld } from './harness.ts';
import { call, moving } from './old-system/service.ts';

requirePlatformIt('AWB-003');
const root = resolve(import.meta.dirname, '../../../../..');
const timeout = 300_000;
const ambient = new URL('postgres://operator@127.0.0.1:9/unused');
ambient.password = randomUUID();
let world: RollbackWorld;

function recordDir(dir: string) {
  return join(dir, 'way-back', world.windowId);
}
function transcript(dir: string) {
  return readFileSync(join(recordDir(dir), 'transcript.json'), 'utf8');
}
function privateOutput(text: string) {
  for (const secret of [
    ambient.password,
    world.key,
    world.revokedKey,
    world.savedToken,
    world.withdrawnToken,
    createHash('sha256').update(world.revokedKey).digest('hex'),
  ])
    expect(text.includes(secret), 'secret exposed').toBe(false);
}
function run(dir: string, flags = ['--local'], key = world.key, persistTo = world.persistTo) {
  const result = holo(['migrate', 'roll-back', '--old', dir, ...flags], {
    persistTo,
    env: { HOLO_ARCHIVE_KEY: key, DATABASE_URL: ambient.href },
  });
  const output = result.stdout + result.stderr;
  privateOutput(output);
  return { ...result, output };
}
async function state(
  copy: OldSide,
  side: 'old-system' | 'archive',
  oldPaused = false,
  archivePaused = false
) {
  expect(await readServingSide(copy)).toMatchObject({ side, windowId: world.windowId });
  expect((await readOldSystemState(copy.databaseUrl)).paused).toBe(oldPaused);
  expect(Boolean((await readArchiveStatus({ persistTo: world.persistTo })).pausedAt)).toBe(
    archivePaused
  );
}

describe('rollback suite', () => {
  let suiteOutcome = createSuiteOutcomeTracker();
  aroundAll(async (runSuite) => {
    suiteOutcome = createSuiteOutcomeTracker();
    await withRollbackWorld(
      async (made) => {
        world = made;
        await runSuite();
      },
      { getTestOutcome: () => suiteOutcome.status() }
    );
  }, 1_800_000);

  beforeEach(async () => {
    await resumeArchive({ persistTo: world.persistTo });
  });

  afterEach(({ task }) => {
    suiteOutcome.recordTaskState(task.result?.state);
  });

  it(
    'AC-2 runs the printed steps, names each verified change and leaves only the old door writable',
    async () => {
      await world.withCopy(async (copy, dir) => {
        const expected = holo(['migrate', 'way-back']).stdout.match(/^\d+\. .+$/gm);
        const result = run(dir);
        expect(result.status, result.output).toBe(0);
        expect(result.stdout.match(/^\d+\. .+$/gm)).toEqual(expected);
        expect(result.stdout).toContain(moving.message);
        expect(result.stdout).toMatch(/withdrawal.*Withdrawn.*in_force/i);
        expect(result.stdout).toMatch(/revocation.*laptop.*in_force/i);
        expect(result.stdout.trim().split('\n').at(-1)).toMatch(/old system is the truth/i);
        const log = transcript(dir);
        privateOutput(log);
        const steps = JSON.parse(log).steps;
        expect(steps.map((step: { line: string }) => step.line)).toEqual(expected);
        for (const step of steps) expect(Date.parse(step.recorded_at)).toBeGreaterThan(0);
        await state(copy, 'old-system', false, true);
        const archive = await connectClient(world.door, world.key);
        try {
          expect((await call(archive, 'list_documents', { limit: 1 })).isError).toBeFalsy();
          const refusal = await call(archive, 'update_document', {
            documentId: world.saved,
            title: 'Must not change',
          });
          expect(refusal.isError).toBe(true);
          expect(refusal.content[0]).toMatchObject({ text: JSON.stringify(moving) });
        } finally {
          await archive.close();
        }
        const old = await startOldDoor(copy, { keys: { web: world.revokedKey } });
        try {
          const endpoint = new URL('/mcp', old.origin);
          const revoked = await fetch(endpoint, {
            method: 'POST',
            headers: { authorization: `Bearer ${world.revokedKey}` },
          });
          expect(revoked.status).toBe(401);
          expect(await revoked.json()).toMatchObject({ code: 'KEY_REVOKED' });
          const client = await connectClient(endpoint.href, old.keys.mcp);
          try {
            expect(
              (
                await call(client, 'update_document', {
                  documentId: world.saved,
                  title: 'After return',
                })
              ).structuredContent
            ).toMatchObject({ updated: true });
          } finally {
            await client.close();
          }
        } finally {
          await old.stop();
        }
        const before = await readServingSide(copy);
        const again = run(dir, ['--local', '--json']);
        expect(again.status, again.output).toBe(0);
        expect(JSON.parse(again.stdout).message).toMatch(/already the truth/i);
        expect(await readServingSide(copy)).toEqual(before);
        expect(transcript(dir)).toBe(log);
      });
    },
    timeout
  );

  it(
    'AC-6 refuses a live, unknown or mismatched target and unusable keys before pausing',
    async () => {
      await world.withCopy(async (copy, dir) => {
        const reader = holo(['clients', 'issue', 'reader', '--scopes', 'archive:read', '--local'], {
          persistTo: world.persistTo,
        });
        const readKey = /^secret: (.+)$/m.exec(reader.stdout)?.[1];
        if (!readKey) throw new Error('Missing reader');
        const address = new URL(world.url);
        address.password = '';
        for (const result of [
          run(dir, ['--env', 'production']),
          run(dir, ['--env', 'elsewhere']),
          run(address.href),
          run(world.root),
          run(dir, ['--local'], ''),
          run(dir, ['--local'], world.revokedKey),
          run(dir, ['--local'], readKey),
        ]) {
          expect(result.status).toBe(2);
          expect(result.output).not.toMatch(/unknown subcommand/);
          expect(result.output.includes(readKey)).toBe(false);
        }
        await state(copy, 'archive');
        expect(existsSync(recordDir(dir))).toBe(false);
        await setServingSide(copy, 'archive', randomUUID());
        const result = run(dir);
        expect(result.status).toBe(2);
        expect(result.output).toMatch(/journal.*window/i);
        expect((await readOldSystemState(copy.databaseUrl)).paused).toBe(false);
      });
    },
    timeout
  );

  it(
    'AC-4 names an open archive and stops before collection when the running door serves a different D1',
    async () => {
      const other = await createLocalArchive();
      onTestFinished(other.dispose);
      const { windowId } = await startJournal({ persistTo: other.persistTo });
      if (!windowId) throw new Error('No window');
      await world.withCopy(async (copy, dir) => {
        await setServingSide(copy, 'archive', windowId);
        const result = run(dir, ['--local'], world.key, other.persistTo);
        expect(result.status, result.output).toBe(1);
        expect(result.output).toMatch(/pause.*archive.*open/i);
        expect(
          readdirSync(join(dir, 'way-back', windowId)).filter((f) => !f.endsWith('.json'))
        ).toEqual([]);
        expect((await readServingSide(copy)).side).toBe('archive');
        expect((await readOldSystemState(copy.databaseUrl)).paused).toBe(false);
        expect((await readArchiveStatus({ persistTo: other.persistTo })).pausedAt).toBeNull();
      });
    },
    timeout
  );

  it(
    'AC-4 refuses a different archive door that was already paused before the run',
    async () => {
      const other = await createLocalArchive();
      onTestFinished(other.dispose);
      const target = { persistTo: other.persistTo };
      const { windowId } = await startJournal(target);
      if (!windowId) throw new Error('No window');
      await pauseArchive({ persistTo: world.persistTo });
      await world.withCopy(async (copy, dir) => {
        await setServingSide(copy, 'archive', windowId);
        const result = run(dir, ['--local'], world.key, other.persistTo);
        expect(result.status, result.output).toBe(1);
        expect(result.output).toMatch(/pause.*archive door.*disagree/i);
        expect(existsSync(join(dir, 'way-back', windowId))).toBe(false);
        expect((await readServingSide(copy)).side).toBe('archive');
        expect((await readOldSystemState(copy.databaseUrl)).paused).toBe(false);
        expect((await readArchiveStatus(target)).pausedAt).toBeNull();
        expect((await readArchiveStatus({ persistTo: world.persistTo })).pausedAt).toBeTruthy();
      });
    },
    timeout
  );

  it(
    'AC-3 refuses conflicting edits and keeps an existing pause on the copy',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await copy.sql`UPDATE documents SET title='Competing edit' WHERE id=${world.updated}`;
        await pauseOldSystem(copy.databaseUrl);
        const result = run(dir);
        expect(result.status, result.output).toBe(1);
        expect(result.output).toMatch(/reconcile.*conflict/i);
        await state(copy, 'archive', true);
      });
    },
    timeout
  );

  it(
    'AC-3 refuses authority when the old pause changed during reconciliation',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await copy.sql`CREATE FUNCTION replace_pause() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN IF NEW.paused_at IS NOT NULL AND EXISTS(SELECT FROM revoked_client_keys)
        THEN NEW.paused_at := NEW.paused_at + interval '1 second'; END IF; RETURN NEW; END $$`;
        await copy.sql`CREATE TRIGGER replace_pause BEFORE UPDATE ON way_back_control
        FOR EACH ROW EXECUTE FUNCTION replace_pause()`;
        const result = run(dir);
        expect(result.status, result.output).toBe(1);
        expect(result.output).toMatch(/authority.*pause.*changed/i);
        await state(copy, 'archive');
      });
    },
    timeout
  );

  it(
    'AC-3 blocks authority on a missing revocation even if comparison finds no document differences',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await copy.sql`CREATE FUNCTION lose_key() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$`;
        await copy.sql`CREATE TRIGGER lose_revocation BEFORE INSERT ON revoked_client_keys FOR EACH ROW EXECUTE FUNCTION lose_key()`;
        const result = run(dir, ['--local', '--json']);
        expect(result.status, result.output).toBe(1);
        expect(JSON.parse(result.output).message).toMatch(/verify.*not_in_force/i);
        expect(result.output).toContain('laptop');
        await state(copy, 'archive');
      });
    },
    timeout
  );

  function startReturn(dir: string, isolatedGroup = false, path = process.env.PATH) {
    return spawn(join(root, 'bin/holo'), ['migrate', 'roll-back', '--old', dir, '--local'], {
      detached: isolatedGroup,
      env: {
        ...process.env,
        PATH: path,
        HOLO_ARCHIVE_KEY: world.key,
        HOLO_ARCHIVE_PERSIST_TO: world.persistTo,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  // Hold only the disposable old door's startup until the test has changed its state.
  async function controlledOldDoorLaunch(dir: string, duringStartup?: () => Promise<void>) {
    const path = process.env.PATH;
    if (!path) throw new Error('Missing test PATH');
    const bin = mkdtempSync(join(dir, 'old-door-launch-'));
    const launcher = join(bin, 'bun');
    const attempted = `${launcher}.attempted`;
    const release = `${launcher}.release`;
    const action = duringStartup ? 'while [[ ! -f "$0.release" ]]; do sleep 0.1; done' : 'exit 71';
    writeFileSync(
      launcher,
      '#!/bin/bash\n' +
        'if [[ "$1" == */way-back/old-door.ts ]]; then\n' +
        '  : > "$0.attempted"\n' +
        `  ${action}\n` +
        'fi\n' +
        'real_bun="$(PATH="${PATH#*:}" command -v bun)"\n' +
        'exec "$real_bun" "$@"\n',
      { mode: 0o700 }
    );
    const child = startReturn(dir, false, `${bin}:${path}`);
    const finished = once(child, 'close');
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.stderr.on('data', (chunk) => {
      output += chunk;
    });
    try {
      if (duringStartup) {
        try {
          await expect.poll(() => existsSync(attempted), { timeout: 60_000 }).toBe(true);
          await duringStartup();
        } finally {
          // Let the child finish even when an assertion or fixture operation failed.
          writeFileSync(release, '');
        }
      }
      const [status] = await finished;
      privateOutput(output);
      expect(existsSync(attempted)).toBe(true);
      return { status, output };
    } finally {
      await finished;
      rmSync(bin, { recursive: true, force: true });
    }
  }

  async function killAfter(dir: string, name: string, groupSignal?: 'SIGHUP' | 'SIGKILL') {
    const child = startReturn(dir, Boolean(groupSignal));
    const finished = once(child, 'close');
    let group: number | undefined;
    if (groupSignal) {
      // Never send a group signal without confirming this child leads its own group.
      const pgid = (pid: number) =>
        Number(execFileSync('ps', ['-p', String(pid), '-o', 'pgid='], { encoding: 'utf8' }));
      if (
        !child.pid ||
        child.pid <= 1 ||
        pgid(child.pid) !== child.pid ||
        pgid(process.pid) === child.pid
      ) {
        child.kill('SIGKILL');
        await finished;
        throw new Error('Could not isolate the test CLI process group');
      }
      group = child.pid;
    }
    let output = '';
    let pid = 0;
    let signalled = false;
    child.stderr.on('data', (chunk) => {
      output += chunk;
    });
    child.stdout.on('data', (chunk) => {
      output += chunk;
      if (!pid) {
        // A snapshot has a separate owner process between the CLI and its HTTP child.
        const find = (parent: number, file: string) =>
          Number(
            spawnSync('pgrep', ['-P', String(parent), '-f', file], {
              encoding: 'utf8',
            }).stdout.trim()
          );
        const parent = child.pid && (find(child.pid, 'way-back/run.ts') || child.pid);
        if (parent) pid = find(parent, 'way-back/old-door.ts');
        if (pid) {
          privateOutput(
            execFileSync('ps', ['-p', String(pid), '-o', 'args='], { encoding: 'utf8' })
          );
        }
      }
      if (!signalled && output.includes(`. ${name} —`)) {
        signalled = true;
        if (group && groupSignal) process.kill(-group, groupSignal);
        else child.kill('SIGKILL');
      }
    });
    const [, signal] = await finished;
    privateOutput(output);
    expect(signal, output).toBe(groupSignal ?? 'SIGKILL');
    expect(pid).toBeGreaterThan(0);
    await expect
      .poll(
        () => {
          try {
            process.kill(pid, 0);
            return true;
          } catch {
            return false;
          }
        },
        { timeout: 10_000 }
      )
      .toBe(false);
  }

  it('AC-5 recovers from SIGKILL at each boundary without leaving a server or duplicating rows', async () => {
    await world.withCopy(async (copy, dir) => {
      for (const { name: step } of WAY_BACK_STEPS) {
        await killAfter(dir, step);
        if (step !== 'authority') expect((await readServingSide(copy)).side).toBe('archive');
      }
      const result = run(dir);
      expect(result.status, result.output).toBe(0);
      expect(result.output).toMatch(/already the truth/i);
      await state(copy, 'old-system', false, true);
      await expectOneCopy(copy);
    });
  }, 600_000);

  async function expectOneCopy(copy: OldSide) {
    const [row] =
      await copy.sql`SELECT (SELECT count(*)::int FROM documents WHERE id=${world.saved}) AS saved,
      (SELECT count(*)::int FROM document_assets WHERE document_id=${world.delivered}) AS figures,
      (SELECT count(*)::int FROM revoked_client_keys WHERE name='laptop') AS revoked`;
    expect(row).toEqual({ saved: 1, figures: 1, revoked: 1 });
  }

  async function interruptOpening(copy: OldSide, dir: string) {
    await copy.sql`CREATE FUNCTION hold_door() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.paused_at IS NULL AND EXISTS(SELECT FROM way_back_state WHERE side='old-system')
      THEN RAISE EXCEPTION 'Held closed'; END IF; RETURN NEW; END $$`;
    await copy.sql`CREATE TRIGGER hold BEFORE UPDATE ON way_back_control FOR EACH ROW EXECUTE FUNCTION hold_door()`;
    try {
      const result = run(dir);
      expect(result.status, result.output).toBe(1);
      expect(result.output).toMatch(/authority.*old-system resume/i);
      await state(copy, 'old-system', true, true);
      expect(JSON.parse(transcript(dir))).toMatchObject({ status: 'running' });
      expect(JSON.parse(transcript(dir)).steps).toHaveLength(5);
    } finally {
      await copy.sql`DROP TRIGGER hold ON way_back_control`;
    }
  }

  it(
    'AC-5 completes the interrupted opening after authority without reopening the archive',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await interruptOpening(copy, dir);
        const before = transcript(dir);
        const unavailable = await controlledOldDoorLaunch(dir);
        expect(unavailable.status, unavailable.output).toBe(4);
        await state(copy, 'old-system', true, true);
        expect(transcript(dir)).toBe(before);
        const retry = run(dir);
        expect(retry.status, retry.output).toBe(0);
        await state(copy, 'old-system', false, true);
        expect(JSON.parse(transcript(dir)).steps).toHaveLength(6);
      });
    },
    timeout
  );

  it(
    'AC-5 refuses interrupted opening when the archive pause changed during old door startup',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await interruptOpening(copy, dir);
        const before = transcript(dir);
        const result = await controlledOldDoorLaunch(dir, async () => {
          await resumeArchive({ persistTo: world.persistTo });
        });
        expect(result.status, result.output).toBe(1);
        expect(result.output).toContain(
          'authority — The old system is the truth. Pause the archive before continuing.'
        );
        await state(copy, 'old-system', true, false);
        expect(transcript(dir)).toBe(before);
      });
    },
    timeout
  );

  it(
    'AC-3 preserves both operator pauses set during old door startup when reconciliation fails',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await copy.sql`UPDATE documents SET title='Competing edit' WHERE id=${world.updated}`;
        const result = await controlledOldDoorLaunch(dir, async () => {
          await pauseArchive({ persistTo: world.persistTo });
          await pauseOldSystem(copy.databaseUrl);
        });
        expect(result.status, result.output).toBe(1);
        expect(result.output).toMatch(/reconcile.*conflict/i);
        await state(copy, 'archive', true, true);
        expect(JSON.parse(transcript(dir))).toMatchObject({
          status: 'failed',
          before: { archive: true, old_system: true },
        });
      });
    },
    timeout
  );

  async function snapshotCopy() {
    const root = mkdtempSync('/tmp/awb3-');
    const source = join(root, 'source'),
      dir = join(root, 'copy');
    const pg = join(dir, 'pg');
    const pid = join(pg, 'postmaster.pid');
    const stop = () => execFileSync(pgTool('pg_ctl'), ['-D', pg, '-m', 'fast', '-w', 'stop']);
    onTestFinished(() => {
      // Even a failing orphan test must release its own server before removing its data.
      if (existsSync(pid) && spawnSync(pgTool('pg_ctl'), ['-D', pg, 'status']).status === 0) stop();
      rmSync(root, { recursive: true, force: true });
    });
    await takeSnapshot({
      source: world.url,
      blobs: world.blobs,
      to: source,
      watchSeconds: 1,
      print: () => {},
    });
    const copy = await restoreOldSide({ source, dir });
    try {
      await setServingSide(copy, 'archive', world.windowId);
    } finally {
      await copy.close();
    }
    return { dir, pg, pid, stop };
  }

  it(
    'AC-2 runs on a restored eight-table snapshot and shuts down its private cluster',
    async () => {
      const { dir } = await snapshotCopy();
      await killAfter(dir, 'pause');
      expect(existsSync(join(dir, 'pg/postmaster.pid'))).toBe(false);
      const result = run(dir, ['--local', '--json']);
      expect(result.status, result.output).toBe(0);
      expect(JSON.parse(result.stdout).steps).toHaveLength(6);
      expect(existsSync(join(dir, 'pg/postmaster.pid'))).toBe(false);
      const restored = await openOldSide(dir);
      try {
        await state(restored, 'old-system', false, true);
      } finally {
        await restored.close();
      }
    },
    timeout
  );

  it(
    'AC-2 serves the copy on loopback with run keys without creating a table',
    async () => {
      await world.withCopy(async (copy) => {
        const tables = () =>
          copy.sql`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`;
        const before = await tables();
        const door = await startOldDoor(copy, { keys: { web: world.revokedKey } });
        try {
          expect(door.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
          const client = await connectClient(`${door.origin}/mcp`, world.revokedKey);
          try {
            expect((await call(client, 'list_documents', { limit: 1 })).isError).toBeFalsy();
            await pauseOldSystem(copy.databaseUrl);
            expect(
              (await call(client, 'update_document', { documentId: randomUUID() })).content[0]
            ).toMatchObject({ text: JSON.stringify(moving) });
          } finally {
            await client.close();
          }
          expect(await tables()).toEqual(before);
        } finally {
          await door.stop();
        }
        await expect(fetch(`${door.origin}/api/way-back/status`)).rejects.toThrow();
      });
    },
    timeout
  );

  it(
    'AC-3/5 restores the original pauses after a kill and a missing figure, then collects later writes',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await killAfter(dir, 'pause');
        await state(copy, 'archive', true, true);
        const proxy = await getPlatformProxy<{ DB: D1Database; FILES: R2Bucket }>({
          configPath: join(root, 'packages/archive/wrangler.jsonc'),
          remoteBindings: false,
          persist: { path: join(world.persistTo, 'v3') },
        });
        try {
          const { DB, FILES } = proxy.env;
          const key = await DB.prepare('SELECT r2_key FROM file_objects WHERE content_hash=?')
            .bind(createHash('sha256').update(world.figure).digest('hex'))
            .first<string>('r2_key');
          if (!key) throw new Error('No archived figure');
          await FILES.delete(key);
          try {
            const failed = run(dir);
            expect(failed.status, failed.output).toBe(1);
            expect(failed.output).toMatch(/collect.*missing asset/i);
            await state(copy, 'archive');
          } finally {
            await FILES.put(key, new Uint8Array(world.figure));
          }
        } finally {
          await proxy.dispose();
        }
        const late = await world.call('store_document', {
          title: 'After failure',
          content: 'New since the failure',
        });
        const retry = run(dir);
        expect(retry.status, retry.output).toBe(0);
        await state(copy, 'old-system', false, true);
        const [row] = await copy.sql`SELECT title FROM documents WHERE id=${late.documentId}`;
        expect(row?.title).toBe('After failure');
        expect(
          copy.blobs
            .get(createHash('sha256').update(world.figure).digest('hex'))
            .equals(world.figure)
        ).toBe(true);
      });
    },
    timeout
  );

  it(
    'AC-3 refuses comparison differences even with an in_force verdict and keeps an existing archive pause',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await pauseArchive({ persistTo: world.persistTo });
        await copy.sql`UPDATE sources SET url='https://example.test/edited' WHERE id=${world.webSourceId}`;
        const failed = run(dir);
        expect(failed.status, failed.output).toBe(1);
        expect(failed.output).toMatch(/verify.*differences.*in_force/i);
        expect(failed.output).toContain(world.webSourceId);
        await state(copy, 'archive', false, true);
      });
    },
    timeout
  );

  it(
    'AC-3 refuses a withdrawal the old door could not check',
    async () => {
      await world.withCopy(async (copy, dir) => {
        // The article route needs this column even when it would answer 404.
        await copy.sql`CREATE FUNCTION break_article() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN ALTER TABLE documents RENAME COLUMN published_at TO unavailable;
      RETURN NEW; END $$`;
        await copy.sql`CREATE TRIGGER break_article AFTER INSERT ON revoked_client_keys FOR EACH STATEMENT EXECUTE FUNCTION break_article()`;
        const failed = run(dir);
        expect(failed.status, failed.output).toBe(1);
        expect(failed.output).toMatch(/verify.*could_not_check/i);
        expect(failed.output).toMatch(/withdrawal.*Withdrawn.*could_not_check/i);
        await state(copy, 'archive');
      });
    },
    timeout
  );

  async function undoOldPause(copy: OldSide) {
    // UPDATE ... RETURNING saw a pause. A later statement opened it again.
    await copy.sql`CREATE FUNCTION undo_pause() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN UPDATE way_back_control SET paused_at=NULL; RETURN NEW; END $$`;
    await copy.sql`CREATE TRIGGER undo_pause AFTER UPDATE ON way_back_control FOR EACH ROW
      WHEN (NEW.paused_at IS NOT NULL) EXECUTE FUNCTION undo_pause()`;
  }

  it(
    'AC-4 checks the running old door even if the pause command reported success',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await undoOldPause(copy);
        const result = run(dir);
        expect(result.status, result.output).toBe(1);
        expect(result.output).toMatch(/pause.*old system.*open/i);
        expect(readdirSync(recordDir(dir))).toEqual(['transcript.json']);
        await state(copy, 'archive');
      });
    },
    timeout
  );

  it(
    'AC-3 names an old door that could not reopen, and still resumes archive writes',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await copy.sql`ALTER TABLE way_back_control ADD CONSTRAINT stay_paused CHECK(paused_at IS NOT NULL) NOT VALID`;
        const result = run(dir);
        expect(result.status, result.output).toBe(1);
        expect(result.output).toMatch(/reconcile.*holo old-system resume/i);
        await state(copy, 'archive', true);
      });
    },
    timeout
  );

  it(
    'AC-3 names a withdrawal that became public again before verification',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await copy.sql`CREATE FUNCTION republish() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN UPDATE documents SET is_public=true WHERE title='Withdrawn'; RETURN NEW; END $$`;
        await copy.sql`CREATE TRIGGER republish AFTER INSERT ON revoked_client_keys FOR EACH STATEMENT EXECUTE FUNCTION republish()`;
        const failed = run(dir);
        expect(failed.status, failed.output).toBe(1);
        expect(failed.output).toMatch(/verify.*not_in_force/i);
        expect(failed.output).toMatch(/withdrawal.*Withdrawn.*not_in_force/i);
        await state(copy, 'archive');
      });
    },
    timeout
  );

  it(
    'F1 stops snapshot Postgres after collect and still reopens the archive',
    async () => {
      const { dir, stop, pid } = await snapshotCopy();
      const child = startReturn(dir);
      const finished = once(child, 'close');
      let output = '';
      let stopped = false;
      child.stderr.on('data', (chunk) => {
        output += chunk;
      });
      child.stdout.on('data', (chunk) => {
        output += chunk;
        if (!stopped && output.includes('3. collect —')) {
          stopped = true;
          stop();
        }
      });
      const [code] = await finished;
      privateOutput(output);
      expect(stopped).toBe(true);
      expect(existsSync(pid)).toBe(false);
      expect(code, output).toBe(1);
      expect(output).toMatch(/(reconcile|verify) — .*?(database|connection|copy)/i);
      expect(output).toMatch(/old system door.*holo old-system resume/i);
      expect(output).toMatch(/archive is still the truth/i);
      const copy = await openOldSide(dir);
      try {
        await state(copy, 'archive', true, false);
      } finally {
        await copy.close();
      }
    },
    timeout
  );

  it(
    'F1 restores both doors if the serving record becomes unreadable before the authority write',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await copy.sql`CREATE FUNCTION hide_side() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN ALTER TABLE way_back_state RENAME TO temporarily_hidden; RETURN NULL; END $$`;
        await copy.sql`CREATE TRIGGER hide_side AFTER INSERT ON revoked_client_keys
      FOR EACH STATEMENT EXECUTE FUNCTION hide_side()`;
        const result = run(dir);
        await copy.sql`ALTER TABLE temporarily_hidden RENAME TO way_back_state`;
        expect(result.status, result.output).toBe(1);
        expect(result.output).toMatch(/authority — .*serving/i);
        expect(result.output).toContain('archive is still the truth');
        await state(copy, 'archive');
      });
    },
    timeout
  );

  it(
    'F5 names the archive resume command when D1 refuses to reopen',
    async () => {
      const proxy = await getPlatformProxy<{ DB: D1Database }>({
        configPath: join(root, 'packages/archive/wrangler.jsonc'),
        remoteBindings: false,
        persist: { path: join(world.persistTo, 'v3') },
      });
      try {
        await proxy.env.DB.prepare(`CREATE TRIGGER hold_archive BEFORE UPDATE ON archive_control
      WHEN NEW.paused_at IS NULL BEGIN SELECT RAISE(ABORT, 'Held closed'); END`).run();
        await world.withCopy(async (copy, dir) => {
          await undoOldPause(copy);
          const result = run(dir);
          expect(result.status, result.output).toBe(1);
          expect(result.output).toMatch(/pause.*archive door.*holo archive resume --local/i);
          await state(copy, 'archive', false, true);
        });
      } finally {
        await proxy.env.DB.prepare('DROP TRIGGER IF EXISTS hold_archive').run();
        await proxy.dispose();
      }
    },
    timeout
  );

  it(
    'F2 SIGKILL at snapshot startup releases Postgres before a door exists',
    async () => {
      const { dir, pid } = await snapshotCopy();
      const child = startReturn(dir);
      const finished = once(child, 'close');
      let lines = '';
      child.stdout.on('data', (chunk) => {
        lines += chunk;
      });
      try {
        await expect
          .poll(() => existsSync(pid) && readFileSync(pid, 'utf8').includes('ready'), {
            interval: 2,
            timeout: 15_000,
          })
          .toBe(true);
      } finally {
        child.kill('SIGKILL');
      }
      expect((await finished)[1]).toBe('SIGKILL');
      expect(lines).toBe('');
      expect(existsSync(recordDir(dir))).toBe(false);
      await expect.poll(() => existsSync(pid), { timeout: 10_000 }).toBe(false);
      const retry = run(dir);
      expect(retry.status, retry.output).toBe(0);
      expect(existsSync(pid)).toBe(false);
    },
    timeout
  );

  it(
    'F2 a stale postmaster.pid cannot disable SIGKILL cleanup or block retry',
    async () => {
      const { dir, pid, pg } = await snapshotCopy();
      writeFileSync(pid, `99999999\n${pg}\n1\n5432\n`, { mode: 0o600 });
      await killAfter(dir, 'pause');
      await expect.poll(() => existsSync(pid), { timeout: 10_000 }).toBe(false);
      const retry = run(dir);
      expect(retry.status, retry.output).toBe(0);
      expect(existsSync(pid)).toBe(false);
    },
    timeout
  );

  it(
    'F2 names an already running snapshot cluster and leaves its owner in control',
    async () => {
      const { dir, pid } = await snapshotCopy();
      const owner = await openOldSide(dir);
      try {
        const before = readFileSync(pid, 'utf8');
        const result = run(dir);
        expect(result.status, result.output).toBe(4);
        expect(result.output).toMatch(/snapshot.*Postgres.*running/i);
        expect(result.output).toMatch(/check.*owner.*only.*confirmed.*abandoned/i);
        expect(result.output).toContain('pg_ctl -D "<copy>/pg" -m fast -w stop');
        expect(readFileSync(pid, 'utf8')).toBe(before);
        await state(owner, 'archive');
      } finally {
        await owner.close();
      }
    },
    timeout
  );

  it.each(['SIGHUP', 'SIGKILL'] as const)(
    'F6 releases both snapshot servers after %s to the isolated CLI group and retries the same window',
    async (signal) => {
      const { dir, pid, pg } = await snapshotCopy();
      await killAfter(dir, 'pause', signal);
      await expect.poll(() => existsSync(pid), { timeout: 10_000 }).toBe(false);
      expect(spawnSync(pgTool('pg_ctl'), ['-D', pg, 'status']).status).toBe(3);
      const interrupted = JSON.parse(transcript(dir));
      expect(interrupted.window_id).toBe(world.windowId);
      expect(interrupted.steps.map((step: { name: string }) => step.name)).toEqual([
        'journal',
        'pause',
      ]);
      expect((await readArchiveStatus({ persistTo: world.persistTo })).pausedAt).toBeTruthy();

      const retry = run(dir, ['--local', '--json']);
      expect(retry.status, retry.output).toBe(0);
      const { steps } = JSON.parse(retry.stdout);
      expect(steps.map((step: { name: string }) => step.name)).toEqual(
        WAY_BACK_STEPS.map((step) => step.name)
      );
      const verified = steps.at(-2);
      expect(verified.name).toBe('verify');
      expect(verified.details.join(' ')).toMatch(/withdrawal.*in_force.*revocation.*in_force/i);
      expect(existsSync(pid)).toBe(false);
      const copy = await openOldSide(dir);
      try {
        await state(copy, 'old-system', false, true);
        const { changedAt } = await readServingSide(copy);
        expect(Date.parse(changedAt ?? '')).toBeGreaterThanOrEqual(
          Date.parse(verified.recorded_at)
        );
        await expectOneCopy(copy);
      } finally {
        await copy.close();
      }
    },
    timeout
  );
});

// Dedicated F1 suite preserves original timeout boundaries (1_800_000 ms setup/teardown
// in aroundAll vs 300_000 ms F1 case body) while failing closed before any fixture
// contact. Filtered F1 proof runs must use the exact full case title below (not `-t F1`),
// because `rollback suite` contains 26 declarations (27 runtime cases), two of which
// start with `F1` on the legacy path.
describe('exclusive rollback F1', () => {
  let f1Outcome = createSuiteOutcomeTracker();
  aroundAll(async (runSuite) => {
    f1Outcome = createSuiteOutcomeTracker();
    await withRollbackWorld(
      async (made) => {
        world = made;
        await runSuite();
      },
      { exclusiveDoor: true, getTestOutcome: () => f1Outcome.status() }
    );
  }, 1_800_000);

  beforeEach(async () => {
    await resumeArchive({ persistTo: world.persistTo });
  });

  afterEach(({ task }) => {
    f1Outcome.recordTaskState(task.result?.state);
  });

  it(
    'F1 loses only the advisory lock session in reconcile and restores both doors',
    async () => {
      await world.withCopy(async (copy, dir) => {
        await copy.sql`CREATE FUNCTION lose_lock() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE holder int;
      BEGIN
        SELECT pid INTO STRICT holder FROM pg_locks WHERE locktype='advisory' AND granted
          AND database=(SELECT oid FROM pg_database WHERE datname=current_database())
          AND pid<>pg_backend_pid();
        IF NOT pg_terminate_backend(holder, 5000) THEN RAISE EXCEPTION 'Lock still held'; END IF;
        RETURN NULL;
      END $$`;
        await copy.sql`CREATE TRIGGER lose_lock AFTER INSERT ON revoked_client_keys
      FOR EACH STATEMENT EXECUTE FUNCTION lose_lock()`;
        const result = run(dir);
        expect(result.status, result.output).toBe(1);
        expect(result.output).toMatch(/(reconcile|verify) — .*lock/i);
        expect(result.output).toContain('archive is still the truth');
        await state(copy, 'archive');
        expect(JSON.parse(transcript(dir)).status).toBe('failed');
      });
    },
    timeout
  );
});
