/**
 * FUL-FIX-002 — TRUNCATE guard on the 8 append-only Fulcrum ledger tables.
 *
 * TDD red_first: this file exists BEFORE migration 0043.
 *   RED   = owner/runtime TRUNCATE still empties the ledger (or is refused as
 *           42501 rather than TABLE_APPEND_ONLY naming each table); the
 *           sanctioned reset helper cannot opt in; a later TRUNCATE on the
 *           same connection is unchanged; the 0043 migration file is absent.
 *   GREEN = 0043 installs BEFORE TRUNCATE statement triggers that reuse
 *           enforce_append_only(), with a transaction-scoped GUC opt-in used
 *           only by resetFulcrumLedger().
 *
 * Fixtures run REAL entrypoints only:
 *   - migration: `bun packages/platform/src/cli/holo.ts db:migrate --json`
 *   - seed:      INSERT through holocron_app (product INSERT grants)
 *   - reset:     tests/integration/helpers/fulcrum-ledger-reset.ts
 *
 * Run (per AC):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-truncate-guard.test.ts -t 'AC-1'
 */

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import {
  DEFAULT_HOLOCRON_NONPROD_DATABASE_URL,
  isHolocronNonprodDatabaseUrl,
} from '../../src/db/connection.ts';
import { HOLOCRON_APP_ROLE, toAppRoleDatabaseUrl } from '../../src/db/evidence/roles.ts';
import { toNonprodUrl } from '../../src/db/nonprod.ts';
import {
  backendPid,
  extractAppendOnlyTable,
  FULCRUM_APPEND_ONLY_TABLES,
  type FulcrumAppendOnlyTable,
  LEDGER_RESET_GUC,
  quoteLedgerTable,
  resetFulcrumLedger,
  showLedgerResetGuc,
} from './helpers/fulcrum-ledger-reset.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const TIMEOUT = 180_000;
const MORTAL_ROLE = 'mortal_context';
const MISSION_ID = 'dev-revenue';
const DOMAIN_TIER_COUNT = 8;
const MIGRATION_NAME = '0043_fulcrum_truncate_guard.sql';

const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../..');
const HOLO_TS = resolve(HERE, '../../src/cli/holo.ts');
const PLATFORM_SRC = resolve(HERE, '../../src');
const PLATFORM_TESTS = resolve(HERE, '..');
const MIGRATION_PATH = resolve(HERE, '../../src/db/migrations', MIGRATION_NAME);
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-FIX-002');

const itLive = PLATFORM_IT ? it : it.skip;

type PgErr = { code: string; message: string };

type LedgerCounts = Record<FulcrumAppendOnlyTable, number>;

let owner: Sql;
let app: Sql;
let mortal: Sql;
let ownerUrl = '';
let mortalUrl = '';
let appUrl = '';
let ownerUser = '';
let mortalUser = '';
let appUser = '';

function rewriteUser(databaseUrl: string, username: string): string {
  const u = new URL(databaseUrl);
  u.username = username;
  u.password = '';
  return u.toString().replace(`://${username}:@`, `://${username}@`);
}

function resolveNonprodUrl(): string {
  const envUrl = process.env.DATABASE_URL?.trim() ?? '';
  const base = envUrl || DEFAULT_HOLOCRON_NONPROD_DATABASE_URL;
  return toNonprodUrl(base);
}

function writeEvidence(name: string, body: unknown): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(resolve(EVIDENCE_DIR, name), text.endsWith('\n') ? text : `${text}\n`);
}

function emitDbQuery(ac: string, payload: unknown): void {
  console.log(`${ac} db_query: ${JSON.stringify(payload)}`);
}

async function attempt(stmt: Promise<unknown>): Promise<PgErr | null> {
  try {
    await stmt;
    return null;
  } catch (e) {
    const err = e as { code?: unknown; message?: unknown };
    return {
      code: String(err.code ?? ''),
      message: err instanceof Error ? err.message : String(err.message ?? e),
    };
  }
}

async function runHolo(
  args: string[],
  databaseUrl: string
): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const r = await execFileAsync('bun', [HOLO_TS, ...args], {
      env: { ...process.env, DATABASE_URL: databaseUrl, DATABASE_URL_OWNER: databaseUrl },
      cwd: REPO_ROOT,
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

async function countAll(sql: Sql): Promise<LedgerCounts> {
  const out = {} as LedgerCounts;
  for (const table of FULCRUM_APPEND_ONLY_TABLES) {
    const rows = (await sql.unsafe(
      `SELECT count(*)::int AS count FROM ${quoteLedgerTable(table)}`
    )) as Array<{ count: number }>;
    out[table] = Number(rows[0]?.count ?? -1);
  }
  return out;
}

async function seedPopulatedLedger(): Promise<void> {
  await resetFulcrumLedger(owner);

  const wv = await app<{ id: string }[]>`
    INSERT INTO weight_versions (mission_id, version, disconfirmation_multiplier)
    VALUES (${MISSION_ID}, 1, 2)
    RETURNING id::text AS id
  `;
  const weightVersionId = wv[0]?.id;
  expect(weightVersionId, 'weight_versions insert through holocron_app').toBeTruthy();

  await app`
    INSERT INTO weight_components (weight_version_id, component, kind, weight, grade_floor, recency_window_days, half_life_days)
    VALUES (${weightVersionId}, 'demand', 'evidence', 0.4, 0.3, 90, 45)
  `;

  const dtv = await app<{ id: string }[]>`
    INSERT INTO domain_tier_versions (mission_id, version)
    VALUES (${MISSION_ID}, 1)
    RETURNING id::text AS id
  `;
  const domainTierVersionId = dtv[0]?.id;
  expect(domainTierVersionId, 'domain_tier_versions insert through holocron_app').toBeTruthy();

  const tiers: Array<[string, string, number]> = [
    ['sec.gov', 'primary', 1.0],
    ['irs.gov', 'official', 0.9],
    ['arxiv.org', 'academic', 0.8],
    ['acm.org', 'academic', 0.8],
    ['github.com', 'code', 0.6],
    ['news.ycombinator.com', 'community', 0.5],
    ['medium.com', 'blog', 0.3],
    ['reddit.com', 'community', 0.2],
  ];
  expect(tiers).toHaveLength(DOMAIN_TIER_COUNT);
  for (const [domain, tier, value] of tiers) {
    await app`
      INSERT INTO domain_tiers (domain_tier_version_id, registrable_domain, tier, tier_value)
      VALUES (${domainTierVersionId}, ${domain}, ${tier}, ${value})
    `;
  }

  const cand = await app<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question)
    VALUES (${MISSION_ID}, 'raw', 'FUL-FIX-002 candidate', 'Does TRUNCATE fail closed?')
    RETURNING id::text AS id
  `;
  const candidateId = cand[0]?.id;
  expect(candidateId, 'candidates insert through holocron_app').toBeTruthy();

  await app`
    INSERT INTO belief_scores (candidate_id, weight_version, domain_tier_version, score)
    VALUES (${candidateId}, 1, 1, 0.62)
  `;
  await app`
    INSERT INTO touches (mission_id, touch_type, source)
    VALUES (${MISSION_ID}, 'verdict', 'operator')
  `;
  await app`
    INSERT INTO probes (candidate_id, kind, result)
    VALUES (${candidateId}, 'calls', 'recorded')
  `;
  await app`
    INSERT INTO claim_evidence_bindings (claim_id, source_id, source_domain, provenance_group, self_sourced)
    VALUES ('ful-fix-002-claim', 'ful-fix-002-source', 'sec.gov', 'web', 0)
  `;
}

async function seedThreeBeliefScores(sql: Sql): Promise<void> {
  await sql`
    INSERT INTO belief_scores (candidate_id, weight_version, domain_tier_version, score)
    VALUES
      ('ful-fix-002-ac3-a', 1, 1, 0.11),
      ('ful-fix-002-ac3-b', 1, 1, 0.22),
      ('ful-fix-002-ac3-c', 1, 1, 0.33)
  `;
}

function walkTsFiles(root: string): string[] {
  const out: string[] = [];
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!dir) continue;
    let entries: ReturnType<typeof readdirSync>;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (ent.name === 'node_modules' || ent.name === 'dist' || ent.name === '.git') continue;
      const full = resolve(dir, ent.name);
      if (ent.isDirectory()) {
        stack.push(full);
      } else if (ent.isFile() && ent.name.endsWith('.ts')) {
        out.push(full);
      }
    }
  }
  return out;
}

function countLiteral(haystack: string, needle: string): number {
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

beforeAll(async () => {
  if (!PLATFORM_IT) {
    throw new Error('fulcrum-truncate-guard requires PLATFORM_IT=1 (no mocks / no skip)');
  }

  const nonprodUrl = resolveNonprodUrl();
  if (!isHolocronNonprodDatabaseUrl(nonprodUrl)) {
    throw new Error('fulcrum-truncate-guard requires holocron_nonprod');
  }

  const login = createSql(nonprodUrl, { max: 1 });
  let tableOwner = '';
  try {
    const who = await login<{ u: string }[]>`SELECT current_user::text AS u`;
    const ownerRows = await login<{ owner: string }[]>`
      SELECT pg_catalog.pg_get_userbyid(c.relowner) AS owner
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'belief_scores' AND c.relkind = 'r'
    `;
    tableOwner = ownerRows[0]?.owner ?? '';
    expect(tableOwner, 'belief_scores table owner').toBeTruthy();
    expect(who[0]?.u, 'login current_user').toBeTruthy();
  } finally {
    await login.end({ timeout: 5 }).catch(() => undefined);
  }

  ownerUrl = rewriteUser(nonprodUrl, tableOwner);
  mortalUrl = rewriteUser(nonprodUrl, MORTAL_ROLE);
  appUrl = toAppRoleDatabaseUrl(nonprodUrl);

  owner = createSql(ownerUrl, { max: 2 });
  app = createSql(appUrl, { max: 2 });
  mortal = createSql(mortalUrl, { max: 2 });

  const ownerWho = await owner<{ u: string }[]>`SELECT current_user::text AS u`;
  const appWho = await app<{ u: string }[]>`SELECT current_user::text AS u`;
  const mortalWho = await mortal<{ u: string }[]>`SELECT current_user::text AS u`;
  ownerUser = ownerWho[0]?.u ?? '';
  appUser = appWho[0]?.u ?? '';
  mortalUser = mortalWho[0]?.u ?? '';
  expect(appUser, 'product connection binds holocron_app').toBe(HOLOCRON_APP_ROLE);
  expect(mortalUser, 'runtime connection binds mortal_context').toBe(MORTAL_ROLE);
  expect(ownerUser, 'table-owner connection').toBe(tableOwner);

  const migrateRun = await runHolo(['db:migrate', '--json'], ownerUrl);
  expect(migrateRun.code, `holo db:migrate exit code\n${migrateRun.stderr}`).toBe(0);
  const migrated = JSON.parse(migrateRun.stdout) as { ok: boolean; errors: string[] };
  expect(migrated.ok, `holo db:migrate ok\n${migrated.errors.join('\n')}`).toBe(true);

  await seedPopulatedLedger();
}, TIMEOUT);

afterAll(async () => {
  if (!PLATFORM_IT) return;
  await mortal?.end({ timeout: 5 }).catch(() => undefined);
  await app?.end({ timeout: 5 }).catch(() => undefined);
  await owner?.end({ timeout: 5 }).catch(() => undefined);
});

describe.sequential('FUL-FIX-002 guard TRUNCATE on the Fulcrum ledger (real holocron_nonprod)', () => {
  describe('AC-1: TRUNCATE without opt-in is refused for every append-only table (PRIMARY)', () => {
    itLive(
      'AC-1: eight distinct TRUNCATE statements raise append-only and row counts stay put',
      async () => {
        expect(mortalUser).toBe(MORTAL_ROLE);
        const pre = await countAll(mortal);
        expect(pre.belief_scores, 'populated_fulcrum_ledger belief_scores').toBeGreaterThan(0);
        expect(pre.domain_tiers, 'populated_fulcrum_ledger domain_tiers').toBe(DOMAIN_TIER_COUNT);
        for (const table of FULCRUM_APPEND_ONLY_TABLES) {
          expect(pre[table], `pre-count ${table}`).toBeGreaterThan(0);
        }

        const refused = new Set<string>();
        const attempts: Array<{ table: string; code: string | null; named: string | null }> = [];
        for (const table of FULCRUM_APPEND_ONLY_TABLES) {
          const err = await attempt(
            mortal.begin(async (tx) => {
              await tx.unsafe(`TRUNCATE TABLE ${quoteLedgerTable(table)}`);
            })
          );
          expect(err, `TRUNCATE ${table} must raise (0 errors is a silent empty)`).not.toBeNull();
          const named = extractAppendOnlyTable(err?.message ?? '');
          if (named) refused.add(named);
          attempts.push({ table, code: err?.code ?? null, named });
        }

        const post = await countAll(mortal);
        expect(refused.size, 'refused-table name set size').toBe(FULCRUM_APPEND_ONLY_TABLES.length);
        expect([...refused].sort(), 'refused-table name set').toEqual(
          [...FULCRUM_APPEND_ONLY_TABLES].sort()
        );
        expect(post.belief_scores).toBe(pre.belief_scores);
        expect(post.belief_scores).toBeGreaterThan(0);
        expect(post.domain_tiers).toBe(DOMAIN_TIER_COUNT);
        expect(post).toEqual(pre);
        expect(refused.size).not.toBe(0);
        expect(refused.size).not.toBeLessThan(8);

        const payload = {
          current_user: mortalUser,
          pre,
          post,
          refused: [...refused].sort(),
          attempts,
        };
        emitDbQuery('AC-1', payload);
        writeEvidence('AC-1-seeded-artifact.json', payload);
      },
      TIMEOUT
    );
  });

  describe('AC-2: resetFulcrumLedger empties all 8 tables under the transaction opt-in', () => {
    itLive(
      'AC-2: sanctioned reset commits and every append-only table reads 0',
      async () => {
        await seedPopulatedLedger();
        const client = createSql(mortalUrl, { max: 2 });
        try {
          const pre = await countAll(client);
          expect(pre.belief_scores, 'pre-reset belief_scores').toBeGreaterThan(0);
          for (const table of FULCRUM_APPEND_ONLY_TABLES) {
            expect(pre[table], `pre-reset ${table}`).toBeGreaterThan(0);
          }

          let resetErr: PgErr | null = null;
          let resetTables: readonly string[] = [];
          try {
            const result = await resetFulcrumLedger(client);
            resetTables = result.tables;
          } catch (e) {
            resetErr = {
              code: String((e as { code?: unknown }).code ?? ''),
              message: e instanceof Error ? e.message : String(e),
            };
          }
          expect(
            resetErr,
            'resetFulcrumLedger must not raise under a correctly set opt-in'
          ).toBeNull();
          expect(resetTables).toEqual([...FULCRUM_APPEND_ONLY_TABLES]);
          expect(resetTables).toHaveLength(8);
          expect(resetTables.length).not.toBe(0);
          expect(resetTables.length).not.toBeLessThan(8);

          const post = await countAll(client);
          expect(post.belief_scores).toBe(0);
          expect(post.belief_scores).not.toBe(pre.belief_scores);
          for (const table of FULCRUM_APPEND_ONLY_TABLES) {
            expect(post[table], `post-reset ${table}`).toBe(0);
          }

          const payload = {
            client: 'packages/platform/src/db/client.ts',
            pre_belief_scores: pre.belief_scores,
            post,
            reset_tables: resetTables,
          };
          emitDbQuery('AC-2', payload);
          writeEvidence('AC-2-seeded-artifact.json', payload);
        } finally {
          await client.end({ timeout: 5 }).catch(() => undefined);
        }
      },
      TIMEOUT
    );
  });

  describe('AC-3: opt-in does not leak to the next transaction on the same connection', () => {
    itLive(
      'AC-3: a later TRUNCATE on the reused connection raises and three rows remain',
      async () => {
        const conn = createSql(mortalUrl, { max: 1 });
        try {
          const pidFirst = await backendPid(conn);
          expect(pidFirst, 'connection identity').toBeGreaterThan(0);

          const first = await attempt(resetFulcrumLedger(conn));
          expect(first, 'first transaction reset must commit').toBeNull();

          await seedThreeBeliefScores(conn);
          const seeded = await conn<{ count: number }[]>`
            SELECT count(*)::int AS count FROM belief_scores
          `;
          expect(seeded[0]?.count).toBe(3);

          const pidSecond = await backendPid(conn);
          expect(pidSecond, 'reused connection identity').toBe(pidFirst);

          let guc = '';
          const second = await attempt(
            conn.begin(async (tx) => {
              const rows = (await tx.unsafe(`SHOW ${LEDGER_RESET_GUC}`)) as Array<
                Record<string, unknown>
              >;
              guc = String(rows[0]?.[LEDGER_RESET_GUC] ?? '');
              await tx.unsafe(`TRUNCATE TABLE ${quoteLedgerTable('belief_scores')}`);
            })
          );

          expect(guc, 'SHOW of the ledger-reset GUC in the second transaction').toBe('off');
          expect(guc).not.toBe('on');
          expect(second, 'second TRUNCATE must raise').not.toBeNull();
          expect(extractAppendOnlyTable(second?.message ?? '')).toBe('belief_scores');

          const remaining = await conn<{ count: number }[]>`
            SELECT count(*)::int AS count FROM belief_scores
          `;
          expect(remaining[0]?.count).toBe(3);
          expect(remaining[0]?.count).not.toBe(0);

          const shown = await showLedgerResetGuc(conn);
          expect(shown).toBe('off');

          const payload = {
            pid_first: pidFirst,
            pid_second: pidSecond,
            identical_connection: pidFirst === pidSecond,
            guc_second_txn: guc,
            guc_after: shown,
            remaining: remaining[0]?.count,
            second_error: second?.message ?? null,
          };
          emitDbQuery('AC-3', payload);
          writeEvidence('AC-3-seeded-artifact.json', payload);
        } finally {
          await conn.end({ timeout: 5 }).catch(() => undefined);
        }
      },
      TIMEOUT
    );
  });

  describe('AC-4: production src never sets the ledger-reset GUC', () => {
    it('AC-4: filesystem walk finds the GUC only in the sanctioned helper and 0043', () => {
      const srcFiles = walkTsFiles(PLATFORM_SRC);
      const testFiles = walkTsFiles(PLATFORM_TESTS);
      expect(srcFiles.length, 'packages/platform/src .ts walk').toBeGreaterThan(50);
      expect(srcFiles.length).not.toBe(0);
      expect(testFiles.length, 'packages/platform/tests .ts walk').toBeGreaterThan(0);

      const needle = LEDGER_RESET_GUC;
      let srcHits = 0;
      for (const file of srcFiles) {
        srcHits += countLiteral(readFileSync(file, 'utf8'), needle);
      }
      expect(srcHits, 'GUC occurrences under packages/platform/src').toBe(0);

      const testHits = testFiles.filter((file) => readFileSync(file, 'utf8').includes(needle));
      const relHits = testHits.map((file) => relative(PLATFORM_TESTS, file).replaceAll('\\', '/'));
      expect(relHits).toHaveLength(1);
      expect(relHits[0]).toBe('integration/helpers/fulcrum-ledger-reset.ts');
      expect(relHits[0]).toMatch(/helpers\/fulcrum-ledger-reset\.ts$/);

      expect(existsSync(MIGRATION_PATH), MIGRATION_NAME).toBe(true);
      const migrationBody = readFileSync(MIGRATION_PATH, 'utf8');
      expect(countLiteral(migrationBody, needle)).toBeGreaterThanOrEqual(1);

      const payload = {
        src_files_walked: srcFiles.length,
        src_hits: srcHits,
        tests_files_walked: testFiles.length,
        tests_hits: relHits,
        migration_hits: countLiteral(migrationBody, needle),
      };
      writeEvidence('AC-4-seeded-artifact.json', payload);
    });
  });
});
