/**
 * MOVE-012 — the operator's known-answer rows, read with the owner's file in
 * hand and their approval read from record before any search runs.
 *
 * What this lane proves, against the real fixture world's Postgres cluster:
 *
 * - AC-1: the 25-row file reads `known-answer file: 25 rows, 19 distinct
 *   questions, 6 asked twice`, `meaning-alone rows: 0 of 25 — every row shares
 *   at least two words with its document`, and the exact missing-approval line
 *   `approval record: ~/known-answers-approval.txt is missing — the two
 *   meaning-alone rows are not approved yet`, exit 0 — with the display path
 *   (`~/…`) and the resolved path (checked for existence) held apart.
 * - AC-2: the draft appends exactly q26 and q27 whose queries share NO word
 *   with their real documents (MOVE-007's `sharedWordsIn`) and whose documents
 *   the old system's own meaning search — `rrfHybridDocumentSearch` over the
 *   cluster with the fleet's `embed` role — ranks within its first 10. The
 *   append inserts into the raw file text before its closing bracket, so the
 *   owner's original bytes survive untouched — proved on a non-canonical file
 *   with compact formatting, an extra key, and a document with surrounding
 *   spaces. A drafted query sharing a word with its document refuses the draft
 *   naming that word and leaves the file unchanged.
 * - AC-3: `checkApprovalRecord` exits 0 only for the owner's verbatim record
 *   (each row's id, query and document compared exactly, plus one approval
 *   line naming the owner and a real ISO date), and exits 2 naming the
 *   differing field with expected and found values for a superstring query, a
 *   swapped or wrong id, a changed document, or an approval line without a
 *   date. The file must hold exactly q26 and q27 as meaning-alone rows; an
 *   empty, partial or differently numbered set cannot be approved. The rows
 *   compared with the record are read back from the file, not the draft.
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
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { embed as fleetEmbed } from '../../../src/inference/embed.ts';
import {
  type KnownAnswerEntry,
  openOldSide,
  queryWords,
  readKnownAnswerFile,
  searchName,
  sharedWordsIn,
} from '../../../src/migrate/known-answers.ts';
import {
  appendDraftedRows,
  checkApprovalRecord,
  type DraftCandidate,
  draftMeaningAloneRows,
  readMeaningAloneRows,
  reportSearchRows,
} from '../../../src/migrate/search-rows.ts';
import { MIGRATE_EXIT, MigrateError } from '../../../src/migrate/source.ts';
import { rrfHybridDocumentSearch } from '../../../src/search/rrf.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { buildFixtureWorld, type FixtureWorld } from './harness/fixture-world.ts';

requirePlatformIt('MOVE-012-SEARCH-ROWS');

/** `e2eUuid('b', n)` — the fixture corpus's own document id for document n. */
function fixtureDocumentId(n: number): string {
  return `00000000-0000-4000-8000-${`b${n.toString(16).padStart(11, '0')}`}`;
}

/**
 * Document 20 `Serving economics of small models` — the corpus's designed
 * zero-shared-words neighbor. The corpus pins that NONE of `cost`, `per`,
 * `token`, `across`, `provider` (nor `frugal`, `tariff`, `math` per MOVE-007's
 * fixture) appears in its title or text even as a substring, and that only the
 * vector leg of the hybrid oracle can surface it for the fragment query —
 * "the broad top-10 carries all three kinds".
 */
const NEIGHBOR_ID = fixtureDocumentId(20);

/**
 * Planner-drafted candidates for document 20 — topical paraphrases of
 * "serving economics of small models" in words the corpus guarantees appear
 * nowhere in its title or text, each checked at draft time with MOVE-007's
 * `sharedWordsIn` and confirmed by the old system's own meaning search before
 * any row is written.
 *
 * `frugal tariff math` is MOVE-007's designed meaning-alone query for this
 * document; `cost per token across providers` is the fragment query the corpus
 * built the neighbor for ("the vector leg must [surface it]"). The rest are
 * the same vocabulary in other orders — same topic, so the draft can still
 * confirm two rows if one ordering falls outside the first 10.
 */
const DRAFT_POOL: readonly DraftCandidate[] = [
  { query: 'frugal tariff math', document: NEIGHBOR_ID },
  { query: 'cost per token across providers', document: NEIGHBOR_ID },
  { query: 'token cost across providers', document: NEIGHBOR_ID },
  { query: 'cost across providers per token', document: NEIGHBOR_ID },
  { query: 'frugal cost math', document: NEIGHBOR_ID },
  { query: 'tariff math providers', document: NEIGHBOR_ID },
];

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
    if (world === null) throw new Error('the fixture world did not build');
    const resolveDoc = (doc: string) => docMap.get(doc) ?? null;

    // ── Build the 25-row file from real documents ──────────────────────────
    const entries = build25RowFile(allDocs);
    const knownAnswersPath = join(runDir, 'known-answers.json');
    // The owner's file is written once; the draft must never rewrite its bytes.
    writeFileSync(knownAnswersPath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
    const originalBytes = readFileSync(knownAnswersPath, 'utf8');

    const readEntries = readKnownAnswerFile(knownAnswersPath);
    expect(readEntries).toHaveLength(25);

    // Every row shares at least two words with its real document.
    for (const entry of readEntries) {
      const doc = resolveDoc(entry.document);
      expect(doc, `document ${entry.document} not found`).toBeDefined();
      if (doc === undefined) continue;
      const words = queryWords(entry.query);
      const shared = sharedWordsIn(words, doc.title, doc.content);
      expect(shared.length).toBeGreaterThanOrEqual(2);
    }

    // ── AC-1: the report names counts, meaning-alone state, and approval ──
    // Finding 5: the display path is `~/…` while the EXISTENCE check reads the
    // resolved path. The line is asserted exactly, not by loose containment.
    const resolvedApprovalPath = join(runDir, 'known-answers-approval.txt');
    const displayApprovalPath = '~/known-answers-approval.txt';
    const report1 = reportSearchRows({
      entries: readEntries,
      resolveDoc,
      approvalPath: resolvedApprovalPath,
      approvalDisplayPath: displayApprovalPath,
    });
    expect(report1.exitCode).toBe(MIGRATE_EXIT.ok);
    expect(report1.lines).toContain(
      'known-answer file: 25 rows, 19 distinct questions, 6 asked twice'
    );
    expect(report1.lines).toContain(
      'meaning-alone rows: 0 of 25 — every row shares at least two words with its document'
    );
    expect(report1.lines).toContain(
      'approval record: ~/known-answers-approval.txt is missing — the two meaning-alone rows are not approved yet'
    );
    // AC-1 must_not: the report writes nothing at all.
    expect(readFileSync(knownAnswersPath, 'utf8')).toBe(originalBytes);

    // Finding 5's discrimination: with the record present at the RESOLVED
    // path, the report stops claiming it is missing — a tilde-only existence
    // check (the bug) would still print "is missing" here.
    writeFileSync(resolvedApprovalPath, 'approved by owner 2026-11-12\n');
    const reportWithRecord = reportSearchRows({
      entries: readEntries,
      resolveDoc,
      approvalPath: resolvedApprovalPath,
      approvalDisplayPath: displayApprovalPath,
    });
    expect(reportWithRecord.lines.join('\n')).not.toContain('is missing');

    // An approval line alone cannot approve the file before q26/q27 exist.
    const beforeDraftRows = readMeaningAloneRows(knownAnswersPath, resolveDoc);
    expect(beforeDraftRows).toHaveLength(0);
    const beforeDraftApproval = checkApprovalRecord({
      approvalText: readFileSync(resolvedApprovalPath, 'utf8'),
      approvalPath: resolvedApprovalPath,
      meaningAloneRows: beforeDraftRows,
    });
    expect(beforeDraftApproval.exitCode).toBe(MIGRATE_EXIT.refused);
    expect(beforeDraftApproval.report).toEqual([
      'approval record does not match: the file holds 0 meaning-alone rows, expected q26 and q27',
    ]);
    rmSync(resolvedApprovalPath);

    // ── Finding 6a: the "two words" clause is measured, not assumed ───────
    // Rows sharing exactly ONE word must not be reported as sharing two.
    const oneWordRows: KnownAnswerEntry[] = [
      { query: 'serving', document: NEIGHBOR_ID },
      { query: 'models', document: NEIGHBOR_ID },
    ];
    const oneWordReport = reportSearchRows({
      entries: oneWordRows,
      resolveDoc,
      approvalPath: resolvedApprovalPath,
      approvalDisplayPath: displayApprovalPath,
    });
    expect(oneWordReport.lines).toContain(
      'meaning-alone rows: 0 of 2 — every row shares at least one word with its document'
    );
    expect(oneWordReport.lines.join('\n')).not.toContain('at least two words');

    // ── Finding 6c: "asked twice" counts questions asked EXACTLY twice ────
    const thriceRows: KnownAnswerEntry[] = [
      { query: 'serving', document: NEIGHBOR_ID },
      { query: 'serving', document: NEIGHBOR_ID },
      { query: 'serving', document: NEIGHBOR_ID },
      { query: 'models', document: NEIGHBOR_ID },
      { query: 'models', document: NEIGHBOR_ID },
    ];
    const thriceReport = reportSearchRows({
      entries: thriceRows,
      resolveDoc,
      approvalPath: resolvedApprovalPath,
      approvalDisplayPath: displayApprovalPath,
    });
    // 'serving' is asked three times and must NOT count; 'models' twice does.
    expect(thriceReport.lines).toContain(
      'known-answer file: 5 rows, 2 distinct questions, 1 asked twice'
    );

    // ── Finding 6b: an unresolved document is refused by its row name ─────
    const unresolved: KnownAnswerEntry[] = [
      { query: 'serving economics', document: NEIGHBOR_ID },
      { query: 'small model', document: 'No Such Document Anywhere' },
    ];
    expect(() =>
      reportSearchRows({
        entries: unresolved,
        resolveDoc,
        approvalPath: resolvedApprovalPath,
        approvalDisplayPath: displayApprovalPath,
      })
    ).toThrowError(MigrateError);
    expect(() =>
      reportSearchRows({
        entries: unresolved,
        resolveDoc,
        approvalPath: resolvedApprovalPath,
        approvalDisplayPath: displayApprovalPath,
      })
    ).toThrowError(/q02 names document No Such Document Anywhere/);

    const side = await openOldSide(world.databaseUrl);
    try {
      // ── Finding 4: a drafted query sharing a word refuses, file unchanged ─
      const poisoned: DraftCandidate[] = [
        { query: 'serving economics parade', document: NEIGHBOR_ID },
      ];
      await expect(
        draftMeaningAloneRows({
          entries: readEntries,
          candidates: poisoned,
          candidateDocs: allDocs,
          side,
        })
      ).rejects.toThrowError(
        /no row was written: the drafted query shares the word "serving" with its document/
      );
      expect(readFileSync(knownAnswersPath, 'utf8')).toBe(originalBytes);

      // ── AC-2: draft two meaning-alone rows confirmed by the old search ──
      const draft = await draftMeaningAloneRows({
        entries: readEntries,
        candidates: DRAFT_POOL,
        candidateDocs: allDocs,
        side,
      });
      expect(draft.newRows).toHaveLength(2);

      // TC-3: exactly q26 and q27, exactly the keys query and document.
      for (const row of draft.newRows) {
        expect(Object.keys(row).sort()).toEqual(['document', 'query']);
      }

      // 21 distinct questions: the two new queries are new and distinct.
      const queries = new Set([...readEntries, ...draft.newRows].map((row) => row.query));
      expect(queries.size).toBe(21);

      // TC-4: each query shares NO word with its real document — MOVE-007's
      // own measurement over the real rows, never a re-implementation.
      for (const row of draft.newRows) {
        const doc = resolveDoc(row.document);
        expect(doc, `draft document ${row.document} not found`).toBeDefined();
        if (doc === undefined) continue;
        const shared = sharedWordsIn(queryWords(row.query), doc.title, doc.content);
        expect(shared, `drafted query "${row.query}" shares words with its document`).toHaveLength(
          0
        );
      }

      // Finding 1: both drafted rows are FOUND by the old system's own meaning
      // search — rrfHybridDocumentSearch over the real cluster with the fleet's
      // embed role — within its first 10. Not "measured absent": retrievable.
      for (const row of draft.newRows) {
        const ranked = await rankDocumentIds(side, row.query);
        expect(
          ranked,
          `the old system's meaning search must rank ${row.document} in its first 10 for "${row.query}"`
        ).toContain(row.document);
      }

      // The draft names both rows (by qNN, query and document only) and the
      // ask-the-owner line verbatim.
      const reportText = draft.report.join('\n');
      expect(reportText).toContain(
        'ask the owner to approve these two rows in ~/known-answers-approval.txt (gate step 21) before the searches run'
      );
      const rowName = (index: number) => searchName(readEntries.length + index);
      expect(reportText).toContain(rowName(0));
      expect(reportText).toContain(rowName(1));
      expect(reportText).toContain(draft.newRows[0].query);
      expect(reportText).toContain(draft.newRows[1].query);

      // ── AC-2 / Finding 2: the append preserves the owner's bytes ────────
      appendDraftedRows(knownAnswersPath, readEntries, draft.newRows);
      const appendedBytes = readFileSync(knownAnswersPath, 'utf8');
      const closeAt = originalBytes.lastIndexOf(']');
      // The original bytes before the closing bracket are an unchanged prefix…
      expect(appendedBytes.startsWith(originalBytes.slice(0, closeAt))).toBe(true);
      // …and the closing bracket and everything after it survive at the end.
      expect(appendedBytes.endsWith(originalBytes.slice(closeAt))).toBe(true);

      // Re-read: 27 rows, 21 distinct, 6 asked twice, meaning-alone 2 of 27.
      const readEntries2 = readKnownAnswerFile(knownAnswersPath);
      expect(readEntries2).toHaveLength(27);
      const report2 = reportSearchRows({
        entries: readEntries2,
        resolveDoc,
        approvalPath: resolvedApprovalPath,
        approvalDisplayPath: displayApprovalPath,
      });
      expect(report2.exitCode).toBe(MIGRATE_EXIT.ok);
      expect(report2.lines).toContain(
        'known-answer file: 27 rows, 21 distinct questions, 6 asked twice'
      );
      expect(report2.lines).toContain(`meaning-alone rows: 2 of 27 (${rowName(0)}, ${rowName(1)})`);

      // ── Finding 2: a NON-CANONICAL file is appended to, never rewritten ─
      // Compact formatting, an extra key, and a document with surrounding
      // spaces must all survive byte-for-byte in the original region.
      const oddPath = join(runDir, 'known-answers-odd.json');
      const oddRaw =
        '[{"query":"alpha","document":"  doc-1  ","note":"keep"},{"query":"beta","document":"doc-2"}]';
      writeFileSync(oddPath, oddRaw);
      const oddEntries = readKnownAnswerFile(oddPath);
      expect(oddEntries).toHaveLength(2);
      appendDraftedRows(oddPath, oddEntries, draft.newRows);
      const oddResult = readFileSync(oddPath, 'utf8');
      const oddClose = oddRaw.lastIndexOf(']');
      expect(oddResult.startsWith(oddRaw.slice(0, oddClose))).toBe(true);
      expect(oddResult.endsWith(oddRaw.slice(oddClose))).toBe(true);
      const oddParsed = JSON.parse(oddResult) as Array<Record<string, unknown>>;
      expect(oddParsed).toHaveLength(4);
      expect(oddParsed[0].note).toBe('keep');
      expect(oddParsed[0].document).toBe('  doc-1  ');

      // Finding 2: an unsafe shape is refused, never rewritten.
      const unsafePath = join(runDir, 'known-answers-unsafe.json');
      const unsafeRaw = '{"rows":[]}';
      writeFileSync(unsafePath, unsafeRaw);
      expect(() => appendDraftedRows(unsafePath, [], draft.newRows)).toThrowError(
        /no row was written/
      );
      expect(readFileSync(unsafePath, 'utf8')).toBe(unsafeRaw);

      // ── AC-3: the approval record is matched strictly ───────────────────
      const meaningAloneRows = readMeaningAloneRows(knownAnswersPath, resolveDoc);
      expect(meaningAloneRows).toEqual(
        readEntries2.slice(25).map((row, index) => ({ id: rowName(index), ...row }))
      );
      const rowLine = (id: string, query: string, document: string) =>
        `${id}: ${query} -> ${document}`;

      // Neither a partial set nor two rows under other ids can be approved,
      // even when the record names every row that the real file holds.
      for (const invalid of [
        {
          name: 'partial',
          entries: readEntries2.slice(0, 26),
          ids: ['q26'],
          message:
            'approval record does not match: the file holds 1 meaning-alone rows (q26), expected q26 and q27',
        },
        {
          name: 'wrong-ids',
          entries: readEntries2.slice(25),
          ids: ['q01', 'q02'],
          message:
            'approval record does not match: the file holds 2 meaning-alone rows (q01, q02), expected q26 and q27',
        },
      ]) {
        const path = join(runDir, `known-answers-${invalid.name}.json`);
        writeFileSync(path, JSON.stringify(invalid.entries));
        const rows = readMeaningAloneRows(path, resolveDoc);
        expect(rows.map((row) => row.id)).toEqual(invalid.ids);
        const checked = checkApprovalRecord({
          approvalText: [
            ...rows.map((row) => rowLine(row.id, row.query, row.document)),
            'approved by owner 2026-11-12',
          ].join('\n'),
          approvalPath: resolvedApprovalPath,
          meaningAloneRows: rows,
        });
        expect(checked.exitCode).toBe(MIGRATE_EXIT.refused);
        expect(checked.report).toEqual([invalid.message]);
      }

      // The owner's verbatim record → exit 0, naming both rows.
      const record = [
        rowLine(meaningAloneRows[0].id, meaningAloneRows[0].query, meaningAloneRows[0].document),
        rowLine(meaningAloneRows[1].id, meaningAloneRows[1].query, meaningAloneRows[1].document),
        'approved by owner 2026-11-12',
      ].join('\n');
      const matching = checkApprovalRecord({
        approvalText: record,
        approvalPath: resolvedApprovalPath,
        meaningAloneRows,
      });
      expect(matching.exitCode).toBe(MIGRATE_EXIT.ok);
      expect(matching.report[0]).toBe(
        `approved: 2 meaning-alone rows (${meaningAloneRows[0].id}, ${meaningAloneRows[1].id}) match the record`
      );

      // Read a changed file rather than trusting the earlier draft: the old
      // record must now disagree with the query actually held in q26.
      const changedPath = join(runDir, 'known-answers-changed.json');
      writeFileSync(
        changedPath,
        JSON.stringify(
          readEntries2.map((row, index) =>
            index === 25 ? { ...row, query: row.query.toUpperCase() } : row
          )
        )
      );
      const changedRows = readMeaningAloneRows(changedPath, resolveDoc);
      expect(changedRows[0].query).toBe(readEntries2[25].query.toUpperCase());
      const changedFileCheck = checkApprovalRecord({
        approvalText: record,
        approvalPath: resolvedApprovalPath,
        meaningAloneRows: changedRows,
      });
      expect(changedFileCheck.exitCode).toBe(MIGRATE_EXIT.refused);
      expect(changedFileCheck.report[0]).toContain(
        'approval record does not match q26: query differs'
      );

      // A missing record → exit 2 naming the path.
      const missing = checkApprovalRecord({
        approvalText: null,
        approvalPath: resolvedApprovalPath,
        meaningAloneRows,
      });
      expect(missing.exitCode).toBe(MIGRATE_EXIT.refused);
      expect(missing.report[0]).toBe(`approval record missing: ${resolvedApprovalPath}`);

      // A SUPERSTRING query must not match → refused naming the row and the
      // differing field with expected and found values.
      const superstring = [
        rowLine(
          meaningAloneRows[0].id,
          `${meaningAloneRows[0].query} dancing`,
          meaningAloneRows[0].document
        ),
        rowLine(meaningAloneRows[1].id, meaningAloneRows[1].query, meaningAloneRows[1].document),
        'approved by owner 2026-11-12',
      ].join('\n');
      const superstringCheck = checkApprovalRecord({
        approvalText: superstring,
        approvalPath: resolvedApprovalPath,
        meaningAloneRows,
      });
      expect(superstringCheck.exitCode).toBe(MIGRATE_EXIT.refused);
      expect(superstringCheck.report[0]).toContain(
        `approval record does not match ${meaningAloneRows[0].id}: query differs`
      );
      expect(superstringCheck.report[0]).toContain(`expected "${meaningAloneRows[0].query}"`);
      expect(superstringCheck.report[0]).toContain(`found "${meaningAloneRows[0].query} dancing"`);

      // A SWAPPED id must not match → refused naming the row.
      const swapped = [
        rowLine(meaningAloneRows[1].id, meaningAloneRows[0].query, meaningAloneRows[0].document),
        rowLine(meaningAloneRows[0].id, meaningAloneRows[1].query, meaningAloneRows[1].document),
        'approved by owner 2026-11-12',
      ].join('\n');
      const swappedCheck = checkApprovalRecord({
        approvalText: swapped,
        approvalPath: resolvedApprovalPath,
        meaningAloneRows,
      });
      expect(swappedCheck.exitCode).toBe(MIGRATE_EXIT.refused);
      expect(swappedCheck.report[0]).toContain('approval record does not match q26:');

      // A WRONG id names a row the file does not hold.
      const wrongId = [
        rowLine('q28', meaningAloneRows[0].query, meaningAloneRows[0].document),
        rowLine(meaningAloneRows[1].id, meaningAloneRows[1].query, meaningAloneRows[1].document),
        'approved by owner 2026-11-12',
      ].join('\n');
      const wrongIdCheck = checkApprovalRecord({
        approvalText: wrongId,
        approvalPath: resolvedApprovalPath,
        meaningAloneRows,
      });
      expect(wrongIdCheck.exitCode).toBe(MIGRATE_EXIT.refused);
      expect(wrongIdCheck.report[0]).toContain('approval record does not match q28:');

      // One line can never satisfy both rows: only q26's line → q27 refused.
      const oneLineOnly = [
        rowLine(meaningAloneRows[0].id, meaningAloneRows[0].query, meaningAloneRows[0].document),
        'approved by owner 2026-11-12',
      ].join('\n');
      const oneLineCheck = checkApprovalRecord({
        approvalText: oneLineOnly,
        approvalPath: resolvedApprovalPath,
        meaningAloneRows,
      });
      expect(oneLineCheck.exitCode).toBe(MIGRATE_EXIT.refused);
      expect(oneLineCheck.report[0]).toContain(
        `approval record does not match ${meaningAloneRows[1].id}:`
      );

      // A changed document is refused with expected and found values.
      const changedDocument = [
        rowLine(meaningAloneRows[0].id, meaningAloneRows[0].query, 'some-other-document'),
        rowLine(meaningAloneRows[1].id, meaningAloneRows[1].query, meaningAloneRows[1].document),
        'approved by owner 2026-11-12',
      ].join('\n');
      const changedDocumentCheck = checkApprovalRecord({
        approvalText: changedDocument,
        approvalPath: resolvedApprovalPath,
        meaningAloneRows,
      });
      expect(changedDocumentCheck.exitCode).toBe(MIGRATE_EXIT.refused);
      expect(changedDocumentCheck.report[0]).toContain(
        `approval record does not match ${meaningAloneRows[0].id}: document differs`
      );
      expect(changedDocumentCheck.report[0]).toContain(
        `expected "${meaningAloneRows[0].document}"`
      );
      expect(changedDocumentCheck.report[0]).toContain('found "some-other-document"');

      // An approval line WITHOUT a date is refused by name.
      const noDate = [
        rowLine(meaningAloneRows[0].id, meaningAloneRows[0].query, meaningAloneRows[0].document),
        rowLine(meaningAloneRows[1].id, meaningAloneRows[1].query, meaningAloneRows[1].document),
        'approved by owner',
      ].join('\n');
      const noDateCheck = checkApprovalRecord({
        approvalText: noDate,
        approvalPath: resolvedApprovalPath,
        meaningAloneRows,
      });
      expect(noDateCheck.exitCode).toBe(MIGRATE_EXIT.refused);
      expect(noDateCheck.report[0]).toContain('the approval line names no owner and ISO date');
    } finally {
      await side.close();
    }

    // The tool never writes the approval record — it is the owner's own.
    expect(existsSync(resolvedApprovalPath)).toBe(false);
    // The owner's file gained exactly two rows and nothing else.
    expect(readKnownAnswerFile(knownAnswersPath)).toHaveLength(27);
  });
});

/**
 * The old system's own meaning search — `rrfHybridDocumentSearch` over the
 * restored cluster with the fleet's `embed` role — run here independently of
 * the module under test so AC-2's "found by meaning" claim is proved twice.
 */
async function rankDocumentIds(
  side: Awaited<ReturnType<typeof openOldSide>>,
  query: string
): Promise<string[]> {
  const result = await rrfHybridDocumentSearch(side.db, side.sql, {
    query,
    limit: 10,
    embed: (text, mode) => fleetEmbed(text, mode, { databaseUrl: side.databaseUrl }),
  });
  return result.results.map((row) => row.document_id ?? '');
}
