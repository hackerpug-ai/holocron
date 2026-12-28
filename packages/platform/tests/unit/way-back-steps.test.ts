import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';

const holo = resolve(import.meta.dirname, '../../../../bin/holo');

it('AC-1 prints the ordered way back without configuration or a working directory full of run files', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'way-back-'));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  function print(...args: string[]) {
    const result = spawnSync(holo, ['migrate', 'way-back', ...args], {
      cwd,
      env: { PATH: process.env.PATH },
      encoding: 'utf8',
      timeout: 10_000,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(readdirSync(cwd)).toEqual([]);
    return result.stdout;
  }
  const guide = print();
  const plan = JSON.parse(print('--json'));
  expect(plan.steps[0].sentence).toMatch(/open.*window|window.*open/i);
  expect(plan.steps[0].sentence).not.toMatch(/recorded every change/i);
  expect(plan.collections).toMatch(/each.*collection.*private.*remove/i);
  expect(guide).toContain(plan.collections);
  for (const step of plan.steps) expect(step.sentence).toMatch(/^[^.]+\.$/);
  expect(plan.steps.map((step: { name: string }) => step.name)).toEqual([
    'journal',
    'pause',
    'collect',
    'reconcile',
    'verify',
    'authority',
  ]);
  expect(guide.match(/^\d+\. .+$/gm)).toEqual(
    plan.steps.map(
      ({ name, sentence }: { name: string; sentence: string }, i: number) =>
        `${i + 1}. ${name} — ${sentence}`
    )
  );
  for (const phrase of [
    'holo migrate roll-back --old',
    'holo archive journal-start',
    'holo archive pause',
    'holo archive collect',
    'holo old-system pause',
    'holo old-system verify',
    'holo old-system resume',
    'withdrawals',
    'key revocations',
    'figure files',
    'delivered research documents',
    'sources',
    'research requests',
    'delivery records',
    'chats',
    'meaning search',
    'fails',
    'archive stays the truth',
  ])
    expect(guide.toLowerCase()).toContain(phrase);
}, 30_000);
