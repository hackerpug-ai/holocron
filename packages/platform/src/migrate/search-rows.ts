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
 * - **The approval check** (one checker, defined in `known-answers.ts` and
 *   re-exported here so this module's callers keep one entry point) reads
 *   `~/known-answers-approval.txt` and matches it
 *   against the file's meaning-alone rows strictly: each record line is parsed
 *   into `qNN`, query and document and must equal the file's row exactly, and
 *   one approval line must name the owner and an ISO date. Anything else exits
 *   2 naming what differs. The tool never writes that file: the owner writes
 *   the record by hand (gate step 21 reads it as `cat ~/known-answers-approval.txt`),
 *   and a tool-written approval is a fabricated authorization.
 *
 * Every measurement reuses MOVE-007's exports — `queryWords`, `sharedWordsIn`,
 * `readKnownAnswerFile`, `searchName` — and never re-implements them. The
 * old-side ranking is MOVE-007's `rankOldSystemQuery`; this module never calls
 * the search engine or the fleet directly.
 *
 * The CLI's `search-rows` handler delegates to {@link withSearchRowsReport}: the
 * reads, the snapshot's lifetime, document resolution, the draft, the report and
 * the append all belong to the operation, and the CLI keeps its own grammar,
 * output and exit mapping.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Db, Sql } from '../db/client.ts';
import { RoleUnavailableError } from '../inference/resolve-model.ts';
import {
  KNOWN_ANSWER_DEPTH,
  type KnownAnswerEntry,
  type MeaningAloneRow,
  openOldSide,
  QUERY_MAX_LENGTH,
  QUERY_MIN_LENGTH,
  queryWords,
  rankOldSystemQuery,
  readKnownAnswerFile,
  searchName,
  sharedWordsIn,
} from './known-answers.ts';
import { MIGRATE_EXIT, MigrateError } from './source.ts';

export { checkApprovalRecord, type MeaningAloneRow, readKnownAnswerFile } from './known-answers.ts';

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

/** The parsed request the CLI hands the operation after its own grammar checks. */
export type SearchRowsRequest = {
  /** The snapshot directory, a `postgres://` URL, or the refused `ssh://` spec. */
  readonly snapshot: string;
  /** The owner's known-answer file, read first. */
  readonly searchesFile: string;
  /** The planner-drafted candidates, read second; null means report only. */
  readonly candidatesFile: string | null;
  /** The resolved approval record the existence check reads. */
  readonly approvalPath: string;
  /** How the report names the record (`~/known-answers-approval.txt`). */
  readonly approvalDisplayPath?: string;
};

/** What the operation hands its consumer before the old side closes. */
export type SearchRowsReport = {
  readonly lines: readonly string[];
  readonly exitCode: number;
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
      rankedIds = await rankOldSystemQuery(options.side, item.query);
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

/**
 * The complete `search-rows` operation: read the operator's file, read the
 * optional candidates, open the old side, resolve documents, optionally draft,
 * report against the combined rows, and append the drafted rows.
 *
 * The order is the contract. Both files are read before the snapshot is opened,
 * so a malformed searches file or an absent candidates file refuses before any
 * old system is reached; every row is resolved, and the append runs only after
 * the report has been computed, so a refusal leaves the operator's file exactly
 * as it was.
 *
 * `onReport` is the caller's one output channel. It runs inside the `try`, so
 * the caller prints (or formats JSON) while the old side is still open, exactly
 * as the CLI printed before its `finally` closed the side — including when the
 * close itself then fails. `await side.close()` runs in `finally` on success and
 * on every error.
 *
 * The consumer returns the exit code it printed for, and that number is this
 * function's value, so the CLI keeps its exit mapping. The return type is
 * `number`, never a promise: an async consumer could defer its output until
 * after `close()` had already stopped the old side, which is exactly the order
 * this operation exists to keep. An async callback is therefore a type error
 * rather than a runtime surprise, and no guard is needed here.
 */
export async function withSearchRowsReport(
  request: SearchRowsRequest,
  onReport: (report: SearchRowsReport) => number
): Promise<number> {
  const entries = readKnownAnswerFile(request.searchesFile);
  const candidates =
    request.candidatesFile === null ? [] : readKnownAnswerFile(request.candidatesFile);
  const side = await openOldSide(request.snapshot);
  try {
    const documents = await side.sql<{ id: string; title: string; content: string }[]>`
      select id::text as id, coalesce(title, '') as title, coalesce(content, '') as content
        from public.documents`;
    const drafted =
      request.candidatesFile === null
        ? null
        : await draftMeaningAloneRows({ entries, candidates, candidateDocs: documents, side });
    const report = reportSearchRows({
      entries: drafted === null ? entries : [...entries, ...drafted.newRows],
      resolveDoc: (named) => {
        const matches = documents.filter((doc) => doc.id === named || doc.title === named);
        if (matches.length > 1) {
          throw new MigrateError(
            `document ${named} matches several old-system documents — name its id instead.`,
            MIGRATE_EXIT.refused
          );
        }
        return matches[0] ?? null;
      },
      approvalPath: request.approvalPath,
      approvalDisplayPath: request.approvalDisplayPath,
    });
    // Resolve every row before changing the operator's file.
    if (drafted !== null) appendDraftedRows(request.searchesFile, entries, drafted.newRows);
    const lines = [...report.lines, ...(drafted?.report ?? [])];
    return onReport({ lines, exitCode: report.exitCode });
  } finally {
    await side.close();
  }
}
