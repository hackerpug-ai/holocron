/**
 * MOVE-012 — the operator's known-answer rows, read with the owner's file in
 * hand, the two new meaning-alone rows drafted from planner- or model-drafted
 * candidates and confirmed by the old system's own meaning search, and the
 * owner's approval read from record before any search runs.
 *
 * Three things this module is the only place for:
 *
 * - **The reader** counts the rows, the distinct questions and the questions
 *   asked exactly twice, then measures which rows are meaning-alone through
 *   MOVE-007's own `queryWords` and `sharedWordsIn` over the document's real
 *   title and text. A row whose document resolves to nothing is refused by its
 *   row name — never silently skipped. The counts are read from the file,
 *   never hard-coded.
 * - **The draft** writes only rows that survive every check: the query is 1 to
 *   512 characters, its document resolves to exactly one old-system document,
 *   its words appear nowhere in that document's title or text (measured with
 *   `sharedWordsIn` — a hit refuses the draft naming the word), and the old
 *   system's own meaning search (`rrfHybridDocumentSearch` over the cluster
 *   with the fleet's `embed` role) ranks that document within its first ten.
 *   The queries are paraphrases of their document's own topic — the candidates
 *   arrive drafted per document from the planner or a model, never from an
 *   unrelated word list — so each row is found by meaning, not merely measured
 *   as absent. A draft that cannot confirm two rows stops with the reason and
 *   writes no row. The draft only inserts rows into the raw file text before
 *   its closing bracket, so every byte the owner already wrote is preserved.
 * - **The approval check** reads `~/known-answers-approval.txt` and matches it
 *   against the file's meaning-alone rows strictly: each record line is parsed
 *   into `qNN`, query and document and must equal the file's row exactly, and
 *   one approval line must name the owner and an ISO date. Anything else exits
 *   2 naming what differs. The tool never writes that file: the owner writes
 *   the record by hand (gate step 21 reads it as `cat ~/known-answers-approval.txt`),
 *   and a tool-written approval is a fabricated authorization.
 *
 * Every measurement reuses MOVE-007's exports — `queryWords`, `sharedWordsIn`,
 * `readKnownAnswerFile`, `searchName` — and never re-implements them.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Db, Sql } from '../db/client.ts';
import { type EmbedMode, embed as fleetEmbed } from '../inference/embed.ts';
import { RoleUnavailableError } from '../inference/resolve-model.ts';
import { rrfHybridDocumentSearch } from '../search/rrf.ts';
import {
  KNOWN_ANSWER_DEPTH,
  type KnownAnswerEntry,
  QUERY_MAX_LENGTH,
  QUERY_MIN_LENGTH,
  queryWords,
  readKnownAnswerFile,
  searchName,
  sharedWordsIn,
} from './known-answers.ts';
import { MIGRATE_EXIT, MigrateError } from './source.ts';

export { readKnownAnswerFile } from './known-answers.ts';

/** A resolved document: what the old system holds for one known-answer row. */
export type ResolvedDoc = {
  readonly title: string;
  readonly content: string;
};

/** What the meaning-alone measurement found across the file's rows. */
export type MeaningAloneMeasurement = {
  /** The `qNN` names of rows whose query shares no word with their document. */
  readonly meaningAloneIds: readonly string[];
  /** The smallest shared-word count any one row has — the report's claim. */
  readonly minSharedWords: number;
};

/** The counts the reader reports from the file. */
export type SearchRowsState = {
  readonly totalRows: number;
  readonly distinctQuestions: number;
  /** Questions that appear exactly twice — not rows minus distinct. */
  readonly askedTwice: number;
  readonly meaningAloneIds: readonly string[];
  readonly minSharedWords: number;
};

/** One planner- or model-drafted candidate row for the draft to judge. */
export type DraftCandidate = {
  readonly query: string;
  /** A document id, or an exact title. */
  readonly document: string;
};

/**
 * The old system's own search side — the restored cluster plus the database
 * URL the fleet's `embed` role writes its telemetry to.
 */
export type MeaningSearchSide = {
  readonly databaseUrl: string;
  readonly db: Db;
  readonly sql: Sql;
};

/** What the draft produced: the rows to append, and the report that names them. */
export type DraftedRows = {
  readonly newRows: readonly KnownAnswerEntry[];
  readonly report: readonly string[];
};

/** One meaning-alone row as the approval record must name it. */
export type MeaningAloneRow = {
  readonly id: string;
  readonly query: string;
  readonly document: string;
};

/**
 * Measure which rows are meaning-alone: the query's words appear nowhere in
 * the document's title or text, measured by MOVE-007's `queryWords` then
 * `sharedWordsIn`. A row whose document resolves to nothing is refused by its
 * row name — it is never silently skipped and counted as not meaning-alone.
 */
export function measureMeaningAlone(
  entries: readonly KnownAnswerEntry[],
  resolveDoc: (document: string) => ResolvedDoc | null
): MeaningAloneMeasurement {
  const ids: string[] = [];
  let minSharedWords = Number.POSITIVE_INFINITY;
  for (const [index, entry] of entries.entries()) {
    const doc = resolveDoc(entry.document);
    if (doc === null) {
      throw new MigrateError(
        `${searchName(index)} names document ${entry.document}, which the old system does not have — refusing to report meaning-alone rows by guess`,
        MIGRATE_EXIT.refused
      );
    }
    const words = queryWords(entry.query);
    const shared = sharedWordsIn(words, doc.title, doc.content);
    minSharedWords = Math.min(minSharedWords, shared.length);
    if (shared.length === 0) {
      ids.push(searchName(index));
    }
  }
  return {
    meaningAloneIds: ids,
    minSharedWords: entries.length === 0 ? 0 : minSharedWords,
  };
}

/** Read the file's measured meaning-alone rows, keeping their file-order ids. */
export function readMeaningAloneRows(
  path: string,
  resolveDoc: (document: string) => ResolvedDoc | null
): readonly MeaningAloneRow[] {
  const entries = readKnownAnswerFile(path);
  const ids = new Set(measureMeaningAlone(entries, resolveDoc).meaningAloneIds);
  return entries.flatMap((entry, index) => {
    const id = searchName(index);
    return ids.has(id) ? [{ id, query: entry.query, document: entry.document }] : [];
  });
}

/** Compute the state from the entries and the meaning-alone measurement. */
export function computeState(
  entries: readonly KnownAnswerEntry[],
  measurement: MeaningAloneMeasurement
): SearchRowsState {
  const frequencies = new Map<string, number>();
  for (const entry of entries) {
    frequencies.set(entry.query, (frequencies.get(entry.query) ?? 0) + 1);
  }
  let askedTwice = 0;
  for (const count of frequencies.values()) {
    if (count === 2) askedTwice += 1;
  }
  return {
    totalRows: entries.length,
    distinctQuestions: frequencies.size,
    askedTwice,
    meaningAloneIds: measurement.meaningAloneIds,
    minSharedWords: measurement.minSharedWords,
  };
}

/**
 * Format the state report: counts, meaning-alone and approval status.
 *
 * The "at least two words" clause is printed only when the measured minimum
 * shared-word count really is two or more; otherwise the clause names the
 * minimum that was measured. The approval line names the display path
 * (`~/known-answers-approval.txt`), which is not necessarily the resolved path
 * the existence check read.
 */
export function formatStateReport(
  state: SearchRowsState,
  approvalDisplayPath: string,
  approvalExists: boolean
): readonly string[] {
  const lines: string[] = [];
  lines.push(
    `known-answer file: ${state.totalRows} rows, ${state.distinctQuestions} distinct questions, ${state.askedTwice} asked twice`
  );
  if (state.meaningAloneIds.length === 0) {
    const shared = state.minSharedWords >= 2 ? 'two words' : 'one word';
    lines.push(
      `meaning-alone rows: 0 of ${state.totalRows} — every row shares at least ${shared} with its document`
    );
  } else {
    lines.push(
      `meaning-alone rows: ${state.meaningAloneIds.length} of ${state.totalRows} (${state.meaningAloneIds.join(', ')})`
    );
  }
  if (!approvalExists) {
    lines.push(
      `approval record: ${approvalDisplayPath} is missing — the two meaning-alone rows are not approved yet`
    );
  }
  return lines;
}

/**
 * Run the full report: read the entries, measure meaning-alone, and name the
 * approval state. `approvalPath` is the resolved path the existence check
 * reads; `approvalDisplayPath` is how the line names the record.
 */
export function reportSearchRows(options: {
  readonly entries: readonly KnownAnswerEntry[];
  readonly resolveDoc: (document: string) => ResolvedDoc | null;
  readonly approvalPath: string;
  readonly approvalDisplayPath?: string;
}): { readonly lines: readonly string[]; readonly exitCode: number } {
  const measurement = measureMeaningAlone(options.entries, options.resolveDoc);
  const state = computeState(options.entries, measurement);
  const approvalExists = existsSync(options.approvalPath);
  const display = options.approvalDisplayPath ?? options.approvalPath;
  const lines = formatStateReport(state, display, approvalExists);
  return { lines, exitCode: MIGRATE_EXIT.ok };
}

/**
 * Draft two meaning-alone rows from planner- or model-drafted candidates.
 *
 * Every candidate is judged before anything is written:
 *
 * 1. its document resolves to exactly one old-system document;
 * 2. its query shares NO word with that document's title or text — a hit
 *    refuses the whole draft naming the word (`sharedWordsIn`, MOVE-007's own
 *    measurement, over the real document rows);
 * 3. its query is 1 to 512 characters and asks a question the file does not
 *    already ask.
 *
 * Then, before a row is written, the old system's own meaning search —
 * `rrfHybridDocumentSearch` over the restored cluster with the fleet's `embed`
 * role — must rank that document within its first {@link KNOWN_ANSWER_DEPTH}.
 * That is what makes the row a paraphrase of its document's topic rather than
 * a string that merely avoids its words: the query has to retrieve the
 * document by meaning. The first two candidates that pass every check become
 * `q26` and `q27`; if fewer than two survive, the draft stops with the reason
 * and writes no row.
 */
export async function draftMeaningAloneRows(options: {
  readonly entries: readonly KnownAnswerEntry[];
  readonly candidates: readonly DraftCandidate[];
  readonly candidateDocs: ReadonlyArray<{ id: string; title: string; content: string }>;
  readonly side: MeaningSearchSide;
}): Promise<DraftedRows> {
  const reasons: string[] = [];
  const askedQueries = new Set(options.entries.map((entry) => entry.query));
  const usable: Array<{ query: string; document: string; documentId: string }> = [];

  for (const candidate of options.candidates) {
    const named = candidate.document.trim();
    const matches = options.candidateDocs.filter((doc) => doc.id === named || doc.title === named);
    if (matches.length !== 1) {
      reasons.push(
        `"${candidate.query}" names ${named} ${
          matches.length === 0
            ? 'which the old system does not have'
            : 'which matches several documents'
        }`
      );
      continue;
    }
    const doc = matches[0];
    if (doc === undefined) {
      reasons.push(`"${candidate.query}" names ${named} which resolves to no document row`);
      continue;
    }

    // MOVE-007's own measurement — a hit refuses the draft naming the word.
    const shared = sharedWordsIn(queryWords(candidate.query), doc.title, doc.content);
    if (shared.length > 0) {
      throw new MigrateError(
        `no row was written: the drafted query shares the word "${shared[0]}" with its document`,
        MIGRATE_EXIT.refused
      );
    }

    if (
      candidate.query.length < QUERY_MIN_LENGTH ||
      candidate.query.length > QUERY_MAX_LENGTH ||
      candidate.query.trim().length === 0
    ) {
      reasons.push(`"${candidate.query}" is not a query of 1 to ${QUERY_MAX_LENGTH} characters`);
      continue;
    }
    if (askedQueries.has(candidate.query)) {
      reasons.push(`"${candidate.query}" is already asked in the file`);
      continue;
    }
    askedQueries.add(candidate.query);
    usable.push({ query: candidate.query, document: named, documentId: doc.id });
  }

  const newRows: KnownAnswerEntry[] = [];
  for (const item of usable) {
    if (newRows.length >= 2) break;
    let rankedIds: readonly (string | null)[];
    try {
      const result = await rrfHybridDocumentSearch(options.side.db, options.side.sql, {
        query: item.query,
        limit: KNOWN_ANSWER_DEPTH,
        embed: (text: string, mode: EmbedMode) =>
          fleetEmbed(text, mode, { databaseUrl: options.side.databaseUrl }),
      });
      rankedIds = result.results.map((row) => row.document_id ?? null);
    } catch (error) {
      if (error instanceof RoleUnavailableError) {
        throw new MigrateError(
          "the fleet's embed role does not answer, so the drafted rows cannot be confirmed — no row was written. Start the home fleet's embed role, then run this again.",
          MIGRATE_EXIT.couldNotCheck
        );
      }
      throw error;
    }
    if (rankedIds.includes(item.documentId)) {
      newRows.push({ query: item.query, document: item.document });
    } else {
      reasons.push(
        `"${item.query}" did not find ${item.document} within the old system's first ${KNOWN_ANSWER_DEPTH}`
      );
    }
  }

  if (newRows.length < 2) {
    throw new MigrateError(
      `no row was written: the draft confirmed ${newRows.length} of 2 rows (${
        reasons.join('; ') || 'no candidates were drafted'
      })`,
      MIGRATE_EXIT.refused
    );
  }

  // The row lines are printed in the exact form the approval record parses, so
  // the owner can copy them into ~/known-answers-approval.txt verbatim.
  const report = [
    ...newRows.map(
      (row, index) =>
        `${searchName(options.entries.length + index)}: ${row.query} -> ${row.document}`
    ),
    'ask the owner to approve these two rows in ~/known-answers-approval.txt (gate step 21) before the searches run',
  ];
  return { newRows, report };
}

/**
 * Append the drafted rows by inserting them into the raw file text before its
 * closing bracket — every byte the owner already wrote is preserved.
 *
 * The shape is refused rather than rewritten when insertion cannot be done
 * safely: the file is not a JSON array, it changed since it was read, a row is
 * not a `{query, document}` object, or the closing bracket is not where this
 * tool can find it. Nothing is written on a refusal.
 */
export function appendDraftedRows(
  path: string,
  entries: readonly KnownAnswerEntry[],
  newRows: readonly KnownAnswerEntry[]
): void {
  if (newRows.length === 0) return;
  const raw = readFileSync(path, 'utf8');

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new MigrateError(
      `no row was written: the known-answer file ${path} is not JSON (${detail}) — the file is left exactly as it was`,
      MIGRATE_EXIT.refused
    );
  }
  if (!Array.isArray(parsed)) {
    throw new MigrateError(
      `no row was written: the known-answer file ${path} is not a JSON array — the file is left exactly as it was`,
      MIGRATE_EXIT.refused
    );
  }
  if (parsed.length !== entries.length) {
    throw new MigrateError(
      `no row was written: the known-answer file ${path} changed since it was read (${entries.length} rows then, ${parsed.length} rows now) — the file is left exactly as it was`,
      MIGRATE_EXIT.refused
    );
  }
  for (const row of parsed) {
    const record = row as Record<string, unknown>;
    if (
      typeof row !== 'object' ||
      row === null ||
      Array.isArray(row) ||
      typeof record.query !== 'string' ||
      typeof record.document !== 'string'
    ) {
      throw new MigrateError(
        `no row was written: the known-answer file ${path} holds a row that is not {"query": "…", "document": "…"} — the file is left exactly as it was`,
        MIGRATE_EXIT.refused
      );
    }
  }

  const closeIndex = raw.lastIndexOf(']');
  if (closeIndex === -1 || raw.slice(closeIndex + 1).trim() !== '') {
    throw new MigrateError(
      `no row was written: the known-answer file ${path} ends in a shape this tool cannot append to safely — the file is left exactly as it was`,
      MIGRATE_EXIT.refused
    );
  }

  const inserted = newRows
    .map((row) => JSON.stringify({ query: row.query, document: row.document }))
    .join(', ');
  const addition = parsed.length === 0 ? inserted : `, ${inserted}`;
  writeFileSync(path, `${raw.slice(0, closeIndex)}${addition}${raw.slice(closeIndex)}`, 'utf8');
}

/** The one approval line: an owner name and an ISO date. */
const APPROVAL_LINE = /^approved by (.+?) (\d{4}-\d{2}-\d{2})$/;

/** True for a real `YYYY-MM-DD` calendar date — not merely digit-shaped. */
function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split('-').map((part) => Number(part));
  const date = new Date(Date.UTC(year ?? 0, (month ?? 0) - 1, day ?? 0));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === (month ?? 0) - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Parse one record row line — shaped `qNN: <query> -> <document>` — into its
 * id, query and document, or null when the line names no row.
 */
function parseRowLine(line: string): { id: string; query: string; document: string } | null {
  const separator = line.indexOf(': ');
  if (separator === -1) return null;
  const id = line.slice(0, separator);
  if (!/^q\d+$/.test(id)) return null;
  const rest = line.slice(separator + ': '.length);
  const arrow = rest.indexOf(' -> ');
  if (arrow === -1) return null;
  return {
    id,
    query: rest.slice(0, arrow),
    document: rest.slice(arrow + ' -> '.length),
  };
}

/**
 * Check the approval record against the meaning-alone rows.
 *
 * The match is strict. Each record line is parsed into id, query and document
 * and must equal the file's row exactly — a superstring query, a swapped or
 * wrong id, or a changed document is refused naming the row and the differing
 * field with its expected and found values. One line can never satisfy two
 * rows. When the caller supplies the searches file, recorded rows bind to its
 * file-order ids, and every measured meaning-alone row needs its own line.
 * Legacy draft callers still require q26 and q27. The record also carries one
 * approval line naming the owner and an ISO date. Anything else exits 2 naming
 * what differs. The tool never writes this file.
 */
export function checkApprovalRecord(options: {
  readonly approvalText: string | null;
  readonly approvalPath: string;
  readonly meaningAloneRows: readonly MeaningAloneRow[];
  /** The current file's rows, when checking a searches run rather than a draft. */
  readonly searches?: readonly KnownAnswerEntry[];
}): { readonly report: readonly string[]; readonly exitCode: number } {
  if (options.approvalText === null) {
    return {
      report: [`approval record missing: ${options.approvalPath}`],
      exitCode: MIGRATE_EXIT.refused,
    };
  }

  const refuseRow = (id: string, what: string) => ({
    report: [`approval record does not match ${id}: ${what}`],
    exitCode: MIGRATE_EXIT.refused,
  });
  const refuseRecord = (what: string) => ({
    report: [`approval record does not match: ${what}`],
    exitCode: MIGRATE_EXIT.refused,
  });

  const expectedRows =
    options.searches === undefined
      ? options.meaningAloneRows
      : options.searches.map((row, index) => ({ id: searchName(index), ...row }));
  const expectedIds = new Set(expectedRows.map((row) => row.id));
  if (
    options.searches === undefined &&
    (options.meaningAloneRows.length !== 2 || !expectedIds.has('q26') || !expectedIds.has('q27'))
  ) {
    const ids = options.meaningAloneRows.map((row) => row.id).join(', ');
    return refuseRecord(
      `the file holds ${options.meaningAloneRows.length} meaning-alone rows${ids === '' ? '' : ` (${ids})`}, expected q26 and q27`
    );
  }

  const lines = options.approvalText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const rowLines: Array<{ id: string; query: string; document: string }> = [];
  const approvalLines: string[] = [];
  for (const line of lines) {
    const row = parseRowLine(line);
    if (row !== null) {
      rowLines.push(row);
      continue;
    }
    if (/^approved by /i.test(line)) {
      approvalLines.push(line);
      continue;
    }
    return refuseRecord(
      `the record carries a line that names neither a row nor an approval: "${line}"`
    );
  }

  const seen = new Set<string>();
  for (const row of rowLines) {
    if (seen.has(row.id)) return refuseRecord(`the record names ${row.id} twice`);
    seen.add(row.id);
  }

  for (const row of rowLines) {
    if (!expectedIds.has(row.id)) {
      return refuseRow(row.id, 'the record names a row the file does not hold');
    }
  }

  // Bind every recorded id, query and document to the supplied file, including
  // rows that are not meaning-alone. No recorded line may name an absent row.
  for (const expected of expectedRows) {
    const recorded = rowLines.find((row) => row.id === expected.id);
    if (recorded === undefined) continue;
    if (recorded.query !== expected.query) {
      return refuseRow(
        recorded.id,
        `query differs — expected "${expected.query}", found "${recorded.query}"`
      );
    }
    if (recorded.document !== expected.document) {
      return refuseRow(
        recorded.id,
        `document differs — expected "${expected.document}", found "${recorded.document}"`
      );
    }
  }

  for (const expected of options.meaningAloneRows) {
    const row = rowLines.find((line) => line.id === expected.id);
    if (row === undefined) {
      return refuseRow(
        expected.id,
        `no line names it — expected "${expected.id}: ${expected.query} -> ${expected.document}"`
      );
    }
  }

  if (approvalLines.length === 0) {
    return refuseRecord(
      'the record carries no approval line naming the owner and a date (for example "approved by owner 2026-11-12")'
    );
  }
  if (approvalLines.length > 1) {
    return refuseRecord(`the record carries ${approvalLines.length} approval lines, expected one`);
  }
  const approval = approvalLines[0] ?? '';
  const approvalMatch = APPROVAL_LINE.exec(approval);
  const owner = approvalMatch?.[1]?.trim() ?? '';
  const dated = approvalMatch?.[2] ?? '';
  if (owner === '' || !isIsoDate(dated)) {
    return refuseRecord(
      `the approval line names no owner and ISO date — expected "approved by <owner> <YYYY-MM-DD>", found "${approval}"`
    );
  }

  return {
    report: [
      `approved: ${options.meaningAloneRows.length} meaning-alone rows (${options.meaningAloneRows
        .map((row) => row.id)
        .join(', ')}) match the record`,
    ],
    exitCode: MIGRATE_EXIT.ok,
  };
}
