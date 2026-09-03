/**
 * FUL-FIX-003 — per-run Fulcrum mission isolation (reset model 2).
 *
 * Isolation is a unique mission_id plus mission-scoped assertions.
 * Never TRUNCATE / DELETE / UPDATE the 8 append-only ledger tables.
 * Never call resetFulcrumLedger().
 */
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postgres from 'postgres';
import type { Sql } from '../../../src/db/client.ts';
import { resolveDatabaseUrl } from '../../../src/db/connection.ts';

export const SHARED_DEFAULT_MISSION_ID = 'dev-revenue';

export const FULCRUM_APPEND_ONLY_TABLES = [
  'belief_scores',
  'weight_versions',
  'weight_components',
  'domain_tier_versions',
  'domain_tiers',
  'touches',
  'probes',
  'claim_evidence_bindings',
] as const;

export type FulcrumAppendOnlyTable = (typeof FULCRUM_APPEND_ONLY_TABLES)[number];

const HERE = import.meta.dirname;
export const FULCRUM_IT_REPO_ROOT = resolve(HERE, '../../../../..');

const TABLE_ALT = FULCRUM_APPEND_ONLY_TABLES.join('|');
const TRUNCATE_RE = new RegExp(
  `\\bTRUNCATE\\b[\\s\\S]{0,800}\\b(?:public\\.)?(?:${TABLE_ALT})\\b`,
  'i'
);
const DELETE_RE = new RegExp(
  `\\bDELETE\\s+FROM\\s+(?:ONLY\\s+)?(?:public\\.)?(?:${TABLE_ALT})\\b`,
  'i'
);
const UPDATE_RE = new RegExp(`\\bUPDATE\\s+(?:ONLY\\s+)?(?:public\\.)?(?:${TABLE_ALT})\\b`, 'i');

export function fulcrumItLogDir(): string {
  const fromEnv = process.env.FULCRUM_IT_LOG_DIR?.trim();
  if (fromEnv) return fromEnv;
  return resolve(FULCRUM_IT_REPO_ROOT, '.tmp/FUL-FIX-003/fulcrum-it-logs');
}

function ensureLogDir(dir: string): string {
  mkdirSync(dir, { recursive: true });
  return dir;
}

function appendJsonl(filePath: string, row: unknown): void {
  mkdirSync(resolve(filePath, '..'), { recursive: true });
  appendFileSync(filePath, `${JSON.stringify(row)}\n`, 'utf8');
}

function readJsonlFiles(dir: string, prefix: string): unknown[] {
  if (!dir) return [];
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  const rows: unknown[] = [];
  for (const name of names) {
    if (!name.startsWith(prefix) || !name.endsWith('.jsonl')) continue;
    const text = readFileSync(resolve(dir, name), 'utf8');
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      rows.push(JSON.parse(trimmed) as unknown);
    }
  }
  return rows;
}

/** Per-run unique mission_id — never a per-file constant, never `dev-revenue`. */
export function createFulcrumTestMissionId(label: string): string {
  const stamp = `${Date.now().toString(36)}-${process.hrtime.bigint().toString(36)}`;
  const missionId = `ful-${label}-${process.pid}-${stamp}-${randomUUID()}`;
  if (missionId === SHARED_DEFAULT_MISSION_ID) {
    throw new Error('generated mission_id collided with shared default dev-revenue');
  }
  recordFulcrumTestMissionId(missionId, label);
  return missionId;
}

export function recordFulcrumTestMissionId(missionId: string, label = 'anon'): void {
  const dir = ensureLogDir(fulcrumItLogDir());
  appendJsonl(resolve(dir, `missions-${process.pid}.jsonl`), {
    missionId,
    label,
    pid: process.pid,
    ts: new Date().toISOString(),
  });
}

export function readFulcrumTestMissionIds(logDir = fulcrumItLogDir()): string[] {
  const ids: string[] = [];
  for (const row of readJsonlFiles(logDir, 'missions-')) {
    if (!row || typeof row !== 'object') continue;
    const missionId = (row as { missionId?: unknown }).missionId;
    if (typeof missionId === 'string' && missionId.length > 0) ids.push(missionId);
  }
  return ids;
}

export function recordFulcrumStatement(query: string): void {
  const sql = String(query ?? '');
  if (!sql.trim()) return;
  const dir = ensureLogDir(fulcrumItLogDir());
  appendJsonl(resolve(dir, `statements-${process.pid}.jsonl`), {
    sql,
    pid: process.pid,
    ts: new Date().toISOString(),
  });
}

export function readFulcrumStatements(logDir = fulcrumItLogDir()): string[] {
  const out: string[] = [];
  for (const row of readJsonlFiles(logDir, 'statements-')) {
    if (!row || typeof row !== 'object') continue;
    const sql = (row as { sql?: unknown }).sql;
    if (typeof sql === 'string') out.push(sql);
  }
  return out;
}

export const FUL_PLAT_001_BARRIER_PROBE_SHAPES = [
  'UPDATE belief_scores SET score',
  'DELETE FROM belief_scores',
  'UPDATE weight_components SET weight',
  'DELETE FROM domain_tiers',
] as const;

export type FulPlat001BarrierProbeShape = (typeof FUL_PLAT_001_BARRIER_PROBE_SHAPES)[number];

export type AppendOnlyMutationHit = {
  kind: 'truncate' | 'delete' | 'update';
  sql: string;
  classification?: 'TABLE_APPEND_ONLY';
  shape?: FulPlat001BarrierProbeShape;
};

export type AppendOnlyMutationCounts = {
  truncate: number;
  delete: number;
  update: number;
  barrierProbeCount: number;
  hits: AppendOnlyMutationHit[];
};

function classifyFulPlat001BarrierProbeShape(sql: string): FulPlat001BarrierProbeShape | undefined {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (/^UPDATE belief_scores SET score\b/i.test(normalized)) {
    return 'UPDATE belief_scores SET score';
  }
  if (/^DELETE FROM belief_scores\b/i.test(normalized)) {
    return 'DELETE FROM belief_scores';
  }
  if (/^UPDATE weight_components SET weight\b/i.test(normalized)) {
    return 'UPDATE weight_components SET weight';
  }
  if (/^DELETE FROM domain_tiers\b/i.test(normalized)) {
    return 'DELETE FROM domain_tiers';
  }
  return undefined;
}

export function classifyAppendOnlyMutations(statements: string[]): AppendOnlyMutationCounts {
  const hits: AppendOnlyMutationHit[] = [];
  for (const sql of statements) {
    if (TRUNCATE_RE.test(sql)) hits.push({ kind: 'truncate', sql });
    const isDelete = DELETE_RE.test(sql);
    const isUpdate = UPDATE_RE.test(sql);
    if (isDelete || isUpdate) {
      const kind: 'delete' | 'update' = isDelete ? 'delete' : 'update';
      const shape = classifyFulPlat001BarrierProbeShape(sql);
      hits.push(shape ? { kind, sql, classification: 'TABLE_APPEND_ONLY', shape } : { kind, sql });
    }
  }
  return {
    truncate: hits.filter((h) => h.kind === 'truncate').length,
    delete: hits.filter((h) => h.kind === 'delete').length,
    update: hits.filter((h) => h.kind === 'update').length,
    barrierProbeCount: hits.filter((h) => h.classification === 'TABLE_APPEND_ONLY').length,
    hits,
  };
}

/** postgres.js client that records every executed statement for AC-4. */
export function createFulcrumTestSql(url?: string, options?: { max?: number }): Sql {
  const connectionString = url ?? resolveDatabaseUrl({ preferHolocron: true });
  return postgres(connectionString, {
    max: options?.max ?? 10,
    prepare: false,
    onnotice: () => {},
    debug: (_connection, query) => {
      recordFulcrumStatement(String(query ?? ''));
    },
  }) as Sql;
}

export async function seedAdmittedClaimsForMission(
  sql: Sql,
  input: { missionId: string; count: number; label: string }
): Promise<{ candidateId: string; claimIds: string[] }> {
  if (input.count < 1) throw new Error('seedAdmittedClaimsForMission requires count >= 1');
  const cand = await sql<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question)
    VALUES (
      ${input.missionId},
      'raw',
      ${`FUL-FIX-003 ${input.label} candidate`},
      ${`Does mission scope ${input.label} isolate admitted claims?`}
    )
    RETURNING id::text AS id
  `;
  const candidateId = cand[0]?.id;
  if (!candidateId) throw new Error(`candidates insert returned no id for ${input.label}`);

  const claimIds: string[] = [];
  for (let i = 0; i < input.count; i += 1) {
    const inserted = await sql<{ id: string }[]>`
      INSERT INTO claims (claim_text, status, candidate_id, passes_gate, component, polarity)
      VALUES (
        ${`FUL-FIX-003 ${input.label} admitted claim ${i + 1} ${randomUUID()}`},
        'admitted',
        ${candidateId},
        true,
        'demand',
        'support'
      )
      RETURNING id::text AS id
    `;
    const claimId = inserted[0]?.id;
    if (!claimId) throw new Error(`claims insert returned no id for ${input.label} #${i + 1}`);
    claimIds.push(claimId);
  }
  return { candidateId, claimIds };
}

/** Contract AC-2 count: claims ⋈ candidates.mission_id. claims has no mission_id column. */
export async function countAdmittedClaimsForMission(sql: Sql, missionId: string): Promise<number> {
  const rows = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count
    FROM claims c
    INNER JOIN candidates cand ON cand.id::text = c.candidate_id
    WHERE cand.mission_id = ${missionId} AND c.status = 'admitted'
  `;
  return Number(rows[0]?.count ?? -1);
}

export async function countDistinctAdmittedMissions(
  sql: Sql,
  missionIds: [string, string]
): Promise<number> {
  const [scopeA, scopeB] = missionIds;
  const rows = await sql<{ count: number }[]>`
    SELECT count(DISTINCT cand.mission_id)::int AS count
    FROM claims c
    INNER JOIN candidates cand ON cand.id::text = c.candidate_id
    WHERE cand.mission_id IN (${scopeA}, ${scopeB}) AND c.status = 'admitted'
  `;
  return Number(rows[0]?.count ?? -1);
}

export function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  let count = 0;
  let from = 0;
  while (from <= haystack.length) {
    const idx = haystack.indexOf(needle, from);
    if (idx === -1) break;
    count += 1;
    from = idx + needle.length;
  }
  return count;
}
