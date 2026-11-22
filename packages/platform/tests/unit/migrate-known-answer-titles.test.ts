/**
 * FIX-RH-03 — the search report names the real leaders, and the timing judgment
 * reconciles its five legs with the bound it prints.
 *
 * Two defects this pins, through production code only:
 *
 * 1. The door answers an ordered row set, and the report used to take the
 *    *target's* title for the rank-one leader. With leader A first and target B
 *    second, the divergence line named B as the new archive's leader, and the
 *    agreement line named no leader at all. The row mapper pairs the rank-one id
 *    with the rank-one title, keeps the target's id and place separate, and the
 *    agreement line names the old leader it matched.
 * 2. `describeTotal` and `deltaTimingJson` must round the sum of the five raw
 *    legs once, never re-add the removal, and read 599/600 inside and 601 longer
 *    by 0 min 1 s.
 *
 * The assertions that must survive a mutation run are written against the two
 * formatters that exist at the base commit (`searchLine`, `verdictOf`), so a lane
 * that puts `known-answers.ts` back to base fails on what the report SAYS rather
 * than on a missing export. The candidate's own ordered-row mapper is pinned
 * separately, with a local counterexample that reproduces the target-title bug.
 *
 * UNIT_TEST_JUSTIFIED: these are pure mappings and arithmetic over typed values.
 * The real door, the old system's search, D1/R2/Vectorize and the measured CLI
 * record stay in the integration lanes; nothing here fabricates a measurement.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  CUTOVER_BOUND_SECONDS,
  type DeltaLeg,
  type DeltaTimingReport,
  deltaTimingJson,
  deltaTimingLines,
  describeTotal,
} from '../../src/migrate/delta-time.ts';
import * as knownAnswers from '../../src/migrate/known-answers.ts';

const execFileAsync = promisify(execFile);

/**
 * The two pre-existing formatters, destructured from the module namespace.
 *
 * They are the base commit's own exports, so this file loads and runs against
 * either revision: the mutation lane restores `known-answers.ts` to base and
 * keeps this test, and the failure it must see is the report's missing leader
 * title — never `doorLeaderOf is not a function`.
 */
const { searchLine, verdictOf } = knownAnswers;

const QUERY = 'frugal tariff math';

/** The rank-one document: its id must stay paired with its own row's title. */
const LEADER_A = { id: 'doc-a', title: 'Leader A (new archive row)' } as const;
/**
 * The same leader id as the old system knows it, with a deliberately different
 * title: the two systems hold one document, so a formatter that prints the new
 * title in place of the old one is caught by the difference, not by its absence.
 */
const LEADER_A_OLD_TITLE = 'Leader A (old system record)';
/** The requested document, second in the ordered rows. */
const TARGET_B = { id: 'doc-b', title: 'Target B (requested)' } as const;
/** The old system's leader when the two systems disagree. */
const OLD_LEADER_C = { id: 'doc-c', title: 'Leader C (old system record)' } as const;

/** One ordered row as the door answers it. */
type OrderedRow = { readonly id: string; readonly title: string | null };

/** What one ordered row set says: the target's place, and the rank-1 leader. */
type DoorLeader = {
  readonly foundAt: number | null;
  readonly newTop: string | null;
  readonly newTitle: string | null;
};

/** The candidate's ordered-row mapper. */
type LeaderMapper = (rows: readonly OrderedRow[], documentId: string) => DoorLeader;

/**
 * The production mapper, or a named assertion failure when the revision under
 * test does not export it. A base run reaches every behavioral assertion above
 * this point first; this guard only keeps the mapper's own control from dying
 * with a `TypeError`.
 */
function leaderMapper(): LeaderMapper {
  const mapper = (knownAnswers as { doorLeaderOf?: unknown }).doorLeaderOf;
  expect(typeof mapper, 'known-answers.ts must export the ordered-row mapper doorLeaderOf').toBe(
    'function'
  );
  return mapper as LeaderMapper;
}

/** One resolved answer for the target row, measurable as meaning-alone. */
function resolvedAnswer(
  documentId: string = TARGET_B.id,
  documentTitle: string = TARGET_B.title,
  sharedWords: readonly string[] = []
): knownAnswers.ResolvedAnswer {
  return {
    id: 'q01',
    query: QUERY,
    documentId,
    documentTitle,
    words: QUERY.split(' '),
    sharedWords,
  };
}

/** The verdict a mapped leader produces, exactly as `searchDoor`'s caller builds it. */
function verdictFromLeader(
  leader: DoorLeader,
  old: { readonly oldTop: string | null; readonly oldTitle: string | null },
  options: {
    readonly documentId?: string;
    readonly documentTitle?: string;
    readonly sharedWords?: readonly string[];
    readonly lexicalMatches?: number;
  } = {}
): knownAnswers.KnownAnswerVerdict {
  return verdictOf(
    resolvedAnswer(
      options.documentId ?? TARGET_B.id,
      options.documentTitle ?? TARGET_B.title,
      options.sharedWords ?? []
    ),
    { ...leader, lexicalMatches: options.lexicalMatches ?? 0 },
    { oldTop: old.oldTop, oldRows: 2 },
    old.oldTitle
  );
}

describe('FIX-RH-03 the report names the leader each side actually saw', () => {
  it('prints the old leader it matched, by that leader own title', () => {
    // Both systems lead with A, but the two sides spell its title differently:
    // printing the new archive's spelling in place of the old record's is wrong.
    const verdict = verdictFromLeader(
      { foundAt: 2, newTop: LEADER_A.id, newTitle: LEADER_A.title },
      { oldTop: LEADER_A.id, oldTitle: LEADER_A_OLD_TITLE },
      { lexicalMatches: 3 }
    );
    expect(verdict.sameTop).toBe(true);
    expect(verdict.documentId).toBe(TARGET_B.id);
    expect(verdict.documentTitle).toBe(TARGET_B.title);
    expect(verdict.foundAt).toBe(2);

    const agreement = searchLine(verdict);
    // The existing phrase is unchanged, and the old leader it matched is named.
    expect(agreement).toContain('same top document as the old system');
    expect(agreement).toContain(`"${LEADER_A_OLD_TITLE}"`);
    expect(agreement).not.toContain(`"${LEADER_A.title}"`);
    expect(agreement).toContain('found at 2 of 10');
    expect(agreement).toContain('found by meaning alone');
    expect(agreement).toContain(`"${QUERY}"`);
    expect(agreement).not.toContain(TARGET_B.title);
  });

  it('pairs the rank-one id with the rank-one title and keeps the rank-two target separate', () => {
    const mapLeader = leaderMapper();
    const rows: readonly OrderedRow[] = [LEADER_A, TARGET_B];
    const leader = mapLeader(rows, TARGET_B.id);

    // A's id is paired with A's title; the target is second, by id.
    expect(leader).toEqual({ foundAt: 2, newTop: LEADER_A.id, newTitle: LEADER_A.title });

    // The defect, restored here as a local counterexample: the old mapping took
    // the *target's* row title for the rank-one leader. This proves the
    // assertions below can tell the two mappings apart.
    const targetTitleMapping = (ordered: readonly OrderedRow[], documentId: string): DoorLeader => {
      const position = ordered.findIndex((row) => row.id === documentId);
      const top = ordered[0];
      return {
        foundAt: position === -1 ? null : position + 1,
        newTop: top?.id ?? null,
        newTitle: ordered[position]?.title ?? null,
      };
    };
    expect(targetTitleMapping(rows, TARGET_B.id).newTitle).toBe(TARGET_B.title);

    // Divergence: the new archive leads with A, the old system with C. The
    // target's title must never stand in for either leader.
    const diverged = verdictFromLeader(leader, {
      oldTop: OLD_LEADER_C.id,
      oldTitle: OLD_LEADER_C.title,
    });
    expect(diverged.sameTop).toBe(false);
    const difference = searchLine(diverged);
    expect(difference).toContain(
      `top document differs — new archive: "${LEADER_A.title}", old system: "${OLD_LEADER_C.title}"`
    );
    expect(difference).toContain('found at 2 of 10');
    expect(difference).not.toContain(`new archive: "${TARGET_B.title}"`);

    // Swapped: the target itself leads, so its id and title are the leader's.
    const swappedLeader = mapLeader([TARGET_B, LEADER_A], TARGET_B.id);
    expect(swappedLeader).toEqual({
      foundAt: 1,
      newTop: TARGET_B.id,
      newTitle: TARGET_B.title,
    });
    expect(
      searchLine(
        verdictFromLeader(swappedLeader, {
          oldTop: OLD_LEADER_C.id,
          oldTitle: OLD_LEADER_C.title,
        })
      )
    ).toContain(
      `top document differs — new archive: "${TARGET_B.title}", old system: "${OLD_LEADER_C.title}"`
    );

    // No rows: the miss wording is retained and no title is invented.
    const empty = mapLeader([], TARGET_B.id);
    expect(empty).toEqual({ foundAt: null, newTop: null, newTitle: null });
    const missed = verdictFromLeader(empty, { oldTop: null, oldTitle: null });
    expect(missed.sameTop).toBe(false);
    const missLine = searchLine(missed);
    expect(missLine).toContain(
      `not found in the first ${String(10)} — looking for "${TARGET_B.title}" (${TARGET_B.id})`
    );
    expect(missLine).toContain(`"${QUERY}"`);
    expect(missLine).not.toContain('found by meaning alone');
    expect(missLine).not.toContain('top document differs');
  });

  it('keeps the lexical and meaning-only controls measured, not assumed', () => {
    const mapLeader = leaderMapper();
    const rows: readonly OrderedRow[] = [LEADER_A, TARGET_B];
    const agreementLeader = mapLeader(rows, TARGET_B.id);
    const agreeing = { oldTop: LEADER_A.id, oldTitle: LEADER_A_OLD_TITLE } as const;

    const sharesWords = verdictFromLeader(agreementLeader, agreeing, {
      sharedWords: ['frugal'],
      lexicalMatches: 0,
    });
    expect(sharesWords.meaningAlone).toBe(false);
    expect(searchLine(sharesWords)).not.toContain('found by meaning alone');

    // Found by meaning alone only when the document truly shares no word.
    const meaningOnly = verdictFromLeader(agreementLeader, agreeing, { lexicalMatches: 0 });
    expect(meaningOnly.meaningAlone).toBe(true);

    // A missing row is never "found at 10": a target outside the page is null.
    const outside = mapLeader(
      [LEADER_A, { id: OLD_LEADER_C.id, title: OLD_LEADER_C.title }],
      TARGET_B.id
    );
    expect(outside).toEqual({ foundAt: null, newTop: LEADER_A.id, newTitle: LEADER_A.title });
  });
});

/**
 * FIX-RH-03 governed policy receipts.
 *
 * The registered flow `FLOW-MIGR01-parity-searches` is locked to a surface
 * policy and a cold-boot policy under `.spec/e2e-policy/`. Both checkers are the
 * real ones from brain; `--governed` refuses a vacuous policy, so a green run
 * here is a receipt that the flow still drives the operator CLI and names the
 * product's own lines, and that its seed is not manufactured state.
 *
 * Each checker is run against THIS checkout's integration file, asserts exit 0,
 * and prints the JSON receipt it writes so the reviewer packet carries both
 * governed passes. A missing checker or policy fails by name — never skipped.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
/** This file → unit → tests → platform → repo. */
const REPO_ROOT = resolve(HERE, '../../../..');
/** The real policy checkers brain ships; they are external to this repo. */
const E2E_SURFACE_TOOLS = join(homedir(), 'Projects', 'brain', 'tools', 'e2e-surface');
/** The registered flow's own test — the file both policies are judged on. */
const REGISTERED_FLOW_TEST = join(
  REPO_ROOT,
  'packages',
  'platform',
  'tests',
  'integration',
  'migrate',
  'known-answers.test.ts'
);

const GOVERNED_CHECKS = [
  {
    script: 'e2e_surface_check.py',
    policy: join(REPO_ROOT, '.spec/e2e-policy/migration-runner-surface.json'),
    okKey: 'surface_ok',
  },
  {
    script: 'coldboot_check.py',
    policy: join(REPO_ROOT, '.spec/e2e-policy/migration-runner-coldboot.json'),
    okKey: 'coldboot_ok',
  },
] as const;

describe('FIX-RH-03 governed policy receipts', () => {
  it('passes the governed surface and coldboot checks on the registered flow', async () => {
    const evidenceDir = mkdtempSync(join(tmpdir(), 'fix-rh-03-policy-'));
    try {
      for (const check of GOVERNED_CHECKS) {
        const emit = join(evidenceDir, `${check.script}.json`);
        let stdout = '';
        try {
          const result = await execFileAsync(
            'python3',
            [
              join(E2E_SURFACE_TOOLS, check.script),
              '--test',
              REGISTERED_FLOW_TEST,
              '--policy',
              check.policy,
              '--governed',
              '--emit',
              emit,
            ],
            { cwd: REPO_ROOT, timeout: 180_000, maxBuffer: 16 * 1024 * 1024 }
          );
          stdout = result.stdout;
        } catch (error) {
          const failure = error as { stdout?: string; stderr?: string; message?: string };
          throw new Error(
            `the governed ${check.script} did not pass (exit 0 required): ${failure.message ?? String(error)}\nstdout:\n${failure.stdout ?? ''}\nstderr:\n${failure.stderr ?? ''}`
          );
        }
        const receiptText = readFileSync(emit, 'utf8');
        const receipt = JSON.parse(receiptText) as Record<string, unknown>;
        expect(receipt[check.okKey], `${check.script} receipt: ${receiptText}`).toBe(true);
        expect(Array.isArray(receipt.reasons), `${check.script} receipt: ${receiptText}`).toBe(
          true
        );
        // Logged, not just asserted: the reviewer packet carries both passes.
        process.stdout.write(
          `--- FIX-RH-03 governed ${check.script} ---\n${receiptText}\n${stdout}`
        );
      }
    } finally {
      rmSync(evidenceDir, { recursive: true, force: true });
    }
  }, 240_000);
});

/** The five legs a case names, and the oracle its raw sum produces. */
type TimingCase = {
  readonly name: string;
  readonly legs: Readonly<Record<DeltaLeg, number>>;
  readonly total: number;
  readonly inside: boolean;
  readonly over: number;
};

const TIMING_CASES: readonly TimingCase[] = [
  {
    name: '599 s reads inside',
    legs: { export: 12.34, 'delta import': 200.2, files: 100.1, vectors: 250.3, counts: 36.06 },
    total: 599,
    inside: true,
    over: 0,
  },
  {
    name: '600 s reads inside at the bound',
    legs: { export: 12.35, 'delta import': 200.2, files: 100.1, vectors: 250.3, counts: 37.05 },
    total: 600,
    inside: true,
    over: 0,
  },
  {
    name: '601 s reads longer by 0 min 1 s',
    legs: { export: 12.35, 'delta import': 200.2, files: 100.1, vectors: 250.3, counts: 38.05 },
    total: 601,
    inside: false,
    over: 1,
  },
];

/**
 * One report carrying the case's five legs. `removal_seconds` is deliberately
 * large: a total that added it back would miss every oracle below.
 */
function timingReport(legs: Readonly<Record<DeltaLeg, number>>): DeltaTimingReport {
  // The oracle, computed independently of the production formatters.
  const rawSum = Object.values(legs).reduce((sum, leg) => sum + leg, 0);
  const total = Math.max(0, Math.round(rawSum));
  const inside = total <= CUTOVER_BOUND_SECONDS;
  return {
    snapshot: '/tmp/holocron-snapshot',
    env: 'rehearsal',
    windowBundle: '/tmp/holocron-snapshot/delta/bundle',
    timing_file: '/tmp/holocron-snapshot/delta-timing.json',
    window: {
      days: 7,
      since: '2026-11-01T00:00:00.000Z',
      until: '2026-11-08T00:00:00.000Z',
      watermark: '2026-11-08T00:00:00.000Z',
    },
    rows: {
      documents: 200,
      sources: 200,
      passages: 412,
      attachments: 0,
      file_objects: 3,
    },
    replayed: { documents_changed: 200, documents_new: 0, statements_sent: 64 },
    tables: [{ table: 'documents', rows: 200, rows_per_second: 1_200 }],
    seconds: legs,
    total_seconds: total,
    bound_seconds: CUTOVER_BOUND_SECONDS,
    inside_bound: inside,
    over_by_seconds: Math.max(0, total - CUTOVER_BOUND_SECONDS),
    removed: {
      documents: 200,
      sources: 200,
      passages: 412,
      file_objects: 3,
      vectors: 412,
      tombstones: 412,
      embedding_jobs: 200,
    },
    removal_seconds: 900,
    vectors: { documents: 200, jobs: { complete: 200 } },
  };
}

describe('FIX-RH-03 delta time — the five legs reconcile with the bound', () => {
  it.each(
    TIMING_CASES
  )('matches the five-leg sum and judgment at 599 600 and 601 seconds ($name)', ({
    legs,
    total,
    inside,
    over,
  }) => {
    const report = timingReport(legs);
    expect(report.total_seconds).toBe(total);
    expect(report.inside_bound).toBe(inside);
    expect(report.over_by_seconds).toBe(over);

    // The record carries the raw legs, the one rounded total and the bound.
    const json = deltaTimingJson(report);
    expect(json.seconds).toEqual({
      export: legs.export,
      delta_import: legs['delta import'],
      files: legs.files,
      vectors: legs.vectors,
      counts: legs.counts,
    });
    expect(json.total_seconds).toBe(total);
    expect(json.bound_seconds).toBe(CUTOVER_BOUND_SECONDS);
    expect(json.inside_bound).toBe(inside);
    expect(json.over_by_seconds).toBe(over);

    // The printed lines carry the same judgment and each leg at its own
    // precision, so the human total and the record cannot diverge.
    const lines = deltaTimingLines(report);
    const text = lines.join('\n');
    const totalLines = lines.filter((line) => line.startsWith('total '));
    expect(totalLines).toHaveLength(1);
    expect(totalLines[0]).toBe(describeTotal(total));
    expect(legSecondsLine(text, 'export')).toBe(legs.export.toFixed(1));
    expect(legSecondsLine(text, 'delta import')).toBe(legs['delta import'].toFixed(1));
    expect(legSecondsLine(text, 'files')).toBe(legs.files.toFixed(1));
    expect(legSecondsLine(text, 'vectors')).toBe(legs.vectors.toFixed(1));
    expect(legSecondsLine(text, 'counts')).toBe(legs.counts.toFixed(1));
    expect(text).not.toMatch(/\bpass(ed)?\b/i);

    if (inside) {
      expect(describeTotal(total)).toContain('inside the 10-minute cutover pause');
      expect(describeTotal(total)).not.toContain('longer than');
    } else {
      expect(describeTotal(total)).toContain(
        `longer than the 10-minute cutover pause by 0 min ${String(over)} s`
      );
    }
  });

  it('reads the three boundary totals in the contract words', () => {
    expect(describeTotal(599)).toBe(
      'total 599 s (9 min 59 s) — inside the 10-minute cutover pause'
    );
    expect(describeTotal(600)).toBe(
      'total 600 s (10 min 0 s) — inside the 10-minute cutover pause'
    );
    expect(describeTotal(601)).toBe(
      'total 601 s (10 min 1 s) — longer than the 10-minute cutover pause by 0 min 1 s'
    );
  });
});

/** The one decimal a printed leg line states for `leg`, or a failure naming it. */
function legSecondsLine(stdout: string, leg: string): string {
  const pattern = new RegExp(`^${leg} (\\d+\\.\\d) s`, 'gm');
  const matches = [...stdout.matchAll(pattern)];
  if (matches.length !== 1) {
    throw new Error(
      `expected exactly one '${leg}' timing line, found ${String(matches.length)} in:\n${stdout}`
    );
  }
  const seconds = matches[0]?.[1];
  if (seconds === undefined) throw new Error(`no '${leg}' timing line in:\n${stdout}`);
  return seconds;
}
