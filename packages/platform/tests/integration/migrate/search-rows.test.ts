/**
 * MOVE-012 — the operator's known-answer rows, read with the owner's file in
 * hand and their approval read from record before any search runs.
 *
 * What this lane proves, against the real fixture world's Postgres cluster:
 *
 * - AC-1: the 25-row file reads `known-answer file: 25 rows, 19 distinct
 *   questions, 6 asked twice`, `meaning-alone rows: 0 of 25`, and the
 *   missing-approval line, exit 0.
 * - AC-2: the draft appends exactly q26 and q27, each sharing no word with its
 *   real document measured by `sharedWordsIn`, and names both rows plus the
 *   ask-the-owner line; the re-read reports 27 rows and 2 meaning-alone.
 * - AC-3: `checkApprovalRecord` exits 0 for the owner's verbatim record, 2 for
 *   a missing record, and 2 naming what differs for a disagreeing one.
 *
 * Every assertion runs against the real fixture world's Postgres cluster — the
 * document rows the old system's own `seed:e2e --search-corpus` wrote. The
 * meaning-alone measurement reuses MOVE-007's `queryWords`/`sharedWordsIn`.
 * Nothing here writes `~/known-answers-approval.txt`.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/search-rows.test.ts \
 *     -t "MOVE-012-SEARCH-ROWS"
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type KnownAnswerEntry,
  queryWords,
  readKnownAnswerFile,
  sharedWordsIn,
} from '../../../src/migrate/known-answers.ts';
import {
  appendDraftedRows,
  checkApprovalRecord,
  draftMeaningAloneRows,
  reportSearchRows,
} from '../../../src/migrate/search-rows.ts';
import { MIGRATE_EXIT } from '../../../src/migrate/source.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

requirePlatformIt('MOVE-012-SEARCH-ROWS');

/**
 * Build the 25-row operator file from real document rows.
 *
 * 19 distinct queries, 6 asked twice with a different document, and every row
 * shares at least two words with its document (measured by `sharedWordsIn`).
 * The queries are derived from real title words — never typed into the test.
 */
function build25RowFile(
  docs: ReadonlyArray<{ id: string; title: string; content: string }>
): KnownAnswerEntry[] {
  const entries: KnownAnswerEntry[] = [];
  const usedIds = new Set<string>();

  // Find 6 pairs of documents that share 2+ title words (for "asked twice").
  const pairs: Array<{ query: string; idA: string; idB: string }> = [];
  for (let i = 0; i < docs.length && pairs.length < 6; i++) {
    if (usedIds.has(docs[i].id)) continue;
    for (let j = i + 1; j < docs.length && pairs.length < 6; j++) {
      if (usedIds.has(docs[j].id)) continue;
      const wordsA = queryWords(docs[i].title);
      const wordsB = queryWords(docs[j].title);
      const shared = wordsA.filter((w) => wordsB.includes(w) && w.length > 2);
      if (shared.length >= 2) {
        pairs.push({
          query: shared.slice(0, 2).join(' '),
          idA: docs[i].id,
          idB: docs[j].id,
        });
        usedIds.add(docs[i].id);
        usedIds.add(docs[j].id);
        break;
      }
    }
  }
  if (pairs.length < 6) {
    throw new Error(
      `MOVE-012 fixture: found only ${pairs.length} document pairs sharing 2+ title words; need 6`
    );
  }

  // 6 pairs × 2 rows = 12 rows (6 distinct queries, each asked twice).
  for (const pair of pairs) {
    entries.push({ query: pair.query, document: pair.idA });
    entries.push({ query: pair.query, document: pair.idB });
  }

  // 13 unique rows to reach 25 (13 more distinct queries).
  for (const doc of docs) {
    if (entries.length >= 25) break;
    if (usedIds.has(doc.id)) continue;
    const words = queryWords(doc.title).filter((w) => w.length > 2);
    if (words.length >= 2) {
      entries.push({ query: words.slice(0, 2).join(' '), document: doc.id });
      usedIds.add(doc.id);
    }
  }
  if (entries.length !== 25) {
    throw new Error(`MOVE-012 fixture: built ${entries.length} rows, need exactly 25`);
  }
  return entries;
}

describe('MOVE-012-SEARCH-ROWS', () => {
  let runDir = '';
  let world: FixtureWorld | null = null;
  let allDocs: Array<{ id: string; title: string; content: string }> = [];
  const docMap = new Map<string, { title: string; content: string }>();

  beforeAll(async () => {
    // A deep TMPDIR puts the fixture cluster's Unix socket over macOS's
    // 103-byte path limit ('FATAL: could not create any Unix-domain
    // sockets'), so prefer a short base when the temp root is long.
    const shortBase = tmpdir().length <= 40 ? tmpdir() : '/tmp';
    runDir = mkdtempSync(join(shortBase, 'move-012-'));
    world = await buildFixtureWorld(runDir, {
      runId: `move012_${String(process.pid)}`,
    });
    const sql = postgres(world.databaseUrl, {
      max: 2,
      prepare: false,
      onnotice: () => {},
    });
    try {
      allDocs = await sql`
        select id::text as id, coalesce(title, '') as title, coalesce(content, '') as content
          from public.documents order by id`;
    } finally {
      await sql.end({ timeout: 5 }).catch(() => undefined);
    }
    for (const d of allDocs) {
      docMap.set(d.id, { title: d.title, content: d.content });
      docMap.set(d.title, { title: d.title, content: d.content });
    }
  }, 1_200_000);

  afterAll(async () => {
    if (world !== null) await world.stop();
    if (runDir !== '') rmSync(runDir, { recursive: true, force: true });
  }, 300_000);

  it('MOVE-012-SEARCH-ROWS', { timeout: 600_000 }, async () => {
    // ── Build the 25-row file from real documents ──────────────────────────
    const entries = build25RowFile(allDocs);
    const knownAnswersPath = join(runDir, 'known-answers.json');
    const approvalPath = join(runDir, 'known-answers-approval.txt');
    writeFileSync(knownAnswersPath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');

    // Read through the real reader (reuses readKnownAnswerFile).
    const readEntries = readKnownAnswerFile(knownAnswersPath);
    expect(readEntries).toHaveLength(25);

    // Every row shares at least two words with its real document.
    for (const entry of readEntries) {
      const doc = docMap.get(entry.document);
      expect(doc, `document ${entry.document} not found`).toBeDefined();
      if (doc === undefined) continue;
      const words = queryWords(entry.query);
      const shared = sharedWordsIn(words, doc.title, doc.content);
      expect(shared.length).toBeGreaterThanOrEqual(2);
    }

    const resolveDoc = (doc: string) => docMap.get(doc) ?? null;

    // ── AC-1: the report names counts, meaning-alone state, and approval ──
    const report1 = reportSearchRows({ entries: readEntries, resolveDoc, approvalPath });
    expect(report1.exitCode).toBe(MIGRATE_EXIT.ok);
    expect(report1.lines).toContain(
      'known-answer file: 25 rows, 19 distinct questions, 6 asked twice'
    );
    expect(report1.lines).toContain(
      'meaning-alone rows: 0 of 25 — every row shares at least two words with its document'
    );
    expect(
      report1.lines.some((l) => l.includes('is missing') && l.includes('not approved yet'))
    ).toBe(true);

    // ── AC-2: draft q26/q27 that share no word with their real documents ──
    const draft = draftMeaningAloneRows({ entries: readEntries, candidateDocs: allDocs });
    expect(draft.newRows).toHaveLength(2);
    expect(new Set([...readEntries, ...draft.newRows].map((row) => row.query)).size).toBe(21);

    // A query already in the file must also be excluded from a later draft.
    const withExistingDraft = [...readEntries, draft.newRows[0]];
    const nextDraft = draftMeaningAloneRows({
      entries: withExistingDraft,
      candidateDocs: allDocs,
    });
    const existingQueries = new Set(withExistingDraft.map((row) => row.query));
    for (const row of nextDraft.newRows) {
      expect(existingQueries.has(row.query)).toBe(false);
    }
    expect(new Set(nextDraft.newRows.map((row) => row.query)).size).toBe(2);
    expect(draft.report).toContain(
      'ask the owner to approve these two rows in ~/known-answers-approval.txt (gate step 21) before the searches run'
    );

    for (const row of [...draft.newRows, ...nextDraft.newRows]) {
      const doc = docMap.get(row.document);
      expect(doc, `draft document ${row.document} not found`).toBeDefined();
      if (doc === undefined) continue;
      const words = queryWords(row.query);
      const shared = sharedWordsIn(words, doc.title, doc.content);
      expect(shared, `q26/q27 query "${row.query}" shares words with its document`).toHaveLength(0);
      expect(Object.keys(row).sort()).toEqual(['document', 'query']);
    }

    // Append and re-read: 27 rows, 21 distinct, 6 asked twice, 2 meaning-alone.
    appendDraftedRows(knownAnswersPath, readEntries, draft.newRows);
    const readEntries2 = readKnownAnswerFile(knownAnswersPath);
    expect(readEntries2).toHaveLength(27);

    const report2 = reportSearchRows({ entries: readEntries2, resolveDoc, approvalPath });
    expect(report2.exitCode).toBe(MIGRATE_EXIT.ok);
    expect(report2.lines).toContain(
      'known-answer file: 27 rows, 21 distinct questions, 6 asked twice'
    );
    expect(report2.lines).toContain('meaning-alone rows: 2 of 27 (q26, q27)');

    // ── AC-3: the approval check matches verbatim, refuses by name ────────
    const meaningAloneRows = [
      { id: 'q26', query: draft.newRows[0].query, document: draft.newRows[0].document },
      { id: 'q27', query: draft.newRows[1].query, document: draft.newRows[1].document },
    ];

    // Missing record → exit 2 naming the path.
    const missing = checkApprovalRecord({
      approvalText: null,
      approvalPath,
      meaningAloneRows,
    });
    expect(missing.exitCode).toBe(MIGRATE_EXIT.refused);
    expect(missing.report[0]).toContain('approval record missing:');

    // Matching record → exit 0 naming both rows.
    const matchingText = [
      `q26: ${meaningAloneRows[0].query} -> ${meaningAloneRows[0].document}`,
      `q27: ${meaningAloneRows[1].query} -> ${meaningAloneRows[1].document}`,
      'approved by owner 2026-11-12',
    ].join('\n');
    const matching = checkApprovalRecord({
      approvalText: matchingText,
      approvalPath,
      meaningAloneRows,
    });
    expect(matching.exitCode).toBe(MIGRATE_EXIT.ok);
    expect(matching.report[0]).toContain(
      'approved: 2 meaning-alone rows (q26, q27) match the record'
    );

    // Mismatched record → exit 2 naming what differs.
    const mismatchText = [
      `q26: wrong query -> ${meaningAloneRows[0].document}`,
      'approved by owner 2026-11-12',
    ].join('\n');
    const mismatch = checkApprovalRecord({
      approvalText: mismatchText,
      approvalPath,
      meaningAloneRows,
    });
    expect(mismatch.exitCode).toBe(MIGRATE_EXIT.refused);
    expect(mismatch.report[0]).toContain('approval record does not match q26:');
  });
});
