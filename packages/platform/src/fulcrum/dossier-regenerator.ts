/**
 * FUL-PLAT-016 — candidate dossier regeneration from live mission state.
 *
 * A dossier's material input is the mission's claim/score/binding/stage ledger.
 * Its SHA-256 "material fingerprint" is written INSIDE the published dossier
 * document (documents.content), so "does the dossier need regenerating?" is a
 * comparison between live Postgres state and the newest published row — no
 * extra schema, no invented success.
 *
 *   material change   → new fingerprint → deterministic re-render + real file
 *                        write + REAL publishDocumentForRun on a fresh
 *                        fulcrum-dossier-regen run (telemetry rows link back to
 *                        the originating run) + a refreshed eval artifact.
 *   non-material change (title/metadata touch) → fingerprint equal → the prior
 *                        file and its checksum are preserved, nothing written.
 *
 * Eval honesty (AC-3): the eval artifact is only ever refreshed by a real
 * regeneration. evaluateFulcrumDossierEval recomputes the fingerprint from live
 * state and fails closed on drift, missing rows, unknown runs, or hand-written
 * canned-success artifacts — live Postgres always wins over the artifact.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createSql, type Sql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import { publishDocumentForRun } from '../mission/document-publish.ts';

export const FULCRUM_DOSSIER_SCHEMA = 'fulcrum.dossier@1';

/** Dossier files + eval artifacts live on the canonical Fulcrum file surface. */
export function fulcrumDossiersDir(root: string = process.cwd()): string {
  return resolve(root, '.holocron/fulcrum/dossiers');
}

export type MaterialState = {
  schema: 'fulcrum.material@1';
  missionId: string;
  candidates: Array<{ id: string; stage: string; title: string | null }>;
  scores: Array<{
    id: string;
    candidateId: string;
    score: number | null;
    createdAt: string;
    weightVersion: number;
    domainTierVersion: number;
    contractVersion: number;
  }>;
  claims: Array<{
    id: string;
    candidateId: string;
    claimText: string;
    status: string;
    sourceDomain: string | null;
  }>;
  bindings: Array<{ claimId: string; sourceId: string }>;
};

type SqlExecutor = Sql | import('postgres').TransactionSql;

/** Load the full material ledger for a mission (real rows, deterministic order). */
export async function loadMaterialState(
  sql: SqlExecutor,
  missionId: string
): Promise<MaterialState> {
  const candidates = await sql<{ id: string; stage: string; title: string | null }[]>`
    SELECT id::text AS id, stage, title
    FROM candidates
    WHERE mission_id = ${missionId}
    ORDER BY id ASC
  `;
  const scores = await sql<
    {
      id: string;
      candidate_id: string;
      score: number | null;
      created_at: Date;
      weight_version: number;
      domain_tier_version: number;
      contract_version: number;
    }[]
  >`
    SELECT b.id::text AS id, b.candidate_id::text AS candidate_id, b.score, b.created_at,
           b.weight_version, b.domain_tier_version, b.contract_version
    FROM belief_scores b
    INNER JOIN candidates c ON c.id::text = b.candidate_id
    WHERE c.mission_id = ${missionId}
    ORDER BY b.id ASC
  `;
  const claims = await sql<
    {
      id: string;
      candidate_id: string;
      claim_text: string;
      status: string;
      source_domain: string | null;
    }[]
  >`
    SELECT cl.id::text AS id, cl.candidate_id::text AS candidate_id, cl.claim_text, cl.status,
      COALESCE(
        (SELECT s.source_domain FROM sources s WHERE s.id::text = cl.source_id),
        (
          SELECT s2.source_domain
          FROM claim_evidence_bindings cb
          JOIN sources s2 ON s2.id::text = cb.source_id
          WHERE cb.claim_id = cl.id::text
          ORDER BY cb.created_at ASC
          LIMIT 1
        )
      ) AS source_domain
    FROM claims cl
    INNER JOIN candidates c ON c.id::text = cl.candidate_id
    WHERE c.mission_id = ${missionId}
    ORDER BY cl.id ASC
  `;
  const bindings = await sql<{ claim_id: string; source_id: string }[]>`
    SELECT cb.claim_id::text AS claim_id, cb.source_id::text AS source_id
    FROM claim_evidence_bindings cb
    INNER JOIN claims cl ON cl.id::text = cb.claim_id
    INNER JOIN candidates c ON c.id::text = cl.candidate_id
    WHERE c.mission_id = ${missionId}
    ORDER BY cb.claim_id ASC, cb.source_id ASC
  `;
  return {
    schema: 'fulcrum.material@1',
    missionId,
    candidates: candidates.map((row) => ({ id: row.id, stage: row.stage, title: row.title })),
    scores: scores.map((row) => ({
      id: row.id,
      candidateId: row.candidate_id,
      score: row.score === null ? null : Number(row.score),
      createdAt: new Date(row.created_at).toISOString(),
      weightVersion: Number(row.weight_version),
      domainTierVersion: Number(row.domain_tier_version),
      contractVersion: Number(row.contract_version),
    })),
    claims: claims.map((row) => ({
      id: row.id,
      candidateId: row.candidate_id,
      claimText: row.claim_text,
      status: row.status,
      sourceDomain: row.source_domain,
    })),
    bindings: bindings.map((row) => ({ claimId: row.claim_id, sourceId: row.source_id })),
  };
}

/**
 * SHA-256 over the MATERIAL projection only. Title/metadata/updated_at are
 * deliberately excluded — changing them must preserve the prior checksum
 * (AC-1 negative control).
 */
export function fingerprintMaterialState(state: MaterialState): string {
  const material = {
    schema: state.schema,
    candidates: state.candidates.map((c) => ({ id: c.id, stage: c.stage })),
    scores: state.scores,
    claims: state.claims,
    bindings: state.bindings,
  };
  return createHash('sha256').update(JSON.stringify(material)).digest('hex');
}

export async function computeMaterialFingerprint(
  sql: SqlExecutor,
  missionId: string
): Promise<string> {
  return fingerprintMaterialState(await loadMaterialState(sql, missionId));
}

/** Deterministic dossier render — same state + run ⇒ byte-identical markdown. */
export function renderFulcrumDossier(input: {
  missionId: string;
  sourceRunId: string;
  fingerprint: string;
  state: MaterialState;
}): string {
  const lines: string[] = [
    `# Fulcrum dossier — ${input.missionId}`,
    '',
    `Schema: ${FULCRUM_DOSSIER_SCHEMA}`,
    `Material fingerprint: ${input.fingerprint}`,
    `Source run: ${input.sourceRunId}`,
    '',
    '## Candidates',
  ];
  const scoresByCandidate = new Map<string, { score: number | null; createdAt: string }>();
  for (const score of input.state.scores) {
    const existing = scoresByCandidate.get(score.candidateId);
    if (!existing || score.createdAt > existing.createdAt) {
      scoresByCandidate.set(score.candidateId, {
        score: score.score,
        createdAt: score.createdAt,
      });
    }
  }
  const claimsByCandidate = new Map<string, { claimText: string; status: string; count: number }>();
  for (const claim of input.state.claims) {
    const existing = claimsByCandidate.get(claim.candidateId);
    if (!existing) {
      claimsByCandidate.set(claim.candidateId, {
        claimText: claim.claimText,
        status: claim.status,
        count: 1,
      });
    } else {
      existing.count += 1;
    }
  }

  // FUL-PLAT-020: full claims list per candidate (ledger order) — every
  // evidence item gets its own `Admission: <status>` line, not just the latest.
  const claimsListByCandidate = new Map<string, MaterialState['claims']>();
  for (const claim of input.state.claims) {
    const list = claimsListByCandidate.get(claim.candidateId) ?? [];
    list.push(claim);
    claimsListByCandidate.set(claim.candidateId, list);
  }

  // FUL-PLAT-020: latest belief_scores row per candidate PER CONTRACT
  // GENERATION — feeds the score-history block (Prior score / Current score).
  const scoresByCandidateAndContract = new Map<
    string,
    Map<number, MaterialState['scores'][number]>
  >();
  for (const score of input.state.scores) {
    let byContract = scoresByCandidateAndContract.get(score.candidateId);
    if (!byContract) {
      byContract = new Map();
      scoresByCandidateAndContract.set(score.candidateId, byContract);
    }
    const existing = byContract.get(score.contractVersion);
    if (
      !existing ||
      score.createdAt > existing.createdAt ||
      (score.createdAt === existing.createdAt && score.id > existing.id)
    ) {
      byContract.set(score.contractVersion, score);
    }
  }
  // Mission-wide contract generations actually present in the ledger — the
  // "previous" generation is whatever the ledger really recorded, not
  // current-1 (an apply that advances both dimensions in one call is a
  // documented, non-contiguous edge case; see contract-compile.ts).
  const contractVersionsPresent = [
    ...new Set(input.state.scores.map((s) => s.contractVersion)),
  ].sort((a, b) => b - a);
  const currentContractVersion = contractVersionsPresent[0];
  const previousContractVersion = contractVersionsPresent[1];
  const missionHasContractHistory =
    currentContractVersion !== undefined && previousContractVersion !== undefined;

  for (const candidate of input.state.candidates) {
    const latest = scoresByCandidate.get(candidate.id);
    const claim = claimsByCandidate.get(candidate.id);
    lines.push(
      `- ${candidate.title ?? candidate.id} (${candidate.id}) — stage ${candidate.stage}, ` +
        `latest score ${latest ? String(latest.score) : 'unscored'}`
    );
    if (claim) {
      lines.push(`  - claims: ${claim.count} (latest: "${claim.claimText}" [${claim.status}])`);
    }

    // Score-history block (FUL-PLAT-020, CAP-PUBLISH-01): only meaningful once
    // the mission has advanced past its first contract generation. Fail
    // closed — never render a blank `Prior score:` — when this candidate has
    // a current-generation row but its prior-generation row is missing.
    if (missionHasContractHistory) {
      const byContract = scoresByCandidateAndContract.get(candidate.id);
      const currentRow = byContract?.get(currentContractVersion as number);
      if (currentRow) {
        if (currentRow.score === null) {
          throw new Error(
            `fulcrum dossier regen: candidate ${candidate.id} has a null current-generation score ` +
              `under contract v${currentContractVersion} (fail closed)`
          );
        }
        const priorRow = byContract?.get(previousContractVersion as number);
        if (!priorRow || priorRow.score === null) {
          throw new Error(
            `fulcrum dossier regen: candidate ${candidate.id} is missing its prior-generation score ` +
              `under contract v${previousContractVersion} (fail closed)`
          );
        }
        lines.push(`  - Contract version: ${currentRow.contractVersion}`);
        lines.push(`  - Domain tier version: ${currentRow.domainTierVersion}`);
        lines.push(`  - Weight version: ${currentRow.weightVersion}`);
        lines.push(`  - Prior score: ${priorRow.score}`);
        lines.push(`  - Current score: ${currentRow.score}`);
      }
    }

    // Per-evidence Admission lines (FUL-PLAT-020): the real admission-gate
    // decision on every claim tied to this candidate — never synthesized.
    for (const evidenceClaim of claimsListByCandidate.get(candidate.id) ?? []) {
      lines.push(
        `  - Evidence (${evidenceClaim.sourceDomain ?? 'unclassified'}): Admission: ${evidenceClaim.status}`
      );
    }
  }
  lines.push('', '## Evidence');
  lines.push(
    `- ${input.state.bindings.length} claim-evidence bindings across ${
      new Set(input.state.bindings.map((b) => b.sourceId)).size
    } sources`
  );
  lines.push(
    `- ${input.state.claims.length} claims across ${input.state.candidates.length} candidates`
  );
  return `${lines.join('\n')}\n`;
}

function fingerprintFromContent(content: string): string | null {
  const match = content.match(/Material fingerprint: ([0-9a-f]{64})/);
  return match?.[1] ?? null;
}

type PublishedDossier = { id: string; file_path: string | null; content: string | null };

async function newestPublishedDossier(
  sql: SqlExecutor,
  missionId: string
): Promise<PublishedDossier | null> {
  const rows = await sql<PublishedDossier[]>`
    SELECT d.id::text AS id, d.file_path, d.content
    FROM documents d
    INNER JOIN mission_runs r ON r.id::text = d.source_run_id::text
    WHERE r.args_json->>'mission_id' = ${missionId}
      AND d.category = 'fulcrum-dossier'
      AND d.status = 'published'
    ORDER BY d.published_at DESC, d.id DESC
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export type FulcrumDossierRegenResult = {
  ok: true;
  missionId: string;
  regenerated: boolean;
  reason: 'material-change' | 'unchanged';
  runId: string | null;
  documentId: string | null;
  dossierPath: string;
  checksum: string;
  materialFingerprint: string;
  priorFingerprint: string | null;
  evalArtifactPath: string;
};

/**
 * Regenerate the mission dossier when its material fingerprint differs from the
 * newest published dossier. Never writes on a non-material change.
 */
export async function regenerateFulcrumDossiers(options: {
  missionId: string;
  databaseUrl?: string;
  /** Root used to resolve the canonical dossier surface. Default: cwd. */
  root?: string;
}): Promise<FulcrumDossierRegenResult> {
  const missionId = options.missionId.trim();
  if (!missionId) {
    throw new Error(
      'fulcrum dossier regen requires missionId (fulcrum:regen-dossiers <mission-id>)'
    );
  }
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum dossier regen',
  });
  const sql = createSql(databaseUrl);
  const root = options.root ?? process.cwd();
  const dossiersDir = fulcrumDossiersDir(root);
  const dossierPath = `.holocron/fulcrum/dossiers/${missionId}.md`;
  const evalArtifactPath = resolve(dossiersDir, `${missionId}.eval.json`);

  try {
    const state = await loadMaterialState(sql, missionId);
    if (state.candidates.length === 0) {
      throw new Error(
        `fulcrum dossier regen: mission ${missionId} has no candidates (fail closed)`
      );
    }
    const fingerprint = fingerprintMaterialState(state);
    const prior = await newestPublishedDossier(sql, missionId);
    const priorFingerprint = prior?.content ? fingerprintFromContent(prior.content) : null;

    if (prior && priorFingerprint === fingerprint) {
      // Non-material change (or none): the prior file and checksum stand.
      const onDisk = resolve(root, prior.file_path ?? dossierPath);
      const bytes = existsSync(onDisk) ? readFileSync(onDisk, 'utf8') : '';
      return {
        ok: true,
        missionId,
        regenerated: false,
        reason: 'unchanged',
        runId: null,
        documentId: prior.id,
        dossierPath: prior.file_path ?? dossierPath,
        checksum: createHash('sha256').update(bytes).digest('hex'),
        materialFingerprint: fingerprint,
        priorFingerprint,
        evalArtifactPath,
      };
    }

    // Material change: real run row → deterministic render → real file → real publish.
    const runId = crypto.randomUUID();
    const insertedRuns = await sql<{ id: string }[]>`
      INSERT INTO mission_runs (
        id,
        template_key, template_version, idempotency_key, owner_scope, goal, args_json,
        status, attempt_count, trace_id, definition_hash, compiler_version,
        registry_snapshot_hash, output_schema_ref, output_schema_version, executor_ref,
        schema_ref, schema_version, compiled_plan_json, budget_policy_json,
        no_cloud_fallback, fleet_manifest_version, fleet_manifest_path, fleet_manifest_hash,
        fleet_manifest_json, role_resolution_json, model_revisions_json, started_at, completed_at
      )
      VALUES (
        ${runId}::uuid,
        'fulcrum-dossier-regen', '1', ${crypto.randomUUID()}, 'rn', ${`fulcrum-dossier-regen:${missionId}`},
        ${sql.json({
          mission_id: missionId,
          trigger: 'fulcrum:regen-dossiers',
          material_fingerprint: fingerprint,
          prior_material_fingerprint: priorFingerprint,
        })},
        'completed', 0, ${`fulcrum-dossier-regen:${crypto.randomUUID()}`}, ${FULCRUM_DOSSIER_SCHEMA},
        'fulcrum-dossier-regen@1', ${FULCRUM_DOSSIER_SCHEMA}, ${FULCRUM_DOSSIER_SCHEMA}, 1,
        'builtin.fulcrum-dossier-regen@1', ${FULCRUM_DOSSIER_SCHEMA}, 1,
        ${sql.json({})}, ${sql.json({})}, true, 'none', '', ${FULCRUM_DOSSIER_SCHEMA},
        ${sql.json({})}, ${sql.json({})}, ${sql.json({})}, now(), now()
      )
      RETURNING id::text AS id
    `;
    if (!insertedRuns[0]?.id) {
      throw new Error('fulcrum dossier regen: mission_runs insert returned no id');
    }

    const markdown = renderFulcrumDossier({ missionId, sourceRunId: runId, fingerprint, state });
    mkdirSync(dossiersDir, { recursive: true });
    writeFileSync(resolve(root, dossierPath), markdown);

    const published = await publishDocumentForRun(sql, {
      sourceRunId: runId,
      title: `Fulcrum dossier ${missionId}`,
      content: markdown,
      category: 'fulcrum-dossier',
      filePath: dossierPath,
      fileType: 'text/markdown',
      idempotencyKey: `fulcrum-dossier-regen:${runId}`,
    });

    // Refresh the eval artifact — only a real regeneration may write 'pass'.
    const checksum = createHash('sha256').update(markdown).digest('hex');
    writeFileSync(
      evalArtifactPath,
      `${JSON.stringify(
        {
          missionId,
          runId,
          documentId: published.documentId,
          dossierPath,
          fingerprint,
          checksum,
          evalStatus: 'pass',
          evaluatedAt: new Date().toISOString(),
        },
        null,
        2
      )}\n`
    );

    return {
      ok: true,
      missionId,
      regenerated: true,
      reason: 'material-change',
      runId,
      documentId: published.documentId,
      dossierPath,
      checksum,
      materialFingerprint: fingerprint,
      priorFingerprint,
      evalArtifactPath,
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export type FulcrumDossierEvalResult = {
  ok: true;
  missionId: string;
  evalStatus: 'pass' | 'failed';
  drift: boolean;
  detail: string;
  artifact: {
    runId: string;
    dossierPath: string;
    fingerprint: string;
    evalStatus: string;
  } | null;
};

/**
 * Honest eval reporting (AC-3): recompute the material fingerprint from LIVE
 * Postgres and fail closed unless every fact the artifact claims still holds —
 * the run exists, the dossier row is the newest published one, the file on disk
 * carries the artifact's fingerprint, and the fingerprint matches live state.
 * A hand-written canned-success artifact cannot pass: live state always wins.
 */
export async function evaluateFulcrumDossierEval(options: {
  missionId: string;
  databaseUrl?: string;
  root?: string;
}): Promise<FulcrumDossierEvalResult> {
  const missionId = options.missionId.trim();
  if (!missionId) {
    throw new Error('fulcrum dossier eval requires missionId');
  }
  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum dossier eval',
  });
  const sql = createSql(databaseUrl);
  const root = options.root ?? process.cwd();
  const evalArtifactPath = resolve(fulcrumDossiersDir(root), `${missionId}.eval.json`);

  try {
    const read = existsSync(evalArtifactPath)
      ? (JSON.parse(readFileSync(evalArtifactPath, 'utf8')) as Record<string, unknown>)
      : null;
    if (!read) {
      return {
        ok: true,
        missionId,
        evalStatus: 'failed',
        drift: false,
        detail: 'no eval artifact exists — nothing has been honestly evaluated',
        artifact: null,
      };
    }
    const artifact = {
      runId: typeof read.runId === 'string' ? read.runId : '',
      dossierPath: typeof read.dossierPath === 'string' ? read.dossierPath : '',
      fingerprint: typeof read.fingerprint === 'string' ? read.fingerprint : '',
      evalStatus: typeof read.evalStatus === 'string' ? read.evalStatus : '',
    };
    const fail = (detail: string, drift = false): FulcrumDossierEvalResult => ({
      ok: true,
      missionId,
      evalStatus: 'failed',
      drift,
      detail,
      artifact,
    });

    const current = await computeMaterialFingerprint(sql, missionId);
    if (artifact.fingerprint !== current) {
      return fail(
        'material fingerprint drift — live state moved after the artifact was written',
        true
      );
    }
    const runRows = await sql<{ id: string }[]>`
      SELECT id::text AS id FROM mission_runs WHERE id = ${artifact.runId}::uuid LIMIT 1
    `;
    if (!runRows[0]) {
      return fail('eval artifact names a run that does not exist in mission_runs');
    }
    const newest = await newestPublishedDossier(sql, missionId);
    if (!newest || newest.file_path !== artifact.dossierPath) {
      return fail('eval artifact does not name the newest published dossier row');
    }
    const absolute = resolve(root, artifact.dossierPath);
    if (!existsSync(absolute)) {
      return fail('the published dossier file is missing on disk');
    }
    const diskFingerprint = fingerprintFromContent(readFileSync(absolute, 'utf8'));
    if (diskFingerprint !== artifact.fingerprint) {
      return fail('the dossier file on disk does not carry the artifact fingerprint');
    }
    return {
      ok: true,
      missionId,
      evalStatus: 'pass',
      drift: false,
      detail: 'eval artifact matches live run, published row, on-disk file, and live state',
      artifact,
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
