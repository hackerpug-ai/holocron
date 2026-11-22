/**
 * FIX-RH-02 — a timed-out settle poll must not be reported as a complete index,
 * and the two formats the operator can ask for must say the same thing.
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
 * What is pinned here, in pairs that change only the settle bit:
 *
 * - the production report constructor `vectorReport` (the one
 *   `verifyVectorCompleteness` assembles), with `VectorObservation.settled`
 *   required — so the production path cannot fall back to "assume it settled";
 * - both CLI presentations: the report's human lines and the `--json` object
 *   `vectorsReportJson` serializes;
 * - the controls that must keep failing while the index IS settled — one missing
 *   id, one extra id, one local-fleet call — so the new bit is not the only thing
 *   making the report refuse.
 *
 * The registered vector evidence path is pinned too: the flow must write the
 * artifact `human-flows.json` declares, not the retired sprint-04 directory
 * (F-009), which `run_flow.py` never fingerprints.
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

import { vectorsReportJson, vectorsReportLines } from '../../src/cli/commands/migrate.ts';
import { parseJsonc } from '../../src/migrate/load/cf-api.ts';
import {
  type EmbeddingSpaceFacts,
  type LocalFleetFigure,
  NOT_COMPLETE_LINE,
  UNSETTLED_RECHECK,
  type VectorObservation,
  type VectorReportFacts,
  vectorReport,
  vectorVerdict,
} from '../../src/migrate/load/reembed.ts';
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
const SPACE: EmbeddingSpaceFacts = {
  spaceId: 'cf-bge-large-en-v1.5',
  revision: '1',
  namespaceKey: 'vector-archive-v1',
};

/** The archive's own window: one first job, one read of the ledger. */
const FLEET: LocalFleetFigure = {
  since: '2026-11-10T10:31:45.123Z',
  until: '2026-11-10T11:31:45.123Z',
  calls: 0,
};

/** Two passages, and the ids the index lists for them. */
const PASSAGES: readonly string[] = [
  '20000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002',
];

/** The facts the report presents; only the observation decides. */
function facts(overrides: Partial<VectorReportFacts> = {}): VectorReportFacts {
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

/**
 * The observation a timed-out poll hands the report: every number matches, and
 * the poll still never saw the index settle.
 *
 * Declared as a typed variable rather than an inline literal on purpose. An
 * inline object would be an excess-property check against a narrower parameter
 * type, so a regression that dropped `settled` from the production signature
 * would fail to COMPILE instead of failing BEHAVIOURALLY — and a compile error is
 * a much weaker statement than "this report exits 0 when it must exit 1".
 */
const timedOut: VectorObservation = {
  missing: [],
  extra: [],
  localFleetEmbeddingCalls: 0,
  settled: false,
  settledAfterMs: 300_000,
};

/** The same observation, one bit later: the poll did see the index settle. */
const settled: VectorObservation = { ...timedOut, settled: true };

describe('vectorReport — an unsettled poll is not a complete index', () => {
  it('refuses equal IDs when the poll did not settle', () => {
    const report = vectorReport(timedOut, facts());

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
    expect(report.recheck).toContain(UNSETTLED_RECHECK);
    expect(report.recheck).toContain('300 s');
    expect(report.settledAfterMs).toBe(300_000);

    // The human lines: the summary the gate greps, the wait named, the advice,
    // and the verdict last.
    expect(report.lines).toContain(
      `vectors: ${String(PASSAGES.length)} of ${String(PASSAGES.length)} passages, missing 0, extra 0`
    );
    expect(report.lines).toContain('vectorCount: 2 (the index did not settle)');
    expect(report.lines.join('\n')).toContain(UNSETTLED_RECHECK);
    expect(report.lines).toContain(
      `vectors: the index did not settle after 300 s — ${UNSETTLED_RECHECK}`
    );
    expect(report.lines.at(-1)).toBe(NOT_COMPLETE_LINE);
    expect(report.lines).toContain('local-fleet embedding calls: 0');

    // The JSON: the same verdict, in the group's snake_case keys.
    const json = vectorsReportJson(report);
    expect(json.complete).toBe(false);
    expect(json.exit_code).toBe(1);
    expect(json.settled).toBe(false);
    expect(json.settled_after_ms).toBe(300_000);
    expect(json.reason).toBe('index_unsettled');
    expect(String(json.recheck)).toContain(UNSETTLED_RECHECK);
    expect(json.passages).toBe(PASSAGES.length);
    expect(json.vectors).toBe(PASSAGES.length);
    expect(json.missing).toEqual([]);
    expect(json.extra).toEqual([]);

    // The CLI's human presentation is the report's own lines, not a second one.
    expect(vectorsReportLines(report)).toEqual(report.lines);
    expect(vectorsReportLines(report).join('\n')).toContain(UNSETTLED_RECHECK);
  });

  it('passes the same IDs once the poll settles, and exits 0', () => {
    const report = vectorReport(settled, facts());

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
    expect(report.lines).not.toContain(NOT_COMPLETE_LINE);
    expect(report.lines.join('\n')).not.toContain(UNSETTLED_RECHECK);
    expect(report.lines).toContain('vectorCount: 2');

    const json = vectorsReportJson(report);
    expect(json.complete).toBe(true);
    expect(json.exit_code).toBe(0);
    expect(json.settled).toBe(true);
    expect(json.reason).toBeNull();
    expect(json.recheck).toBeNull();
  });

  it('keeps the settled and unsettled reports identical except for the settle', () => {
    const refused = vectorReport(timedOut, facts());
    const passed = vectorReport(settled, facts());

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
    const missingOne: VectorObservation = { ...settled, missing: [PASSAGES[1] as string] };
    const report = vectorReport(missingOne, facts({ indexIds: [PASSAGES[0] as string] }));

    expect(report.complete).toBe(false);
    expect(report.exitCode).toBe(1);
    expect(report.reason).toBe('missing_vectors');
    expect(report.lines).toContain(`missing: ${String(PASSAGES[1])}`);
    expect(report.lines.at(-1)).toBe(NOT_COMPLETE_LINE);
  });

  it('refuses a settled index that holds a foreign vector', () => {
    const extraOne: VectorObservation = { ...settled, extra: ['zz-not-a-passage'] };
    const report = vectorReport(extraOne, {
      ...facts(),
      indexIds: [...PASSAGES, 'zz-not-a-passage'],
      vectorCount: 3,
    });

    expect(report.complete).toBe(false);
    expect(report.exitCode).toBe(1);
    expect(report.reason).toBe('extra_vectors');
    expect(report.lines).toContain('extra: zz-not-a-passage');
    expect(report.lines.at(-1)).toBe(NOT_COMPLETE_LINE);
  });

  it('refuses a settled index when the local fleet made a call', () => {
    const withFleetCall: VectorObservation = { ...settled, localFleetEmbeddingCalls: 1 };
    const report = vectorReport(withFleetCall, facts());

    expect(report.complete).toBe(false);
    expect(report.exitCode).toBe(1);
    expect(report.reason).toBe('local_fleet_embedding_calls');
    expect(report.lines).toContain(
      'local-fleet embedding calls: 1 — the archive must embed through Workers AI, not the local fleet'
    );
  });

  it('names no wait it was not given, instead of inventing one', () => {
    const noWait: VectorObservation = {
      missing: [],
      extra: [],
      localFleetEmbeddingCalls: 0,
      settled: false,
    };
    const report = vectorReport(noWait, facts());

    expect(report.settledAfterMs).toBe(0);
    expect(report.lines).toContain(`vectors: the index did not settle — ${UNSETTLED_RECHECK}`);
  });

  it('reports an unsettled poll first, whatever else is wrong', () => {
    const verdict = vectorVerdict({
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
      `vectors: the index did not settle after 300 s — ${UNSETTLED_RECHECK}`
    );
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

  it('is the artifact the flow writes, and not the retired sprint-04 directory', () => {
    const declared = declaredArtifact();
    expect(declared.artifact).toBe(REGISTERED_ARTIFACT);
    expect(declared.test).toBe('packages/platform/tests/integration/migrate/load-reembed.test.ts');

    const source = readFileSync(join(REPO_ROOT, declared.test), 'utf8');
    expect(source).toContain("'.tmp'");
    expect(source).toContain("'oc-move-known-worked'");
    expect(source).toContain("'e2e-evidence'");
    expect(source).toContain(FLOW);
    expect(source).not.toContain(RETIRED_SPRINT_DIR);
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
