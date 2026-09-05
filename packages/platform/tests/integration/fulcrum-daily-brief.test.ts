/**
 * FUL-PLAT-015 — the daily brief: five sections, capped nominations, at least
 * one discovery wildcard, dossier link, and touch-ceiling ack semantics
 * (integration, real Postgres holocron_nonprod + real Hono HTTP surface + real
 * filesystem .holocron/fulcrum/briefs).
 *
 * TDD red_first: this file exists BEFORE the brief renderer / touch endpoint.
 *   RED   = every AC fails a clean precondition assertion because
 *           src/fulcrum/brief-renderer.ts does not exist yet (and missions.ts
 *           registers no /api/missions/:id/touches route) — never an import
 *           error, never an environment/setup error.
 *   GREEN = generateFulcrumBrief (the real brief-generation surface, thin-wrapped
 *           by `holo fulcrum:brief`) plus the real POST /api/missions/:id/touches
 *           route turn every assertion below true.
 *
 * Contract (REQUIREMENT-CONTRACT v1) — fixture `brief_inputs`:
 *   4 eligible candidates, 1 discovery wildcard (an unscored active candidate),
 *   1 retired candidate, loop-health telemetry rows, a published dossier
 *   (documents row via the REAL publishDocumentForRun + readable dossier file),
 *   and 0 initial brief_ack touches.
 *
 * Brief surface (SPRINT.md gate step 2): .holocron/fulcrum/briefs/{YYYY-MM-DD}.md
 * plus a latest.md pointer; sections Movers, Seed pool, Discovery wildcard,
 * Retired this cycle, Loop health; at most three nominations; the whole seed
 * pool stays visible; reading the brief creates ZERO touch rows; only
 * POST /api/missions/:id/touches writes touch_type='brief_ack' (capped at one
 * row per brief through stored rows).
 *
 * Run (per AC):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t 'AC-1'
 */

import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import { requirePlatformIt } from './helpers/require-platform-it.ts';

requirePlatformIt('FUL-PLAT-015 fulcrum-daily-brief');

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const DB_URL = process.env.DATABASE_URL?.trim() || 'postgres://127.0.0.1:5432/holocron_nonprod';
const TIMEOUT = 180_000;

// Fail fast with the remediation instead of a confusing "relation does not exist":
// this suite (like every Fulcrum IT suite) must run against holocron_nonprod.
if (!DB_URL.includes('/holocron_nonprod')) {
  throw new Error(
    'FUL-PLAT-015 requires the holocron_nonprod database — set DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod'
  );
}

const HERE = import.meta.dirname;
const ROOT = resolve(HERE, '../../../..');
const EVIDENCE_DIR = resolve(ROOT, '.tmp/FUL-PLAT-015');
const BRIEF_RENDERER_TS = resolve(HERE, '../../src/fulcrum/brief-renderer.ts');
const MISSIONS_TS = resolve(HERE, '../../src/http/missions.ts');
const HONO_APP_TS = resolve(HERE, '../../src/http/hono-app.ts');
const HOLO_TS = resolve(HERE, '../../src/cli/holo.ts');

const FULCRUM_ROLES = ['divergent', 'convergent', 'embed'] as const;
const REQUIRED_SECTIONS = [
  'Movers',
  'Seed pool',
  'Discovery wildcard',
  'Retired this cycle',
  'Loop health',
] as const;

/** Scoped keys for the REAL app surface (mirrors mission-engine-red.test.ts). */
const RN_KEY = 'rn-test-brief';
const CONTROL_KEY = 'ctl-test-brief';

const state = {
  /** Brief renderer absent at RED — drives clean assertion failures, not errors. */
  missingModules: [] as string[],
  touchRouteMissing: true,
};

beforeAll(() => {
  if (!PLATFORM_IT) {
    throw new Error('FUL-PLAT-015 requires PLATFORM_IT=1 (no mocks / no skip)');
  }
  if (!existsSync(BRIEF_RENDERER_TS)) state.missingModules.push('src/fulcrum/brief-renderer.ts');
  // The real app must register the mutation-only ack route (AC-3's named surface).
  if (existsSync(HONO_APP_TS)) {
    const app = readFileSync(HONO_APP_TS, 'utf8');
    const missions = existsSync(MISSIONS_TS) ? readFileSync(MISSIONS_TS, 'utf8') : '';
    if (app.includes("app.post('/api/missions/:id/touches'") && missions.includes('brief_ack')) {
      state.touchRouteMissing = false;
    }
  }
});

function requireBriefTree(): void {
  expect(
    state.missingModules,
    'FUL-PLAT-015 brief-renderer module must exist before AC assertions'
  ).toEqual([]);
}

async function loadBrief() {
  requireBriefTree();
  return import(BRIEF_RENDERER_TS);
}

/** The locked flow's declared artifact directory (run_flow fingerprints the log path). */
const FLOW_ARTIFACT_DIR = resolve(
  ROOT,
  '.spec/prds/fulcrum/tasks/sprint-02-wake-to-a-resilient-evidence-brief/e2e-evidence'
);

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

/** The REAL Hono app (production route registration), driven in-process. */
async function loadRealApp() {
  const mod = (await import(HONO_APP_TS)) as {
    createHonoApp: (o?: { keys?: { rn: string; mcp: string; control: string } }) => {
      request: (input: string, init?: RequestInit) => Response | Promise<Response>;
    };
  };
  return mod.createHonoApp({ keys: { rn: RN_KEY, mcp: 'mcp-test-brief', control: CONTROL_KEY } });
}

async function callApp(
  app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> },
  method: string,
  path: string,
  options?: { key?: string; body?: unknown }
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options?.key) headers.Authorization = `Bearer ${options.key}`;
  const res = await app.request(path, {
    method,
    headers,
    body: method === 'GET' ? undefined : JSON.stringify(options?.body ?? {}),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

/* ---------------------------------------------------------------------------
 * Fixture: brief_inputs — real Postgres rows through the platform schema.
 * ------------------------------------------------------------------------- */

type SeededBrief = {
  missionId: string;
  moverCandidateId: string;
  wildcardCandidateId: string;
  retiredCandidateId: string;
  eligibleIds: string[];
  briefRunId: string;
  dossierPath: string;
};

/**
 * Insert one completed fulcrum mission_runs row for the mission (the join key
 * that scopes published documents to the mission).
 */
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
  if (!id) throw new Error(`brief fixture: ${template} mission_runs insert returned no id`);
  return id;
}

async function insertCandidate(
  db: Sql,
  missionId: string,
  stage: string,
  title: string,
  metadata: Record<string, unknown> = {}
): Promise<string> {
  const rows = await db<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question, metadata_json)
    VALUES (${missionId}, ${stage}, ${title}, 'Does the evidence base survive scrutiny?', ${db.json(
      metadata
    )})
    RETURNING id::text AS id
  `;
  const id = rows[0]?.id;
  if (!id) throw new Error('brief fixture: candidates insert returned no id');
  return id;
}

async function insertBeliefScore(
  db: Sql,
  candidateId: string,
  score: number,
  components: Record<string, unknown>,
  daysAgo: number
): Promise<void> {
  await db`
    INSERT INTO belief_scores (candidate_id, weight_version, domain_tier_version, score, components_json, created_at)
    VALUES (${candidateId}::uuid, 1, 1, ${score}, ${db.json(components)}, now() - ${`${daysAgo * 86_400} seconds`}::interval)
  `;
}

async function seedBriefInputs(db: Sql, label: string): Promise<SeededBrief> {
  const missionId = `ful-brief-${label}-${process.pid}-${randomUUID()}`;

  // The brief run fixture row scopes the published dossier to this mission.
  const briefRunId = await insertFulcrumRun(db, missionId, 'fulcrum-cycle');

  // Loop-health telemetry: one real inference_telemetry row per Fulcrum role.
  const endpoints: Record<string, string> = {
    divergent: 'https://inference1.tail011a51.ts.net:8003/v1',
    convergent: 'https://inference2.tail011a51.ts.net:8003/v1',
    embed: 'https://inference1.tail011a51.ts.net:8003/v1',
  };
  for (const role of FULCRUM_ROLES) {
    await db`
      INSERT INTO inference_telemetry (run_id, role, provider, endpoint, model_id, wall_ms, status)
      VALUES (${briefRunId}::uuid, ${role}, 'fleet', ${endpoints[role]}, ${`fixture-${role}`}, 10, 'success')
    `;
  }

  // 4 eligible candidates (raw/developing/contender), 1 retired.
  const mover = await insertCandidate(db, missionId, 'contender', `mover candidate (${label})`, {
    niche: 'dev-revenue',
  });
  const quiet = await insertCandidate(db, missionId, 'developing', `steady candidate (${label})`);
  const wildcard = await insertCandidate(db, missionId, 'raw', `discovery wildcard (${label})`);
  const fourth = await insertCandidate(db, missionId, 'developing', `fourth candidate (${label})`);
  const retired = await insertCandidate(db, missionId, 'retired', `retired candidate (${label})`, {
    retired_reason: 'killed by operator verdict — closeout claim cites the disconfirming artifact',
  });

  // Mover: two belief scores that moved (0.42 → 0.71) + the claim responsible.
  await insertBeliefScore(db, mover, 0.42, { demand: { weight: 0.6 } }, 3);
  await insertBeliefScore(db, mover, 0.71, { demand: {}, reach: {}, moat: {} }, 0);
  const normalizedText = `FULCRUM-IT brief fixture source ${missionId} — demand signal extract.`;
  const contentHash = createHash('sha256').update(normalizedText).digest('hex');
  const src = await db<{ id: string }[]>`
    INSERT INTO sources (source_kind, title, url, normalized_text, retrieved_at, source_domain, provenance_group, self_sourced, content_hash, metadata_json)
    VALUES (
      'web', ${`mover source (${label})`}, ${`https://sec.gov/example/${randomUUID().slice(0, 8)}`},
      ${normalizedText}, now(), 'sec.gov', 'web', false, ${contentHash}, ${db.json({ fulcrum_it: 'true' })}
    )
    RETURNING id::text AS id
  `;
  const sourceId = src[0]?.id;
  if (!sourceId) throw new Error('brief fixture: sources insert returned no id');
  await db`
    INSERT INTO claims (source_id, claim_text, claim_category, candidate_id, component, polarity, status, quote_text, metadata_json)
    VALUES (
      ${sourceId}::uuid, 'Demand signals moved the score upward (fixture).', 'support', ${mover}::uuid,
      'demand', 'support', 'admitted', ${normalizedText}, ${db.json({ fulcrum_it: 'true' })}
    )
  `;

  // Steady candidates: exactly one score each (no move, but scored).
  await insertBeliefScore(db, quiet, 0.5, { demand: {}, reach: {} }, 2);
  await insertBeliefScore(db, fourth, 0.3, { demand: {} }, 1);
  // The wildcard stays unscored — that is what makes it discovery material.

  // Published dossier: real file on disk + real documents row through
  // publishDocumentForRun (the product publish surface, FUL-PLAT-016 regenerates).
  const dossierPath = `.holocron/fulcrum/dossiers/${mover}.md`;
  const dossierAbsolute = resolve(ROOT, dossierPath);
  mkdirSync(resolve(dossierAbsolute, '..'), { recursive: true });
  writeFileSync(
    dossierAbsolute,
    `# Dossier ${mover}\n\nFixture dossier for ${missionId} — full evidence chain lives here.\n`
  );
  const { publishDocumentForRun } = await import('../../src/mission/document-publish.ts');
  await publishDocumentForRun(db, {
    sourceRunId: briefRunId,
    title: `Fulcrum dossier ${mover}`,
    content: `# Dossier ${mover}\n`,
    category: 'fulcrum-dossier',
    filePath: dossierPath,
    fileType: 'text/markdown',
    idempotencyKey: `fixture-dossier:${briefRunId}`,
  });

  return {
    missionId,
    moverCandidateId: mover,
    wildcardCandidateId: wildcard,
    retiredCandidateId: retired,
    eligibleIds: [mover, quiet, wildcard, fourth],
    briefRunId,
    dossierPath,
  };
}

async function countTouches(db: Sql, missionId: string, touchType: string): Promise<number> {
  const rows = await db<{ n: number }[]>`
    SELECT count(*)::int AS n FROM touches
    WHERE mission_id = ${missionId} AND touch_type = ${touchType}
  `;
  return Number(rows[0]?.n ?? -1);
}

/* ---------------------------------------------------------------------------
 * Brief markdown parsing helpers (assertions read the REAL file surface).
 * ------------------------------------------------------------------------- */

function readBriefFile(path: string): string {
  expect(existsSync(path), `brief file must exist on disk: ${path}`).toBe(true);
  return readFileSync(path, 'utf8');
}

function sectionBody(markdown: string, heading: string): string {
  const marker = `## ${heading}\n`;
  const start = markdown.indexOf(marker);
  if (start === -1) return '';
  const rest = markdown.slice(start + marker.length);
  const next = rest.indexOf('\n## ');
  return next === -1 ? rest : rest.slice(0, next);
}

function dataLines(body: string): string[] {
  return body
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && line !== '---');
}

/* ---------------------------------------------------------------------------
 * ACs
 * ------------------------------------------------------------------------- */

describe('FUL-PLAT-015: daily brief generation + touch-ceiling ack (real Postgres + real HTTP + real files)', () => {
  it('AC-1: the generated brief contains the five required non-empty sections and links to a readable published dossier', {
    timeout: TIMEOUT,
  }, async () => {
    requireBriefTree();
    const brief = await loadBrief();
    const db = createSql(DB_URL);
    const briefsDir = mkdtempSync(resolve(tmpdir(), 'ful015-ac1-'));

    try {
      const seeded = await seedBriefInputs(db, 'ac1');
      expect(await countTouches(db, seeded.missionId, 'brief_ack')).toBe(0);

      // Generate from the REAL platform (real Postgres reads, real file writes).
      const result = await brief.generateFulcrumBrief({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        briefsDir,
        dossierRoot: ROOT,
      });
      expect(result.ok).toBe(true);

      const markdown = readBriefFile(result.latestPath);
      const dated = readBriefFile(result.briefPath);
      expect(dated).toBe(markdown);

      // must_observe 1: all 5 required section headings, each with ≥1 data line.
      for (const heading of REQUIRED_SECTIONS) {
        const body = sectionBody(markdown, heading);
        expect(
          dataLines(body).length,
          `section ${heading} must have at least 1 data line`
        ).toBeGreaterThanOrEqual(1);
      }

      // must_observe 3: the dossier link names exactly 1 readable file.
      const linkLines = markdown
        .split('\n')
        .filter(
          (line) => line.includes('Dossier:') && line.includes('.holocron/fulcrum/dossiers/')
        );
      expect(linkLines).toHaveLength(1);
      const linkedPath = (linkLines[0].match(
        /(\.holocron\/fulcrum\/dossiers\/[A-Za-z0-9-]+\.md)/
      ) ?? [])[1];
      expect(linkedPath).toBeTruthy();
      expect(existsSync(resolve(ROOT, linkedPath as string))).toBe(true);
      expect(() => readFileSync(resolve(ROOT, linkedPath as string), 'utf8')).not.toThrow();

      // The dossier link must point at a real candidate of THIS mission.
      expect(seeded.eligibleIds).toContain(linkedPath?.split('/').pop()?.replace(/\.md$/, ''));

      // NEGATIVE CONTROL: remove the live dossier row → the regenerated brief
      // no longer contains a valid dossier link.
      await db`DELETE FROM documents WHERE source_run_id = ${seeded.briefRunId}::uuid AND category = 'fulcrum-dossier'`;
      const regenerated = await brief.generateFulcrumBrief({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        briefsDir,
        dossierRoot: ROOT,
      });
      const after = readBriefFile(regenerated.latestPath);
      expect(
        after
          .split('\n')
          .filter((l) => l.includes('Dossier:') && l.includes('.holocron/fulcrum/dossiers/'))
      ).toHaveLength(0);

      writeArtifact(
        'AC-1-seeded-artifact.md',
        `<!-- seeded brief for ${seeded.missionId} (negative control follows) -->\n${markdown}\n<!-- after negative control -->\n${after}`
      );
      writeArtifact('AC-1-seeded-artifact.json', {
        missionId: seeded.missionId,
        briefId: result.briefId,
        briefRunId: result.runId,
        briefPath: result.briefPath,
        latestPath: result.latestPath,
        dossierLink: linkedPath,
        sections: Object.fromEntries(
          REQUIRED_SECTIONS.map((h) => [h, dataLines(sectionBody(markdown, h)).length])
        ),
      });
    } finally {
      rmSync(briefsDir, { recursive: true, force: true });
      await db.end({ timeout: 5 });
    }
  });

  it('AC-2: the brief shows at most three nominations, at least one Discovery wildcard, and the seed pool stays visible', {
    timeout: TIMEOUT,
  }, async () => {
    requireBriefTree();
    const brief = await loadBrief();
    const db = createSql(DB_URL);
    const briefsDir = mkdtempSync(resolve(tmpdir(), 'ful015-ac2-'));

    try {
      const seeded = await seedBriefInputs(db, 'ac2');

      // must_observe 3 (seed pool non-empty BEFORE the cycle): 4 eligible rows.
      const poolBefore = await db<{ n: number }[]>`
        SELECT count(*)::int AS n FROM candidates
        WHERE mission_id = ${seeded.missionId} AND stage IN ('raw', 'developing', 'contender')
      `;
      expect(Number(poolBefore[0]?.n)).toBe(4);

      const result = await brief.generateFulcrumBrief({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        briefsDir,
        dossierRoot: ROOT,
      });
      const markdown = readBriefFile(result.latestPath);

      // must_observe 1: no more than 3 nominations (4 eligible → still 3).
      const nominations = dataLines(sectionBody(markdown, 'Nominations'));
      expect(nominations.length, 'nominations must be capped at 3').toBeLessThanOrEqual(3);
      expect(nominations.length, 'with 4 eligible candidates the brief emits exactly 3').toBe(3);

      // must_observe 2: at least 1 nomination carries `Discovery wildcard`.
      const wildcardNominations = nominations.filter((line) => line.includes('Discovery wildcard'));
      expect(wildcardNominations.length).toBeGreaterThanOrEqual(1);
      expect(
        nominations.some((line) => line.includes(seeded.wildcardCandidateId)),
        'the unscored discovery candidate must be among the nominations'
      ).toBe(true);

      // The seed pool section stays visible: every eligible candidate is listed.
      const poolBody = sectionBody(markdown, 'Seed pool');
      for (const id of seeded.eligibleIds) {
        expect(poolBody.includes(id), `seed pool must list ${id}`).toBe(true);
      }

      writeArtifact('AC-2-seeded-artifact.md', markdown);
      writeArtifact('AC-2-seeded-artifact.json', {
        missionId: seeded.missionId,
        nominations,
        wildcardNominations,
        poolCountBefore: Number(poolBefore[0]?.n),
      });
    } finally {
      rmSync(briefsDir, { recursive: true, force: true });
      await db.end({ timeout: 5 });
    }
  });

  it('AC-3: only POST /api/missions/:id/touches mutates the brief ack state — exactly 1 brief_ack row, file reads create zero touches', {
    timeout: TIMEOUT,
  }, async () => {
    requireBriefTree();
    expect(
      state.touchRouteMissing,
      'the real Hono app must register POST /api/missions/:id/touches (AC-3 named surface)'
    ).toBe(false);
    const brief = await loadBrief();
    const db = createSql(DB_URL);
    const briefsDir = mkdtempSync(resolve(tmpdir(), 'ful015-ac3-'));

    try {
      const seeded = await seedBriefInputs(db, 'ac3');
      const result = await brief.generateFulcrumBrief({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        briefsDir,
        dossierRoot: ROOT,
      });
      expect(await countTouches(db, seeded.missionId, 'brief_ack')).toBe(0);

      // Reading the brief file directly must create ZERO touches (NEGATIVE CONTROL).
      const app = await loadRealApp();
      readBriefFile(result.latestPath);
      readBriefFile(result.briefPath);
      expect(await countTouches(db, seeded.missionId, 'brief_ack')).toBe(0);

      // The REAL route: POST /api/missions/:id/touches — rn scope (the
      // operator-app key) against the rn-owned brief run.
      const post = await callApp(app, 'POST', `/api/missions/${result.runId}/touches`, {
        key: RN_KEY,
        body: { refId: result.briefId },
      });
      expect(post.status).toBe(200);
      const touch = (post.json.touch ?? {}) as Record<string, unknown>;
      // must_observe 1: the POST returns touch_type:brief_ack.
      expect(touch.touchType).toBe('brief_ack');
      expect(post.json.replay).toBe(false);

      // must_observe 2: exactly 1 brief_ack row exists after acknowledgement.
      expect(await countTouches(db, seeded.missionId, 'brief_ack')).toBe(1);

      // Touch ceiling: a repeated ack for the same brief stays capped at 1 row.
      const replay = await callApp(app, 'POST', `/api/missions/${result.runId}/touches`, {
        key: RN_KEY,
        body: { refId: result.briefId },
      });
      expect(replay.status).toBe(200);
      expect(replay.json.replay).toBe(true);
      expect(await countTouches(db, seeded.missionId, 'brief_ack')).toBe(1);

      // More raw file reads still create zero touches.
      readBriefFile(result.latestPath);
      expect(await countTouches(db, seeded.missionId, 'brief_ack')).toBe(1);

      // Fail-closed: an unknown brief ref must not insert a touch row.
      const bogus = await callApp(app, 'POST', `/api/missions/${result.runId}/touches`, {
        key: RN_KEY,
        body: { refId: randomUUID() },
      });
      expect(bogus.status).toBeGreaterThanOrEqual(400);
      expect(await countTouches(db, seeded.missionId, 'brief_ack')).toBe(1);

      writeArtifact('AC-3-seeded-artifact.json', {
        missionId: seeded.missionId,
        briefId: result.briefId,
        runId: result.runId,
        post: post.json,
        replay: replay.json,
        bogusRefStatus: bogus.status,
        briefAckRows: await countTouches(db, seeded.missionId, 'brief_ack'),
      });
    } finally {
      rmSync(briefsDir, { recursive: true, force: true });
      await db.end({ timeout: 5 });
    }
  });

  /* -------------------------------------------------------------------------
   * Locked journey flows (human-flows.json gate steps 2 + 3).
   * ---------------------------------------------------------------------- */

  it('FLOW-FULCRUM-DAILY-BRIEF: holo fulcrum:brief writes .holocron/fulcrum/briefs/latest.md with all five sections, capped nominations, and a readable dossier link', {
    timeout: TIMEOUT,
  }, async () => {
    requireBriefTree();
    const db = createSql(DB_URL);

    try {
      const seeded = await seedBriefInputs(db, 'flow-brief');

      // The operator surface: the real CLI subprocess (fulcrum:brief), which
      // writes the locked artifact .holocron/fulcrum/briefs/latest.md.
      const run = await runHolo(['fulcrum:brief', seeded.missionId, '--json']);
      expect(run.code, `holo fulcrum:brief failed: ${run.stderr}`).toBe(0);
      const payload = JSON.parse(run.stdout) as {
        ok: boolean;
        briefId: string;
        latestPath: string;
      };
      expect(payload.ok).toBe(true);

      const markdown = readBriefFile(resolve(ROOT, '.holocron/fulcrum/briefs/latest.md'));
      for (const heading of REQUIRED_SECTIONS) {
        expect(dataLines(sectionBody(markdown, heading)).length).toBeGreaterThanOrEqual(1);
      }
      const nominations = dataLines(sectionBody(markdown, 'Nominations'));
      expect(nominations.length).toBeLessThanOrEqual(3);
      expect(
        nominations.filter((l) => l.includes('Discovery wildcard')).length
      ).toBeGreaterThanOrEqual(1);
      const linkLines = markdown
        .split('\n')
        .filter((l) => l.includes('Dossier:') && l.includes('.holocron/fulcrum/dossiers/'));
      expect(linkLines).toHaveLength(1);
      const linked = (linkLines[0].match(/(\.holocron\/fulcrum\/dossiers\/[A-Za-z0-9-]+\.md)/) ??
        [])[1] as string;
      expect(existsSync(resolve(ROOT, linked))).toBe(true);

      writeArtifact('FLOW-FULCRUM-DAILY-BRIEF.json', {
        missionId: seeded.missionId,
        cli: payload,
        sections: Object.fromEntries(
          REQUIRED_SECTIONS.map((h) => [h, dataLines(sectionBody(markdown, h)).length])
        ),
        nominations,
        dossierLink: linked,
      });
    } finally {
      await db.end({ timeout: 5 });
    }
  });

  it('FLOW-FULCRUM-ACK-BRIEF: acking the generated brief through POST /api/missions/:id/touches yields exactly one brief_ack row and reads stay free', {
    timeout: TIMEOUT,
  }, async () => {
    requireBriefTree();
    expect(state.touchRouteMissing, 'the real app must register the touches route').toBe(false);
    const brief = await loadBrief();
    const db = createSql(DB_URL);
    const briefsDir = mkdtempSync(resolve(tmpdir(), 'ful015-ack-'));

    try {
      const seeded = await seedBriefInputs(db, 'flow-ack');
      const result = await brief.generateFulcrumBrief({
        missionId: seeded.missionId,
        databaseUrl: DB_URL,
        briefsDir,
        dossierRoot: ROOT,
      });

      // The gate-step-3 journey: read the brief, ack it, read again.
      const before = await countTouches(db, seeded.missionId, 'brief_ack');
      readBriefFile(result.latestPath);
      const app = await loadRealApp();
      const ack = await callApp(app, 'POST', `/api/missions/${result.runId}/touches`, {
        key: RN_KEY,
        body: { refId: result.briefId },
      });
      expect(ack.status).toBe(200);
      expect(((ack.json.touch ?? {}) as Record<string, unknown>).touchType).toBe('brief_ack');
      readBriefFile(result.latestPath);
      const after = await countTouches(db, seeded.missionId, 'brief_ack');

      expect(before).toBe(0);
      expect(after).toBe(1);

      // The locked flow's declared artifact: the real ack-journey transcript.
      mkdirSync(FLOW_ARTIFACT_DIR, { recursive: true });
      writeFileSync(
        resolve(FLOW_ARTIFACT_DIR, 'FLOW-FULCRUM-ACK-BRIEF.log'),
        [
          `# FLOW-FULCRUM-ACK-BRIEF playback ${new Date().toISOString()}`,
          `missionId: ${seeded.missionId}`,
          `briefId: ${result.briefId}`,
          `runId: ${result.runId}`,
          `brief file read: ${result.latestPath} (${readFileSync(result.latestPath, 'utf8').length} bytes, 0 touches)`,
          `POST /api/missions/${result.runId}/touches -> ${ack.status} ${JSON.stringify(ack.json)}`,
          `brief_ack rows before=${before} after=${after} (file reads create zero)`,
          '',
        ].join('\n')
      );

      writeArtifact('FLOW-FULCRUM-ACK-BRIEF.json', {
        missionId: seeded.missionId,
        briefId: result.briefId,
        runId: result.runId,
        touchesBefore: before,
        touchesAfter: after,
        ackResponse: ack.json,
      });
    } finally {
      rmSync(briefsDir, { recursive: true, force: true });
      await db.end({ timeout: 5 });
    }
  });
});
