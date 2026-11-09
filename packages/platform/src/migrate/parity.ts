/**
 * MOVE-006 — `holo migrate parity`: one report, one verdict, one exit code.
 *
 * The report is the move's whole judgement, assembled from four answers that are
 * each read at the moment of the command and never from this run's own memory:
 *
 * - `countSides()` — every moving content type's source count beside the
 *   destination's, the left-behind groups, the creation-writer count, SHR-001's
 *   share-link comparison and the vector-id identity;
 * - MOVE-007's `runKnownAnswerSearches()` — the operator's known-answer searches,
 *   run on the new archive through its door and on the old system through its own
 *   search code;
 * - the reasons below, which name every failing check as a plain clause.
 *
 * The move is `done` only when all of them agree at once. Equal counts never read
 * `done` on their own: a carried link turned private keeps both counts equal and
 * still holds the move, and a wrong-id index of the right size does the same.
 *
 * The verdict is always the last line, and it is the only line a gate step needs:
 *
 * ```
 * move: done
 * move: not done — documents differ: source 200, destination 0; …
 * ```
 */
import { padRow } from '../cli/commands/clients.ts';
import type { CountRow, CountSides, LeftBehindCount } from './counts.ts';
import { countSides } from './counts.ts';
import {
  type KnownAnswerRun,
  readKnownAnswerFile,
  runKnownAnswerSearches,
  reportJson as searchesJson,
  summaryLine as searchesSummaryLine,
} from './known-answers.ts';

/** The one header row the table prints, and the one order its columns hold. */
export const PARITY_COLUMNS = ['TYPE', 'SOURCE', 'DESTINATION', 'RESULT'] as const;

/** The gap `holo clients list` puts between columns; this table lines up the same way. */
const COLUMN_GAP = 2;

/** How many changed links the human report names before it counts the rest. */
export const MAX_NAMED_LINK_CHANGES = 10;

/** One changed link's sentence, by SHR-001's change code. */
export const SHARE_CHANGE_SENTENCES = {
  missing:
    'this link is on the old system but not on the new archive; anyone holding it would find nothing.',
  token_changed:
    'this document’s link has a different address on the new archive; the link already sent would stop working.',
  other_document: 'this link opens a different document on the new archive.',
  live_state_changed: 'this link is live on one side and private on the other.',
  not_on_source:
    'this link is not shared on the old system; carrying it would reopen a link that was withdrawn or never shared.',
} as const;

/** The words a left-behind table prints as, so no line reads `chat_messages`. */
const LEFT_BEHIND_WORDS: Readonly<Record<string, string>> = {
  conversations: 'conversations',
  chat_messages: 'chat messages',
  citations: 'citations',
};

/** What one parity run read, and what it concluded. */
export interface ParityReport {
  readonly counts: CountSides;
  /** MOVE-007's run, or null when no search file was passed. */
  readonly searches: KnownAnswerRun | null;
  /** One clause per failing check, in table order; empty when the move is done. */
  readonly reasons: readonly string[];
  readonly done: boolean;
}

/** A count as a person reads it: thousands separators, `0` stays `0`. */
export function humanCount(count: number): string {
  return count.toLocaleString('en-US');
}

/** A snapshot's `taken_at` as the header prints it: UTC, to the second. */
export function utcStamp(takenAt: string): string {
  return takenAt.replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Every failing check as one plain clause.
 *
 * The order is the table's own: a count that differs, then the share-token row,
 * then the search-vector row, then the creation writer, then the known-answer
 * verdict. A row whose two counts differ says so with both numbers; a row whose
 * counts agree but whose identity does not says what the identity found.
 */
export function parityReasons(counts: CountSides, searches: KnownAnswerRun | null): string[] {
  const reasons: string[] = [];

  for (const row of counts.rows) {
    if (row.type === 'share tokens') {
      if (row.source !== row.destination) {
        reasons.push(
          `${row.type} differ: source ${String(row.source)}, destination ${String(row.destination)}`
        );
      } else if (!counts.shareLinks.matches) {
        const changed = counts.shareLinks.differences.length;
        reasons.push(
          changed === 1
            ? '1 share link changed (listed above)'
            : `${String(changed)} share links changed (listed above)`
        );
      }
      continue;
    }

    if (row.type === 'search vectors') {
      if (row.source !== row.destination) {
        reasons.push(
          `${row.type} differ: source ${String(row.source)}, destination ${String(row.destination)}`
        );
      } else if (counts.vectors.missing.length > 0 || counts.vectors.extra.length > 0) {
        reasons.push(
          `search vectors differ: ${String(counts.vectors.missing.length)} passages have no vector, ${String(
            counts.vectors.extra.length
          )} vectors have no passage`
        );
      }
      continue;
    }

    if (!row.same) {
      reasons.push(
        `${row.type} differ: source ${String(row.source)}, destination ${String(row.destination)}`
      );
    }
  }

  if (counts.creationWriter.withWriter > 0) {
    reasons.push(
      `creation writer recorded on ${String(counts.creationWriter.withWriter)} of ${String(
        counts.creationWriter.documents
      )} imported documents (must be 0)`
    );
  }

  if (searches === null) {
    reasons.push('known-answer searches not run — pass --searches <file>');
  } else if (!searches.passed) {
    reasons.push(
      `known-answer searches not passed: ${String(searches.found)} of ${String(
        searches.searches.length
      )} found their document on the new archive${
        searches.reasons.length === 0 ? '' : `; ${searches.reasons.join('; ')}`
      }`
    );
  }

  return reasons;
}

/** The padded table: the header row, then one row per moving content type. */
export function countTableLines(rows: readonly CountRow[]): string[] {
  const table: string[][] = [
    [...PARITY_COLUMNS],
    ...rows.map((row) => [
      row.type,
      humanCount(row.source),
      humanCount(row.destination),
      row.detail === ''
        ? row.same
          ? 'same'
          : 'differs'
        : `${row.same ? 'same' : 'differs'} — ${row.detail}`,
    ]),
  ];
  // Padding exactly as `holo clients list` does it: the longest cell plus the gap.
  const widths = PARITY_COLUMNS.map(
    (_column, index) => Math.max(...table.map((cells) => (cells[index] ?? '').length)) + COLUMN_GAP
  );
  return table.map((cells) => padRow(cells, widths));
}

/** One left-behind group as its words: `chat history 137 conversations, 1,171 chat messages`. */
function leftBehindWords(entry: LeftBehindCount): string {
  if (entry.tables.length === 1) {
    const only = entry.tables[0];
    return `${entry.type} ${humanCount(only?.count ?? entry.count)}`;
  }
  const tables = entry.tables
    .map((table) => `${humanCount(table.count)} ${LEFT_BEHIND_WORDS[table.table] ?? table.table}`)
    .join(', ');
  return `${entry.type} ${tables}`;
}

/**
 * The one `left on the old system:` line.
 *
 * Everything in `LEFT_ON_OLD_SYSTEM` is named with the source's own counts and the
 * reason it stays, and none of it holds the move: the new archive has no table for
 * these yet, and the old system keeps them.
 */
export function leftBehindLine(counts: readonly LeftBehindCount[]): string {
  const groups = counts.map(leftBehindWords).join('; ');
  const reasons = [...new Set(counts.map((entry) => entry.why))].join('; ');
  return `left on the old system: ${groups} — ${reasons}`;
}

/** `creation writer recorded on <a> of <n> imported documents`. */
export function creationWriterLine(counts: CountSides): string {
  return `creation writer recorded on ${humanCount(
    counts.creationWriter.withWriter
  )} of ${humanCount(counts.creationWriter.documents)} imported documents`;
}

/**
 * One `share link changed:` line per changed link, up to ten, then how many more.
 *
 * A token prints as its first eight characters and `…` — that shortening happened
 * in SHR-001, and nothing here can lengthen it. A document the source no longer
 * holds is named by its id with no title rather than by a title this run invented.
 */
export function shareChangeLines(counts: CountSides): string[] {
  const differences = counts.shareLinks.differences;
  const lines = differences.slice(0, MAX_NAMED_LINK_CHANGES).map((difference) => {
    const title = counts.shareTitles[difference.document_id];
    const named = title === undefined ? '(no title)' : `"${title}"`;
    return `share link changed: document ${difference.document_id} ${named} (token ${
      difference.token
    }) — ${SHARE_CHANGE_SENTENCES[difference.change]}`;
  });
  const rest = differences.length - MAX_NAMED_LINK_CHANGES;
  if (rest > 0) lines.push(`and ${String(rest)} more share links changed`);
  return lines;
}

/** The verdict, always the last line. */
export function verdictLine(reasons: readonly string[]): string {
  return reasons.length === 0 ? 'move: done' : `move: not done — ${reasons.join('; ')}`;
}

/** The whole human report, verdict last. */
export function parityLines(report: ParityReport): string[] {
  const counts = report.counts;
  return [
    `source: snapshot ${counts.source.snapshot} (the old system, taken ${utcStamp(
      counts.source.takenAt
    )})`,
    `destination: ${counts.destination.env} archive ${counts.destination.d1} (door ${counts.destination.door})`,
    ...countTableLines(counts.rows),
    leftBehindLine(counts.leftOnOldSystem),
    creationWriterLine(counts),
    ...shareChangeLines(counts),
    ...(report.searches === null ? [] : [searchesSummaryLine(report.searches)]),
    verdictLine(report.reasons),
  ];
}

/** The `--json` document: snake_case keys, SHR-001's comparison unchanged. */
export function parityJson(report: ParityReport): Record<string, unknown> {
  const counts = report.counts;
  return {
    move: report.done ? 'done' : 'not done',
    reasons: [...report.reasons],
    source: { snapshot: counts.source.snapshot, taken_at: counts.source.takenAt },
    destination: {
      env: counts.destination.env,
      d1: counts.destination.d1,
      door: counts.destination.door,
    },
    counts: counts.rows.map((row) => ({
      type: row.type,
      source: row.source,
      destination: row.destination,
      same: row.same,
    })),
    left_on_old_system: counts.leftOnOldSystem.map((entry) => ({
      type: entry.type,
      count: entry.count,
      why: entry.why,
    })),
    creation_writer: {
      documents: counts.creationWriter.documents,
      with_writer: counts.creationWriter.withWriter,
    },
    // SHR-001's own return, unchanged: `identical`, `live`, `differences`, `matches`.
    share_links: counts.shareLinks,
    vectors: {
      passages: counts.vectors.passages,
      vectors: counts.vectors.vectors,
      missing: counts.vectors.missing.length,
      extra: counts.vectors.extra.length,
    },
    searches: report.searches === null ? null : searchesJson(report.searches),
  };
}

/**
 * Read both stores, run the known-answer searches when a file is given, and judge
 * the move.
 *
 * The counts are read first and their source connection is closed before the
 * known-answer run opens the snapshot's cluster for itself: one cluster at a time
 * on one data directory, and each run's own reader closes what it opened.
 */
export async function checkParity(options: {
  readonly snapshot: string;
  readonly env: string;
  /** The operator's known-answer file, or null/absent to judge without it. */
  readonly searches?: string | null;
}): Promise<ParityReport> {
  const counts = await countSides({ snapshot: options.snapshot, env: options.env });

  const file = options.searches ?? null;
  const searches =
    file === null || file.trim() === ''
      ? null
      : await runKnownAnswerSearches({
          snapshot: options.snapshot,
          env: options.env,
          searches: readKnownAnswerFile(file),
        });

  const reasons = parityReasons(counts, searches);
  return { counts, searches, reasons, done: reasons.length === 0 };
}
