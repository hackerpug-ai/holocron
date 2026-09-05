/**
 * FUL-PLAT-016 — dossier regeneration + brief linkage + aggregate telemetry +
 * honest eval reporting (integration, real Postgres holocron_nonprod + real
 * Hono-grade platform modules + real filesystem + real fleet router /model/info).
 *
 * TDD red_first: this file exists BEFORE dossier-regenerator.ts / loop-health.ts.
 *   RED   = every AC fails a clean precondition assertion because
 *           src/fulcrum/dossier-regenerator.ts and src/fulcrum/loop-health.ts do
 *           not exist yet — never an import error, never an environment error.
 *   GREEN = regenerateFulcrumDossiers + evaluateFulcrumDossierEval (the real
 *           dossier surface), fulcrumTelemetrySummary (the real aggregate
 *           telemetry surface over mission_stage_runs + inference_telemetry +
 *           the router's /model/info header-identity oracle), and the REAL
 *           `holo fulcrum:brief` CLI turn the brief-linkage assertions true.
 *
 * Contract (REQUIREMENT-CONTRACT v1) — fixture `material_change`:
 *   1 committed run, 1 existing published dossier, 1 daily brief surface,
 *   3 mission stages with per-role telemetry from router-attested backends,
 *   1 embedding row with 1024 dimensions, then a material claim change.
 *
 * Identity oracle (AC-2): the x-litellm-model-api-base response header + the
 * router's GET /model/info attested backend set — NEVER a response-body model
 * field. A stage endpoint that /model/info does not attest is a substitution
 * and the detector fails closed.
 *
 * Run (per AC):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t 'AC-1'
 */

import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import { requirePlatformIt } from './helpers/require-platform-it.ts';

requirePlatformIt('FUL-PLAT-016 fulcrum-brief-dossier-telemetry');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DB_URL = process.env.DATABASE_URL?.trim() || 'postgres://127.0.0.1:5432/holocron_nonprod';
const TIMEOUT = 180_000;

if (!DB_URL.includes('/holocron_nonprod')) {
  throw new Error(
    'FUL-PLAT-016 requires the holocron_nonprod database — set DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod'
  );
}

const HERE = import.meta.dirname;
const ROOT = resolve(HERE, '../../../..');
const EVIDENCE_DIR = resolve(ROOT, '.tmp/FUL-PLAT-016');
const DOSSIER_REGENERATOR_TS = resolve(HERE, '../../src/fulcrum/dossier-regenerator.ts');
const LOOP_HEALTH_TS = resolve(HERE, '../../src/fulcrum/loop-health.ts');
const HOLO_TS = resolve(HERE, '../../src/cli/holo.ts');

/** The live fleet router (identity oracle). Real HTTP boundary. */
const ROUTER_BASE = process.env.FLEET_URL?.trim() || 'http://127.0.0.1:4545/v1';

const state = {
  /** Regenerator + loop health absent at RED — clean assertion failures, not errors. */
  missingModules: [] as string[],
};

beforeAll(() => {
  if (!PLATFORM_IT) {
    throw new Error('FUL-PLAT-016 requires PLATFORM_IT=1 (no mocks / no skip)');
  }
  if (!existsSync(DOSSIER_REGENERATOR_TS)) {
    state.missingModules.push('src/fulcrum/dossier-regenerator.ts');
  }
  if (!existsSync(LOOP_HEALTH_TS)) state.missingModules.push('src/fulcrum/loop-health.ts');
});

function requireModules(): void {
  expect(
    state.missingModules,
    'FUL-PLAT-016 dossier-regenerator + loop-health modules must exist before AC assertions'
  ).toEqual([]);
}

async function loadModules() {
  requireModules();
  const [regenerator, loopHealth] = await Promise.all([
    import(DOSSIER_REGENERATOR_TS),
    import(LOOP_HEALTH_TS),
  ]);
  return { regenerator, loopHealth };
}

function writeArtifact(name: string, body: unknown): string {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const path = resolve(EVIDENCE_DIR, name);
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(path, text);
  return path;
}

/** Run a real holo CLI subprocess (the operator command surface). */
async function runHolo(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const r = await promisify(execFile)('bun', [HOLO_TS, ...args], {
      env: { ...process.env, DATABASE_URL: DB_URL },
      cwd: ROOT,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { code: 0, stdout: r.stdout, stderr: r.stderr };
  } catch (e) {
    const err = e as { code?: unknown; stdout?: string; stderr?: string };
    return {
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
    };
  }
}

/** The live router's attested backend set (real /model/info, header oracle source). */
async function fetchAttestedBackends(): Promise<{ routerBase: string; apiBases: string[] }> {
  const res = await fetch(`${ROUTER_BASE}/model/info`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status !== 200) {
    throw new Error(`fixture: router /model/info HTTP ${res.status} at ${ROUTER_BASE}`);
  }
  const payload = (await res.json()) as {
    data?: Array<{ litellm_params?: { api_base?: unknown } }>;
  };
  const apiBases = new Set<string>();
  for (const row of payload.data ?? []) {
    const apiBase = row?.litellm_params?.api_base;
    if (typeof apiBase === 'string' && apiBase.trim().length > 0) {
      apiBases.add(apiBase.trim().replace(/\/+$/, ''));
    }
  }
  if (apiBases.size === 0) {
    throw new Error('fixture: router /model/info attests no backends');
  }
  return { routerBase: ROUTER_BASE.replace(/\/+$/, ''), apiBases: [...apiBases].sort() };
}

/* ---------------------------------------------------------------------------
 * Fixture: material_change — real Postgres rows through the platform schema.
 * ------------------------------------------------------------------------- */

type SeededMission = {
  missionId: string;
  cycleRunId: string;
  dossierRunId: string;
  moverCandidateId: string;
  dossierPath: string;
};

async function insertFulcrumRun(db: Sql, missionId: string, template: string): Promise<string> {
  const rows = await db<{ id: string }[]>`
    INSERT INTO mission_runs (
      template_key, template_version, idempotency_key, owner_scope, goal, args_json,
      status, attempt_count, trace_id, definition_hash, compiler_version,
      registry_snapshot_hash, output_schema_ref, output_schema_version, executor_ref,
      schema_ref, schema_version, compiled_plan_json, budget_policy_json,
      no_cloud_fallback, fleet_manifest_version, fleet_manifest_path, fleet_manifest_hash,
      fleet_manifest_json, role_resolution_json, model_revisions_json, started_at, completed_at
    )
    VALUES (
      ${template}, '1', ${randomUUID()}, 'runtime', ${`${template}:${missionId}`},
      ${db.json({ mission_id: missionId, trigger: `fixture:${template}` })},
      'completed', 0, ${`fixture:${randomUUID()}`}, 'fixture', 'fixture', 'fixture',
      'fulcrum.fixture@1', 1, 'builtin.fixture@1', 'fulcrum.fixture@1', 1,
      ${db.json({})}, ${db.json({})}, true, 'none', '', 'fixture', ${db.json({})},
      ${db.json({})}, ${db.json({})}, now(), now()
    )
    RETURNING id::text AS id
  `;
  const id = rows[0]?.id;
  if (!id) throw new Error(`fixture: ${template} mission_runs insert returned no id`);
  return id;
}

async function insertCandidate(
  db: Sql,
  missionId: string,
  stage: string,
  title: string
): Promise<string> {
  const rows = await db<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question, metadata_json)
    VALUES (${missionId}, ${stage}, ${title}, 'Does the evidence base survive scrutiny?', ${db.json(
      { fulcrum_it: 'true' }
    )})
    RETURNING id::text AS id
  `;
  const id = rows[0]?.id;
  if (!id) throw new Error('fixture: candidates insert returned no id');
  return id;
}

async function insertBeliefScore(
  db: Sql,
  candidateId: string,
  score: number,
  daysAgo: number
): Promise<void> {
  await db`
    INSERT INTO belief_scores (candidate_id, weight_version, domain_tier_version, score, components_json, created_at)
    VALUES (${candidateId}::uuid, 1, 1, ${score}, ${JSON.stringify({ demand: {} })}, now() - ${`${daysAgo * 86_400} seconds`}::interval)
  `;
}

async function insertAdmittedClaim(
  db: Sql,
  candidateId: string,
  claimText: string
): Promise<string> {
  const normalizedText = `FULCRUM-IT 016 fixture source ${randomUUID()} — ${claimText}`;
  const contentHash = createHash('sha256').update(normalizedText).digest('hex');
  const src = await db<{ id: string }[]>`
    INSERT INTO sources (source_kind, title, url, normalized_text, retrieved_at, source_domain, provenance_group, self_sourced, content_hash, metadata_json)
    VALUES (
      'web', ${`016 source (${candidateId.slice(0, 8)})`}, ${`https://sec.gov/example/${randomUUID().slice(0, 8)}`},
      ${normalizedText}, now(), 'sec.gov', 'web', false, ${contentHash},
      ${db.json({ fulcrum_it: 'true' })}
    )
    RETURNING id::text AS id
  `;
  const sourceId = src[0]?.id;
  if (!sourceId) throw new Error('fixture: sources insert returned no id');
  const claim = await db<{ id: string }[]>`
    INSERT INTO claims (source_id, claim_text, claim_category, candidate_id, component, polarity, status, quote_text, metadata_json)
    VALUES (
      ${sourceId}::uuid, ${claimText}, 'support', ${candidateId}::uuid,
      'demand', 'support', 'admitted', ${normalizedText}, ${db.json({ fulcrum_it: 'true' })}
    )
    RETURNING id::text AS id
  `;
  const claimId = claim[0]?.id;
  if (!claimId) throw new Error('fixture: claims insert returned no id');
  await db`
    INSERT INTO claim_evidence_bindings (claim_id, source_id, source_domain, provenance_group, self_sourced)
    VALUES (${claimId}::uuid, ${sourceId}::uuid, 'sec.gov', 'web', 0)
  `;
  return claimId;
}

/** Real embedding row: one passage with a true vector(1024) value. */
async function insertEmbeddingRow(
  db: Sql,
  missionId: string,
  candidateId: string
): Promise<string> {
  const vector = `[${Array.from({ length: 1024 }, (_, i) => ((i % 17) + 1) / 100).join(',')}]`;
  const normalizedText = `FULCRUM-IT 016 embedding fixture ${missionId} — passage for dossier evidence.`;
  const contentHash = createHash('sha256').update(normalizedText).digest('hex');
  const src = await db<{ id: string }[]>`
    INSERT INTO sources (source_kind, title, url, normalized_text, retrieved_at, source_domain, provenance_group, self_sourced, content_hash, metadata_json)
    VALUES (
      'web', ${`016 embedding source (${missionId.slice(0, 24)})`}, ${`https://sec.gov/example/${randomUUID().slice(0, 8)}`},
      ${normalizedText}, now(), 'sec.gov', 'web', false, ${contentHash},
      ${db.json({ fulcrum_it: 'true', fulcrum_mission: missionId })}
    )
    RETURNING id::text AS id
  `;
  const sourceId = src[0]?.id;
  if (!sourceId) throw new Error('fixture: embedding sources insert returned no id');
  const rows = await db<{ id: string }[]>`
    INSERT INTO passages (source_id, ordinal, text, token_count, embedding, metadata_json)
    VALUES (${sourceId}::uuid, 0, ${`Embedding fixture passage for candidate ${candidateId}`}, 24,
            ${vector}::vector, ${db.json({ fulcrum_mission: missionId })})
    RETURNING id::text AS id
  `;
  const id = rows[0]?.id;
  if (!id) throw new Error('fixture: passages insert returned no id');
  return id;
}

/** 3 mission stages with per-role inference telemetry from attested backends. */
async function insertStagesWithTelemetry(
  db: Sql,
  runId: string,
  attested: string[]
): Promise<void> {
  const stages = [
    { index: 0, key: 'diverge', role: 'divergent', endpoint: attested[0] },
    { index: 1, key: 'converge', role: 'convergent', endpoint: attested[1 % attested.length] },
    { index: 2, key: 'embed', role: 'embed', endpoint: attested[attested.length - 1] },
  ];
  for (const stage of stages) {
    await db`
      INSERT INTO mission_stage_runs (
        run_id, stage_index, stage_key, stage_kind, executor_ref,
        input_schema_ref, input_schema_version, output_schema_ref, output_schema_version,
        status, attempt, role, model_revision, endpoint, trace_id, committed_at
      )
      VALUES (
        ${runId}::uuid, ${stage.index}, ${stage.key}, 'model', 'builtin.fixture@1',
        'fulcrum.fixture@1', 1, 'fulcrum.fixture@1', 1,
        'committed', 0, ${stage.role}, 'fixture-mini', ${stage.endpoint}, ${`fixture:${runId}`}, now()
      )
    `;
    await db`
      INSERT INTO inference_telemetry (run_id, step_id, trace_id, role, provider, endpoint, model_id, input_tokens, output_tokens, total_tokens, wall_ms, status)
      VALUES (
        ${runId}::uuid, ${`stage:${stage.index}`}, ${`fixture:${runId}`}, ${stage.role}, 'fleet',
        ${stage.endpoint}, 'fixture-mini', ${120 + stage.index * 10}, ${40 + stage.index * 5},
        ${160 + stage.index * 15}, ${900 + stage.index * 100}, 'success'
      )
    `;
  }
}

/**
 * Seed the full `material_change` fixture: committed run + published dossier
 * (real publishDocumentForRun + real file) + router-attested stage telemetry +
 * a 1024-dim embedding row.
 */
async function seedMaterialChange(label: string): Promise<SeededMission> {
  const { publishDocumentForRun } = await import('../../src/mission/document-publish.ts');
  const db = createSql(DB_URL);
  try {
    const missionId = `ful-016-${label}-${randomUUID()}`;
    const cycleRunId = await insertFulcrumRun(db, missionId, 'fulcrum-cycle');
    const dossierRunId = await insertFulcrumRun(db, missionId, 'fulcrum-dossier-regen');

    const { routerBase, apiBases } = await fetchAttestedBackends();
    await insertStagesWithTelemetry(db, cycleRunId, apiBases);
    writeArtifact(`${label}-router-model-info.json`, { routerBase, attestedBackends: apiBases });

    const mover = await insertCandidate(db, missionId, 'contender', `mover (${label})`);
    const steady = await insertCandidate(db, missionId, 'developing', `steady (${label})`);
    await insertBeliefScore(db, mover, 0.42, 3);
    await insertBeliefScore(db, mover, 0.71, 0);
    await insertBeliefScore(db, steady, 0.5, 2);
    await insertAdmittedClaim(db, mover, 'Demand signals moved the score upward (seed).');
    await insertEmbeddingRow(db, missionId, mover);

    // Existing published dossier: real file + real documents row through the
    // REAL publish surface, rendered by the REAL dossier renderer so the seeded
    // bytes match what an unchanged regeneration would have written.
    const regenerator = await import('../../src/fulcrum/dossier-regenerator.ts');
    const materialState = await regenerator.loadMaterialState(db, missionId);
    const fingerprint = regenerator.fingerprintMaterialState(materialState);
    const dossierPath = `.holocron/fulcrum/dossiers/${missionId}.md`;
    const dossierAbsolute = resolve(ROOT, dossierPath);
    mkdirSync(resolve(dossierAbsolute, '..'), { recursive: true });
    const seededMarkdown = regenerator.renderFulcrumDossier({
      missionId,
      sourceRunId: dossierRunId,
      fingerprint,
      state: materialState,
    });
    writeFileSync(dossierAbsolute, seededMarkdown);
    await publishDocumentForRun(db, {
      sourceRunId: dossierRunId,
      title: `Fulcrum dossier ${missionId}`,
      content: seededMarkdown,
      category: 'fulcrum-dossier',
      filePath: dossierPath,
      fileType: 'text/markdown',
      idempotencyKey: `fixture-dossier:${dossierRunId}`,
    });

    return { missionId, cycleRunId, dossierRunId, moverCandidateId: mover, dossierPath };
  } finally {
    await db.end({ timeout: 5 });
  }
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function dossierLinkLine(markdown: string): string | undefined {
  return markdown
    .split('\n')
    .find((line) => line.includes('Dossier:') && line.includes('.holocron/fulcrum/dossiers/'));
}

/* ---------------------------------------------------------------------------
 * ACs
 * ------------------------------------------------------------------------- */

describe('FUL-PLAT-016: dossier regeneration, brief linkage, aggregate telemetry, honest evals (real Postgres + real router + real files)', () => {
  it('AC-1: a dossier regenerates on material change, a non-material change preserves the checksum, and the brief links the regenerated file', {
    timeout: TIMEOUT,
  }, async () => {
    requireModules();
    const { regenerator } = await loadModules();
    const db = createSql(DB_URL);

    try {
      const seeded = await seedMaterialChange('ac1');
      const beforeBytes = readFileSync(resolve(ROOT, seeded.dossierPath), 'utf8');
      const beforeChecksum = sha256(beforeBytes);

      // Baseline: regenerating with zero state drift must NOT rewrite.
      const baseline = await regenerator.regenerateFulcrumDossiers({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        root: ROOT,
      });
      expect(baseline.ok).toBe(true);
      expect(baseline.regenerated).toBe(false);
      expect(baseline.checksum).toBe(beforeChecksum);

      // NEGATIVE CONTROL: a non-material change (title) preserves the checksum.
      await db`
        UPDATE candidates SET title = title || ' (renamed, non-material)'
        WHERE id = ${seeded.moverCandidateId}::uuid
      `;
      const nonMaterial = await regenerator.regenerateFulcrumDossiers({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        root: ROOT,
      });
      expect(nonMaterial.regenerated).toBe(false);
      expect(nonMaterial.checksum).toBe(beforeChecksum);
      const afterNonMaterial = readFileSync(resolve(ROOT, seeded.dossierPath), 'utf8');
      expect(sha256(afterNonMaterial)).toBe(beforeChecksum);

      // MATERIAL CHANGE: one admitted claim through the real persistence surface.
      await insertAdmittedClaim(
        db,
        seeded.moverCandidateId,
        `Material claim ${randomUUID()} — disconfirming counter-evidence admitted.`
      );
      const regen = await regenerator.regenerateFulcrumDossiers({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        root: ROOT,
      });
      expect(regen.ok).toBe(true);
      // must_observe 1: the regenerated dossier checksum differs after 1 material change.
      expect(regen.regenerated).toBe(true);
      expect(regen.checksum).not.toBe(beforeChecksum);
      const regeneratedBytes = readFileSync(resolve(ROOT, regen.dossierPath), 'utf8');
      expect(sha256(regeneratedBytes)).toBe(regen.checksum);
      expect(regeneratedBytes).toContain(`Material fingerprint: ${regen.materialFingerprint}`);
      expect(regen.materialFingerprint).not.toBe(baseline.priorFingerprint);

      // The regenerated dossier is now the newest published fulcrum-dossier row.
      const newest = await db<{ file_path: string | null }[]>`
        SELECT d.file_path FROM documents d
        INNER JOIN mission_runs r ON r.id::text = d.source_run_id::text
        WHERE r.args_json->>'mission_id' = ${seeded.missionId}
          AND d.category = 'fulcrum-dossier' AND d.status = 'published'
        ORDER BY d.published_at DESC, d.id DESC LIMIT 1
      `;
      expect(newest[0]?.file_path).toBe(regen.dossierPath);

      // must_observe 2: the REAL Fulcrum CLI regenerates the brief and its
      // dossier link resolves to the regenerated .md file.
      const cli = await runHolo(['fulcrum:brief', seeded.missionId, '--json']);
      expect(cli.code, `holo fulcrum:brief failed: ${cli.stderr}`).toBe(0);
      const payload = JSON.parse(cli.stdout) as { ok: boolean; latestPath: string };
      expect(payload.ok).toBe(true);
      const briefMarkdown = readFileSync(
        resolve(ROOT, '.holocron/fulcrum/briefs/latest.md'),
        'utf8'
      );
      const link = dossierLinkLine(briefMarkdown);
      expect(link).toBeTruthy();
      const linkedPath = (link?.match(/(\.holocron\/fulcrum\/dossiers\/[A-Za-z0-9-]+\.md)/) ??
        [])[1];
      expect(linkedPath).toBe(regen.dossierPath);
      const linkedOnDisk = readFileSync(resolve(ROOT, linkedPath as string), 'utf8');
      expect(linkedOnDisk).toBe(regeneratedBytes);

      writeArtifact('AC-1-seeded-artifact.json', {
        missionId: seeded.missionId,
        cycleRunId: seeded.cycleRunId,
        beforeChecksum,
        baseline: { regenerated: baseline.regenerated, checksum: baseline.checksum },
        nonMaterial: { regenerated: nonMaterial.regenerated, checksum: nonMaterial.checksum },
        regen: {
          regenerated: regen.regenerated,
          runId: regen.runId,
          documentId: regen.documentId,
          dossierPath: regen.dossierPath,
          checksum: regen.checksum,
          materialFingerprint: regen.materialFingerprint,
        },
        briefDossierLink: linkedPath,
      });
      writeArtifact('AC-1-seeded-artifact.md', regeneratedBytes);
    } finally {
      await db.end({ timeout: 5 });
    }
  });

  it('AC-2: aggregate telemetry shows per-role and per-backend evidence from headers + /model/info, and the detector catches a deliberate substitution', {
    timeout: TIMEOUT,
  }, async () => {
    requireModules();
    const { loopHealth } = await loadModules();
    const db = createSql(DB_URL);

    try {
      const seeded = await seedMaterialChange('ac2');
      const { apiBases } = await fetchAttestedBackends();

      const summary = await loopHealth.fulcrumTelemetrySummary({
        runId: seeded.cycleRunId,
        databaseUrl: DB_URL,
      });
      expect(summary.ok).toBe(true);

      // must_observe 1: all 3 stages contain numeric tokens and duration.
      expect(summary.stages).toHaveLength(3);
      for (const stage of summary.stages) {
        expect(Number.isFinite(stage.inputTokens)).toBe(true);
        expect(stage.inputTokens as number).toBeGreaterThan(0);
        expect(Number.isFinite(stage.outputTokens)).toBe(true);
        expect(stage.outputTokens as number).toBeGreaterThan(0);
        expect(Number.isFinite(stage.wallMs)).toBe(true);
        expect(stage.wallMs as number).toBeGreaterThan(0);
      }

      // must_observe 2: each stage stores its requested role and a backend
      // identity attested by the router's /model/info (header oracle).
      const roles = summary.stages.map((s) => s.role).sort();
      expect(roles).toEqual(['convergent', 'divergent', 'embed']);
      for (const stage of summary.stages) {
        expect(stage.endpoint).toBeTruthy();
        expect(apiBases).toContain(stage.endpoint);
        expect(stage.routerAttested).toBe(true);
      }
      expect(summary.substitutions).toEqual([]);

      // Per-backend rollup groups the calls by attested endpoint.
      expect(summary.backends.length).toBeGreaterThan(0);
      for (const backend of summary.backends) {
        expect(apiBases).toContain(backend.endpoint);
        expect(backend.calls).toBeGreaterThan(0);
        expect(backend.totalTokens).toBeGreaterThan(0);
        expect(backend.totalWallMs).toBeGreaterThan(0);
      }

      // must_observe 3: the embedding row contains dimensions:1024 (real vector_dims).
      expect(summary.embeddings.length).toBeGreaterThanOrEqual(1);
      for (const embedding of summary.embeddings) {
        expect(embedding.dimensions).toBe(1024);
      }

      // NEGATIVE CONTROL: force a deliberate backend substitution — a stage
      // whose header-recorded endpoint is NOT attested by /model/info — and
      // verify the header-based detector catches it.
      await db`
        INSERT INTO mission_stage_runs (
          run_id, stage_index, stage_key, stage_kind, executor_ref,
          input_schema_ref, input_schema_version, output_schema_ref, output_schema_version,
          status, attempt, role, model_revision, endpoint, trace_id, committed_at
        )
        VALUES (
          ${seeded.cycleRunId}::uuid, 3, 'smuggled', 'model', 'builtin.fixture@1',
          'fulcrum.fixture@1', 1, 'fulcrum.fixture@1', 1,
          'committed', 0, 'divergent', 'cloud-substitute', 'https://api.openai.com/v1',
          ${`fixture:${seeded.cycleRunId}`}, now()
        )
      `;
      const flagged = await loopHealth.fulcrumTelemetrySummary({
        runId: seeded.cycleRunId,
        databaseUrl: DB_URL,
      });
      expect(flagged.substitutions.length).toBeGreaterThanOrEqual(1);
      expect(
        flagged.substitutions.some(
          (s) => s.stageKey === 'smuggled' && s.endpoint === 'https://api.openai.com/v1'
        )
      ).toBe(true);

      writeArtifact('AC-2-seeded-artifact.json', {
        missionId: seeded.missionId,
        runId: seeded.cycleRunId,
        attestedBackends: apiBases,
        summaryStages: summary.stages,
        backends: summary.backends,
        embeddings: summary.embeddings,
        substitutionsPositive: summary.substitutions,
        substitutionControl: flagged.substitutions,
      });
    } finally {
      await db.end({ timeout: 5 });
    }
  });

  it('AC-3: eval reporting names the regen run + dossier, drift yields eval_status:failed, and canned-success artifacts are rejected', {
    timeout: TIMEOUT,
  }, async () => {
    requireModules();
    const { regenerator } = await loadModules();
    const db = createSql(DB_URL);

    try {
      const seeded = await seedMaterialChange('ac3');

      // Regenerate once (the seeded fingerprint matches live state → force a
      // material change first so the regen run + eval artifact exist).
      await insertAdmittedClaim(
        db,
        seeded.moverCandidateId,
        `Material claim ${randomUUID()} for the eval cycle.`
      );
      const regen = await regenerator.regenerateFulcrumDossiers({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        root: ROOT,
      });
      expect(regen.regenerated).toBe(true);

      // must_observe 1: the eval artifact names the same 1 run and dossier.
      const evalPass = await regenerator.evaluateFulcrumDossierEval({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        root: ROOT,
      });
      expect(evalPass.evalStatus).toBe('pass');
      expect(evalPass.artifact).toBeTruthy();
      expect(evalPass.artifact?.runId).toBe(regen.runId);
      expect(evalPass.artifact?.dossierPath).toBe(regen.dossierPath);
      const docs = await db<{ n: number }[]>`
        SELECT count(*)::int AS n FROM documents d
        INNER JOIN mission_runs r ON r.id::text = d.source_run_id::text
        WHERE r.args_json->>'mission_id' = ${seeded.missionId} AND d.category = 'fulcrum-dossier'
      `;
      expect(Number(docs[0]?.n)).toBe(2); // seeded dossier + regenerated dossier

      // must_observe 2: a drifted run (material change, NO regeneration) yields
      // eval_status:failed — the stale artifact no longer matches live state.
      await insertAdmittedClaim(
        db,
        seeded.moverCandidateId,
        `Drift claim ${randomUUID()} — state moved after the eval artifact was written.`
      );
      const drifted = await regenerator.evaluateFulcrumDossierEval({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        root: ROOT,
      });
      expect(drifted.evalStatus).toBe('failed');
      expect(drifted.drift).toBe(true);

      // must_observe 3: 0 canned-success artifacts are accepted — a hand-written
      // pass naming a wrong fingerprint AND a bogus run still fails closed.
      const evalPath = resolve(ROOT, '.holocron/fulcrum/dossiers', `${seeded.missionId}.eval.json`);
      const canned = JSON.stringify({
        missionId: seeded.missionId,
        runId: randomUUID(), // nonexistent run
        dossierPath: regen.dossierPath,
        fingerprint: 'c'.repeat(64), // wrong fingerprint
        evalStatus: 'pass',
      });
      writeFileSync(evalPath, canned);
      const cannedResult = await regenerator.evaluateFulcrumDossierEval({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        root: ROOT,
      });
      expect(cannedResult.evalStatus).toBe('failed');

      // Honest cycle: regeneration refreshes the artifact against live state.
      const regen2 = await regenerator.regenerateFulcrumDossiers({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        root: ROOT,
      });
      expect(regen2.regenerated).toBe(true);
      expect(regen2.runId).not.toBe(regen.runId);
      const eval2 = await regenerator.evaluateFulcrumDossierEval({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        root: ROOT,
      });
      expect(eval2.evalStatus).toBe('pass');
      expect(eval2.artifact?.runId).toBe(regen2.runId);

      writeArtifact('AC-3-seeded-artifact.json', {
        missionId: seeded.missionId,
        regen: {
          runId: regen.runId,
          dossierPath: regen.dossierPath,
          documentId: regen.documentId,
        },
        evalPass,
        drift: { evalStatus: drifted.evalStatus, drift: drifted.drift, detail: drifted.detail },
        canned: {
          evalStatus: cannedResult.evalStatus,
          detail: cannedResult.detail,
        },
        regen2: { runId: regen2.runId, dossierPath: regen2.dossierPath },
        evalAfterRegen2: eval2,
        dossierDocuments: Number(docs[0]?.n),
      });
    } finally {
      await db.end({ timeout: 5 });
    }
  });
});
