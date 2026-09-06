/**
 * FUL-PLAT-015 — the daily brief (UC-GATE-04).
 *
 * generateFulcrumBrief renders the operator's daily intel drop straight from
 * real Postgres ledger state — zero model calls, zero touches. Every section
 * is a real read:
 *
 *   Movers              ← candidates whose latest belief score moved (two
 *                         score rows, different score), with the newest claim
 *                         responsible.
 *   Seed pool           ← every eligible candidate (raw/developing/contender),
 *                         the whole pool stays visible.
 *   Discovery wildcard  ← unscored active candidates (no belief_scores row —
 *                         discovery material awaiting its first score).
 *   Nominations         ← the EVoI ranking (scoreFulcrumCandidates — the REAL
 *                         FUL-PLAT-013 pure scorer) capped at three, with at
 *                         least one discovery wildcard forced in.
 *   Retired this cycle  ← stage='retired' candidates with their cited reason.
 *   Loop health         ← per-role availability (roleAvailabilitySnapshot over
 *                         inference_telemetry), the stored cadence turn, and
 *                         the stored no_cloud_fallback policy of the latest
 *                         fulcrum run.
 *
 * Publication: one mission_runs row (template fulcrum-brief, completed,
 * role/model NULL = zero model calls) + the REAL publishDocumentForRun
 * (documents row, idempotency mission-run:<runId>) + the file surface
 * .holocron/fulcrum/briefs/{YYYY-MM-DD}.md with a latest.md pointer.
 *
 * Dossier link (AC-1): the newest published 'fulcrum-dossier' documents row
 * scoped to the mission (documents ⋈ mission_runs.args_json.mission_id); the
 * link is emitted only when the referenced file is readable on disk.
 * Regeneration of the dossier itself is FUL-PLAT-016.
 *
 * Mutation model: generation and every file read write ZERO touches rows —
 * only POST /api/missions/:id/touches mutates the ack state (see
 * recordMissionTouchFromHttp in src/http/missions.ts).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createSql, type Sql } from '../db/client.ts';
import { resolveHolocronNonprodDatabaseUrl } from '../db/connection.ts';
import { roleAvailabilitySnapshot } from '../inference/telemetry.ts';
import { publishDocumentForRun } from '../mission/document-publish.ts';
import { loadCadenceState, previewNextCadenceMode } from './cadence.ts';
import { type FulcrumCandidateSelectorInput, scoreFulcrumCandidates } from './selector.ts';

/** Frozen brief surface — recorded on the run row and in the document. */
export const FULCRUM_BRIEF_SCHEMA = 'fulcrum.brief@1';

/** The five sections the sprint gate requires to be non-empty. */
export const FULCRUM_BRIEF_REQUIRED_SECTIONS = [
  'Movers',
  'Seed pool',
  'Discovery wildcard',
  'Retired this cycle',
  'Loop health',
] as const;

/** Nominations are capped at three (UC-GATE-04). */
export const FULCRUM_BRIEF_NOMINATIONS_CAP = 3;

/** The Fulcrum inference roles reported in Loop health (fulcrum-roles.json). */
export const FULCRUM_BRIEF_ROLES = ['divergent', 'convergent', 'embed'] as const;

export type FulcrumBriefNomination = {
  candidateId: string;
  title: string;
  evoiScore: number;
  discoveryWildcard: boolean;
};

export type FulcrumBriefResult = {
  ok: true;
  briefId: string;
  runId: string;
  missionId: string;
  date: string;
  briefPath: string;
  latestPath: string;
  markdown: string;
  nominations: FulcrumBriefNomination[];
  dossierLink: string | null;
  sectionLineCounts: Record<string, number>;
};

type CandidateRow = {
  id: string;
  stage: string;
  title: string;
  niche_key: string | null;
  metadata_json: unknown;
  updated_at: Date;
};

type ScoreRow = {
  candidate_id: string;
  score: number | null;
  components_json: unknown;
  created_at: Date;
  rn: number;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function componentCount(componentsJson: unknown): number {
  return Object.keys(asRecord(componentsJson)).length;
}

function titleOf(row: CandidateRow): string {
  const title = typeof row.title === 'string' && row.title.trim().length > 0 ? row.title : '';
  return title || row.id;
}

/**
 * Reconsider set (FUL-PLAT-020, CAP-PUBLISH-01): retired candidates whose
 * latest belief score now strictly beats their niche's leader (highest-scoring
 * non-retired, non-killed candidate; niche = niche_key ?? missionId). Mirrors
 * rescore.ts's leader-comparison read exactly, computed here READ-ONLY from
 * the same candidates/recentScores the brief already loaded — no new query,
 * no write, no touch to rescore.ts (out of this task's scope).
 */
function computeFulcrumReconsiderSet(
  missionId: string,
  candidates: readonly CandidateRow[],
  recentScores: Map<string, ScoreRow[]>
): CandidateRow[] {
  const latestScoreOf = (id: string): number | null => {
    const latest = (recentScores.get(id) ?? []).find((row) => row.rn === 1);
    return latest?.score ?? null;
  };
  const nicheKeyOf = (row: CandidateRow) => row.niche_key ?? missionId;

  const leaderByNiche = new Map<string, { candidateId: string; score: number }>();
  for (const row of candidates) {
    if (row.stage === 'retired' || row.stage === 'killed') continue;
    const score = latestScoreOf(row.id);
    if (score === null) continue;
    const nicheKey = nicheKeyOf(row);
    const current = leaderByNiche.get(nicheKey);
    if (current === undefined || score > current.score) {
      leaderByNiche.set(nicheKey, { candidateId: row.id, score });
    }
  }

  const reconsidered: CandidateRow[] = [];
  for (const row of candidates) {
    if (row.stage !== 'retired') continue;
    const score = latestScoreOf(row.id);
    if (score === null) continue;
    const leader = leaderByNiche.get(nicheKeyOf(row));
    if (leader === undefined) continue;
    if (score > leader.score) reconsidered.push(row);
  }
  return reconsidered;
}

function daysSince(timestamp: Date, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - timestamp.getTime()) / 86_400_000));
}

function utcDateStamp(now: Date): string {
  return now.toISOString().slice(0, 10);
}

async function loadCandidates(sql: Sql, missionId: string): Promise<CandidateRow[]> {
  return sql<CandidateRow[]>`
    SELECT id::text AS id, stage, title, niche_key, metadata_json, updated_at
    FROM candidates
    WHERE mission_id = ${missionId}
    ORDER BY id ASC
  `;
}

/** Latest two belief scores per candidate (rn 1 = latest). */
async function loadRecentScores(sql: Sql, missionId: string): Promise<Map<string, ScoreRow[]>> {
  const rows = await sql<ScoreRow[]>`
    SELECT ranked.candidate_id, ranked.score, ranked.components_json, ranked.created_at, ranked.rn::int AS rn
    FROM (
      SELECT b.candidate_id::text AS candidate_id, b.score, b.components_json, b.created_at,
             row_number() OVER (PARTITION BY b.candidate_id ORDER BY b.created_at DESC, b.id DESC) AS rn
      FROM belief_scores b
      INNER JOIN candidates c ON c.id::text = b.candidate_id
      WHERE c.mission_id = ${missionId}
    ) ranked
    WHERE ranked.rn <= 2
  `;
  const byCandidate = new Map<string, ScoreRow[]>();
  for (const row of rows) {
    const list = byCandidate.get(row.candidate_id) ?? [];
    list.push(row);
    byCandidate.set(row.candidate_id, list);
  }
  return byCandidate;
}

/** Newest claim per candidate — the claim that moved the score. */
async function loadNewestClaims(
  sql: Sql,
  missionId: string
): Promise<Map<string, { claimText: string; status: string }>> {
  const rows = await sql<{ candidate_id: string; claim_text: string; status: string }[]>`
    SELECT DISTINCT ON (cl.candidate_id::text)
      cl.candidate_id::text AS candidate_id, cl.claim_text, cl.status
    FROM claims cl
    INNER JOIN candidates c ON c.id::text = cl.candidate_id
    WHERE c.mission_id = ${missionId}
    ORDER BY cl.candidate_id, cl.created_at DESC, cl.id DESC
  `;
  return new Map(
    rows.map((row) => [row.candidate_id, { claimText: row.claim_text, status: row.status }])
  );
}

async function loadBoostCounts(sql: Sql, missionId: string): Promise<Map<string, number>> {
  const rows = await sql<{ ref_id: string; n: number }[]>`
    SELECT ref_id, count(*)::int AS n
    FROM touches
    WHERE mission_id = ${missionId}
      AND touch_type = 'verdict'
      AND source = 'boost'
      AND ref_id IS NOT NULL
    GROUP BY ref_id
  `;
  return new Map(rows.map((row) => [row.ref_id, Number(row.n)]));
}

/** Newest published dossier document row scoped to this mission. */
async function loadPublishedDossier(
  sql: Sql,
  missionId: string
): Promise<{ documentId: string; filePath: string } | null> {
  const rows = await sql<{ id: string; file_path: string | null }[]>`
    SELECT d.id::text AS id, d.file_path
    FROM documents d
    INNER JOIN mission_runs r ON r.id::text = d.source_run_id::text
    WHERE r.args_json->>'mission_id' = ${missionId}
      AND d.category = 'fulcrum-dossier'
      AND d.status = 'published'
      AND d.file_path IS NOT NULL
    ORDER BY d.published_at DESC, d.id DESC
    LIMIT 1
  `;
  const row = rows[0];
  return row?.file_path ? { documentId: row.id, filePath: row.file_path } : null;
}

/** The stored no_cloud_fallback policy of the latest fulcrum run (router truth). */
async function loadCloudFallbackPolicy(sql: Sql, missionId: string): Promise<boolean | null> {
  const rows = await sql<{ no_cloud_fallback: boolean }[]>`
    SELECT no_cloud_fallback
    FROM mission_runs
    WHERE args_json->>'mission_id' = ${missionId} AND template_key LIKE 'fulcrum%'
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `;
  return rows[0]?.no_cloud_fallback ?? null;
}

/**
 * Generate the daily brief for a mission from real ledger state.
 * Reads never mutate the touch ledger — ack is POST-only.
 */
export async function generateFulcrumBrief(options?: {
  missionId?: string;
  databaseUrl?: string;
  /** Override the brief output directory (tests). Default: <cwd>/.holocron/fulcrum/briefs. */
  briefsDir?: string;
  /** Root used to resolve the dossier link for readability checks. Default: cwd. */
  dossierRoot?: string;
  now?: Date;
}): Promise<FulcrumBriefResult> {
  const missionId = options?.missionId?.trim();
  if (!missionId) {
    throw new Error('fulcrum brief requires missionId (holo fulcrum:brief <mission-id>)');
  }

  const databaseUrl = resolveHolocronNonprodDatabaseUrl({
    databaseUrl: options?.databaseUrl,
    context: 'fulcrum brief',
  });
  const sql = createSql(databaseUrl);
  const now = options?.now ?? new Date();
  const date = utcDateStamp(now);
  const briefsDir = options?.briefsDir ?? resolve(process.cwd(), '.holocron/fulcrum/briefs');
  const dossierRoot = options?.dossierRoot ?? process.cwd();

  try {
    const candidates = await loadCandidates(sql, missionId);
    if (candidates.length === 0) {
      throw new Error(`fulcrum brief: mission ${missionId} has no candidates (fail closed)`);
    }
    const [recentScores, newestClaims, boostCounts] = await Promise.all([
      loadRecentScores(sql, missionId),
      loadNewestClaims(sql, missionId),
      loadBoostCounts(sql, missionId),
    ]);

    const nowMs = now.getTime();
    const active = candidates.filter((row) =>
      ['raw', 'developing', 'contender'].includes(row.stage)
    );
    const retiredRows = candidates.filter((row) => row.stage === 'retired');

    // --- Movers ------------------------------------------------------------
    const moverLines: string[] = [];
    for (const row of active) {
      const scores = recentScores.get(row.id) ?? [];
      const latest = scores.find((s) => s.rn === 1);
      const previous = scores.find((s) => s.rn === 2);
      if (!latest || !previous) continue;
      if (latest.score === null || previous.score === null) continue;
      if (latest.score === previous.score) continue;
      const claim = newestClaims.get(row.id);
      moverLines.push(`- ${titleOf(row)} (${row.id}) — score ${previous.score} → ${latest.score}`);
      if (claim) {
        moverLines.push(`  - claim: "${claim.claimText}" (${claim.status})`);
      }
    }

    // --- Seed pool ---------------------------------------------------------
    const poolLines = active.map(
      (row) =>
        `- ${titleOf(row)} (${row.id}) — stage ${row.stage}, components ${componentCount(
          (recentScores.get(row.id) ?? []).find((s) => s.rn === 1)?.components_json
        )}`
    );

    // --- Discovery wildcard ------------------------------------------------
    const wildcardRows = active.filter((row) => (recentScores.get(row.id) ?? []).length === 0);
    const wildcardLines = wildcardRows.map(
      (row) => `- ${titleOf(row)} (${row.id}) — first score pending (Discovery wildcard)`
    );

    // --- Nominations: EVoI ranking, capped, wildcard forced in -------------
    const selectorInputs: FulcrumCandidateSelectorInput[] = active.map((row) => {
      const scores = recentScores.get(row.id) ?? [];
      const latest = scores.find((s) => s.rn === 1);
      const candidateAgeDays = daysSince(row.updated_at, nowMs);
      return {
        candidateId: row.id,
        nicheKey: row.niche_key,
        candidateAgeDays,
        latestComponentCount: componentCount(latest?.components_json),
        latestScoreAgeDays: latest ? daysSince(latest.created_at, nowMs) : candidateAgeDays,
        openChallengeQuestions: 0,
        boostCount: boostCounts.get(row.id) ?? 0,
      };
    });
    const ranking = scoreFulcrumCandidates(selectorInputs);
    const byId = new Map(active.map((row) => [row.id, row]));
    const wildcardIds = new Set(wildcardRows.map((row) => row.id));
    const nominations: FulcrumBriefNomination[] = [];
    const picked = new Set<string>();
    const pushNomination = (candidateId: string, evoiScore: number): void => {
      const row = byId.get(candidateId);
      if (!row || picked.has(candidateId)) return;
      picked.add(candidateId);
      nominations.push({
        candidateId,
        title: titleOf(row),
        evoiScore,
        discoveryWildcard: wildcardIds.has(candidateId),
      });
    };
    const bestWildcard = ranking.find((entry) => wildcardIds.has(entry.candidateId));
    if (bestWildcard) pushNomination(bestWildcard.candidateId, bestWildcard.evoiScore);
    for (const entry of ranking) {
      if (nominations.length >= FULCRUM_BRIEF_NOMINATIONS_CAP) break;
      pushNomination(entry.candidateId, entry.evoiScore);
    }
    const nominationLines = nominations.map(
      (nomination) =>
        `- ${nomination.title} (${nomination.candidateId}) — evoi ${nomination.evoiScore}` +
        (nomination.discoveryWildcard ? ' — Discovery wildcard' : '')
    );

    // --- Reconsider (FUL-PLAT-020) — only when the set is non-empty ---------
    const reconsiderCandidates = computeFulcrumReconsiderSet(missionId, candidates, recentScores);
    const reconsiderLines = reconsiderCandidates.map((row) => `- ${titleOf(row)} (${row.id})`);

    // --- Retired this cycle -------------------------------------------------
    const retiredLines = retiredRows.map((row) => {
      const metadata = asRecord(row.metadata_json);
      const reason =
        typeof metadata.retired_reason === 'string' && metadata.retired_reason.trim().length > 0
          ? metadata.retired_reason
          : typeof metadata.closeout_claim_id === 'string'
            ? `closeout claim ${metadata.closeout_claim_id}`
            : 'no cited reason recorded';
      return `- ${titleOf(row)} (${row.id}) — ${reason}`;
    });

    // --- Loop health ---------------------------------------------------------
    const [roleHealth, cadenceState, noCloudFallback] = await Promise.all([
      roleAvailabilitySnapshot({ roles: [...FULCRUM_BRIEF_ROLES], databaseUrl }),
      loadCadenceState(sql, missionId),
      loadCloudFallbackPolicy(sql, missionId),
    ]);
    const loopLines: string[] = roleHealth.map(
      (role) =>
        `- ${role.role}: ${role.available ? 'available' : 'unavailable'} (${role.status})` +
        (role.endpoint ? ` — ${role.endpoint}` : '')
    );
    loopLines.push(
      `- Cadence: turn ${cadenceState.turnCount}, next mode ${await previewNextCadenceMode(sql, missionId)}`
    );
    loopLines.push(
      noCloudFallback === false
        ? '- Cloud fallback: enabled (stored no_cloud_fallback=false)'
        : '- Cloud fallback: disabled'
    );

    // --- Dossier link (fail-closed: only when the file is readable) ---------
    const dossier = await loadPublishedDossier(sql, missionId);
    let dossierLink: string | null = null;
    let dossierLine = '- Dossier: (none published — no readable regenerated dossier)';
    if (dossier) {
      const absolute = resolve(dossierRoot, dossier.filePath);
      if (existsSync(absolute)) {
        readFileSync(absolute, 'utf8'); // readable proof — throws if unreadable
        dossierLink = dossier.filePath;
        dossierLine = `- Dossier: ${dossier.filePath}`;
      } else {
        dossierLine = `- Dossier: (published row ${dossier.documentId} missing on disk: ${dossier.filePath})`;
      }
    }

    const sectionBodies: Array<[string, string[]]> = [
      ['Movers', moverLines.length > 0 ? moverLines : ['- (no score movement this cycle)']],
      ['Seed pool', poolLines.length > 0 ? poolLines : ['- (seed pool empty)']],
      [
        'Discovery wildcard',
        wildcardLines.length > 0
          ? wildcardLines
          : ['- (no unscored discovery candidates this cycle)'],
      ],
      ['Nominations', nominationLines.length > 0 ? nominationLines : ['- (no nominations)']],
      [
        'Retired this cycle',
        retiredLines.length > 0 ? retiredLines : ['- (nothing retired this cycle)'],
      ],
      ['Loop health', loopLines],
    ];
    if (reconsiderCandidates.length > 0) {
      sectionBodies.push(['Reconsider', reconsiderLines]);
    }

    const markdown = [
      `# Fulcrum daily brief — ${missionId} (${date})`,
      '',
      `Schema: ${FULCRUM_BRIEF_SCHEMA}`,
      `Mission: ${missionId}`,
      '',
      ...sectionBodies.flatMap(([heading, lines]) => [`## ${heading}`, ...lines, '']),
      dossierLine,
      '',
    ].join('\n');

    const sectionLineCounts = Object.fromEntries(
      sectionBodies.map(([heading, lines]) => [heading, lines.length])
    );

    // --- Persist: one completed fulcrum-brief run + the REAL document publish
    const traceId = `fulcrum-brief:${crypto.randomUUID()}`;
    const runId = crypto.randomUUID();
    await sql.begin(async (tx) => {
      const insertedRuns = await tx<{ id: string }[]>`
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
          'fulcrum-brief', '1', ${crypto.randomUUID()}, 'rn', ${`fulcrum-brief:${missionId}`},
          ${tx.json({ mission_id: missionId, trigger: 'fulcrum:brief', schema: FULCRUM_BRIEF_SCHEMA } as never)},
          'completed', 0, ${traceId}, ${FULCRUM_BRIEF_SCHEMA}, 'fulcrum-brief@1',
          ${FULCRUM_BRIEF_SCHEMA}, ${FULCRUM_BRIEF_SCHEMA}, 1, 'builtin.fulcrum-brief@1',
          ${FULCRUM_BRIEF_SCHEMA}, 1, ${tx.json({} as never)}, ${tx.json({} as never)}, true,
          'none', '', ${FULCRUM_BRIEF_SCHEMA}, ${tx.json({} as never)},
          ${tx.json({ roles: [...FULCRUM_BRIEF_ROLES], reason: 'brief rendering makes zero model calls' } as never)},
          ${tx.json({} as never)}, now(), now()
        )
        RETURNING id::text AS id
      `;
      if (!insertedRuns[0]?.id) {
        throw new Error('fulcrum brief: mission_runs insert returned no id');
      }
    });

    const briefPath = resolve(briefsDir, `${date}.md`);
    const latestPath = resolve(briefsDir, 'latest.md');
    mkdirSync(briefsDir, { recursive: true });
    writeFileSync(briefPath, markdown);
    writeFileSync(latestPath, markdown);

    const published = await publishDocumentForRun(sql, {
      sourceRunId: runId,
      title: `Fulcrum daily brief ${missionId} ${date}`,
      content: markdown,
      category: 'fulcrum-brief',
      filePath: briefPath,
      fileType: 'text/markdown',
      idempotencyKey: `mission-run:${runId}`,
    });

    return {
      ok: true,
      briefId: published.documentId,
      runId,
      missionId,
      date,
      briefPath,
      latestPath,
      markdown,
      nominations,
      dossierLink,
      sectionLineCounts,
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
