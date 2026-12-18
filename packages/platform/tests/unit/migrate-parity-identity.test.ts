/**
 * Pins the identity half of the `search vectors` row on the pure comparison.
 *
 * `same` is `countsEqual && missing.length === 0 && extra.length === 0`
 * (`vectorRow` in `counts.ts`), and `parityReasons` names the identity clause
 * from the same two id lists. A row reduced to `same: countsEqual` would let a
 * rehearsal holding the right NUMBER of vectors for the wrong passages read
 * `move: done` — the failure OBL-MIGR01-6 forbids.
 *
 * The flow lane cannot pin this. A vector put by hand is a forbidden seed under
 * `.spec/e2e-policy/migration-runner-coldboot.json`: a flow may fill the archive
 * only through `holo migrate rehearse`, so a test that upserts one vector to
 * isolate the identity branch is not run from cold-boot state. The comparison is
 * pure, so it is pinned here with synthetic `CountSides`-shaped literals — no
 * index, no D1, no service.
 *
 * UNIT_TEST_JUSTIFIED: `vectorRow`, `parityReasons` and `verdictLine` are pure
 * functions over their arguments, with no I/O and no state. The live end-to-end
 * path is covered by the migrate integration lanes
 * (`tests/integration/migrate/counts.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import {
  type CountRow,
  type CountSides,
  type LeftBehindCount,
  type VectorIdentity,
  vectorRow,
} from '../../src/migrate/counts.ts';
import { formatCount } from '../../src/migrate/export.ts';
import type { KnownAnswerRun, KnownAnswerVerdict } from '../../src/migrate/known-answers.ts';
import {
  countTableLines,
  type ParityReport,
  parityJson,
  parityLines,
  parityReasons,
  verdictLine,
} from '../../src/migrate/parity.ts';

/** A known-answer run that passed, so it contributes no clause of its own. */
const PASSED_SEARCHES: KnownAnswerRun = {
  door: 'https://rehearsal.example/mcp',
  oldSystem: 'postgres://127.0.0.1:5432/holocron_test_migrate_unit',
  searches: [],
  found: 0,
  sameTop: 0,
  distinctQuestions: 0,
  sameTopDistinct: 0,
  sameTopBar: 0,
  meaningAlone: 0,
  passed: true,
  reasons: [],
};

/**
 * A `CountSides` holding one row and the identity behind it, with every other
 * check already agreeing — so the only clause a reason list can carry is the one
 * this row earns.
 */
function sides(row: CountRow, vectors: VectorIdentity): CountSides {
  return {
    rows: [row],
    leftOnOldSystem: [],
    creationWriter: { documents: 200, withWriter: 0 },
    shareLinks: {
      source: 0,
      destination: 0,
      identical: 0,
      live: { source: 0, destination: 0 },
      differences: [],
      matches: true,
    },
    shareTitles: {},
    vectors,
    source: { snapshot: '/tmp/snap', takenAt: '2026-11-05T00:00:00.000Z' },
    destination: {
      env: 'rehearsal',
      d1: 'holocron-archive-rehearsal',
      door: 'https://rehearsal.example/mcp',
      bucket: 'holocron-rehearsal',
      index: 'holocron-rehearsal-vectors',
    },
  };
}

describe('search vectors — equal counts are not the same ids', () => {
  it('a passage with no vector holds the move even when both counts are equal', () => {
    const identity: VectorIdentity = {
      passages: 200,
      vectors: 200,
      missing: ['passage-017'],
      extra: [],
    };
    const row = vectorRow(200, identity);

    expect(row.source).toBe(200);
    expect(row.destination).toBe(200);
    expect(row.same).toBe(false);
    expect(row.detail).toBe('1 passages have no vector, 0 vectors have no passage');
    expect(countTableLines([row]).at(-1)).toContain(
      'differs — 1 passages have no vector, 0 vectors have no passage'
    );

    const reasons = parityReasons(sides(row, identity), PASSED_SEARCHES);
    expect(reasons).toEqual([
      'search vectors differ: 1 passages have no vector, 0 vectors have no passage',
    ]);
    expect(reasons[0]).toContain('1 passages have no vector');
    expect(verdictLine(reasons)).toBe(
      'move: not done — search vectors differ: 1 passages have no vector, 0 vectors have no passage'
    );
  });

  it('a vector no passage claims holds the move even when both counts are equal', () => {
    const identity: VectorIdentity = {
      passages: 200,
      vectors: 200,
      missing: [],
      extra: ['vector-orphan-1'],
    };
    const row = vectorRow(200, identity);

    expect(row.source).toBe(200);
    expect(row.destination).toBe(200);
    expect(row.same).toBe(false);
    expect(row.detail).toBe('0 passages have no vector, 1 vectors have no passage');

    const reasons = parityReasons(sides(row, identity), PASSED_SEARCHES);
    expect(reasons).toEqual([
      'search vectors differ: 0 passages have no vector, 1 vectors have no passage',
    ]);
    expect(reasons[0]).toContain('1 vectors have no passage');
    expect(verdictLine(reasons)).toBe(
      'move: not done — search vectors differ: 0 passages have no vector, 1 vectors have no passage'
    );
  });

  it('the same ids on both sides are the same row', () => {
    const identity: VectorIdentity = { passages: 200, vectors: 200, missing: [], extra: [] };
    const row = vectorRow(200, identity);

    expect(row.source).toBe(200);
    expect(row.destination).toBe(200);
    expect(row.same).toBe(true);
    expect(row.detail).toBe('every id matches a passage');
    expect(countTableLines([row]).at(-1)).toContain('same — every id matches a passage');

    const reasons = parityReasons(sides(row, identity), PASSED_SEARCHES);
    expect(reasons).toEqual([]);
    expect(verdictLine(reasons)).toBe('move: done');
  });

  it('a count that differs is still a difference, named by both numbers', () => {
    const identity: VectorIdentity = { passages: 200, vectors: 199, missing: [], extra: [] };
    const row = vectorRow(200, identity);

    expect(row.source).toBe(200);
    expect(row.destination).toBe(199);
    expect(row.same).toBe(false);
    // The count clause owns the sentence; the identity sentence would be noise.
    expect(row.detail).toBe('');

    const reasons = parityReasons(sides(row, identity), PASSED_SEARCHES);
    expect(reasons).toEqual(['search vectors differ: source 200, destination 199']);
    expect(verdictLine(reasons)).toBe(
      'move: not done — search vectors differ: source 200, destination 199'
    );
  });

  it('a count that differs is named by the count, not by the ids', () => {
    const identity: VectorIdentity = {
      passages: 200,
      vectors: 199,
      missing: ['passage-017'],
      extra: [],
    };
    const row = vectorRow(200, identity);

    expect(row.same).toBe(false);
    expect(row.detail).toBe('');

    const reasons = parityReasons(sides(row, identity), PASSED_SEARCHES);
    expect(reasons).toEqual(['search vectors differ: source 200, destination 199']);
  });
});

const PARITY_JSON_KEYS = [
  'move',
  'reasons',
  'source',
  'destination',
  'counts',
  'left_on_old_system',
  'creation_writer',
  'share_links',
  'vectors',
  'searches',
] as const;

const MATCHING_VECTORS: VectorIdentity = {
  passages: 11895,
  vectors: 11895,
  missing: [],
  extra: [],
};

const MATCHING_ROWS: readonly CountRow[] = [
  { type: 'documents', source: 1886, destination: 1886, same: true, detail: '' },
  { type: 'sources', source: 1869, destination: 1869, same: true, detail: '' },
  { type: 'passages', source: 11895, destination: 11895, same: true, detail: '' },
  { type: 'attachments', source: 0, destination: 0, same: true, detail: '' },
  { type: 'file objects', source: 1155, destination: 1155, same: true, detail: '' },
  { type: 'share tokens', source: 72, destination: 72, same: true, detail: '' },
  vectorRow(11895, MATCHING_VECTORS),
];

const PRODUCTION_LEFT_BEHIND: readonly LeftBehindCount[] = [
  {
    type: 'chat history',
    count: 1308,
    why: 'the new archive has no table for them yet; the old system keeps them and every snapshot holds a copy',
    tables: [
      { table: 'conversations', count: 137 },
      { table: 'chat_messages', count: 1171 },
    ],
  },
  {
    type: 'citations',
    count: 164,
    why: 'the new archive has no table for them yet; the old system keeps them and every snapshot holds a copy',
    tables: [{ table: 'citations', count: 164 }],
  },
];

function makeSides(
  rows: readonly CountRow[],
  vectors: VectorIdentity,
  overrides?: Partial<Pick<CountSides, 'leftOnOldSystem' | 'creationWriter' | 'shareLinks'>>
): CountSides {
  const anchor = rows[0] ?? vectorRow(vectors.passages, vectors);
  return { ...sides(anchor, vectors), rows, ...overrides };
}

function failedSearches(found: number, total: number): KnownAnswerRun {
  const searches: KnownAnswerVerdict[] = Array.from({ length: total }, (_, index) => {
    const id = `q${String(index + 1).padStart(2, '0')}`;
    const hit = index < found;
    return {
      id,
      query: id,
      documentId: `doc-${id}`,
      documentTitle: `Document ${id}`,
      foundAt: hit ? 1 : null,
      newTop: hit ? `doc-${id}` : null,
      oldTop: `doc-${id}`,
      sameTop: hit,
      lexicalMatches: hit ? 1 : 0,
      meaningAlone: false,
      newTitle: hit ? `Document ${id}` : null,
      oldTitle: `Document ${id}`,
    };
  });
  return { ...PASSED_SEARCHES, searches, found, sameTop: found, passed: false, reasons: [] };
}

function buildReport(counts: CountSides, searches: KnownAnswerRun | null): ParityReport {
  const reasons = parityReasons(counts, searches);
  return { counts, searches, reasons, done: reasons.length === 0 };
}

describe('FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27', () => {
  const emptyVectors: VectorIdentity = { passages: 0, vectors: 0, missing: [], extra: [] };

  const gateCases = [
    {
      label: 'Gate Step 10 (empty rehearsal beside production snapshot)',
      counts: makeSides(
        [
          { type: 'documents', source: 1886, destination: 0, same: false, detail: '' },
          { type: 'sources', source: 1869, destination: 0, same: false, detail: '' },
          { type: 'passages', source: 11895, destination: 0, same: false, detail: '' },
          { type: 'attachments', source: 0, destination: 0, same: true, detail: '' },
          { type: 'file objects', source: 1155, destination: 0, same: false, detail: '' },
          { type: 'share tokens', source: 72, destination: 0, same: false, detail: '' },
          vectorRow(11895, emptyVectors),
        ],
        emptyVectors,
        {
          leftOnOldSystem: PRODUCTION_LEFT_BEHIND,
          creationWriter: { documents: 0, withWriter: 0 },
          shareLinks: {
            source: 72,
            destination: 0,
            identical: 0,
            live: { source: 72, destination: 0 },
            differences: [],
            matches: false,
          },
        }
      ),
      searches: failedSearches(0, 27),
      expectedReasons: [
        'documents differ: source 1,886, destination 0',
        'sources differ: source 1,869, destination 0',
        'passages differ: source 11,895, destination 0',
        'file objects differ: source 1,155, destination 0',
        'share tokens differ: source 72, destination 0',
        'search vectors differ: source 11,895, destination 0',
        'known-answer searches not passed: 0 of 27 found their document on the new archive',
      ],
      verdictPrefix: 'move: not done — documents differ: source 1,886, destination 0',
      exactVerdict: false,
      expectedTableCells: [1886, 1869, 11895, 1155, 72, 0].map(formatCount),
      forbiddenTokens: [
        'source 1886',
        'source 1869',
        'source 11895',
        'source 1155',
        'attachments differ',
      ],
      expectedJsonRows: [
        { type: 'documents', source: 1886, destination: 0, same: false },
        { type: 'file objects', source: 1155, destination: 0, same: false },
      ],
    },
    {
      label: 'Gate Step 27 (one deleted R2 file object)',
      counts: makeSides(
        MATCHING_ROWS.map((row) =>
          row.type === 'file objects'
            ? { type: 'file objects', source: 1155, destination: 1154, same: false, detail: '' }
            : row
        ),
        MATCHING_VECTORS,
        {
          leftOnOldSystem: PRODUCTION_LEFT_BEHIND,
          creationWriter: { documents: 1886, withWriter: 0 },
        }
      ),
      searches: PASSED_SEARCHES,
      expectedReasons: ['file objects differ: source 1,155, destination 1,154'],
      verdictPrefix: 'move: not done — file objects differ: source 1,155, destination 1,154',
      exactVerdict: true,
      expectedTableCells: [formatCount(1155), formatCount(1154), 'differs'],
      forbiddenTokens: ['source 1155', 'destination 1154'],
      expectedJsonRows: [{ type: 'file objects', source: 1155, destination: 1154, same: false }],
    },
  ] as const;

  it.each(
    gateCases
  )('formats $label with formatCount in agreement with countTableLines and parityJson', ({
    counts,
    searches,
    expectedReasons,
    verdictPrefix,
    exactVerdict,
    expectedTableCells,
    forbiddenTokens,
    expectedJsonRows,
  }) => {
    const report = buildReport(counts, searches);
    const tableText = countTableLines(counts.rows).join('\n');
    const lines = parityLines(report);
    const json = parityJson(report);

    expect(report.done).toBe(false);
    expect(report.reasons).toEqual([...expectedReasons]);
    if (exactVerdict) {
      expect(verdictLine(report.reasons)).toBe(verdictPrefix);
      expect(lines.at(-1)).toBe(verdictPrefix);
    } else {
      expect(verdictLine(report.reasons).startsWith(verdictPrefix)).toBe(true);
      expect(lines.at(-1)?.startsWith(verdictPrefix)).toBe(true);
    }
    for (const cell of expectedTableCells) {
      expect(tableText).toContain(cell);
    }

    const rendered = [
      ...report.reasons,
      verdictLine(report.reasons),
      ...(json.reasons as string[]),
      ...lines,
    ].join('\n');
    for (const forbidden of [...forbiddenTokens, 'move: done']) {
      expect(rendered).not.toContain(forbidden);
    }

    expect(Object.keys(json)).toEqual([...PARITY_JSON_KEYS]);
    expect(json.move).toBe('not done');
    expect(json.reasons).toEqual([...report.reasons]);
    const jsonCounts = json.counts as Array<{
      type: string;
      source: number;
      destination: number;
      same: boolean;
    }>;
    for (const expectedRow of expectedJsonRows) {
      expect(jsonCounts.find((row) => row.type === expectedRow.type)).toEqual(expectedRow);
    }
  });
});

describe('FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches', () => {
  const branchCases = [
    {
      label: 'share tokens (1,200 vs 1,199)',
      row: {
        type: 'share tokens',
        source: 1200,
        destination: 1199,
        same: false,
        detail: '',
      } as const,
      vectors: MATCHING_VECTORS,
      expectedReason: 'share tokens differ: source 1,200, destination 1,199',
      ungrouped: ['1200', '1199'],
    },
    {
      label: 'search vectors (11,895 vs 11,894)',
      row: vectorRow(11895, {
        passages: 11895,
        vectors: 11894,
        missing: ['passage-11895'],
        extra: [],
      }),
      vectors: { passages: 11895, vectors: 11894, missing: ['passage-11895'], extra: [] },
      expectedReason: 'search vectors differ: source 11,895, destination 11,894',
      ungrouped: ['11895', '11894'],
    },
  ];

  it.each(
    branchCases
  )('formats >=1,000 $label mismatch via formatCount in agreement with countTableLines and parityJson', ({
    row,
    vectors,
    expectedReason,
    ungrouped,
  }) => {
    const counts = sides(row, vectors);
    const report = buildReport(counts, PASSED_SEARCHES);
    const tableRow = countTableLines(counts.rows).at(-1);
    const lines = parityLines(report);
    const json = parityJson(report);

    expect(report.done).toBe(false);
    expect(report.reasons).toEqual([expectedReason]);
    expect(verdictLine(report.reasons)).toBe(`move: not done — ${expectedReason}`);
    expect(lines.at(-1)).toBe(`move: not done — ${expectedReason}`);
    expect(tableRow).toContain(formatCount(row.source));
    expect(tableRow).toContain(formatCount(row.destination));
    expect(tableRow).toContain('differs');

    const rendered = [...report.reasons, ...(json.reasons as string[]), ...lines].join('\n');
    for (const token of [...ungrouped, 'move: done']) {
      expect(rendered).not.toContain(token);
    }

    expect(Object.keys(json)).toEqual([...PARITY_JSON_KEYS]);
    expect(json.move).toBe('not done');
    expect(json.reasons).toEqual([expectedReason]);
    expect(json.counts).toEqual([
      { type: row.type, source: row.source, destination: row.destination, same: false },
    ]);
  });

  it('keeps sub-1,000 table mismatch counts comma-free', () => {
    const smallVectors: VectorIdentity = {
      passages: 200,
      vectors: 199,
      missing: ['passage-200'],
      extra: [],
    };
    const report = buildReport(
      makeSides(
        [
          { type: 'documents', source: 200, destination: 0, same: false, detail: '' },
          { type: 'file objects', source: 3, destination: 2, same: false, detail: '' },
          vectorRow(200, smallVectors),
        ],
        smallVectors
      ),
      PASSED_SEARCHES
    );

    expect(report.reasons).toEqual([
      'documents differ: source 200, destination 0',
      'file objects differ: source 3, destination 2',
      'search vectors differ: source 200, destination 199',
    ]);
    expect(parityJson(report).reasons).toEqual([...report.reasons]);
    for (const reason of report.reasons) {
      expect(reason).not.toMatch(/\d,\d/);
    }
  });

  it('preserves untouched creation-writer, share-identity, vector-ID, and known-answer clauses and order', () => {
    const mismatchedVectors: VectorIdentity = {
      passages: 11895,
      vectors: 11895,
      missing: ['passage-missing-1'],
      extra: ['vector-extra-1'],
    };
    const counts = makeSides(
      [
        { type: 'share tokens', source: 72, destination: 72, same: false, detail: '' },
        vectorRow(11895, mismatchedVectors),
      ],
      mismatchedVectors,
      {
        creationWriter: { documents: 1886, withWriter: 1 },
        shareLinks: {
          source: 72,
          destination: 72,
          identical: 71,
          live: { source: 72, destination: 71 },
          differences: [
            { document_id: 'doc-shared-1', token: 'deadbeef…', change: 'live_state_changed' },
          ],
          matches: false,
        },
      }
    );

    expect(parityReasons(counts, null)).toEqual([
      '1 share link changed (listed above)',
      'search vectors differ: 1 passages have no vector, 1 vectors have no passage',
      'creation writer recorded on 1 of 1886 imported documents (must be 0)',
      'known-answer searches not run — pass --searches <file>',
    ]);

    const failedReport = buildReport(counts, failedSearches(26, 27));
    expect(failedReport.reasons).toEqual([
      '1 share link changed (listed above)',
      'search vectors differ: 1 passages have no vector, 1 vectors have no passage',
      'creation writer recorded on 1 of 1886 imported documents (must be 0)',
      'known-answer searches not passed: 26 of 27 found their document on the new archive',
    ]);
    expect(parityJson(failedReport).reasons).toEqual([...failedReport.reasons]);
  });

  it('keeps matching production-scale rehearsal clean as move: done with exact parityJson schema and integers', () => {
    const counts = makeSides(MATCHING_ROWS, MATCHING_VECTORS, {
      leftOnOldSystem: PRODUCTION_LEFT_BEHIND,
      creationWriter: { documents: 1886, withWriter: 0 },
    });
    const report = buildReport(counts, PASSED_SEARCHES);
    const lines = parityLines(report);
    const json = parityJson(report);

    expect(report.reasons).toEqual([]);
    expect(report.done).toBe(true);
    expect(verdictLine(report.reasons)).toBe('move: done');
    expect(lines.at(-1)).toBe('move: done');
    expect(lines.join('\n')).not.toContain('move: not done');
    expect(Object.keys(json)).toEqual([...PARITY_JSON_KEYS]);
    expect(json.move).toBe('done');
    expect(json.reasons).toEqual([]);
    expect(json.creation_writer).toEqual({ documents: 1886, with_writer: 0 });
    expect(json.vectors).toEqual({ passages: 11895, vectors: 11895, missing: 0, extra: 0 });
    expect(json.counts).toEqual(
      MATCHING_ROWS.map(({ type, source, destination, same }) => ({
        type,
        source,
        destination,
        same,
      }))
    );
  });
});
