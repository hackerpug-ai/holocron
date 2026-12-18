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
 *    base commit — receiving a typed equal-ID observation with `settled: false`,
 *    clean destination provenance and a present namespace. That observation is a
 *    variable, not an inline literal, so no excess-property check can turn a
 *    behavioural counterexample into a compile error: on the base code this
 *    assertion RUNS and fails by returning `complete: true`, which is the failure
 *    the review asked to see.
 * 2. The production report constructor `vectorReport` (the one
 *    `verifyVectorCompleteness` assembles), with `VectorObservation.settled`
 *    required — refusing equal IDs when unsettled, passing settled 1,886-document
 *    reports with comma-formatted `made by:` and unformatted `vectors:`, and
 *    keeping settled and unsettled reports identical except for the settle;
 * 3. The settled controls that must keep failing while the index IS settled — one
 *    missing id, one extra id, foreign or unattributed embedding spaces,
 *    incomplete jobs, an empty 0-document archive, and a missing namespace — plus
 *    an incomplete-provenance fixture with distinct counts and two foreign spaces
 *    emitted through `emitVectorsReport` (exact `made by:` line, refusal exit 1,
 *    distinct JSON provenance fields, and zero `local_fleet*` keys), and omitting
 *    an unknown wait duration when `settledAfterMs` is absent;
 * 4. The poll-to-constructor boundary `verifyRemoteVectors`, which must forward
 *    the poll's own `settled` bit rather than hardcoding success;
 * 5. Both presentations: the report's human lines and the `--json` object
 *    `vectorsReportJson` serializes, through the CLI's one emission function
 *    `emitVectorsReport`, with the retry advice emitted exactly once and zero
 *    local-fleet output;
 * 6. The Vectorize read boundary: the account a validated target resolves to is
 *    the account each subprocess read runs under. The child environment names it,
 *    `CLOUDFLARE_ACCOUNT_ID` and the read's own `--config` agree on it, the config
 *    is a scratch file outside `packages/archive` that is removed afterwards — and
 *    the REAL pinned wrangler is observed resolving it, through a loopback API,
 *    while the tracked `packages/archive/wrangler.jsonc` names a different
 *    account. A read with no account refuses rather than following whatever login
 *    the surrounding shell held;
 * 7. The `--config` target check (`privateStackRefusal`): a block labelled
 *    `env.rehearsal` that resolves to production, preview or the shared rehearsal
 *    archive (or omits a required binding) is refused;
 * 8. The single validated `--config` snapshot (`resolveVectorsTarget`): the
 *    override is read ONCE, and the account, D1 id/name, bucket and index are
 *    checked against the run's own `HOLO_MIGRATE_EXPECTED_TARGET` binding before
 *    any read;
 * 9. The registered vector evidence path `human-flows.json` declares (F-009) and
 *    the candidate Worker's `scheduled` export from the entry the tracked config
 *    deploys.
 *
 * Every provider case runs inside `withoutCloudCredentials`: the runner's mutation
 * pass reverts `reembed.ts` to the base commit while keeping this file, and the
 * base reader ignores an injected runner. Isolated, such a revert finds no
 * credential, no stored login and an API base on a closed loopback port, so it
 * fails on this machine in milliseconds instead of reading a live index (F-017).
 *
 * Both governed policy checks (surface and cold boot) run from `run-checks`, via
 * the task's own `runtime_commands.build` and `runtime_commands.verify`, not from
 * this file: the checkers live in a separate Brain checkout, and this lane has to
 * run from this checkout alone (F-014).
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
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import * as migrateModule from '../../src/cli/commands/migrate.ts';
import { CfApiError, parseJsonc } from '../../src/migrate/load/cf-api.ts';
import * as reembedModule from '../../src/migrate/load/reembed.ts';
import { MIGRATE_EXIT, MigrateError } from '../../src/migrate/source.ts';

/** This file → unit → tests → platform → repo root. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../..');

/** The flow this task hardens, as `human-flows.json` names it. */
const FLOW = 'FLOW-MIGR01-vectors-remote-before-switch';
/** The artifact the registered flow declares, from the worktree root. */
const REGISTERED_ARTIFACT = `.tmp/oc-move-known-worked/e2e-evidence/${FLOW}.json`;
/** The retired sprint-04 evidence directory: `run_flow.py` never fingerprints it. */
const RETIRED_SPRINT_DIR = 'sprint-04-watch-the-move-and-know-it-worked';

/** Every environment prefix that names a credential, a login or a wrangler setting. */
const CLOUD_VARIABLE_PREFIXES = ['CLOUDFLARE_', 'CF_', 'WRANGLER_'] as const;

/** The pinned space every counted vector must carry. */
const SPACE: reembedModule.EmbeddingSpaceFacts = {
  spaceId: 'cf-bge-large-en-v1.5',
  revision: '1',
  namespaceKey: 'vector-archive-v1',
};

/** Clean destination provenance: every document embedded in the pinned space, none in any other. */
function cleanProvenance(
  overrides: Partial<reembedModule.EmbeddingProvenance> = {}
): reembedModule.EmbeddingProvenance {
  const documents = overrides.documents ?? 2;
  const embeddedDocuments = overrides.embeddedDocuments ?? documents;
  return {
    documents,
    embeddedDocuments,
    incompleteJobs: 0,
    otherSpaceDocuments: 0,
    otherSpaceJobs: 0,
    otherSpaces: [],
    unattributedCompleteJobs: 0,
    jobsBySpace: documents > 0 ? { [SPACE.spaceId]: embeddedDocuments } : {},
    ...overrides,
  };
}

/** Two passages, and the ids the index lists for them. */
const PASSAGES: readonly string[] = [
  '20000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000002',
];

/**
 * The numbers a timed-out poll produces: every count matches, and the poll still
 * never saw the index settle.
 */
const timedOutNumbers: reembedModule.VectorVerdictInput = {
  missing: 0,
  extra: 0,
  provenance: cleanProvenance(),
  namespace: 'ns-fix-rh-02',
  settled: false,
  settledAfterMs: 300_000,
};

/** The same observation a timed-out poll hands the report constructor. */
const timedOut: reembedModule.VectorObservation = {
  missing: [],
  extra: [],
  settled: false,
  settledAfterMs: 300_000,
};

/** The same observation, one bit later: the poll did see the index settle. */
const settled: reembedModule.VectorObservation = { ...timedOut, settled: true };

/** The facts the report presents; destination provenance and namespace arrive here. */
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
    provenance: cleanProvenance(),
    vectorCount: 2,
    processedUpToMutation: 'mutation-7',
    settleBudgetMs: 300_000,
    ...overrides,
  };
}

describe('vectorVerdict — the pre-existing helper refuses a timed-out poll', () => {
  it('refuses equal IDs when the poll did not settle', () => {
    const verdict = reembedModule.vectorVerdict(timedOutNumbers);

    expect(verdict.complete).toBe(false);
    expect(verdict.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(verdict.exitCode).toBe(1);
    expect(verdict.reason).toBe('index_unsettled');
  });

  it('reports an unsettled poll first, whatever else is wrong', () => {
    const verdict = reembedModule.vectorVerdict({
      missing: 1,
      extra: 1,
      provenance: cleanProvenance({
        documents: 2,
        embeddedDocuments: 0,
        incompleteJobs: 1,
        otherSpaceDocuments: 1,
        otherSpaceJobs: 1,
        otherSpaces: ['openai-text-embedding-3-small'],
        unattributedCompleteJobs: 1,
      }),
      namespace: null,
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
  it('refuses equal IDs when the poll did not settle and emits zero local-fleet output', () => {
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

    // The human lines: summary, settle advice, made by, verdict last; no local-fleet or window.
    const humanText = report.lines.join('\n');
    expect(report.lines).toContain(
      `vectors: ${String(PASSAGES.length)} of ${String(PASSAGES.length)} passages, missing 0, extra 0`
    );
    expect(report.lines).toContain('vectorCount: 2 (the index did not settle)');
    expect(humanText).toContain(reembedModule.UNSETTLED_RECHECK);
    expect(report.lines).toContain(
      `vectors: the index did not settle after 300 s — ${reembedModule.UNSETTLED_RECHECK}`
    );
    expect(report.lines).toContain(
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 2 of 2 documents embedded in that space, none in any other'
    );
    expect(humanText).not.toContain('local-fleet');
    expect(humanText).not.toContain('embedding window:');
    expect(report.lines.at(-1)).toBe(reembedModule.NOT_COMPLETE_LINE);

    // The JSON: the same verdict and destination provenance, with zero local_fleet_* keys.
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
    expect(json.documents).toBe(2);
    expect(json.embedded_documents).toBe(2);
    expect(json.incomplete_jobs).toBe(0);
    expect(json.other_space_documents).toBe(0);
    expect(json.other_space_jobs).toBe(0);
    expect(json.other_spaces).toEqual([]);
    expect(json.unattributed_complete_jobs).toBe(0);
    expect(json.jobs_by_space).toEqual({ 'cf-bge-large-en-v1.5': 2 });
    expect(json.made_by).toBe(
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 2 of 2 documents embedded in that space, none in any other'
    );
    expect(Object.keys(json).filter((key) => key.startsWith('local_fleet'))).toEqual([]);

    // The CLI's human presentation is the report's own lines, not a second one.
    expect(migrateModule.vectorsReportLines(report)).toEqual(report.lines);
    expect(migrateModule.vectorsReportLines(report).join('\n')).toContain(
      reembedModule.UNSETTLED_RECHECK
    );
  });

  it('passes settled 1,886-document reports with comma-formatted made by and unformatted vectors', () => {
    const bigPassages = Array.from({ length: 11_895 }, (_, index) => `p-${String(index + 1)}`);
    const report = reembedModule.vectorReport(
      settled,
      facts({
        passageIds: bigPassages,
        indexIds: bigPassages,
        jobsByStatus: { complete: 1_886 },
        provenance: cleanProvenance({ documents: 1_886, embeddedDocuments: 1_886 }),
        vectorCount: 11_895,
      })
    );

    expect(report.passages).toBe(11_895);
    expect(report.vectors).toBe(11_895);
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
    expect(report.lines).toContain('vectorCount: 11,895');
    expect(report.lines).toContain('vectors: 11895 of 11895 passages, missing 0, extra 0');
    expect(report.lines).toContain(
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 1,886 of 1,886 documents embedded in that space, none in any other'
    );
    expect(report.lines.join('\n')).not.toContain('local-fleet');
    expect(report.lines.join('\n')).not.toContain('embedding window:');

    const json = migrateModule.vectorsReportJson(report);
    expect(json.complete).toBe(true);
    expect(json.exit_code).toBe(0);
    expect(json.settled).toBe(true);
    expect(json.reason).toBeNull();
    expect(json.recheck).toBeNull();
    expect(json.documents).toBe(1_886);
    expect(json.embedded_documents).toBe(1_886);
    expect(json.made_by).toBe(
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 1,886 of 1,886 documents embedded in that space, none in any other'
    );
    expect(Object.keys(json).filter((key) => key.startsWith('local_fleet'))).toEqual([]);
  });

  it('keeps the settled and unsettled reports identical except for the settle', () => {
    const refused = reembedModule.vectorReport(timedOut, facts());
    const passed = reembedModule.vectorReport(settled, facts());

    expect(passed.passages).toBe(refused.passages);
    expect(passed.vectors).toBe(refused.vectors);
    expect(passed.missing).toEqual(refused.missing);
    expect(passed.extra).toEqual(refused.extra);
    expect(passed.documents).toBe(refused.documents);
    expect(passed.embeddedDocuments).toBe(refused.embeddedDocuments);
    expect(passed.madeBy).toBe(refused.madeBy);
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
    expect(report.lines.find((line) => line.startsWith('vectors: '))).toBe(
      'vectors: 1 of 2 passages, missing 1, extra 0'
    );
    expect(report.lines).toContain(`missing: ${String(PASSAGES[1])}`);
    expect(report.lines.at(-1)).toBe(reembedModule.NOT_COMPLETE_LINE);
    expect(migrateModule.vectorsReportJson(report)).toMatchObject({
      vectors: 1,
      passages: 2,
      exit_code: 1,
    });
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
    expect(report.lines.find((line) => line.startsWith('vectors: '))).toBe(
      'vectors: 3 of 2 passages, missing 0, extra 1'
    );
    expect(report.lines).toContain('extra: zz-not-a-passage');
    expect(report.lines.at(-1)).toBe(reembedModule.NOT_COMPLETE_LINE);
    expect(migrateModule.vectorsReportJson(report)).toMatchObject({
      vectors: 3,
      passages: 2,
      exit_code: 1,
    });
  });

  it('refuses a settled index when provenance has foreign or unattributed spaces, incomplete jobs, 0 documents, or missing namespace', () => {
    const foreignSpace = reembedModule.vectorReport(
      settled,
      facts({
        provenance: cleanProvenance({
          documents: 2,
          embeddedDocuments: 1,
          otherSpaceDocuments: 1,
          otherSpaceJobs: 1,
          otherSpaces: ['openai-text-embedding-3-small'],
          jobsBySpace: {
            'cf-bge-large-en-v1.5': 1,
            'openai-text-embedding-3-small': 1,
          },
        }),
      })
    );
    expect(foreignSpace.complete).toBe(false);
    expect(foreignSpace.exitCode).toBe(1);
    expect(foreignSpace.reason).toBe('embedding_space_mismatch');
    expect(foreignSpace.madeBy).toContain('openai-text-embedding-3-small');
    expect(foreignSpace.madeBy).not.toContain('none in any other');
    expect(foreignSpace.lines.join('\n')).not.toContain('local-fleet');

    const unattributed = reembedModule.vectorReport(
      settled,
      facts({
        provenance: cleanProvenance({
          documents: 2,
          embeddedDocuments: 1,
          unattributedCompleteJobs: 1,
          jobsBySpace: {
            'cf-bge-large-en-v1.5': 1,
            '(unassigned)': 1,
          },
        }),
      })
    );
    expect(unattributed.complete).toBe(false);
    expect(unattributed.exitCode).toBe(1);
    expect(unattributed.reason).toBe('embedding_space_mismatch');
    expect(unattributed.madeBy).not.toContain('none in any other');

    const incomplete = reembedModule.vectorReport(
      settled,
      facts({
        provenance: cleanProvenance({
          documents: 2,
          embeddedDocuments: 1,
          incompleteJobs: 1,
        }),
      })
    );
    expect(incomplete.complete).toBe(false);
    expect(incomplete.exitCode).toBe(1);
    expect(incomplete.reason).toBe('embedding_jobs_incomplete');
    expect(incomplete.madeBy).not.toContain('none in any other');

    const emptyArchive = reembedModule.vectorReport(
      settled,
      facts({
        passageIds: [],
        indexIds: [],
        jobsByStatus: {},
        provenance: cleanProvenance({ documents: 0, embeddedDocuments: 0 }),
        vectorCount: 0,
      })
    );
    expect(emptyArchive.complete).toBe(false);
    expect(emptyArchive.exitCode).toBe(1);
    expect(emptyArchive.reason).toBe('embedding_jobs_incomplete');
    expect(emptyArchive.madeBy).not.toContain('none in any other');

    const missingNamespace = reembedModule.vectorReport(settled, facts({ namespace: null }));
    expect(missingNamespace.complete).toBe(false);
    expect(missingNamespace.exitCode).toBe(1);
    expect(missingNamespace.reason).toBe('missing_namespace');
  });

  it('emits exact incomplete-provenance text and distinct JSON provenance fields when passage IDs match', () => {
    const report = reembedModule.vectorReport(
      settled,
      facts({
        passageIds: PASSAGES,
        indexIds: PASSAGES,
        jobsByStatus: { complete: 1_018, failed: 5, pending: 6 },
        provenance: cleanProvenance({
          documents: 1_020,
          embeddedDocuments: 1_003,
          incompleteJobs: 11,
          otherSpaceDocuments: 4,
          otherSpaceJobs: 6,
          otherSpaces: ['cohere-embed-english-v3', 'openai-text-embedding-3-small'],
          unattributedCompleteJobs: 9,
          jobsBySpace: {
            '(unassigned)': 20,
            'cf-bge-large-en-v1.5': 1_003,
            'cohere-embed-english-v3': 2,
            'openai-text-embedding-3-small': 4,
          },
        }),
        vectorCount: PASSAGES.length,
      })
    );

    const expectedMadeBy =
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 1,003 of 1,020 documents embedded in that space; ' +
      '6 job(s) in other space(s): cohere-embed-english-v3, openai-text-embedding-3-small; ' +
      '9 complete job(s) with unattributed (NULL) embedding_space_id; ' +
      '17 document(s) not embedded at current revision; ' +
      '11 incomplete or errored job(s)';

    const humanWrites: string[] = [];
    migrateModule.emitVectorsReport(report, { json: false }, (text: string) => {
      humanWrites.push(text);
    });
    const madeByLines = humanWrites
      .map((line) => line.replace(/\n$/, ''))
      .filter((line) => line.startsWith('made by: '));
    expect(madeByLines).toEqual([expectedMadeBy]);
    expect(humanWrites.at(-1)).toBe(`${reembedModule.NOT_COMPLETE_LINE}\n`);

    const jsonWrites: string[] = [];
    migrateModule.emitVectorsReport(report, { json: true }, (text: string) => {
      jsonWrites.push(text);
    });
    expect(jsonWrites).toHaveLength(1);
    const parsed = JSON.parse(jsonWrites[0] as string) as Record<string, unknown>;
    expect(parsed.documents).toBe(1_020);
    expect(parsed.embedded_documents).toBe(1_003);
    expect(parsed.incomplete_jobs).toBe(11);
    expect(parsed.other_space_documents).toBe(4);
    expect(parsed.other_space_jobs).toBe(6);
    expect(parsed.other_spaces).toEqual([
      'cohere-embed-english-v3',
      'openai-text-embedding-3-small',
    ]);
    expect(parsed.unattributed_complete_jobs).toBe(9);
    expect(parsed.jobs_by_space).toEqual({
      '(unassigned)': 20,
      'cf-bge-large-en-v1.5': 1_003,
      'cohere-embed-english-v3': 2,
      'openai-text-embedding-3-small': 4,
    });
    expect(parsed.made_by).toBe(expectedMadeBy);
    expect(parsed.complete).toBe(false);
    expect(parsed.reason).toBe('embedding_space_mismatch');
    expect(parsed.exit_code).toBe(1);
    expect(Object.keys(parsed).filter((key) => key.startsWith('local_fleet'))).toEqual([]);
  });

  it('names no wait it was not given, instead of inventing one', () => {
    const noWait: reembedModule.VectorObservation = {
      missing: [],
      extra: [],
      settled: false,
    };
    const report = reembedModule.vectorReport(noWait, facts());

    expect(report.settledAfterMs).toBe(0);
    expect(report.lines).toContain(
      `vectors: the index did not settle — ${reembedModule.UNSETTLED_RECHECK}`
    );
  });
});

describe('verifyRemoteVectors — the poll’s own settle bit reaches the report', () => {
  /** An equal-ID poll that reached its budget: matching ids, no settled index. */
  const EQUAL_IDS_TIMEOUT: reembedModule.RemoteVectorPoll = {
    ids: [...PASSAGES],
    settled: false,
    waitedMs: 300_000,
    state: { vectorCount: PASSAGES.length, processedUpToMutation: 'mutation-7' },
  };

  /** Everything gathered beside the poll; none of it decides the settle. */
  const EVIDENCE: reembedModule.RemoteVectorEvidence = {
    target: {
      label: 'rehearsal',
      databaseName: 'holocron-archive-it-fix-rh-02',
      indexName: 'holocron-archive-it-fix-rh-02',
    },
    space: SPACE,
    namespace: 'ns-fix-rh-02',
    passageIds: PASSAGES,
    jobsByStatus: { complete: 2 },
    provenance: cleanProvenance(),
    settleBudgetMs: 300_000,
  };

  it('forwards settled:false from the poll instead of hardcoding success', () => {
    const report = reembedModule.verifyRemoteVectors(EQUAL_IDS_TIMEOUT, EVIDENCE);

    expect(report.missing).toEqual([]);
    expect(report.extra).toEqual([]);
    expect(report.documents).toBe(2);
    expect(report.embeddedDocuments).toBe(2);
    expect(report.settled).toBe(false);
    expect(report.complete).toBe(false);
    expect(report.reason).toBe('index_unsettled');
    expect(report.exitCode).toBe(1);
    expect(report.recheck).toContain(reembedModule.UNSETTLED_RECHECK);
    expect(report.lines.join('\n')).not.toContain('local-fleet');

    // The paired observation: the same poll, one bit later, is a passing report.
    const passed = reembedModule.verifyRemoteVectors(
      { ...EQUAL_IDS_TIMEOUT, settled: true },
      EVIDENCE
    );
    expect(passed.settled).toBe(true);
    expect(passed.complete).toBe(true);
    expect(passed.reason).toBeNull();
    expect(passed.exitCode).toBe(0);
    expect(passed.madeBy).toBe(
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 2 of 2 documents embedded in that space, none in any other'
    );
  });
});

describe('the CLI — one output site, one copy of every line', () => {
  it('emits the timed-out report exactly once, retry advice included, with zero local-fleet output', () => {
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
    expect(printed).not.toContain('local-fleet');
    expect(printed).not.toContain('embedding window:');

    // The JSON presentation is one document, carrying the same reason and the
    // bounded retry advice as a field, and zero local_fleet_* keys.
    const jsonWrites: string[] = [];
    migrateModule.emitVectorsReport(report, { json: true }, (text: string) => {
      jsonWrites.push(text);
    });
    expect(jsonWrites).toHaveLength(1);
    const parsed = JSON.parse(jsonWrites[0] as string) as Record<string, unknown>;
    expect(parsed.reason).toBe('index_unsettled');
    expect(String(parsed.recheck)).toContain(reembedModule.UNSETTLED_RECHECK);
    expect(String(parsed.recheck)).toContain('300 s');
    expect(parsed.exit_code).toBe(1);
    expect(parsed.settled).toBe(false);
    expect(parsed.made_by).toBe(
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 2 of 2 documents embedded in that space, none in any other'
    );
    expect(Object.keys(parsed).filter((key) => key.startsWith('local_fleet'))).toEqual([]);
  });
});

describe('the Vectorize read boundary — both subprocess reads name the account', () => {
  /** The account a validated private target resolved to. */
  const ACCOUNT = '11111111111111111111111111111111';
  const INDEX = 'it-owned-index';
  /** A bearer that opens nothing: it exists only so the real binary sends a request. */
  const DUMMY_TOKEN = 'loopback-only-token-that-opens-nothing';
  /** A closed loopback port: a spawn here fails on this machine, never in the cloud. */
  const DEAD_API_BASE = 'http://127.0.0.1:1';

  /**
   * Runs one block with every Cloudflare credential, login and API address removed.
   *
   * This wrapper is the file's safety net, not only the provider cases': the
   * runner's mutation pass reverts `reembed.ts` to the base commit while keeping
   * this file, and the base reader ignores an injected runner. Without isolation
   * that revert spawned a credentialled `wrangler` against the operator's live
   * index (F-017). With it, a spawn that ignores its seams finds `HOME` empty, no
   * token, no stored login and an API base on a closed loopback port — so it fails
   * locally in milliseconds and cannot name any account at all.
   *
   * `overrides` are applied AFTER the strip, so the case that wants the real
   * binary sets its own loopback base URL and a bearer that opens nothing.
   */
  async function withoutCloudCredentials<T>(
    overrides: Readonly<Record<string, string>>,
    run: () => Promise<T>
  ): Promise<T> {
    const saved = new Map<string, string | undefined>();
    const remember = (name: string): void => {
      if (!saved.has(name)) saved.set(name, process.env[name]);
    };
    const home = mkdtempSync(join(tmpdir(), 'holocron-settle-home-'));
    const realFetch = globalThis.fetch;
    try {
      for (const name of Object.keys(process.env)) {
        if (CLOUD_VARIABLE_PREFIXES.some((prefix) => name.startsWith(prefix))) {
          remember(name);
          delete process.env[name];
        }
      }
      for (const name of ['HOME', 'USERPROFILE', 'XDG_CONFIG_HOME', 'CI']) remember(name);
      process.env.HOME = home;
      process.env.USERPROFILE = home;
      delete process.env.XDG_CONFIG_HOME;
      process.env.CI = '1';
      for (const [name, value] of Object.entries(overrides)) {
        remember(name);
        process.env[name] = value;
      }

      // The in-process half of the same guard: no request this lane makes may
      // leave the machine, whatever a future implementation decides to call.
      globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const host = new URL(url).hostname;
        if (host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]') {
          throw new Error(`a local test refused a non-loopback request to ${host}`);
        }
        return realFetch(input, init);
      }) as typeof fetch;

      return await run();
    } finally {
      globalThis.fetch = realFetch;
      for (const [name, value] of saved) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      rmSync(home, { recursive: true, force: true });
    }
  }

  /**
   * A loopback stand-in for the Cloudflare API.
   *
   * It answers the two Vectorize reads the pinned binary makes and records every
   * request path, so the assertions below can name the account the REAL `wrangler`
   * resolved — not the account a replacement runner was handed.
   */
  async function withLoopbackApi<T>(
    run: (base: string, paths: readonly string[]) => Promise<T>
  ): Promise<T> {
    const paths: string[] = [];
    const server = createServer((request, response) => {
      const path = request.url ?? '/';
      paths.push(path);
      const answer = (result: unknown): void => {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ success: true, errors: [], messages: [], result }));
      };
      if (/\/list$/.test(path.split('?')[0] ?? '')) {
        answer({
          vectors: [{ id: 'vector-a' }, { id: 'vector-b' }],
          count: 2,
          isTruncated: false,
          nextCursor: null,
        });
        return;
      }
      // Every other path answers the counters read: the account is what these
      // assertions are about, and the path itself is asserted below.
      answer({
        id: INDEX,
        name: INDEX,
        config: { dimensions: 1024, metric: 'cosine' },
        vectorCount: 7,
        processedUpToMutation: 'mutation-3',
      });
    });
    await new Promise<void>((ready) => {
      server.listen(0, '127.0.0.1', ready);
    });
    const address = server.address();
    const port = address !== null && typeof address === 'object' ? address.port : 0;
    try {
      return await run(`http://127.0.0.1:${String(port)}`, paths);
    } finally {
      await new Promise<void>((closed) => {
        server.close(() => {
          closed();
        });
      });
    }
  }

  /**
   * The account the checkout's tracked archive config names — the one a read must
   * never inherit. Read as data, so this test cannot drift from the file.
   */
  function trackedArchiveAccount(): string {
    const config = parseJsonc(
      readFileSync(join(REPO_ROOT, 'packages', 'archive', 'wrangler.jsonc'), 'utf8')
    ) as { account_id?: unknown };
    const account = typeof config.account_id === 'string' ? config.account_id : '';
    expect(
      account,
      'packages/archive/wrangler.jsonc must name an account for this test to mean anything'
    ).not.toBe('');
    expect(account).not.toBe(ACCOUNT);
    return account;
  }

  it('puts the account in the child environment, even over an inherited one', () => {
    const env = reembedModule.vectorizeReadEnv(ACCOUNT, {
      CLOUDFLARE_ACCOUNT_ID: 'an-account-the-shell-was-logged-into',
      CI: '',
      PATH: '/usr/bin',
    });

    // The validated account wins over whatever the shell held: an index name is
    // only an index name inside one account.
    expect(env.CLOUDFLARE_ACCOUNT_ID).toBe(ACCOUNT);
    expect(env.CI).toBe('1');
    expect(env.WRANGLER_SEND_METRICS).toBe('false');
    expect(env.PATH).toBe('/usr/bin');
  });

  it('hands the account to the counters read, not merely to the report', async () => {
    const seen: { args: readonly string[]; accountId: string }[] = [];
    // Isolated: on the base commit this reader ignores the injected runner, and
    // the wrapper is what keeps that discovery from becoming a live request.
    const state = await withoutCloudCredentials({ CLOUDFLARE_API_BASE_URL: DEAD_API_BASE }, () =>
      reembedModule.readVectorizeState(
        INDEX,
        ACCOUNT,
        async (args: readonly string[], accountId: string) => {
          seen.push({ args, accountId });
          return {
            code: 0,
            stdout: JSON.stringify({ vectorCount: 7, processedUpToMutation: 'mutation-3' }),
            stderr: '',
          };
        }
      )
    );

    expect(seen).toHaveLength(1);
    expect(seen[0]?.accountId).toBe(ACCOUNT);
    expect(seen[0]?.args).toEqual(['vectorize', 'info', INDEX, '--json']);
    expect(state.vectorCount).toBe(7);
    expect(state.processedUpToMutation).toBe('mutation-3');
  });

  it('refuses a read given no account instead of following the shell’s login', async () => {
    const refusal = await withoutCloudCredentials({ CLOUDFLARE_API_BASE_URL: DEAD_API_BASE }, () =>
      reembedModule.readVectorizeState(INDEX).then(
        () => null,
        (error: unknown) => error as { message?: string; exitCode?: unknown }
      )
    );

    expect(refusal, 'a read with no account must refuse').not.toBeNull();
    expect(refusal?.message ?? '').toContain('no Cloudflare account was named');
    expect(refusal?.exitCode).toBe(MIGRATE_EXIT.couldNotCheck);
  });

  it('leaves a reverted reader no credential, login or reachable endpoint', async () => {
    // F-017: when the runner reverts `reembed.ts`, the base reader ignores an
    // injected runner and spawns the pinned binary with `process.env` as it found
    // it. This is that environment, observed: no token, no account, no
    // `XDG_CONFIG_HOME`, an empty `HOME` (so no stored wrangler login exists), and
    // an API base on a closed loopback port. A spawn from it cannot read any index.
    const observed = await withoutCloudCredentials(
      { CLOUDFLARE_API_BASE_URL: DEAD_API_BASE },
      async () => ({
        token: process.env.CLOUDFLARE_API_TOKEN ?? null,
        account: process.env.CLOUDFLARE_ACCOUNT_ID ?? null,
        base: process.env.CLOUDFLARE_API_BASE_URL ?? null,
        homeEntries: readdirSync(process.env.HOME ?? ''),
        childAccount: reembedModule.vectorizeReadEnv(ACCOUNT).CLOUDFLARE_ACCOUNT_ID,
      })
    );

    expect(observed.token).toBeNull();
    expect(observed.account).toBeNull();
    expect(observed.base).toBe(DEAD_API_BASE);
    expect(observed.homeEntries).toEqual([]);
    // The child environment a bound read builds carries the account it was given —
    // never the one the wrapper removed from the parent.
    expect(observed.childAccount).toBe(ACCOUNT);
  });

  it('makes the real wrangler resolve the run account for the counters read', async () => {
    const trackedAccount = trackedArchiveAccount();

    // The real pinned binary, its real configuration resolution, and a loopback
    // API: the account is read from the request the binary actually made. The
    // tracked config names a different account, so a read that discovered
    // `packages/archive/wrangler.jsonc` (or ran in that directory) answers for
    // that account and this assertion catches it.
    const outcome = await withLoopbackApi(async (base, paths) => {
      const state = await withoutCloudCredentials(
        { CLOUDFLARE_API_TOKEN: DUMMY_TOKEN, CLOUDFLARE_API_BASE_URL: base },
        () => reembedModule.readVectorizeState(INDEX, ACCOUNT)
      );
      return { state, paths: [...paths] };
    });

    expect(outcome.state.vectorCount).toBe(7);
    expect(outcome.state.processedUpToMutation).toBe('mutation-3');

    const accountPaths = outcome.paths.filter((path) => path.includes('/accounts/'));
    expect(accountPaths.length, `requests: ${outcome.paths.join(', ')}`).toBeGreaterThan(0);
    for (const path of accountPaths) {
      expect(
        path.startsWith(`/accounts/${ACCOUNT}/`),
        `requests: ${outcome.paths.join(', ')}`
      ).toBe(true);
    }
    for (const path of outcome.paths) expect(path).not.toContain(trackedAccount);
  }, 120_000);

  it('makes the real wrangler resolve the run account for the id listing', async () => {
    const trackedAccount = trackedArchiveAccount();

    const outcome = await withLoopbackApi(async (base, paths) => {
      const ids = await withoutCloudCredentials(
        { CLOUDFLARE_API_TOKEN: DUMMY_TOKEN, CLOUDFLARE_API_BASE_URL: base },
        () => reembedModule.listVectorIdsForAccount(INDEX, ACCOUNT)
      );
      return { ids, paths: [...paths] };
    });

    expect(outcome.ids).toEqual(['vector-a', 'vector-b']);
    const accountPaths = outcome.paths.filter((path) => path.includes('/accounts/'));
    expect(
      accountPaths.some((path) => path.includes('/list')),
      `requests: ${outcome.paths.join(', ')}`
    ).toBe(true);
    for (const path of accountPaths) {
      expect(
        path.startsWith(`/accounts/${ACCOUNT}/`),
        `requests: ${outcome.paths.join(', ')}`
      ).toBe(true);
    }
    for (const path of outcome.paths) expect(path).not.toContain(trackedAccount);
  }, 120_000);

  it('points each read at its own account config and removes it afterwards', () => {
    const plan = reembedModule.vectorizeReadPlan(ACCOUNT, ['vectorize', 'info', INDEX, '--json']);
    try {
      // The file `wrangler` is handed names the run account and nothing else: no
      // production ids, no environment names, no second account.
      const config = JSON.parse(readFileSync(plan.configPath, 'utf8')) as { account_id?: unknown };
      expect(config.account_id).toBe(ACCOUNT);
      expect(plan.accountId).toBe(ACCOUNT);

      // It is outside the archive, so walking up from the child's cwd cannot find
      // `packages/archive/wrangler.jsonc` — and `--config` is explicit besides.
      expect(plan.configPath.startsWith(join(REPO_ROOT, 'packages', 'archive'))).toBe(false);
      expect(plan.argv.slice(-2)).toEqual(['--config', plan.configPath]);
      expect(existsSync(plan.configPath)).toBe(true);
    } finally {
      plan.dispose();
    }
    expect(existsSync(plan.cwd)).toBe(false);
  });

  describe('FIX-MOVE-014-VECTOR-OUTPUT exit classification', () => {
    const RUN_TARGET: migrateModule.OwnedTarget = {
      accountId: ACCOUNT,
      databaseId: '33333333-3333-4333-8333-333333333333',
      databaseName: 'holocron-archive-it-fix-move-014',
      bucketName: 'holocron-files-it-fix-move-014',
      indexName: INDEX,
    };

    function expectedTargetJson(): string {
      return JSON.stringify({
        account_id: RUN_TARGET.accountId,
        database_id: RUN_TARGET.databaseId,
        database_name: RUN_TARGET.databaseName,
        bucket_name: RUN_TARGET.bucketName,
        index_name: RUN_TARGET.indexName,
      });
    }

    function writeConfig(
      dir: string,
      name: string,
      overrides: Partial<migrateModule.OwnedTarget> = {}
    ): string {
      const path = join(dir, name);
      writeFileSync(
        path,
        JSON.stringify({
          account_id: overrides.accountId ?? RUN_TARGET.accountId,
          env: {
            rehearsal: {
              d1_databases: [
                {
                  database_name: overrides.databaseName ?? RUN_TARGET.databaseName,
                  database_id: overrides.databaseId ?? RUN_TARGET.databaseId,
                },
              ],
              r2_buckets: [{ bucket_name: overrides.bucketName ?? RUN_TARGET.bucketName }],
              vectorize: [{ index_name: overrides.indexName ?? RUN_TARGET.indexName }],
            },
          },
        })
      );
      return path;
    }

    async function captureOutput(
      run: () => Promise<number>
    ): Promise<{ code: number; stdout: string; stderr: string }> {
      let stdout = '';
      let stderr = '';
      const out = process.stdout.write.bind(process.stdout);
      const err = process.stderr.write.bind(process.stderr);
      const tap =
        (sink: 'out' | 'err') =>
        (chunk: string | Uint8Array): boolean => {
          const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
          if (sink === 'out') stdout += text;
          else stderr += text;
          return true;
        };
      process.stdout.write = tap('out') as typeof process.stdout.write;
      process.stderr.write = tap('err') as typeof process.stderr.write;
      try {
        return { code: await run(), stdout, stderr };
      } finally {
        process.stdout.write = out;
        process.stderr.write = err;
      }
    }

    it('returns exit 4 from real runMigrateGroup on loopback D1 HTTP 400 CF_API_SQL and missing creds, and exit 2 on refusals', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'holocron-fix-move-014-exit-'));
      const seenPaths: string[] = [];
      const queryPath = `/accounts/${RUN_TARGET.accountId}/d1/database/${RUN_TARGET.databaseId}/query`;
      const server = createServer((req, res) => {
        const path = req.url ?? '/';
        seenPaths.push(path);
        const isD1Query = path.startsWith(queryPath);
        res.writeHead(isD1Query ? 400 : 404, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            success: false,
            errors: [
              isD1Query
                ? { code: 7500, message: 'no such column: embedding_space_id' }
                : { message: 'unexpected path' },
            ],
            messages: [],
            result: [],
          })
        );
      });
      await new Promise<void>((ready) => {
        server.listen(0, '127.0.0.1', ready);
      });
      const address = server.address();
      const loopbackBase = `http://127.0.0.1:${String(address !== null && typeof address === 'object' ? address.port : 0)}`;

      try {
        const configPath = writeConfig(dir, 'run.jsonc');
        const badConfigPath = writeConfig(dir, 'mismatch.jsonc', {
          databaseId: '44444444-4444-4444-8444-444444444444',
        });

        const sqlError = await withoutCloudCredentials(
          {
            CLOUDFLARE_API_TOKEN: DUMMY_TOKEN,
            [migrateModule.EXPECTED_TARGET_ENV]: expectedTargetJson(),
          },
          async () => {
            const guardedFetch = globalThis.fetch;
            const cfBase = 'https://api.cloudflare.com/client/v4';
            globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
              const url =
                typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
              return url === cfBase || url.startsWith(`${cfBase}/`)
                ? guardedFetch(`${loopbackBase}${url.slice(cfBase.length)}`, init)
                : guardedFetch(input, init);
            }) as typeof fetch;
            try {
              return await captureOutput(() =>
                migrateModule.runMigrateGroup([
                  'vectors',
                  '--env',
                  'rehearsal',
                  '--config',
                  configPath,
                ])
              );
            } finally {
              globalThis.fetch = guardedFetch;
            }
          }
        );
        expect(sqlError.code).toBe(MIGRATE_EXIT.couldNotCheck);
        expect(sqlError.stdout).toBe('');
        expect(sqlError.stderr).toContain('CF_API_SQL');
        expect(sqlError.stderr).toContain('no such column: embedding_space_id');
        expect(seenPaths.some((path) => path.startsWith(queryPath))).toBe(true);

        const cliChecks: readonly {
          argv: readonly string[];
          code: number;
          stderrMatch: string;
        }[] = [
          {
            argv: ['vectors', '--env', 'production'],
            code: MIGRATE_EXIT.refused,
            stderrMatch: 'only the rehearsal archive can be checked',
          },
          {
            argv: ['vectors', '--env', 'rehearsal', '--config', badConfigPath],
            code: MIGRATE_EXIT.refused,
            stderrMatch: '44444444-4444-4444-8444-444444444444',
          },
          {
            argv: ['vectors', '--env', 'rehearsal', '--config', configPath],
            code: MIGRATE_EXIT.couldNotCheck,
            stderrMatch: 'CF_API_AUTH',
          },
        ];
        for (const check of cliChecks) {
          const outcome = await withoutCloudCredentials(
            { [migrateModule.EXPECTED_TARGET_ENV]: expectedTargetJson() },
            () => captureOutput(() => migrateModule.runMigrateGroup(check.argv))
          );
          expect(outcome.code, check.stderrMatch).toBe(check.code);
          expect(outcome.stdout, check.stderrMatch).toBe('');
          expect(outcome.stderr, check.stderrMatch).toContain(check.stderrMatch);
        }
      } finally {
        await new Promise<void>((closed) => {
          server.close(() => {
            closed();
          });
        });
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it('classifies thrown check errors in runVectors across exits 0, 1, 2, 3, and 4 using real target resolution', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'holocron-fix-move-014-deps-'));
      try {
        const configPath = writeConfig(dir, 'run.jsonc');
        const badConfigPath = writeConfig(dir, 'mismatch.jsonc', { indexName: 'wrong-index' });
        const context: migrateModule.MigrateContext = {
          argv: ['--env', 'rehearsal', '--config', configPath],
          json: false,
        };

        await withoutCloudCredentials(
          { [migrateModule.EXPECTED_TARGET_ENV]: expectedTargetJson() },
          async () => {
            const thrownMatrix: readonly [string, Error, number][] = [
              ['CF_API_SQL', new CfApiError('CF_API_SQL: bad column', 'CF_API_SQL'), 4],
              [
                'CF_API_REQUEST',
                new CfApiError('CF_API_REQUEST: wrangler failed', 'CF_API_REQUEST'),
                4,
              ],
              ['CF_API_AUTH', new CfApiError('CF_API_AUTH: missing token', 'CF_API_AUTH'), 4],
              [
                'CF_API_UNAVAILABLE',
                new CfApiError('CF_API_UNAVAILABLE: 503', 'CF_API_UNAVAILABLE'),
                4,
              ],
              ['SyntaxError', new SyntaxError('Unexpected token < in JSON'), 4],
              ['generic Error', new Error('unclassified check error'), 4],
              ['MigrateError(1)', new MigrateError('not done', 1), 1],
              ['MigrateError(2)', new MigrateError('refused', 2), 2],
              ['MigrateError(3)', new MigrateError('writing', 3), 3],
              ['MigrateError(4)', new MigrateError('could not check', 4), 4],
              [
                'isMigrateFailure(2)',
                Object.assign(new Error('custom refusal'), { exitCode: 2 }),
                2,
              ],
            ];
            for (const [label, failure, expectedExit] of thrownMatrix) {
              let emitCalls = 0;
              const caught = await migrateModule
                .runVectors(context, {
                  verify: async () => {
                    throw failure;
                  },
                  emit: () => {
                    emitCalls += 1;
                  },
                  writeStderr: () => {},
                })
                .then(
                  () => null,
                  (error: unknown) => error
                );
              expect(caught, label).toBeInstanceOf(MigrateError);
              expect((caught as MigrateError).exitCode, label).toBe(expectedExit);
              expect((caught as MigrateError).message, label).toContain(failure.message);
              expect(emitCalls, label).toBe(0);
            }

            const refusals: readonly (readonly string[])[] = [
              ['--env', 'production'],
              [],
              ['--env', 'rehearsal', '--config', badConfigPath],
            ];
            for (const argv of refusals) {
              let verifyCalls = 0;
              let emitCalls = 0;
              let stderr = '';
              const code = await migrateModule.runVectors(
                { argv, json: false },
                {
                  verify: async () => {
                    verifyCalls += 1;
                    return reembedModule.vectorReport(settled, facts());
                  },
                  emit: () => {
                    emitCalls += 1;
                  },
                  writeStderr: (text: string) => {
                    stderr += text;
                  },
                }
              );
              expect(code).toBe(MIGRATE_EXIT.refused);
              expect(verifyCalls).toBe(0);
              expect(emitCalls).toBe(0);
              expect(stderr.trim()).not.toBe('');
            }

            const incomplete = reembedModule.vectorReport(
              { ...settled, missing: [PASSAGES[1] as string] },
              facts({ indexIds: [PASSAGES[0] as string], vectorCount: 1 })
            );
            const emitted: string[] = [];
            const incompleteExit = await migrateModule.runVectors(context, {
              verify: async () => incomplete,
              emit: (report, format) => {
                migrateModule.emitVectorsReport(report, format, (text: string) => {
                  emitted.push(text);
                });
              },
              writeStderr: () => {},
            });
            expect(incompleteExit).toBe(MIGRATE_EXIT.notDone);
            expect(emitted.join('')).toContain('vectors: 1 of 2 passages, missing 1, extra 0');

            const jsonOut: string[] = [];
            expect(
              await migrateModule.runVectors(
                { argv: context.argv, json: true },
                {
                  verify: async () => incomplete,
                  emit: (report, format) => {
                    migrateModule.emitVectorsReport(report, format, (text: string) => {
                      jsonOut.push(text);
                    });
                  },
                  writeStderr: () => {},
                }
              )
            ).toBe(1);
            expect(JSON.parse(jsonOut[0] as string)).toMatchObject({
              vectors: 1,
              passages: 2,
              exit_code: 1,
              reason: 'missing_vectors',
            });

            const cleanOut: string[] = [];
            expect(
              await migrateModule.runVectors(context, {
                verify: async () => reembedModule.vectorReport(settled, facts()),
                emit: (report, format) => {
                  migrateModule.emitVectorsReport(report, format, (text: string) => {
                    cleanOut.push(text);
                  });
                },
                writeStderr: () => {},
              })
            ).toBe(MIGRATE_EXIT.ok);
            expect(cleanOut.join('')).toContain('vectors: 2 of 2 passages, missing 0, extra 0');
          }
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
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

describe('resolveVectorsTarget — one validated snapshot is the read target', () => {
  const TRACKED_CONFIG: Record<string, unknown> = {
    account_id: 'tracked-account',
    d1_databases: [{ database_name: 'holocron-archive', database_id: 'tracked-prod-db' }],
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

  /** The stack this run created, which its own binding names. */
  const RUN: migrateModule.OwnedTarget = {
    accountId: 'run-account',
    databaseId: 'run-db-id',
    databaseName: 'it-run-db',
    bucketName: 'it-run-files',
    indexName: 'it-run-index',
  };

  /** The explicit expected-target binding a private run passes to the CLI. */
  function expectedEnv(target: migrateModule.OwnedTarget = RUN): Record<string, string> {
    return {
      [migrateModule.EXPECTED_TARGET_ENV]: JSON.stringify({
        account_id: target.accountId,
        database_id: target.databaseId,
        database_name: target.databaseName,
        bucket_name: target.bucketName,
        index_name: target.indexName,
      }),
    };
  }

  interface PrivateOverrides {
    accountId?: string;
    databaseId?: string;
    databaseName?: string;
    bucketName?: string;
    indexName?: string;
  }

  /** A run-owned copy of the config naming exactly one private stack. */
  function privateConfig(overrides: PrivateOverrides = {}): Record<string, unknown> {
    return {
      account_id: overrides.accountId ?? RUN.accountId,
      env: {
        rehearsal: {
          d1_databases: [
            {
              database_name: overrides.databaseName ?? RUN.databaseName,
              database_id: overrides.databaseId ?? RUN.databaseId,
            },
          ],
          r2_buckets: [{ bucket_name: overrides.bucketName ?? RUN.bucketName }],
          vectorize: [{ index_name: overrides.indexName ?? RUN.indexName }],
        },
      },
    };
  }

  function resolve(
    config: Record<string, unknown>,
    env: Record<string, string> = expectedEnv()
  ): {
    resolved: migrateModule.ResolvedVectorsTarget | null;
    refusal: string | null;
    reads: Map<string, number>;
  } {
    const texts = new Map([
      ['run.jsonc', JSON.stringify(config)],
      ['tracked.jsonc', JSON.stringify(TRACKED_CONFIG)],
    ]);
    const reads = new Map<string, number>();
    const outcome = migrateModule.resolveVectorsTarget({
      configPath: 'run.jsonc',
      env,
      trackedPath: 'tracked.jsonc',
      readText: (path: string) => {
        reads.set(path, (reads.get(path) ?? 0) + 1);
        return texts.get(path) ?? '';
      },
    });
    return { ...outcome, reads };
  }

  it('admits the run’s exact five identities and reads the override once', () => {
    const { resolved, refusal, reads } = resolve(privateConfig());

    expect(refusal).toBeNull();
    expect(reads.get('run.jsonc')).toBe(1);
    expect(resolved?.configReads).toBe(1);
    expect(resolved?.target).toEqual({
      label: 'rehearsal',
      accountId: RUN.accountId,
      databaseId: RUN.databaseId,
      databaseName: RUN.databaseName,
      bucketName: RUN.bucketName,
      indexName: RUN.indexName,
    });
  });

  it('never reopens the override after validation', () => {
    // The first read is the run's stack; a second read would see a different
    // stack (and be refused, or resolve the stranger). One read is the proof
    // that the data validated is the data used.
    const good = JSON.stringify(privateConfig());
    const foreign = JSON.stringify(privateConfig({ databaseId: 'another-db-id' }));
    let overrideReads = 0;
    const outcome = migrateModule.resolveVectorsTarget({
      configPath: 'run.jsonc',
      env: expectedEnv(),
      trackedPath: 'tracked.jsonc',
      readText: (path: string) => {
        if (path === 'run.jsonc') {
          overrideReads += 1;
          return overrideReads === 1 ? good : foreign;
        }
        return JSON.stringify(TRACKED_CONFIG);
      },
    });

    expect(outcome.refusal).toBeNull();
    expect(overrideReads).toBe(1);
    expect(outcome.resolved?.target.databaseId).toBe(RUN.databaseId);
  });

  it('refuses a config from another account', () => {
    const { resolved, refusal } = resolve(privateConfig({ accountId: 'another-account' }));

    expect(resolved).toBeNull();
    expect(refusal ?? '').toContain('account_id another-account is not this run');
  });

  it('refuses a D1 name and id that belong to different stacks', () => {
    const foreignId = resolve(privateConfig({ databaseId: 'another-db-id' }));
    expect(foreignId.resolved).toBeNull();
    expect(foreignId.refusal ?? '').toContain('database_id another-db-id is not this run');

    const foreignName = resolve(privateConfig({ databaseName: 'another-db-name' }));
    expect(foreignName.resolved).toBeNull();
    expect(foreignName.refusal ?? '').toContain('database_name another-db-name is not this run');
    expect(foreignName.refusal ?? '').toContain('different D1s are not one target');
  });

  it('refuses a foreign bucket or a foreign Vectorize index', () => {
    const bucket = resolve(privateConfig({ bucketName: 'another-files' }));
    expect(bucket.resolved).toBeNull();
    expect(bucket.refusal ?? '').toContain('bucket_name another-files is not this run');

    const index = resolve(privateConfig({ indexName: 'another-index' }));
    expect(index.resolved).toBeNull();
    expect(index.refusal ?? '').toContain('index_name another-index is not this run');
  });

  it('still refuses a config that reuses a tracked shared stack', () => {
    const { resolved, refusal } = resolve(privateConfig({ databaseId: 'tracked-prod-db' }));

    expect(resolved).toBeNull();
    expect(refusal ?? '').toContain("reuses the shared production archive's database_id");
  });

  it('refuses a private override with no expected-target binding at all', () => {
    // Collision-checked first, so this reaches the binding's own refusal.
    const { resolved, refusal } = resolve(privateConfig(), {});

    expect(resolved).toBeNull();
    expect(refusal ?? '').toContain('HOLO_MIGRATE_EXPECTED_TARGET');
    expect(refusal ?? '').toContain('no expected target is bound');
  });

  it('refuses a malformed expected-target binding instead of trusting the file', () => {
    expect(
      migrateModule.expectedOwnedTarget({ [migrateModule.EXPECTED_TARGET_ENV]: 'not-json' })
        .refusal ?? ''
    ).toContain('is not JSON');

    const incomplete = migrateModule.expectedOwnedTarget({
      [migrateModule.EXPECTED_TARGET_ENV]: JSON.stringify({ account_id: 'run-account' }),
    });
    expect(incomplete.target).toBeNull();
    expect(incomplete.refusal ?? '').toContain('declares no database_id');
  });

  it('refuses a config that is not one D1, one bucket and one index', () => {
    const config = privateConfig();
    const block = (config.env as Record<string, Record<string, unknown>>).rehearsal as Record<
      string,
      unknown
    >;
    block.vectorize = [{ index_name: RUN.indexName }, { index_name: 'second-index' }];

    const { resolved, refusal } = resolve(config);
    expect(resolved).toBeNull();
    expect(refusal ?? '').toContain('declares 2 vectorize entries');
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

describe('FIX-MOVE-014-VECTOR-OUTPUT summary counts', () => {
  const BIG_PASSAGES = Array.from({ length: 11_895 }, (_, index) => `p-${String(index + 1)}`);

  it('prints observed vectors before total passages when counts differ and preserves equal-count and verdict contracts', () => {
    const cases: readonly {
      label: string;
      report: reembedModule.CompletenessReport;
      expectedSummary: string;
      forbidden: readonly string[];
      expectedJson: Record<string, unknown>;
      expectedMadeBy?: string;
    }[] = [
      {
        label: 'missing 1 of 2',
        report: reembedModule.vectorReport(
          { ...settled, missing: [PASSAGES[1] as string] },
          facts({ indexIds: [PASSAGES[0] as string], vectorCount: 1 })
        ),
        expectedSummary: 'vectors: 1 of 2 passages, missing 1, extra 0',
        forbidden: ['vectors: 2 of 1 passages'],
        expectedJson: {
          vectors: 1,
          passages: 2,
          reason: 'missing_vectors',
          complete: false,
          exit_code: 1,
        },
      },
      {
        label: 'extra 1 (3 of 2)',
        report: reembedModule.vectorReport(
          { ...settled, extra: ['zz-not-a-passage'] },
          facts({ indexIds: [...PASSAGES, 'zz-not-a-passage'], vectorCount: 3 })
        ),
        expectedSummary: 'vectors: 3 of 2 passages, missing 0, extra 1',
        forbidden: ['vectors: 2 of 3 passages'],
        expectedJson: {
          vectors: 3,
          passages: 2,
          reason: 'extra_vectors',
          complete: false,
          exit_code: 1,
        },
      },
      {
        label: '0 of 11895',
        report: reembedModule.vectorReport(
          { ...settled, missing: BIG_PASSAGES },
          facts({
            passageIds: BIG_PASSAGES,
            indexIds: [],
            jobsByStatus: { pending: 1_886 },
            provenance: cleanProvenance({
              documents: 1_886,
              embeddedDocuments: 0,
              incompleteJobs: 1_886,
            }),
            vectorCount: 0,
          })
        ),
        expectedSummary: 'vectors: 0 of 11895 passages, missing 11895, extra 0',
        forbidden: ['vectors: 11895 of 0 passages', 'of 11,895'],
        expectedJson: {
          vectors: 0,
          passages: 11_895,
          reason: 'missing_vectors',
          complete: false,
          exit_code: 1,
        },
      },
      {
        label: 'swapped 2 of 2',
        report: reembedModule.vectorReport(
          { ...settled, missing: [PASSAGES[1] as string], extra: ['zz-not-a-passage'] },
          facts({ indexIds: [PASSAGES[0] as string, 'zz-not-a-passage'], vectorCount: 2 })
        ),
        expectedSummary: 'vectors: 2 of 2 passages, missing 1, extra 1',
        forbidden: [],
        expectedJson: {
          vectors: 2,
          passages: 2,
          reason: 'missing_vectors',
          complete: false,
          exit_code: 1,
        },
      },
      {
        label: 'settled 11895 of 11895',
        report: reembedModule.vectorReport(
          settled,
          facts({
            passageIds: BIG_PASSAGES,
            indexIds: BIG_PASSAGES,
            jobsByStatus: { complete: 1_886 },
            provenance: cleanProvenance({ documents: 1_886, embeddedDocuments: 1_886 }),
            vectorCount: 11_895,
          })
        ),
        expectedSummary: 'vectors: 11895 of 11895 passages, missing 0, extra 0',
        forbidden: ['11,895 of 11,895'],
        expectedJson: {
          vectors: 11_895,
          passages: 11_895,
          reason: null,
          complete: true,
          exit_code: 0,
        },
        expectedMadeBy:
          'made by: cf-bge-large-en-v1.5 (Workers AI) — 1,886 of 1,886 documents embedded in that space, none in any other',
      },
    ];

    for (const item of cases) {
      const humanWrites: string[] = [];
      migrateModule.emitVectorsReport(item.report, { json: false }, (text: string) => {
        humanWrites.push(text);
      });
      const human = humanWrites.join('');
      expect(humanWrites, item.label).toHaveLength(item.report.lines.length);
      expect(
        item.report.lines.find((line) => line.startsWith('vectors: ')),
        item.label
      ).toBe(item.expectedSummary);
      expect(human.split(item.expectedSummary), item.label).toHaveLength(2);
      expect(human, item.label).not.toContain('local-fleet');
      for (const bad of item.forbidden) expect(human, item.label).not.toContain(bad);
      if (item.expectedMadeBy !== undefined) {
        expect(item.report.lines, item.label).toContain(item.expectedMadeBy);
      }

      const jsonWrites: string[] = [];
      migrateModule.emitVectorsReport(item.report, { json: true }, (text: string) => {
        jsonWrites.push(text);
      });
      expect(jsonWrites, item.label).toHaveLength(1);
      const parsed = JSON.parse(jsonWrites[0] as string) as Record<string, unknown>;
      expect(parsed, item.label).toMatchObject(item.expectedJson);
      expect(
        Object.keys(parsed).filter((key) => key.startsWith('local_fleet')),
        item.label
      ).toEqual([]);
    }

    const pollReport = reembedModule.verifyRemoteVectors(
      {
        ids: [PASSAGES[0] as string],
        settled: true,
        waitedMs: 1_000,
        state: { vectorCount: 1, processedUpToMutation: 'mutation-8' },
      },
      {
        target: facts().target,
        space: SPACE,
        namespace: 'ns-fix-move-014',
        passageIds: PASSAGES,
        jobsByStatus: { complete: 2 },
        provenance: cleanProvenance(),
        settleBudgetMs: 300_000,
      }
    );
    expect(pollReport.lines.find((line) => line.startsWith('vectors: '))).toBe(
      'vectors: 1 of 2 passages, missing 1, extra 0'
    );
    expect(pollReport.reason).toBe('missing_vectors');
    expect(pollReport.exitCode).toBe(1);

    const allBad = cleanProvenance({
      documents: 2,
      embeddedDocuments: 1,
      incompleteJobs: 1,
      otherSpaceDocuments: 1,
      otherSpaceJobs: 1,
      otherSpaces: ['openai-text-embedding-3-small'],
    });
    const precedence: readonly [
      reembedModule.VectorVerdictInput,
      reembedModule.VectorVerdictReason,
    ][] = [
      [
        { settled: false, missing: 1, extra: 1, provenance: allBad, namespace: null },
        'index_unsettled',
      ],
      [
        { settled: true, missing: 1, extra: 1, provenance: allBad, namespace: null },
        'missing_vectors',
      ],
      [
        { settled: true, missing: 0, extra: 1, provenance: allBad, namespace: null },
        'extra_vectors',
      ],
      [
        { settled: true, missing: 0, extra: 0, provenance: allBad, namespace: null },
        'embedding_space_mismatch',
      ],
      [
        {
          settled: true,
          missing: 0,
          extra: 0,
          provenance: cleanProvenance({ documents: 2, embeddedDocuments: 1, incompleteJobs: 1 }),
          namespace: null,
        },
        'embedding_jobs_incomplete',
      ],
      [
        { settled: true, missing: 0, extra: 0, provenance: cleanProvenance(), namespace: null },
        'missing_namespace',
      ],
    ];
    for (const [input, expectedReason] of precedence) {
      expect(reembedModule.vectorVerdict(input).reason).toBe(expectedReason);
    }
  });
});
