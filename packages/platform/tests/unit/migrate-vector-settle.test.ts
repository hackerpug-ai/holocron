/**
 * FIX-RH-02 — a timed-out settle poll must not be reported as a complete index,
 * and the two formats the operator can ask for must say the same thing ONCE.
 *
 * The defect this file pins (F-005): `waitForVectorizeSettled` answers with a
 * `settled` bit, and that bit never reached the verdict. A poll that reached its
 * five-minute budget printed `vectorCount: … (the index did not settle)` and then
 * `vectors: N of N passages, missing 0, extra 0`, `local-fleet embedding calls: 0`
 * and exited 0 — because every *other* number happened to match. Equal ids from a
 * poll that never observed the index settled are a coincidence, not evidence:
 * Vectorize's listing lags its own writes, so a read taken while the index is
 * still propagating can name every passage and still be wrong a second later.
 *
 * What is pinned here, in order:
 *
 * 1. The PRE-EXISTING verdict helper first — `vectorVerdict`, which exists on the
 *    base commit — receiving a typed equal-ID observation with `settled: false`
 *    and zero missing, extra and local-fleet numbers. That observation is a
 *    variable, not an inline literal, so no excess-property check can turn a
 *    behavioural counterexample into a compile error: on the base code this
 *    assertion RUNS and fails by returning `complete: true`, which is the failure
 *    the review asked to see.
 * 2. The production report constructor `vectorReport` (the one
 *    `verifyVectorCompleteness` assembles), with `VectorObservation.settled`
 *    required — so the production path cannot fall back to "assume it settled";
 * 3. Both presentations: the report's human lines and the `--json` object
 *    `vectorsReportJson` serializes, through the CLI's one emission function, with
 *    the retry advice emitted exactly once;
 * 4. The controls that must keep failing while the index IS settled — one missing
 *    id, one extra id, one local-fleet call — so the new bit is not the only thing
 *    making the report refuse;
 * 5. The queue window's calendar validation: an ISO-shaped date the calendar does
 *    not have (`2026-02-30`) is refused rather than normalized;
 * 6. The `--config` target check: a block labelled `env.rehearsal` that resolves
 *    to production, preview or the shared rehearsal archive is refused;
 * 7. The registered vector evidence path `human-flows.json` declares (F-009).
 *
 * The module is imported as a NAMESPACE, not through named imports: the runner's
 * mutation pass reverts `reembed.ts` and `migrate.ts` to the base commit while
 * keeping this file, and a named import of a symbol only this branch exports
 * would fail at module load — before the behavioural assertion in (1) could run.
 * Namespace members that do not exist are `undefined` at runtime, so the first
 * test reaches the base helper and fails on its answer.
 *
 * UNIT_TEST_JUSTIFIED: this is a paired decision/serialization test over pure
 * functions, not a substitute for a hosted Vectorize poll. The real provider is
 * exercised by the serial flow (`FLOW-MIGR01-vectors-remote-before-switch`), which
 * drives the candidate Worker's own scheduled entry and the real CLI before it
 * writes its artifact.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import * as migrateModule from '../../src/cli/commands/migrate.ts';
import { parseJsonc } from '../../src/migrate/load/cf-api.ts';
import * as reembedModule from '../../src/migrate/load/reembed.ts';
import { MIGRATE_EXIT } from '../../src/migrate/source.ts';

/** This file → unit → tests → platform → repo root. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../..');

/** The flow this task hardens, as `human-flows.json` names it. */
const FLOW = 'FLOW-MIGR01-vectors-remote-before-switch';
/** The artifact the registered flow declares, from the worktree root. */
const REGISTERED_ARTIFACT = `.tmp/oc-move-known-worked/e2e-evidence/${FLOW}.json`;
/** The retired sprint-04 evidence directory: `run_flow.py` never fingerprints it. */
const RETIRED_SPRINT_DIR = 'sprint-04-watch-the-move-and-know-it-worked';

/** The pinned space every counted vector must carry. */
const SPACE: reembedModule.EmbeddingSpaceFacts = {
  spaceId: 'cf-bge-large-en-v1.5',
  revision: '1',
  namespaceKey: 'vector-archive-v1',
};

/** The archive's own window: one first job, one read of the ledger. */
const FLEET: reembedModule.LocalFleetFigure = {
  since: '2026-11-10T10:31:45.123Z',
  until: '2026-11-10T11:31:45.123Z',
  calls: 0,
};

/** Two passages, and the ids the index lists for them. */
const PASSAGES: readonly string[] = [
  '20000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002',
];

/**
 * The numbers a timed-out poll produces: every count matches, and the poll still
 * never saw the index settle.
 *
 * Its own interface, not `VectorVerdictInput`, so this value can be handed to the
 * BASE helper too: an extra `settled` property on a variable is not an error, and
 * that is what makes the base run a behavioural failure instead of a compile one.
 */
interface SettleObservation {
  readonly missing: number;
  readonly extra: number;
  readonly localFleetEmbeddingCalls: number;
  readonly settled: boolean;
  readonly settledAfterMs?: number;
}

const timedOutNumbers: SettleObservation = {
  missing: 0,
  extra: 0,
  localFleetEmbeddingCalls: 0,
  settled: false,
  settledAfterMs: 300_000,
};

/** The same observation a timed-out poll hands the report constructor. */
const timedOut: reembedModule.VectorObservation = {
  missing: [],
  extra: [],
  localFleetEmbeddingCalls: 0,
  settled: false,
  settledAfterMs: 300_000,
};

/** The same observation, one bit later: the poll did see the index settle. */
const settled: reembedModule.VectorObservation = { ...timedOut, settled: true };

/** The facts the report presents; only the observation decides. */
function facts(
  overrides: Partial<reembedModule.VectorReportFacts> = {}
): reembedModule.VectorReportFacts {
  return {
    target: {
      label: 'rehearsal',
      databaseName: 'holocron-archive-it-fix-rh-02',
      indexName: 'holocron-archive-it-fix-rh-02',
    },
    space: SPACE,
    namespace: 'ns-fix-rh-02',
    passageIds: PASSAGES,
    indexIds: PASSAGES,
    jobsByStatus: { complete: 2 },
    localFleet: FLEET,
    vectorCount: 2,
    processedUpToMutation: 'mutation-7',
    settleBudgetMs: 300_000,
    ...overrides,
  };
}

describe('vectorVerdict — the pre-existing helper refuses a timed-out poll', () => {
  it('runs the base helper first and fails behaviourally when the settle bit is dropped', () => {
    // FIRST, before `vectorReport`, `vectorsReportJson` or any formatter: an
    // equal-ID observation with settled:false and no other defect. On the base
    // code, `settled` is ignored and this assertion fails with "expected true to
    // be false" — the false-success the review asked to see, not an import error.
    const verdict = reembedModule.vectorVerdict(timedOutNumbers);

    expect(verdict.complete).toBe(false);
    expect(verdict.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(verdict.exitCode).toBe(1);
  });

  it('reports an unsettled poll first, whatever else is wrong', () => {
    const verdict = reembedModule.vectorVerdict({
      missing: 1,
      extra: 1,
      localFleetEmbeddingCalls: 1,
      settled: false,
      settledAfterMs: 300_000,
    });

    expect(verdict.complete).toBe(false);
    expect(verdict.exitCode).toBe(1);
    expect(verdict.reason).toBe('index_unsettled');
    expect(verdict.unsettledLine).toBe(
      `vectors: the index did not settle after 300 s — ${reembedModule.UNSETTLED_RECHECK}`
    );
  });
});

describe('vectorReport — an unsettled poll is not a complete index', () => {
  it('refuses equal IDs when the poll did not settle', () => {
    const report = reembedModule.vectorReport(timedOut, facts());

    // The ids really do match: this is not a missing-vector case.
    expect(report.passages).toBe(PASSAGES.length);
    expect(report.vectors).toBe(PASSAGES.length);
    expect(report.missing).toEqual([]);
    expect(report.extra).toEqual([]);
    expect(report.jobsByStatus).toEqual({ complete: 2 });

    // …and the report is incomplete anyway, with the exit code and the advice.
    expect(report.settled).toBe(false);
    expect(report.complete).toBe(false);
    expect(report.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(report.exitCode).toBe(1);
    expect(report.reason).toBe('index_unsettled');
    expect(report.recheck).toContain(reembedModule.UNSETTLED_RECHECK);
    expect(report.recheck).toContain('300 s');
    expect(report.settledAfterMs).toBe(300_000);

    // The human lines: the summary the gate greps, the wait named, the advice,
    // and the verdict last.
    expect(report.lines).toContain(
      `vectors: ${String(PASSAGES.length)} of ${String(PASSAGES.length)} passages, missing 0, extra 0`
    );
    expect(report.lines).toContain('vectorCount: 2 (the index did not settle)');
    expect(report.lines.join('\n')).toContain(reembedModule.UNSETTLED_RECHECK);
    expect(report.lines).toContain(
      `vectors: the index did not settle after 300 s — ${reembedModule.UNSETTLED_RECHECK}`
    );
    expect(report.lines.at(-1)).toBe(reembedModule.NOT_COMPLETE_LINE);
    expect(report.lines).toContain('local-fleet embedding calls: 0');

    // The JSON: the same verdict, in the group's snake_case keys.
    const json = migrateModule.vectorsReportJson(report);
    expect(json.complete).toBe(false);
    expect(json.exit_code).toBe(1);
    expect(json.settled).toBe(false);
    expect(json.settled_after_ms).toBe(300_000);
    expect(json.reason).toBe('index_unsettled');
    expect(String(json.recheck)).toContain(reembedModule.UNSETTLED_RECHECK);
    expect(json.passages).toBe(PASSAGES.length);
    expect(json.vectors).toBe(PASSAGES.length);
    expect(json.missing).toEqual([]);
    expect(json.extra).toEqual([]);

    // The CLI's human presentation is the report's own lines, not a second one.
    expect(migrateModule.vectorsReportLines(report)).toEqual(report.lines);
    expect(migrateModule.vectorsReportLines(report).join('\n')).toContain(
      reembedModule.UNSETTLED_RECHECK
    );
  });

  it('passes the same IDs once the poll settles, and exits 0', () => {
    const report = reembedModule.vectorReport(settled, facts());

    expect(report.passages).toBe(PASSAGES.length);
    expect(report.vectors).toBe(PASSAGES.length);
    expect(report.missing).toEqual([]);
    expect(report.extra).toEqual([]);
    expect(report.settled).toBe(true);
    expect(report.complete).toBe(true);
    expect(report.exitCode).toBe(MIGRATE_EXIT.ok);
    expect(report.exitCode).toBe(0);
    expect(report.reason).toBeNull();
    expect(report.recheck).toBeNull();
    expect(report.lines).not.toContain(reembedModule.NOT_COMPLETE_LINE);
    expect(report.lines.join('\n')).not.toContain(reembedModule.UNSETTLED_RECHECK);
    expect(report.lines).toContain('vectorCount: 2');

    const json = migrateModule.vectorsReportJson(report);
    expect(json.complete).toBe(true);
    expect(json.exit_code).toBe(0);
    expect(json.settled).toBe(true);
    expect(json.reason).toBeNull();
    expect(json.recheck).toBeNull();
  });

  it('keeps the settled and unsettled reports identical except for the settle', () => {
    const refused = reembedModule.vectorReport(timedOut, facts());
    const passed = reembedModule.vectorReport(settled, facts());

    expect(passed.passages).toBe(refused.passages);
    expect(passed.vectors).toBe(refused.vectors);
    expect(passed.missing).toEqual(refused.missing);
    expect(passed.extra).toEqual(refused.extra);
    expect(passed.localFleetEmbeddingCalls).toBe(refused.localFleetEmbeddingCalls);
    expect(passed.localFleetWindowStart).toBe(refused.localFleetWindowStart);
    expect(passed.localFleetWindowEnd).toBe(refused.localFleetWindowEnd);
    expect(passed.lines.length).toBe(refused.lines.length - 2);
  });

  it('refuses a settled index that is missing one passage', () => {
    const missingOne: reembedModule.VectorObservation = {
      ...settled,
      missing: [PASSAGES[1] as string],
    };
    const report = reembedModule.vectorReport(
      missingOne,
      facts({ indexIds: [PASSAGES[0] as string] })
    );

    expect(report.complete).toBe(false);
    expect(report.exitCode).toBe(1);
    expect(report.reason).toBe('missing_vectors');
    expect(report.lines).toContain(`missing: ${String(PASSAGES[1])}`);
    expect(report.lines.at(-1)).toBe(reembedModule.NOT_COMPLETE_LINE);
  });

  it('refuses a settled index that holds a foreign vector', () => {
    const extraOne: reembedModule.VectorObservation = { ...settled, extra: ['zz-not-a-passage'] };
    const report = reembedModule.vectorReport(extraOne, {
      ...facts(),
      indexIds: [...PASSAGES, 'zz-not-a-passage'],
      vectorCount: 3,
    });

    expect(report.complete).toBe(false);
    expect(report.exitCode).toBe(1);
    expect(report.reason).toBe('extra_vectors');
    expect(report.lines).toContain('extra: zz-not-a-passage');
    expect(report.lines.at(-1)).toBe(reembedModule.NOT_COMPLETE_LINE);
  });

  it('refuses a settled index when the local fleet made a call', () => {
    const withFleetCall: reembedModule.VectorObservation = {
      ...settled,
      localFleetEmbeddingCalls: 1,
    };
    const report = reembedModule.vectorReport(withFleetCall, facts());

    expect(report.complete).toBe(false);
    expect(report.exitCode).toBe(1);
    expect(report.reason).toBe('local_fleet_embedding_calls');
    expect(report.lines).toContain(
      'local-fleet embedding calls: 1 — the archive must embed through Workers AI, not the local fleet'
    );
  });

  it('names no wait it was not given, instead of inventing one', () => {
    const noWait: reembedModule.VectorObservation = {
      missing: [],
      extra: [],
      localFleetEmbeddingCalls: 0,
      settled: false,
    };
    const report = reembedModule.vectorReport(noWait, facts());

    expect(report.settledAfterMs).toBe(0);
    expect(report.lines).toContain(
      `vectors: the index did not settle — ${reembedModule.UNSETTLED_RECHECK}`
    );
  });
});

describe('the CLI — one output site, one copy of every line', () => {
  it('emits the timed-out report exactly once, retry advice included', () => {
    const report = reembedModule.vectorReport(timedOut, facts());

    const written: string[] = [];
    migrateModule.emitVectorsReport(report, { json: false }, (text: string) => {
      written.push(text);
    });

    // One write per report line, no more.
    expect(written).toHaveLength(report.lines.length);
    const printed = written.join('');
    for (const line of report.lines) {
      expect(printed.split(line)).toHaveLength(2);
    }
    // The retry advice is in exactly one of those lines.
    expect(printed.split(reembedModule.UNSETTLED_RECHECK)).toHaveLength(2);
    expect(printed.split('vectors: not complete')).toHaveLength(2);

    // The JSON presentation is one document, carrying the same reason and the
    // bounded retry advice as a field.
    const jsonWrites: string[] = [];
    migrateModule.emitVectorsReport(report, { json: true }, (text: string) => {
      jsonWrites.push(text);
    });
    expect(jsonWrites).toHaveLength(1);
    const parsed = JSON.parse(jsonWrites[0] as string) as {
      reason?: unknown;
      recheck?: unknown;
      exit_code?: unknown;
      settled?: unknown;
    };
    expect(parsed.reason).toBe('index_unsettled');
    expect(String(parsed.recheck)).toContain(reembedModule.UNSETTLED_RECHECK);
    expect(String(parsed.recheck)).toContain('300 s');
    expect(parsed.exit_code).toBe(1);
    expect(parsed.settled).toBe(false);
  });
});

describe('embeddingWindowStart — the calendar, not merely the shape', () => {
  const NOW = new Date('2026-12-01T00:00:00.000Z');

  it('reads a real leap day and an offset stamp as the instants they name', () => {
    expect(
      reembedModule.embeddingWindowStart({
        jobs: 32,
        firstJobAt: '2024-02-29T12:00:00.000Z',
        contentSince: '2024-01-05T00:00:00.000Z',
        now: NOW,
      })
    ).toBe('2024-02-29T12:00:00.000Z');

    expect(
      reembedModule.embeddingWindowStart({
        jobs: 32,
        firstJobAt: '2026-11-10T10:31:45.123+02:00',
        contentSince: '2026-01-05T00:00:00.000Z',
        now: NOW,
      })
    ).toBe('2026-11-10T08:31:45.123Z');
  });

  it('refuses an ISO-shaped date the calendar does not have', () => {
    // `Date.parse` (and SQLite) would move this to 2 March and let a window open
    // on a day nobody queued anything. The round trip refuses it by name.
    const refusal = (() => {
      try {
        reembedModule.embeddingWindowStart({
          jobs: 32,
          firstJobAt: '2026-02-30T00:00:00.000Z',
          contentSince: '2026-01-05T00:00:00.000Z',
          now: NOW,
        });
        return null;
      } catch (error) {
        return error as { message?: string; exitCode?: unknown };
      }
    })();

    expect(refusal, 'an impossible calendar date must refuse').not.toBeNull();
    expect(refusal?.message ?? '').toContain(
      'carries no usable instant (2026-02-30T00:00:00.000Z)'
    );
    expect(refusal?.exitCode).toBe(MIGRATE_EXIT.couldNotCheck);
  });
});

describe('privateStackRefusal — only a run-owned stack passes --config', () => {
  const tracked: Record<string, unknown> = {
    d1_databases: [{ database_name: 'holocron-archive', database_id: 'prod-db-id' }],
    r2_buckets: [{ bucket_name: 'holocron-files' }],
    env: {
      preview: {
        d1_databases: [{ database_name: 'holocron-archive-preview', database_id: 'preview-db-id' }],
        r2_buckets: [{ bucket_name: 'holocron-files-preview' }],
        vectorize: [{ index_name: 'holocron-archive-passages-preview' }],
      },
      rehearsal: {
        d1_databases: [
          { database_name: 'holocron-archive-rehearsal', database_id: 'rehearsal-db-id' },
        ],
        r2_buckets: [{ bucket_name: 'holocron-files-rehearsal' }],
        vectorize: [{ index_name: 'holocron-archive-passages-rehearsal' }],
      },
    },
  };

  function overrideWith(block: Record<string, unknown>): Record<string, unknown> {
    return { env: { rehearsal: block } };
  }

  const privateBlock = {
    d1_databases: [{ database_name: 'archive-it-run', database_id: 'private-db-id' }],
    r2_buckets: [{ bucket_name: 'files-it-run' }],
    vectorize: [{ index_name: 'archive-it-run' }],
  };

  it('admits a stack whose four identities are all its own', () => {
    expect(
      migrateModule.privateStackRefusal(overrideWith(privateBlock), tracked, 'run.jsonc')
    ).toBeNull();
  });

  it('refuses a rehearsal block that points at production', () => {
    const refusal = migrateModule.privateStackRefusal(
      overrideWith({
        ...privateBlock,
        d1_databases: [{ database_name: 'archive-it-run', database_id: 'prod-db-id' }],
      }),
      tracked,
      'run.jsonc'
    );
    expect(refusal ?? '').toContain(
      "reuses the shared production archive's database_id (prod-db-id)"
    );
  });

  it('refuses a rehearsal block that points at preview or the shared rehearsal stack', () => {
    const preview = migrateModule.privateStackRefusal(
      overrideWith({
        ...privateBlock,
        vectorize: [{ index_name: 'holocron-archive-passages-preview' }],
      }),
      tracked,
      'run.jsonc'
    );
    expect(preview ?? '').toContain('shared preview archive');

    const shared = migrateModule.privateStackRefusal(
      overrideWith({
        ...privateBlock,
        r2_buckets: [{ bucket_name: 'holocron-files-rehearsal' }],
      }),
      tracked,
      'run.jsonc'
    );
    expect(shared ?? '').toContain('shared rehearsal archive');
  });

  it('refuses a rehearsal block that leaves one of the four out', () => {
    const refusal = migrateModule.privateStackRefusal(
      overrideWith({
        d1_databases: [{ database_name: 'archive-it-run', database_id: 'private-db-id' }],
        vectorize: [{ index_name: 'archive-it-run' }],
      }),
      tracked,
      'run.jsonc'
    );
    expect(refusal ?? '').toContain('declares no bucket_name');
  });

  it('refuses a config with no env.rehearsal at all', () => {
    const refusal = migrateModule.privateStackRefusal({ env: {} }, tracked, 'run.jsonc');
    expect(refusal ?? '').toContain('declares no env.rehearsal');
  });
});

describe('the registered vector evidence path', () => {
  /** `human-flows.json` declares one artifact per flow; nothing may invent another. */
  function declaredArtifact(): { artifact: string; test: string } {
    const manifest = JSON.parse(
      readFileSync(
        join(REPO_ROOT, '.spec', 'outcomes', 'oc-move-known-worked', 'human-flows.json'),
        'utf8'
      )
    ) as { flows?: { id?: string; artifact?: string; test?: string }[] };
    const flow = (manifest.flows ?? []).find((entry) => entry.id === FLOW);
    if (flow === undefined || flow.artifact === undefined || flow.test === undefined) {
      throw new Error(`human-flows.json no longer declares ${FLOW} with an artifact and a test`);
    }
    return { artifact: flow.artifact, test: flow.test };
  }

  it('is the artifact the flow writes, resolved where the flow resolves it', () => {
    const declared = declaredArtifact();
    expect(declared.artifact).toBe(REGISTERED_ARTIFACT);
    expect(declared.test).toBe('packages/platform/tests/integration/migrate/load-reembed.test.ts');

    // The path the flow composer produces from this worktree root is the declared
    // one, and it is not the retired sprint-04 directory `run_flow.py` never
    // fingerprints. The flow's own local case writes through the real writer and
    // proves the destination on disk; this pins the registration itself.
    expect(resolve(REPO_ROOT, declared.artifact)).toBe(resolve(REPO_ROOT, REGISTERED_ARTIFACT));
    expect(declared.artifact).not.toContain(RETIRED_SPRINT_DIR);
  });
});

describe('the candidate Worker the flow drives', () => {
  it('exports its scheduled handler from the entry the tracked config deploys', async () => {
    const config = parseJsonc(
      readFileSync(join(REPO_ROOT, 'packages', 'archive', 'wrangler.jsonc'), 'utf8')
    );
    expect(config.main).toBe('src/index.ts');

    const entry = join(REPO_ROOT, 'packages', 'archive', 'src', 'index.ts');
    expect(readFileSync(entry, 'utf8')).toMatch(/async\s+scheduled\s*\(/);

    // The flow's whole embedding leg is this export invoked with the private
    // stack's bindings: if it could not be imported outside workerd, the flow
    // would fail after paying for the stack, so it is pinned here for free.
    const imported = (await import('../../../archive/src/index.ts')) as unknown as {
      default?: { scheduled?: unknown };
    };
    expect(typeof imported.default?.scheduled).toBe('function');
  });
});
