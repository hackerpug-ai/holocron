/**
 * The process runner every MOVE step shares, pinned as it behaves today.
 *
 * These are characterization tests over the REAL `node:child_process`: no fake
 * command, no fake clock. They exist so moving `runProcess` and `firstLine` out
 * of source.ts cannot quietly change how a command's exit, its two streams, its
 * stdin, or a hung child are reported.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { firstLine, runProcess } from '../../src/migrate/proc.ts';

/** Directories this file made, removed after each test. */
const scratchDirs: string[] = [];

/** A fresh scratch directory, cleaned up when the test finishes. */
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'migrate-proc-'));
  scratchDirs.push(dir);
  return dir;
}

/** Wait (real timers, bounded) until `ready()` is true, then stop waiting. */
async function waitUntil(ready: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (ready()) return true;
    await new Promise((done) => setTimeout(done, 10));
  }
  return ready();
}

afterEach(() => {
  for (const dir of scratchDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('runProcess', () => {
  it('returns the stdout and stderr of a command that exits 0', async () => {
    const result = await runProcess('sh', ['-c', 'printf out; printf err >&2'], {
      timeoutMs: 5_000,
    });

    expect(result).toEqual({ code: 0, stdout: 'out', stderr: 'err' });
  });

  it('returns a non-zero exit code instead of throwing', async () => {
    const result = await runProcess('sh', ['-c', 'printf wrote >&2; exit 7'], {
      timeoutMs: 5_000,
    });

    expect(result).toEqual({ code: 7, stdout: '', stderr: 'wrote' });
  });

  it('delivers stdin input to the child', async () => {
    const result = await runProcess('cat', [], { input: 'hello from stdin\n', timeoutMs: 5_000 });

    expect(result).toEqual({ code: 0, stdout: 'hello from stdin\n', stderr: '' });
  });

  it('SIGKILLs a child that never exits, settles with no output, and leaves no process', async () => {
    const dir = scratch();
    const pidFile = join(dir, 'child.pid');
    const started = Date.now();

    const pending = runProcess('sh', ['-c', `echo $$ > '${pidFile}'; sleep 5`], {
      timeoutMs: 500,
    });

    // The child writes its pid before it sleeps, so the pid is there to check.
    const wrote = await waitUntil(() => existsSync(pidFile), 1_000);
    expect(wrote).toBe(true);
    const pid = Number(readFileSync(pidFile, 'utf8').trim());

    const result = await pending;
    const elapsed = Date.now() - started;

    // The timeout, not the child: killed before `sleep 5` could print anything.
    expect(result).toEqual({
      code: -1,
      stdout: '',
      stderr: '\nsh did not finish within 500ms',
    });
    expect(elapsed).toBeGreaterThanOrEqual(490);
    expect(elapsed).toBeLessThan(2_000);

    const gone = await waitUntil(() => {
      try {
        process.kill(pid, 0);
        return false;
      } catch {
        return true;
      }
    }, 2_000);
    expect(gone).toBe(true);
  });
});

describe('firstLine', () => {
  it('returns the first non-empty trimmed line', () => {
    expect(firstLine('\n\n   first line   \nsecond line\n')).toBe('first line');
  });

  it('skips blank lines before the first non-empty one', () => {
    expect(firstLine('\n \n\t\nthird time\n')).toBe('third time');
  });

  it("returns 'no output' for empty input", () => {
    expect(firstLine('')).toBe('no output');
  });

  it("returns 'no output' when every line is blank", () => {
    expect(firstLine('\n   \n\t\n')).toBe('no output');
  });
});
