/**
 * DOOR-016 — the door harness self-tests.
 *
 * These four cases are the contracts every door proof in this sprint inherits:
 * a real `wrangler dev` boots the archive Worker on a run-scoped state
 * directory over real HTTP, a caller-owned directory survives `stop()`, a run
 * that was killed with SIGKILL cannot block the next one, and `DOOR_TARGET_URL`
 * turns the same suite against a deployed door without spawning anything.
 *
 * Nothing is mocked. The only evidence accepted is a real HTTP answer from
 * workerd, the real `lsof` listener table, the real pidfile and the real
 * filesystem.
 *
 * The harness is imported lazily, inside each case. A top-level import of a
 * module that does not exist yet fails the whole file at collection time and
 * reports zero failing tests; each of the four contracts has to fail on its own
 * so a RED run names the missing one. The type-only import keeps every call
 * below fully typed.
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type * as DoorHarness from './door-harness';

/** `wrangler.jsonc`'s `dev.port`, asserted against the config by DOOR-002. */
const DEV_PORT = 8791;

/**
 * The harness's documented pidfile convention: one file per dev port in the OS
 * temp directory, holding the process-group id of the `wrangler dev` group.
 * This file only ever READS it — the harness is its single writer.
 */
const DOOR_PIDFILE = path.join(tmpdir(), `holocron-archive-door-${DEV_PORT}.pid`);

const READ_TIMEOUT_MS = 120_000;

async function harness(): Promise<typeof DoorHarness> {
  return await import('./door-harness');
}

interface RunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs one real command and returns its exit code and both streams. */
function run(file: string, args: readonly string[]): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(file, [...args], { encoding: 'utf8' }, (error, stdout, stderr) => {
      const code = error === null ? 0 : typeof error.code === 'number' ? error.code : -1;
      resolve({ code, stdout, stderr });
    });
  });
}

/** The pids of every process LISTENING on the dev port, straight from lsof. */
async function listenPids(port: number): Promise<number[]> {
  const answer = await run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t']);
  return answer.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^\d+$/.test(line))
    .map((line) => Number(line));
}

/** True while any process of the group `pgid` is still alive. */
function groupIsAlive(pgid: number): boolean {
  try {
    // Signal 0 probes the whole group without delivering anything.
    process.kill(-pgid, 0);
    return true;
  } catch {
    return false;
  }
}

/** The process-group id the pidfile records, or null when it records none. */
function pidfileGroup(): number | null {
  if (!existsSync(DOOR_PIDFILE)) return null;
  const value = readFileSync(DOOR_PIDFILE, 'utf8').trim();
  return /^\d+$/.test(value) ? Number(value) : null;
}

function originOf(url: string): string {
  return url.replace(/\/mcp$/, '');
}

function say(message: string): void {
  // Vitest captures stdout into the run log, which is the evidence artifact.
  console.log(`[DOOR-016] ${message}`);
}

afterAll(() => {
  // A failed case can leave a real door behind. Kill only the group the
  // pidfile records — never a process this harness did not start.
  const group = pidfileGroup();
  if (group === null || !groupIsAlive(group)) return;
  try {
    process.kill(-group, 'SIGKILL');
  } catch {
    // The group exited between the probe and the signal.
  }
});

describe('DOOR-016 — the door harness', () => {
  it('HARNESS-BOOT boots the real Worker on a new state directory and removes both when stopped', {
    timeout: READ_TIMEOUT_MS,
  }, async () => {
    const { startDoor, rawPost } = await harness();

    const door = await startDoor();
    say(`url=${door.url}`);
    say(`persistTo=${door.persistTo} exists=${String(existsSync(door.persistTo))}`);

    try {
      expect(door.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
      expect(door.url.endsWith(`:${DEV_PORT}/mcp`), `url ${door.url} is the dev port`).toBe(true);
      expect(door.persistTo, 'a door with no argument owns a run-scoped directory').toBeTruthy();
      expect(existsSync(door.persistTo), 'the state directory exists while the door runs').toBe(
        true
      );

      const answering = await listenPids(DEV_PORT);
      expect(answering.length, 'a real process listens on the dev port').toBeGreaterThan(0);

      const answer = await fetch(`${originOf(door.url)}/nope`);
      const body = await answer.text();
      say(`GET /nope -> ${answer.status} ${body}`);
      expect(answer.status, 'the Worker answers, it does not refuse the connection').toBe(404);
      expect(body).toBe('not_found');

      const logs = door.logs();
      expect(logs, 'wrangler dev served the real entry').toMatch(/Ready on/);
      expect(logs, 'the answer came from the Worker wrangler logged').toMatch(/GET \/nope/);

      // rawPost is the same real Worker over the same real HTTP: the door
      // answers a keyless call as 401 `KEY_UNKNOWN` (the retired scaffold
      // seam answered 501), so this proves the helper round-trips a JSON-RPC
      // body instead of returning a canned shape.
      const seam = await rawPost(door.url, null, {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {},
      });
      say(`POST /mcp -> ${seam.status} ${JSON.stringify(seam.body)}`);
      expect(seam.status, 'the door refuses an anonymous initialize with 401').toBe(401);

      const refusal = typeof seam.body === 'object' && seam.body !== null ? seam.body : {};
      expect(refusal, 'the Worker answered with the JSON refusal body').toHaveProperty(
        'code',
        'KEY_UNKNOWN'
      );

      const authenticate = Object.entries(seam.headers).find(
        ([name]) => name.toLowerCase() === 'www-authenticate'
      )?.[1];
      expect(authenticate ?? '', 'the refusal names the header a bearer client reads').toContain(
        'Bearer'
      );
    } finally {
      await door.stop();
    }

    const remaining = await listenPids(DEV_PORT);
    say(`listeners after stop=${remaining.length}`);
    expect(remaining, 'stop() frees the dev port').toEqual([]);
    expect(existsSync(door.persistTo), 'stop() removes the directory it created').toBe(false);
  });

  it('HARNESS-GIVEN-DIR boots on a directory the caller made and leaves it in place', {
    timeout: READ_TIMEOUT_MS,
  }, async () => {
    const { createLocalArchive, startDoor } = await harness();

    const archive = await createLocalArchive();
    say(`createLocalArchive.persistTo=${archive.persistTo}`);
    expect(archive.persistTo, 'the caller owns a real directory').toBeTruthy();
    expect(statSync(archive.persistTo).isDirectory()).toBe(true);

    let door: Awaited<ReturnType<typeof startDoor>> | undefined;
    try {
      door = await startDoor({ persistTo: archive.persistTo });
      say(`startDoor({ persistTo }).persistTo=${door.persistTo}`);
      expect(door.persistTo, 'the door reports the directory it was given').toBe(archive.persistTo);

      const answer = await fetch(`${originOf(door.url)}/nope`);
      say(`GET /nope -> ${answer.status}`);
      expect(answer.status).toBe(404);

      await door.stop();
      door = undefined;

      expect(await listenPids(DEV_PORT), 'stop() frees the dev port').toEqual([]);
      expect(statSync(archive.persistTo).isDirectory(), 'stop() keeps the caller’s directory').toBe(
        true
      );
      say(`directory after stop exists=${String(existsSync(archive.persistTo))}`);
    } finally {
      if (door !== undefined) await door.stop();
      await archive.dispose();
    }

    expect(existsSync(archive.persistTo), 'dispose() removes the caller’s directory').toBe(false);
    say(`directory after dispose exists=${String(existsSync(archive.persistTo))}`);
  });

  it('HARNESS-SECOND-BOOT boots again after an earlier harness was killed with SIGKILL', {
    timeout: READ_TIMEOUT_MS,
  }, async () => {
    const { createLocalArchive, startDoor } = await harness();

    const firstArchive = await createLocalArchive();
    const first = await startDoor({ persistTo: firstArchive.persistTo });
    const firstGroup = pidfileGroup();
    const firstPids = await listenPids(DEV_PORT);
    say(`first url=${first.url} group=${String(firstGroup)} listeners=${firstPids.join(',')}`);

    expect(firstGroup, 'startDoor() writes the group it started to the pidfile').not.toBeNull();
    if (firstGroup === null) throw new Error('unreachable: asserted above');
    expect(groupIsAlive(firstGroup), 'the first group is alive before it is abandoned').toBe(true);

    // A harness killed with SIGKILL runs no cleanup: its wrangler group stays
    // alive holding the dev port and its pidfile stays on disk. That state is
    // reproduced exactly by dropping the first door without calling stop().
    let second: Awaited<ReturnType<typeof startDoor>> | undefined;
    try {
      second = await startDoor();
      const secondGroup = pidfileGroup();
      const secondPids = await listenPids(DEV_PORT);
      say(
        `second url=${second.url} group=${String(secondGroup)} listeners=${secondPids.join(',')}`
      );

      expect(secondGroup, 'the new door records its own group').not.toBeNull();
      if (secondGroup === null) throw new Error('unreachable: asserted above');
      expect(secondGroup, 'the pidfile names a NEW process group').not.toBe(firstGroup);
      expect(groupIsAlive(secondGroup), 'the new group is alive').toBe(true);
      expect(groupIsAlive(firstGroup), 'the abandoned group is gone').toBe(false);
      expect(secondPids, 'the dev port is served by the new door').not.toEqual(firstPids);
      expect(secondPids.length).toBeGreaterThan(0);

      const answer = await fetch(`${originOf(second.url)}/nope`);
      say(`GET /nope -> ${answer.status}`);
      expect(answer.status, 'the second door answers on the same port').toBe(404);

      await second.stop();
      second = undefined;

      expect(await listenPids(DEV_PORT), 'the second stop() frees the dev port').toEqual([]);
      expect(existsSync(DOOR_PIDFILE), 'the second stop() forgets the pidfile').toBe(false);
    } finally {
      if (second !== undefined) await second.stop();
      // Stopping the abandoned door is idempotent: its group is already dead,
      // and it never removes a directory it did not create.
      await first.stop();
      await firstArchive.dispose();
    }
  });

  it('HARNESS-TARGET-SWITCH spawns nothing and returns the target URL when DOOR_TARGET_URL is set', {
    timeout: READ_TIMEOUT_MS,
  }, async () => {
    const { startDoor } = await harness();
    const target = 'https://example.invalid/mcp';
    const previous = process.env.DOOR_TARGET_URL;
    process.env.DOOR_TARGET_URL = target;

    try {
      const door = await startDoor();
      say(`url=${door.url} persistTo=${JSON.stringify(door.persistTo)} logs=${door.logs()}`);

      expect(door.url).toBe(target);
      expect(door.persistTo, 'a deployed target has no local archive').toBe('');
      expect(door.logs(), 'nothing was spawned, so nothing logged').toBe('');

      const listeners = await listenPids(DEV_PORT);
      say(`listeners on the dev port=${listeners.length}`);
      expect(listeners, 'the target switch starts no Worker').toEqual([]);
      expect(existsSync(DOOR_PIDFILE), 'the target switch writes no pidfile').toBe(false);

      await door.stop();
      expect(await listenPids(DEV_PORT), 'stop() is a no-op with nothing local').toEqual([]);
    } finally {
      if (previous === undefined) {
        delete process.env.DOOR_TARGET_URL;
      } else {
        process.env.DOOR_TARGET_URL = previous;
      }
    }
  });
});
