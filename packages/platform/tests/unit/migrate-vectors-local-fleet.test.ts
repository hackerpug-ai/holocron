/**
 * MOVE-014 — destination-only vector verdict precedence, `formatMadeByLine`
 * formatting, and static absence of Postgres/local-fleet references in
 * `reembed.ts`.
 *
 * UNIT_TEST_JUSTIFIED: `vectorVerdict` and `formatMadeByLine` are pure
 * functions — no I/O, no state. Real local-D1 provenance queries are exercised
 * by `FIX-RH-02-LOCAL` in `packages/platform/tests/integration/migrate/load-reembed.test.ts`.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import * as reembedModule from '../../src/migrate/load/reembed.ts';
import { MIGRATE_EXIT } from '../../src/migrate/source.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../..');
const REEMBED_SOURCE_PATH = resolve(HERE, '../../src/migrate/load/reembed.ts');
const SPACE_ID = 'cf-bge-large-en-v1.5';

function provenance(
  overrides: Partial<reembedModule.EmbeddingProvenance> = {}
): reembedModule.EmbeddingProvenance {
  const documents = overrides.documents ?? 1_886;
  const embeddedDocuments = overrides.embeddedDocuments ?? documents;
  return {
    documents,
    embeddedDocuments,
    incompleteJobs: 0,
    otherSpaceDocuments: 0,
    otherSpaceJobs: 0,
    otherSpaces: [],
    unattributedCompleteJobs: 0,
    jobsBySpace: documents > 0 ? { [SPACE_ID]: embeddedDocuments } : {},
    ...overrides,
  };
}

describe('vectorVerdict — destination-only provenance precedence and made-by formatting', () => {
  it('is complete and exits 0 when settled, IDs match, namespace is set, and all documents are embedded in the pinned space', () => {
    const verdict = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance(),
      namespace: 'ns-rehearsal',
      settled: true,
    });

    expect(verdict.complete).toBe(true);
    expect(verdict.exitCode).toBe(MIGRATE_EXIT.ok);
    expect(verdict.exitCode).toBe(0);
    expect(verdict.reason).toBeNull();
    expect(verdict.unsettledLine).toBeNull();
  });

  it('enforces exact failure precedence: index_unsettled > missing_vectors > extra_vectors > embedding_space_mismatch > embedding_jobs_incomplete > missing_namespace', () => {
    const brokenProvenance = provenance({
      documents: 40,
      embeddedDocuments: 39,
      incompleteJobs: 1,
      otherSpaceDocuments: 1,
      otherSpaceJobs: 1,
      otherSpaces: ['openai-text-embedding-3-small'],
      unattributedCompleteJobs: 1,
    });

    // 1. index_unsettled beats everything
    const unsettled = reembedModule.vectorVerdict({
      missing: 1,
      extra: 1,
      provenance: brokenProvenance,
      namespace: null,
      settled: false,
      settledAfterMs: 300_000,
    });
    expect(unsettled.complete).toBe(false);
    expect(unsettled.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(unsettled.reason).toBe('index_unsettled');

    // 2. missing_vectors beats extra_vectors, space mismatch, incomplete jobs, missing namespace
    const missing = reembedModule.vectorVerdict({
      missing: 1,
      extra: 1,
      provenance: brokenProvenance,
      namespace: null,
      settled: true,
    });
    expect(missing.complete).toBe(false);
    expect(missing.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(missing.reason).toBe('missing_vectors');

    // 3. extra_vectors beats space mismatch, incomplete jobs, missing namespace
    const extra = reembedModule.vectorVerdict({
      missing: 0,
      extra: 1,
      provenance: brokenProvenance,
      namespace: null,
      settled: true,
    });
    expect(extra.complete).toBe(false);
    expect(extra.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(extra.reason).toBe('extra_vectors');

    // 4a. embedding_space_mismatch (otherSpaceJobs) beats incomplete jobs and missing namespace
    const otherSpace = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance({
        documents: 40,
        embeddedDocuments: 39,
        incompleteJobs: 1,
        otherSpaceDocuments: 1,
        otherSpaceJobs: 1,
        otherSpaces: ['openai-text-embedding-3-small'],
      }),
      namespace: null,
      settled: true,
    });
    expect(otherSpace.complete).toBe(false);
    expect(otherSpace.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(otherSpace.reason).toBe('embedding_space_mismatch');

    // 4b. embedding_space_mismatch (unattributedCompleteJobs) beats incomplete jobs and missing namespace
    const unattributed = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance({
        documents: 40,
        embeddedDocuments: 39,
        incompleteJobs: 1,
        unattributedCompleteJobs: 1,
      }),
      namespace: null,
      settled: true,
    });
    expect(unattributed.complete).toBe(false);
    expect(unattributed.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(unattributed.reason).toBe('embedding_space_mismatch');

    // 5a. embedding_jobs_incomplete (partial docs) beats missing namespace
    const partialDocs = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance({ documents: 40, embeddedDocuments: 39, incompleteJobs: 0 }),
      namespace: null,
      settled: true,
    });
    expect(partialDocs.complete).toBe(false);
    expect(partialDocs.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(partialDocs.reason).toBe('embedding_jobs_incomplete');

    // 5b. embedding_jobs_incomplete (incompleteJobs > 0) beats missing namespace
    const incompleteJobs = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance({ documents: 40, embeddedDocuments: 40, incompleteJobs: 1 }),
      namespace: null,
      settled: true,
    });
    expect(incompleteJobs.complete).toBe(false);
    expect(incompleteJobs.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(incompleteJobs.reason).toBe('embedding_jobs_incomplete');

    // 5c. embedding_jobs_incomplete (0 documents) beats missing namespace
    const emptyArchive = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance({ documents: 0, embeddedDocuments: 0 }),
      namespace: null,
      settled: true,
    });
    expect(emptyArchive.complete).toBe(false);
    expect(emptyArchive.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(emptyArchive.reason).toBe('embedding_jobs_incomplete');

    // 6. missing_namespace when everything else is clean
    for (const namespace of [null, '', '   ']) {
      const noNs = reembedModule.vectorVerdict({
        missing: 0,
        extra: 0,
        provenance: provenance({ documents: 40, embeddedDocuments: 40 }),
        namespace,
        settled: true,
      });
      expect(noNs.complete).toBe(false);
      expect(noNs.exitCode).toBe(MIGRATE_EXIT.notDone);
      expect(noNs.reason).toBe('missing_namespace');
    }
  });

  it('formats made by with comma-grouped 1,886 of 1,886 and refuses none-in-any-other on every negative control', () => {
    expect(reembedModule.formatMadeByLine(SPACE_ID, provenance({ documents: 1_886 }))).toBe(
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 1,886 of 1,886 documents embedded in that space, none in any other'
    );
    expect(reembedModule.formatMadeByLine(SPACE_ID, provenance({ documents: 40 }))).toBe(
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 40 of 40 documents embedded in that space, none in any other'
    );

    const foreignLine = reembedModule.formatMadeByLine(
      SPACE_ID,
      provenance({
        documents: 40,
        embeddedDocuments: 39,
        otherSpaceDocuments: 1,
        otherSpaceJobs: 1,
        otherSpaces: ['openai-text-embedding-3-small'],
      })
    );
    expect(foreignLine).toContain('openai-text-embedding-3-small');
    expect(foreignLine).not.toContain('none in any other');
    expect(foreignLine).not.toContain('local-fleet');

    const unattributedLine = reembedModule.formatMadeByLine(
      SPACE_ID,
      provenance({
        documents: 40,
        embeddedDocuments: 39,
        unattributedCompleteJobs: 1,
      })
    );
    expect(unattributedLine).toMatch(/unattributed|NULL/i);
    expect(unattributedLine).not.toContain('none in any other');

    const partialLine = reembedModule.formatMadeByLine(
      SPACE_ID,
      provenance({ documents: 40, embeddedDocuments: 39, incompleteJobs: 1 })
    );
    expect(partialLine).toContain('39 of 40 documents embedded in that space');
    expect(partialLine).not.toContain('none in any other');

    const emptyLine = reembedModule.formatMadeByLine(
      SPACE_ID,
      provenance({ documents: 0, embeddedDocuments: 0 })
    );
    expect(emptyLine).toContain('0 of 0 documents embedded in that space');
    expect(emptyLine).not.toContain('none in any other');
  });

  it('keeps reembed.ts statically free of postgres, resolveDatabaseUrl, inference_telemetry, and DATABASE_URL', () => {
    const source = readFileSync(REEMBED_SOURCE_PATH, 'utf8');
    const forbidden = /\b(?:postgres|resolveDatabaseUrl|inference_telemetry|DATABASE_URL)\b/;
    const matches = source
      .split('\n')
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => forbidden.test(line));
    expect(
      matches,
      `${join('packages/platform/src/migrate/load/reembed.ts')} must not reference Postgres or local-fleet telemetry`
    ).toEqual([]);
  });
});

interface Move014VerificationGate {
  readonly id: string;
  readonly command: string;
  readonly evidence_artifacts: readonly string[];
  readonly expected: readonly string[];
  readonly kind: string;
  readonly observation_source: string;
  readonly owner_task_id: string;
  readonly phase: string;
  readonly positive_example: string;
  readonly setup: readonly string[];
}

interface Move014OwnerBinding {
  readonly gate_ref: string;
  readonly owner_task_id: string;
}

interface Move014IntegrationObligation {
  readonly id: string;
  readonly available_after: readonly string[];
  readonly build_identity: { readonly kind: string };
  readonly flow_ref: string;
  readonly owner_bindings: readonly Move014OwnerBinding[];
  readonly owner_task_id: string;
  readonly phase: string;
  readonly recheck_paths: readonly string[];
  readonly verification_gates: readonly Move014VerificationGate[];
}

interface Move014RequirementEntry {
  readonly id: string;
}

interface Move014RequirementContract {
  readonly integration_obligations: readonly Move014IntegrationObligation[];
  readonly requirements: readonly Move014RequirementEntry[];
}

interface Move014Handoff {
  readonly task: string;
  readonly commit_sha: string;
  readonly done: string;
}

interface HumanFlowEntry {
  readonly id: string;
  readonly desc: string;
  readonly run_cmd: string;
  readonly test: string;
}

interface HumanFlowsManifest {
  readonly flows: readonly HumanFlowEntry[];
}

const TASK_MOVE_014_PATH = resolve(REPO_ROOT, '.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md');
const HUMAN_FLOWS_PATH = resolve(REPO_ROOT, '.spec/tasks/oc-move-known-worked/human-flows.json');
const SPRINT_MD_PATH = resolve(REPO_ROOT, '.spec/tasks/oc-move-known-worked/SPRINT.md');

const EXPECTED_PROVENANCE_ARTIFACTS: readonly string[] = [
  'bin/holo',
  'packages/platform/src/cli/commands/migrate.ts',
  'packages/platform/src/migrate/load/reembed.ts',
];

const RETIRED_UNTRACKED_ARTIFACT =
  '.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json';

const CONTRACT_BLOCK_RE = /<!--\s*REQUIREMENT-CONTRACT v1\s*-->\s*<!--\s*(\{[\s\S]*?\})\s*-->/g;

function parseMove014Contract(): {
  readonly markdown: string;
  readonly contract: Move014RequirementContract;
  readonly obligation: Move014IntegrationObligation;
  readonly gate: Move014VerificationGate;
} {
  const markdown = readFileSync(TASK_MOVE_014_PATH, 'utf8');
  const matches = [...markdown.matchAll(CONTRACT_BLOCK_RE)];
  expect(matches).toHaveLength(1);
  const rawJson = matches[0]?.[1];
  expect(rawJson).toBeDefined();
  const contract = JSON.parse(rawJson ?? '') as Move014RequirementContract;
  const obligation = contract.integration_obligations.find(
    (entry) => entry.id === 'IO-FLOW-MIGR01-vectors-remote-before-switch'
  );
  expect(obligation).toBeDefined();
  if (!obligation) {
    throw new Error('Missing obligation IO-FLOW-MIGR01-vectors-remote-before-switch');
  }
  const gate = obligation.verification_gates.find(
    (entry) => entry.id === 'gate-move-014-vectors-remote'
  );
  expect(gate).toBeDefined();
  if (!gate) {
    throw new Error('Missing gate gate-move-014-vectors-remote');
  }
  return { markdown, contract, obligation, gate };
}

function parseMove014Handoff(markdown: string): Move014Handoff {
  const handoffMatch = /## Handoff\s+```json\s*(\{[\s\S]*?\})\s*```/.exec(markdown);
  expect(handoffMatch).not.toBeNull();
  return JSON.parse(handoffMatch?.[1] ?? '') as Move014Handoff;
}

describe('FIX-MOVE-014-GATE provenance', () => {
  it('binds gate-move-014-vectors-remote.evidence_artifacts solely to the 3 git-tracked committed provenance files and rejects untracked .tmp paths', () => {
    const { obligation, gate } = parseMove014Contract();

    expect(gate.evidence_artifacts).toEqual(EXPECTED_PROVENANCE_ARTIFACTS);
    expect(gate.evidence_artifacts).toHaveLength(3);
    expect(gate.evidence_artifacts).not.toContain(RETIRED_UNTRACKED_ARTIFACT);

    for (const artifactPath of gate.evidence_artifacts) {
      expect(artifactPath).not.toMatch(/(^|\/)\.tmp\//);
      expect(artifactPath).not.toMatch(/[*?[\]]/);
      const fullPath = resolve(REPO_ROOT, artifactPath);
      expect(statSync(fullPath).isFile()).toBe(true);
      expect(obligation.recheck_paths).toContain(artifactPath);
    }

    const trackedCheck = spawnSync(
      'git',
      ['ls-files', '--error-unmatch', '--', ...gate.evidence_artifacts],
      { cwd: REPO_ROOT, encoding: 'utf8' }
    );
    expect(trackedCheck.error).toBeUndefined();
    expect(trackedCheck.status).toBe(0);
    const trackedPaths = trackedCheck.stdout
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    expect(trackedPaths).toEqual(EXPECTED_PROVENANCE_ARTIFACTS);

    // Negative control: real git ls-files rejects the retired untracked .tmp JSON path.
    const untrackedCheck = spawnSync(
      'git',
      ['ls-files', '--error-unmatch', '--', RETIRED_UNTRACKED_ARTIFACT],
      { cwd: REPO_ROOT, encoding: 'utf8' }
    );
    expect(untrackedCheck.error).toBeUndefined();
    expect(untrackedCheck.status).toBe(1);
  });
});

describe('FIX-MOVE-014-GATE preservation', () => {
  it('preserves MOVE-014 gate command, expected assertions, no-Postgres setup, handoff, locked flows, and all 32 acceptance steps', () => {
    const { markdown, contract, obligation, gate } = parseMove014Contract();

    // Repaired evidence_artifacts binding must be in place with zero .tmp/ paths.
    expect(gate.evidence_artifacts).toEqual(EXPECTED_PROVENANCE_ARTIFACTS);
    expect(gate.evidence_artifacts.some((entry) => entry.includes('.tmp/'))).toBe(false);

    // Preserved live runtime gate command and metadata.
    expect(gate.command).toBe('./bin/holo migrate vectors --env rehearsal');
    expect(gate.command).not.toContain('pnpm vitest');
    expect(gate.kind).toBe('runtime_command');
    expect(gate.phase).toBe('post-integration');
    expect(gate.owner_task_id).toBe('MOVE-014');
    expect(gate.observation_source).toContain('DATABASE_URL unset');
    expect(gate.positive_example).toContain('1,886 of 1,886 documents embedded in that space');

    // Preserved 3 exact expected stdout assertions.
    expect(gate.expected).toEqual([
      'stdout prints `vectors: <P> of <P> passages, missing 0, extra 0` matching the archive passage count',
      'stdout prints `made by: cf-bge-large-en-v1.5 (Workers AI) — <D> of <D> documents embedded in that space, none in any other` matching the formatted document count',
      'stdout contains no `local-fleet` line and no `embedding window:` line and process exits 0',
    ]);

    // Preserved no-Postgres setup lines.
    expect(gate.setup).toHaveLength(2);
    expect(gate.setup[0]).toContain('Unset DATABASE_URL');
    expect(gate.setup[0]).toContain('CLOUDFLARE_API_TOKEN');
    expect(gate.setup[1]).toContain('cf-bge-large-en-v1.5');
    expect(gate.setup[1]).toContain('FLOW-MIGR01-vectors-remote-before-switch');

    // Preserved obligation metadata, 33 recheck_paths, and 10 MOVE-014 requirements.
    expect(obligation.flow_ref).toBe('FLOW-MIGR01-vectors-remote-before-switch');
    expect(obligation.owner_task_id).toBe('MOVE-014');
    expect(obligation.owner_bindings).toEqual([
      { gate_ref: 'gate-move-014-vectors-remote', owner_task_id: 'MOVE-014' },
    ]);
    expect(obligation.available_after).toEqual(['MOVE-014']);
    expect(obligation.build_identity).toEqual({ kind: 'interpreted-source' });
    expect(obligation.recheck_paths).toHaveLength(33);
    expect(contract.requirements.map((req) => req.id)).toEqual([
      'AC-1',
      'AC-2',
      'AC-3',
      'TC-1',
      'TC-2',
      'TC-3',
      'TC-4',
      'TC-5',
      'TC-6',
      'TC-7',
    ]);

    // Preserved MOVE-014 ## Handoff.
    const handoff = parseMove014Handoff(markdown);
    expect(handoff.task).toBe('MOVE-014');
    expect(handoff.commit_sha).toBe('5b8ec3b9edaa836d9479772b98aaf81ffa844e08');
    expect(handoff.done.trim().length).toBeGreaterThan(0);

    // Preserved 6 locked flows in human-flows.json.
    const humanFlows = JSON.parse(readFileSync(HUMAN_FLOWS_PATH, 'utf8')) as HumanFlowsManifest;
    expect(humanFlows.flows).toHaveLength(6);
    expect(humanFlows.flows.map((flow) => flow.id)).toEqual([
      'FLOW-MIGR01-inventory-before-move',
      'FLOW-MIGR01-vectors-remote-before-switch',
      'FLOW-MIGR01-parity-searches',
      'FLOW-MIGR01-counts-side-by-side',
      'FLOW-MIGR01-mismatch-holds',
      'FLOW-MIGR01-share-links-carried',
    ]);
    for (const flow of humanFlows.flows) {
      expect(flow.desc.trim().length).toBeGreaterThan(0);
      expect(flow.run_cmd.trim().length).toBeGreaterThan(0);
      expect(flow.test.trim().length).toBeGreaterThan(0);
    }

    // Preserved integration_schedule version "1" and all 32 numbered acceptance steps in SPRINT.md.
    const sprintMd = readFileSync(SPRINT_MD_PATH, 'utf8');
    expect(sprintMd).toMatch(/integration_schedule:\s*\n\s*version:\s*"1"/);

    const gateBlockMatch = /<!-- TESTING-GATE-START -->([\s\S]*?)<!-- TESTING-GATE-END -->/.exec(
      sprintMd
    );
    expect(gateBlockMatch).not.toBeNull();
    const stepLines = (gateBlockMatch?.[1] ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => /^- \[ \] \d+\./.test(line));
    expect(stepLines).toHaveLength(32);

    const stepNumbers = stepLines.map((line) => {
      const m = /^- \[ \] (\d+)\.\s+(.+)$/.exec(line);
      expect(m).not.toBeNull();
      expect(m?.[2]?.trim().length).toBeGreaterThan(0);
      return Number(m?.[1]);
    });
    expect(stepNumbers).toEqual(Array.from({ length: 32 }, (_, idx) => idx + 1));

    const step19 = stepLines[18] ?? '';
    expect(step19).toContain('env -u DATABASE_URL ./bin/holo migrate vectors --env rehearsal');

    const step32 = stepLines[31] ?? '';
    expect(step32).toMatch(/^- \[ \] 32\. \*\*First contact:\*\*/);
  });
});
