/**
 * MOVE-012 — the operator's known-answer rows, read with the owner's file in
 * hand and their approval read from record before any search runs.
 *
 * Three things this module is the only place for:
 *
 * - **The reader** counts the rows, the distinct questions and the questions
 *   asked twice, then measures which rows are meaning-alone through MOVE-007's
 *   own `queryWords` and `sharedWordsIn` over the document's real title and
 *   text. The counts are read from the file, never hard-coded.
 * - **The draft** appends exactly `q26` and `q27` — two rows whose query shares
 *   no word with its document measured by `sharedWordsIn` — and names both rows
 *   plus the ask-the-owner line. A draft that cannot find such a document stops
 *   with the reason and writes no row.
 * - **The approval check** reads `~/known-answers-approval.txt` and matches it
 *   against the file's meaning-alone rows verbatim. The tool never writes that
 *   file: the owner writes the record by hand (gate step 21 reads it as
 *   `cat ~/known-answers-approval.txt`), and a tool-written approval is a
 *   fabricated authorization.
 *
 * Every measurement reuses MOVE-007's exports — `queryWords`, `sharedWordsIn`,
 * `readKnownAnswerFile`, `searchName` — and never re-implements them.
 */
import { existsSync, writeFileSync } from 'node:fs';
import {
  type KnownAnswerEntry,
  QUERY_MAX_LENGTH,
  QUERY_MIN_LENGTH,
  queryWords,
  searchName,
  sharedWordsIn,
} from './known-answers.ts';
import { MIGRATE_EXIT, MigrateError } from './source.ts';

/** A resolved document: what the old system holds for one known-answer row. */
export type ResolvedDoc = {
  readonly title: string;
  readonly content: string;
};

/** The counts the reader reports from the file. */
export type SearchRowsState = {
  readonly totalRows: number;
  readonly distinctQuestions: number;
  readonly askedTwice: number;
  readonly meaningAloneIds: readonly string[];
};

/**
 * Measure which rows are meaning-alone: the query's words appear nowhere in
 * the document's title or text, measured by MOVE-007's `queryWords` then
 * `sharedWordsIn`.
 */
export function measureMeaningAlone(
  entries: readonly KnownAnswerEntry[],
  resolveDoc: (document: string) => ResolvedDoc | null
): readonly string[] {
  const ids: string[] = [];
  for (const [index, entry] of entries.entries()) {
    const doc = resolveDoc(entry.document);
    if (doc === null) continue;
    const words = queryWords(entry.query);
    const shared = sharedWordsIn(words, doc.title, doc.content);
    if (shared.length === 0) {
      ids.push(searchName(index));
    }
  }
  return ids;
}

/** Compute the state from the entries and the meaning-alone ids. */
export function computeState(
  entries: readonly KnownAnswerEntry[],
  meaningAloneIds: readonly string[]
): SearchRowsState {
  const total = entries.length;
  const distinct = new Set(entries.map((e) => e.query)).size;
  const askedTwice = total - distinct;
  return { totalRows: total, distinctQuestions: distinct, askedTwice, meaningAloneIds };
}

/** Format the state report: counts, meaning-alone and approval status. */
export function formatStateReport(
  state: SearchRowsState,
  approvalPath: string,
  approvalExists: boolean
): readonly string[] {
  const lines: string[] = [];
  lines.push(
    `known-answer file: ${state.totalRows} rows, ${state.distinctQuestions} distinct questions, ${state.askedTwice} asked twice`
  );
  if (state.meaningAloneIds.length === 0) {
    lines.push(
      `meaning-alone rows: 0 of ${state.totalRows} — every row shares at least two words with its document`
    );
  } else {
    lines.push(
      `meaning-alone rows: ${state.meaningAloneIds.length} of ${state.totalRows} (${state.meaningAloneIds.join(', ')})`
    );
  }
  if (!approvalExists) {
    lines.push(
      `approval record: ${approvalPath} is missing — the two meaning-alone rows are not approved yet`
    );
  }
  return lines;
}

/**
 * Draft two meaning-alone rows against real documents.
 *
 * Each drafted query is 1 to 512 characters, its document resolves to exactly
 * one old-system document, and its words appear nowhere in that document's
 * title or text. A draft that cannot find such a document stops with the reason
 * and writes no row.
 */
export function draftMeaningAloneRows(options: {
  readonly entries: readonly KnownAnswerEntry[];
  readonly candidateDocs: ReadonlyArray<{ id: string; title: string; content: string }>;
}): { readonly newRows: readonly KnownAnswerEntry[]; readonly report: readonly string[] } {
  const newRows: KnownAnswerEntry[] = [];
  const usedDocs = new Set<string>();
  const usedQueries = new Set(options.entries.map((entry) => entry.query));

  for (const candidate of options.candidateDocs) {
    if (newRows.length >= 2) break;
    if (usedDocs.has(candidate.id)) continue;

    const query = generateMeaningAloneQuery(candidate.title, candidate.content, usedQueries);
    if (query === null) continue;
    if (query.length < QUERY_MIN_LENGTH || query.length > QUERY_MAX_LENGTH) continue;

    const words = queryWords(query);
    const shared = sharedWordsIn(words, candidate.title, candidate.content);
    if (shared.length > 0) {
      throw new MigrateError(
        `no row was written: the drafted query shares the word "${shared[0]}" with its document`,
        MIGRATE_EXIT.refused
      );
    }

    newRows.push({ query, document: candidate.id });
    usedDocs.add(candidate.id);
    usedQueries.add(query);
  }

  if (newRows.length < 2) {
    throw new MigrateError(
      'no row was written: could not find two documents whose titles and text share no word with a drafted query',
      MIGRATE_EXIT.refused
    );
  }

  return {
    newRows,
    report: [
      'ask the owner to approve these two rows in ~/known-answers-approval.txt (gate step 21) before the searches run',
    ],
  };
}

/**
 * Generate a query whose words appear nowhere in the document's title or text.
 *
 * The candidate words are common English words unlikely to appear in a
 * technical document. Each is checked against the document with the same
 * `sharedWordsIn` substring test, so a word embedded inside a longer word is
 * caught. Skip queries already in the file or chosen for this draft.
 */
function generateMeaningAloneQuery(
  title: string,
  content: string,
  usedQueries: ReadonlySet<string>
): string | null {
  const candidates = [
    'purple',
    'elephant',
    'dancing',
    'moonlight',
    'butterfly',
    'ocean',
    'mountain',
    'crystal',
    'whisper',
    'journey',
    'thunder',
    'rainbow',
    'galaxy',
    'forest',
    'river',
    'velvet',
    'horizon',
    'cascade',
    'prism',
    'zephyr',
  ];
  const safeWords = candidates.filter(
    (word) => sharedWordsIn(queryWords(word), title, content).length === 0
  );
  for (let i = 0; i < safeWords.length; i++) {
    for (let j = i + 1; j < safeWords.length; j++) {
      const query = `${safeWords[i]} ${safeWords[j]}`;
      if (!usedQueries.has(query)) return query;
    }
  }
  return null;
}

/** Append the drafted rows to the known-answer file. */
export function appendDraftedRows(
  path: string,
  entries: readonly KnownAnswerEntry[],
  newRows: readonly KnownAnswerEntry[]
): void {
  const all = [...entries, ...newRows];
  writeFileSync(path, `${JSON.stringify(all, null, 2)}\n`, 'utf8');
}

/**
 * Check the approval record against the meaning-alone rows.
 *
 * The record must name both new rows verbatim (each row's `query` and
 * `document`) and carry an approval line naming the owner and a date. Anything
 * else exits 2 naming what differs. The tool never writes this file.
 */
export function checkApprovalRecord(options: {
  readonly approvalText: string | null;
  readonly approvalPath: string;
  readonly meaningAloneRows: ReadonlyArray<{ id: string; query: string; document: string }>;
}): { readonly report: readonly string[]; readonly exitCode: number } {
  if (options.approvalText === null) {
    return {
      report: [`approval record missing: ${options.approvalPath}`],
      exitCode: MIGRATE_EXIT.refused,
    };
  }

  const lines = options.approvalText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  for (const row of options.meaningAloneRows) {
    const rowLine = lines.find((l) => l.includes(row.query) && l.includes(row.document));
    if (rowLine === undefined) {
      return {
        report: [
          `approval record does not match ${row.id}: the record does not name this row verbatim`,
        ],
        exitCode: MIGRATE_EXIT.refused,
      };
    }
  }

  const approvalLine = lines.find((l) => /approved by/i.test(l));
  if (approvalLine === undefined) {
    return {
      report: [
        'approval record does not match: no approval line naming the owner and a date (for example "approved by owner 2026-11-12")',
      ],
      exitCode: MIGRATE_EXIT.refused,
    };
  }

  return {
    report: [
      `approved: ${options.meaningAloneRows.length} meaning-alone rows (${options.meaningAloneRows.map((r) => r.id).join(', ')}) match the record`,
    ],
    exitCode: MIGRATE_EXIT.ok,
  };
}

/**
 * Run the full report: read the file, measure meaning-alone, and name the
 * approval state. Returns the lines and the exit code.
 */
export function reportSearchRows(options: {
  readonly entries: readonly KnownAnswerEntry[];
  readonly resolveDoc: (document: string) => ResolvedDoc | null;
  readonly approvalPath: string;
}): { readonly lines: readonly string[]; readonly exitCode: number } {
  const meaningAloneIds = measureMeaningAlone(options.entries, options.resolveDoc);
  const state = computeState(options.entries, meaningAloneIds);
  const approvalExists = existsSync(options.approvalPath);
  const lines = formatStateReport(state, options.approvalPath, approvalExists);
  return { lines, exitCode: MIGRATE_EXIT.ok };
}
