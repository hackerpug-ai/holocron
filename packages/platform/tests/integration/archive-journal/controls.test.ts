import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { createLocalArchive } from '../../../../archive/tests/harness/door-harness.ts';
import { holo } from '../../../../archive/tests/harness/holo-cli.ts';

it('AC-3 keeps a window across pauses and replaces it only by its exact id', async () => {
  const archive = await createLocalArchive();
  const { persistTo } = archive;
  const run = (code: number, verb: string, ...args: string[]) => {
    const result = holo(['archive', verb, '--local', '--json', ...args], { persistTo });
    expect(result.status, verb).toBe(code);
    return code === 0 ? JSON.parse(result.stdout) : result.stderr;
  };
  const revoke = (name: string) => {
    const clients = (...args: string[]) => holo(['clients', ...args, '--local'], { persistTo });
    expect(clients('issue', name, '--scopes', 'archive:read').status).toBe(0);
    expect(clients('revoke', name).status).toBe(0);
  };
  try {
    expect(run(0, 'status')).toMatchObject({ windowId: null, pausedAt: null, lastSeq: 0 });
    const firstPause = run(0, 'pause').pausedAt;
    expect(Date.parse(firstPause)).toBeGreaterThan(0);
    expect(run(0, 'pause').pausedAt).toBe(firstPause);
    expect(run(2, 'journal-start')).toContain('ARCHIVE_PAUSED');
    run(0, 'resume');
    revoke('before');
    const start = run(0, 'journal-start');
    expect(start.startSeq).toBe(1);
    expect(start.windowId).toBeTruthy();
    expect(run(0, 'journal-start')).toEqual(start);
    revoke('inside');
    const conflict = run(2, 'journal-start');
    expect(conflict).toContain('JOURNAL_WINDOW_OPEN');
    expect(conflict).toContain(start.windowId);
    expect(conflict).toMatch(/1 row/);
    expect(run(2, 'journal-start', '--replace', randomUUID())).toContain('JOURNAL_WINDOW_OPEN');
    run(0, 'pause');
    expect(run(2, 'journal-start', '--replace', start.windowId)).toContain('ARCHIVE_PAUSED');
    run(0, 'resume');
    run(0, 'resume');
    expect(run(0, 'status')).toMatchObject({
      windowId: start.windowId,
      pausedAt: null,
      startSeq: 1,
      lastSeq: 2,
      counts: { 'client-key': 1 },
    });
    const replaced = run(0, 'journal-start', '--replace', start.windowId);
    expect(replaced.windowId).not.toBe(start.windowId);
    expect(replaced.startSeq).toBe(2);
    expect(run(0, 'status').counts['client-key']).toBe(0);
  } finally {
    archive.dispose();
  }
}, 240_000);

it('AC-6 refuses malformed targets and never echoes argv or credentials', () => {
  const privateValue = randomUUID();
  for (const verb of ['journal-start', 'pause', 'resume', 'status', 'collect']) {
    for (const flags of [
      ['--env', 'production'],
      [`--env=${privateValue}`],
      ['--local', '--env', 'preview'],
      [],
    ]) {
      const args = verb === 'collect' ? ['--out', privateValue] : [];
      const result = holo(['archive', verb, ...flags, ...args], {
        env: { CLOUDFLARE_API_TOKEN: privateValue, HOLO_ARCHIVE_PERSIST_TO: undefined },
      });
      expect((result.stdout + result.stderr).includes(privateValue)).toBe(false);
      expect(result.status).toBe(2);
    }
  }
  expect(holo(['archive', '--help']).stdout).toContain('journal-start');
  expect(holo(['--help']).stdout).toContain('archive ');
}, 60_000);
