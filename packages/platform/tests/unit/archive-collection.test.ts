// File-format checks on a real, empty window. The integration lane also opens
// populated collections from the running door and changes nonempty parts.
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openCollection } from '../../src/migrate/archive-journal.ts';

it('AC-7 requires every part exactly once and checks bytes, counts and the window', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'archive-collection-'));
  const names = [
    'journal',
    'documents',
    'sources',
    'document_assets',
    'file_objects',
    'client_keys',
    'deliveries',
  ];
  const time = new Date().toISOString();
  const manifest = {
    format: 'holocron-way-back/v1',
    target: { persistTo: dir },
    windowId: randomUUID(),
    windowStartedAt: time,
    startSeq: 5,
    throughSeq: 5,
    pausedAt: time,
    collectedAt: time,
    counts: {
      byClass: { content: 0, asset: 0, share: 0, 'client-key': 0 },
      ...Object.fromEntries(names.map((name) => [name, 0])),
    },
    parts: names.map((name) => ({
      file: `${name}.jsonl`,
      rows: 0,
      sha256: createHash('sha256').digest('hex'),
    })),
    notReconciled: { fulcrum_deliveries: 0 },
  };
  const write = (changes: Record<string, unknown> = {}) =>
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, ...changes }), {
      mode: 0o600,
    });
  try {
    mkdirSync(join(dir, 'blobs'), { mode: 0o700 });
    for (const { file } of manifest.parts) writeFileSync(join(dir, file), '', { mode: 0o600 });
    write();
    expect((await openCollection(dir)).manifest).toEqual(manifest);
    for (const changes of [
      { format: 'holocron-way-back/v0' },
      { throughSeq: 6 },
      { counts: { ...manifest.counts, sources: 1 } },
      { parts: manifest.parts.slice(1) },
      { parts: [...manifest.parts, manifest.parts[0]] },
      {
        parts: [
          ...manifest.parts.slice(0, -1),
          { ...manifest.parts.at(-1), file: '../deliveries.jsonl' },
        ],
      },
      { notReconciled: { fulcrum_deliveries: 1 } },
    ]) {
      write(changes);
      await expect(openCollection(dir)).rejects.toThrow(/manifest|jsonl/);
    }
    write();
    const source = join(dir, 'sources.jsonl');
    writeFileSync(source, '{}\n');
    await expect(openCollection(dir)).rejects.toThrow(/sources.jsonl/);
    rmSync(source);
    await expect(openCollection(dir)).rejects.toThrow(/sources.jsonl/);
    symlinkSync('documents.jsonl', source);
    await expect(openCollection(dir)).rejects.toThrow(/sources.jsonl/);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
