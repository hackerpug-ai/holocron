/**
 * FUL-FIX-001 — freeze admitted evidence and bind content_hash to the text it hashes.
 *
 * TDD red_first: this file exists BEFORE migration 0042 / the sources CHECK.
 *   RED   = AC-1/AC-3 UPDATE of an admitted source succeeds (or fails for a
 *           reason other than SOURCE_EVIDENCE_FROZEN); AC-2's mismatched
 *           digest insert does not name sources_content_hash_binds_text;
 *           AC-4's freeze trigger is absent so the conditional-freeze probe fails.
 *   GREEN = 0042_fulcrum_evidence_immutability.sql + the additive Drizzle CHECK
 *           turn every assertion below true against the same real database.
 *
 * Fixtures run REAL entrypoints only:
 *   - migration: `bun packages/platform/src/cli/holo.ts db:migrate --json`
 *   - ingest:    `bun packages/platform/src/cli/holo.ts evidence:seed --json`
 *   - admission: evaluateAndRecordAdmission (real evaluateAdmission path)
 *
 * Run (per AC):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/fulcrum-evidence-immutability.test.ts -t 'AC-1'
 */

import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/db/client.ts';
import {
  DEFAULT_HOLOCRON_NONPROD_DATABASE_URL,
  isHolocronNonprodDatabaseUrl,
} from '../../src/db/connection.ts';
import { HOLOCRON_APP_ROLE, toAppRoleDatabaseUrl } from '../../src/db/evidence/roles.ts';
import { toNonprodUrl } from '../../src/db/nonprod.ts';
import { evaluateAndRecordAdmission } from '../../src/fulcrum/admission-writer.ts';

const execFileAsync = promisify(execFile);

const PLATFORM_IT = process.env.PLATFORM_IT === '1';
const TIMEOUT = 180_000;
const MORTAL_ROLE = 'mortal_context';

const HERE = import.meta.dirname;
const REPO_ROOT = resolve(HERE, '../../../..');
const HOLO_TS = resolve(HERE, '../../src/cli/holo.ts');
const EVIDENCE_DIR = resolve(REPO_ROOT, '.tmp/FUL-FIX-001');

const MISSION_ID = 'dev-revenue';
const COMPONENT = 'demand';
const GRADE_FLOOR = 0.5;
const RECENCY_WINDOW_DAYS = 365;
const DAY_MS = 86_400_000;
const NOW = Date.now();

const QUOTE = 'Quarterly revenue grew 12% year-over-year according to the 10-K filing.';
const QUOTE_OFFSET = 473;
const ARTIFACT_LEN = 1800;
const RENORM_LEN = 1650;
const REWRITE_PLACEHOLDER =
  'the quote is gone; this artifact no longer supports any admitted claim';

const META_KEY = 'fulcrum_it_immutability';

const itLive = PLATFORM_IT ? it : it.skip;

const runId = randomUUID();

type PgErr = { code: string; message: string; constraint: string | null };

type AdmittedFixture = {
  sourceId: string;
  claimId: string;
  digest: string;
  normalizedText: string;
};

let owner: Sql;
let app: Sql;
let mortal: Sql;
let ownerUrl = '';
let mortalUrl = '';
let appUrl = '';
let ownerUser = '';
let mortalUser = '';
let appUser = '';

function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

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

async function attempt(stmt: Promise<unknown>): Promise<PgErr | null> {
  try {
    await stmt;
    return null;
  } catch (e) {
    const err = e as { code?: unknown; message?: unknown; constraint?: unknown };
    return {
      code: String(err.code ?? ''),
      message: err instanceof Error ? err.message : String(err.message ?? e),
      constraint: typeof err.constraint === 'string' ? err.constraint : null,
    };
  }
}

async function runHolo(
  args: string[],
  databaseUrl: string
): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const r = await execFileAsync('bun', [HOLO_TS, ...args], {
      env: { ...process.env, DATABASE_URL: databaseUrl },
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

function buildNormalizedText(length: number, quote: string, offset: number, nonce: string): string {
  const filler = 'Fulcrum evaluates niche evidence through deterministic evidence gating. ';
  let prefix = `FULCRUM-IT immutability fetch artifact run ${runId} nonce ${nonce}. `;
  while (prefix.length < offset) prefix += filler;
  prefix = prefix.slice(0, offset);
  if (quote.length > 0 && prefix.includes(quote)) {
    throw new Error('quote leaked into the prefix — offset would not be unique');
  }
  let text = `${prefix}${quote}`;
  while (text.length < length) text += filler;
  text = text.slice(0, length);
  if (text.length !== length) {
    throw new Error(`normalized_text length ${text.length} != ${length}`);
  }
  if (quote.length > 0 && text.indexOf(quote) !== offset) {
    throw new Error(`quote offset ${text.indexOf(quote)} != ${offset}`);
  }
  return text;
}

function writeEvidence(name: string, body: unknown): void {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  const text = typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`;
  writeFileSync(resolve(EVIDENCE_DIR, name), text.endsWith('\n') ? text : `${text}\n`);
}

function emitDbQuery(ac: string, payload: unknown): void {
  const line = `${ac} db_query: ${JSON.stringify(payload)}`;
  console.log(line);
  process.stdout.write(`\n${line}\n`);
}

async function cleanupTaggedSources(): Promise<void> {
  const srcs = await owner<{ id: string }[]>`
    SELECT id::text AS id FROM sources WHERE metadata_json->>${META_KEY} = ${runId}
  `;
  if (srcs.length === 0) return;
  const ids = srcs.map((s) => s.id);
  await owner`UPDATE claims SET status = 'provisional' WHERE source_id IN ${owner(ids)}`;
  await owner`DELETE FROM beliefs WHERE claim_id IN (SELECT id::text FROM claims WHERE source_id IN ${owner(ids)})`;
  await owner`DELETE FROM relations WHERE object_id IN (SELECT id::text FROM claims WHERE source_id IN ${owner(ids)})
    OR subject_id IN (SELECT id::text FROM passages WHERE source_id IN ${owner(ids)})`;
  // claim_evidence_bindings is append-only (0041): TRUNCATE is the sanctioned reset.
  await owner`TRUNCATE claim_evidence_bindings`;
  await owner`DELETE FROM claims WHERE source_id IN ${owner(ids)}`;
  await owner`DELETE FROM passages WHERE source_id IN ${owner(ids)}`;
  await owner`DELETE FROM sources WHERE id IN ${owner(ids)}`;
}

async function seedFulcrumLadder(): Promise<string> {
  const nextWeight = await app<{ v: number }[]>`
    SELECT coalesce(max(version), 0)::int + 1 AS v FROM weight_versions WHERE mission_id = ${MISSION_ID}
  `;
  const weightVersion = nextWeight[0]?.v ?? 1;
  const wv = await app<{ id: string }[]>`
    INSERT INTO weight_versions (mission_id, version, disconfirmation_multiplier)
    VALUES (${MISSION_ID}, ${weightVersion}, 2)
    RETURNING id::text AS id
  `;
  const weightVersionId = wv[0]?.id;
  expect(weightVersionId, 'weight_versions insert through holocron_app').toBeTruthy();

  await app`
    INSERT INTO weight_components (weight_version_id, component, kind, weight, grade_floor, recency_window_days, half_life_days)
    VALUES (${weightVersionId}, ${COMPONENT}, 'evidence', 0.6, ${GRADE_FLOOR}, ${RECENCY_WINDOW_DAYS}, 180)
  `;

  const nextTier = await app<{ v: number }[]>`
    SELECT coalesce(max(version), 0)::int + 1 AS v
    FROM domain_tier_versions WHERE mission_id = ${MISSION_ID}
  `;
  const tierVersion = nextTier[0]?.v ?? 1;
  const dtv = await app<{ id: string }[]>`
    INSERT INTO domain_tier_versions (mission_id, version)
    VALUES (${MISSION_ID}, ${tierVersion})
    RETURNING id::text AS id
  `;
  const domainTierVersionId = dtv[0]?.id;
  expect(domainTierVersionId, 'domain_tier_versions insert through holocron_app').toBeTruthy();

  await app`
    INSERT INTO domain_tiers (domain_tier_version_id, registrable_domain, tier, tier_value)
    VALUES (${domainTierVersionId}, 'sec.gov', 'primary', 1.0)
  `;

  const cand = await app<{ id: string }[]>`
    INSERT INTO candidates (mission_id, stage, title, question)
    VALUES (${MISSION_ID}, 'raw', 'FUL-FIX-001 candidate', 'Does admitted evidence stay frozen?')
    RETURNING id::text AS id
  `;
  const candidateId = cand[0]?.id;
  expect(candidateId, 'candidates insert through holocron_app').toBeTruthy();
  if (!candidateId) throw new Error('candidates insert returned no id');
  return candidateId;
}

async function completeSourceArtifact(input: {
  sourceId: string;
  claimId: string;
  length: number;
  quote: string;
  offset: number;
  nonce: string;
}): Promise<{ normalizedText: string; digest: string }> {
  const normalizedText = buildNormalizedText(input.length, input.quote, input.offset, input.nonce);
  const digest = sha256Hex(normalizedText);
  expect(digest).toHaveLength(64);
  const retrievedAt = new Date(NOW - 30 * DAY_MS);
  await owner`
    UPDATE sources SET
      normalized_text = ${normalizedText},
      retrieved_at = ${retrievedAt},
      source_domain = 'sec.gov',
      provenance_group = 'web',
      self_sourced = false,
      content_hash = ${digest},
      metadata_json = coalesce(metadata_json, '{}'::jsonb) || ${owner.json({ [META_KEY]: runId })}::jsonb
    WHERE id = ${input.sourceId}
  `;
  return { normalizedText, digest };
}

async function seedIngestedSource(nonce: string): Promise<{
  sourceId: string;
  claimId: string;
  normalizedText: string;
  digest: string;
}> {
  const seedRun = await runHolo(['evidence:seed', '--json'], ownerUrl);
  expect(seedRun.code, `holo evidence:seed exit code\n${seedRun.stderr}`).toBe(0);
  const seeded = JSON.parse(seedRun.stdout) as {
    ok: boolean;
    sourceId: string | null;
    claimId: string | null;
    errors: string[];
  };
  expect(seeded.ok, `holo evidence:seed ok\n${seeded.errors.join('\n')}`).toBe(true);
  expect(seeded.sourceId, 'evidence:seed sourceId').toBeTruthy();
  expect(seeded.claimId, 'evidence:seed claimId').toBeTruthy();
  const sourceId = seeded.sourceId as string;
  const claimId = seeded.claimId as string;
  const artifact = await completeSourceArtifact({
    sourceId,
    claimId,
    length: ARTIFACT_LEN,
    quote: QUOTE,
    offset: QUOTE_OFFSET,
    nonce,
  });
  return { sourceId, claimId, ...artifact };
}

async function seedAdmittedFixture(candidateId: string): Promise<AdmittedFixture> {
  const ingested = await seedIngestedSource(`admitted-${randomUUID().slice(0, 8)}`);

  await owner`
    UPDATE claims SET
      status = 'provisional',
      passes_gate = false,
      qualifying_grade = NULL,
      quote_text = ${QUOTE},
      component = ${COMPONENT},
      polarity = 'support',
      candidate_id = ${candidateId}
    WHERE id = ${ingested.claimId}
  `;

  await app`
    INSERT INTO claim_evidence_bindings (claim_id, source_id, source_domain, provenance_group, self_sourced)
    VALUES (${ingested.claimId}, ${ingested.sourceId}, 'sec.gov', 'web', 0)
  `;

  const outcome = await evaluateAndRecordAdmission(owner, {
    claimId: ingested.claimId,
    policy: { gradeFloor: GRADE_FLOOR, recencyWindowDays: RECENCY_WINDOW_DAYS },
    now: NOW,
  });
  expect(outcome.decision.status, 'evaluateAdmission must admit the quote-verified claim').toBe(
    'admitted'
  );
  expect(outcome.decision.passesGate).toBe(true);
  expect(outcome.decision.qualifyingGrade).toBe(0.92);

  return {
    sourceId: ingested.sourceId,
    claimId: ingested.claimId,
    digest: ingested.digest,
    normalizedText: ingested.normalizedText,
  };
}

function quoteOffset(normalizedText: string, quote: string): number {
  return normalizedText.indexOf(quote);
}

beforeAll(async () => {
  if (!PLATFORM_IT) return;

  const nonprodUrl = resolveNonprodUrl();
  if (!isHolocronNonprodDatabaseUrl(nonprodUrl)) {
    throw new Error(
      `fulcrum-evidence-immutability requires holocron_nonprod; resolved database was not nonprod`
    );
  }

  const login = createSql(nonprodUrl, { max: 1 });
  let tableOwner = '';
  try {
    const who = await login<{ u: string }[]>`SELECT current_user::text AS u`;
    const ownerRows = await login<{ owner: string }[]>`
      SELECT pg_catalog.pg_get_userbyid(c.relowner) AS owner
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'sources' AND c.relkind = 'r'
    `;
    tableOwner = ownerRows[0]?.owner ?? '';
    expect(tableOwner, 'sources table owner').toBeTruthy();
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

  await cleanupTaggedSources();
}, TIMEOUT);

afterAll(async () => {
  if (!PLATFORM_IT) return;
  try {
    await cleanupTaggedSources();
  } catch {
    // best-effort; GREEN freeze may block cleanup until claims are demoted
  }
  await mortal?.end({ timeout: 5 }).catch(() => undefined);
  await app?.end({ timeout: 5 }).catch(() => undefined);
  await owner?.end({ timeout: 5 }).catch(() => undefined);
});

describe('FUL-FIX-001 freeze admitted evidence (real Postgres holocron_nonprod)', () => {
  describe('AC-1: admitted source cannot be rewritten as mortal_context (PRIMARY)', () => {
    let fixture: AdmittedFixture | undefined;
    let candidateId = '';

    beforeAll(async () => {
      if (!PLATFORM_IT) return;
      candidateId = await seedFulcrumLadder();
      fixture = await seedAdmittedFixture(candidateId);
    }, TIMEOUT);

    itLive(
      'AC-1: UPDATE of an admitted source raises SOURCE_EVIDENCE_FROZEN and the quote offset stays 473',
      async () => {
        expect(fixture, 'admitted_claim_bound_to_artifact').toBeTruthy();
        const fx = fixture as AdmittedFixture;

        const preClaim = await owner<
          {
            id: string;
            passes_gate: boolean | null;
            qualifying_grade: number | null;
            quote_text: string | null;
          }[]
        >`
          SELECT id::text AS id, passes_gate, qualifying_grade, quote_text
          FROM claims WHERE id = ${fx.claimId}
        `;
        expect(preClaim[0]?.passes_gate).toBe(true);
        expect(preClaim[0]?.qualifying_grade).toBe(0.92);

        const preSource = await owner<{ length: number; content_hash: string | null }[]>`
          SELECT length(normalized_text)::int AS length, content_hash
          FROM sources WHERE id = ${fx.sourceId}
        `;
        expect(preSource[0]?.length).toBe(ARTIFACT_LEN);
        expect(preSource[0]?.content_hash).toBe(fx.digest);

        const mortalWho = await mortal<{ u: string }[]>`SELECT current_user::text AS u`;
        expect(mortalWho[0]?.u).toBe(MORTAL_ROLE);

        const upd = await attempt(
          mortal`UPDATE sources SET normalized_text = ${REWRITE_PLACEHOLDER} WHERE id = ${fx.sourceId}`
        );
        expect(upd, 'mortal_context UPDATE of an admitted source must raise').not.toBeNull();
        expect(upd?.message).toContain('SOURCE_EVIDENCE_FROZEN');

        const postSource = await owner<
          { length: number; content_hash: string | null; normalized_text: string | null }[]
        >`
          SELECT length(normalized_text)::int AS length, content_hash, normalized_text
          FROM sources WHERE id = ${fx.sourceId}
        `;
        expect(postSource[0]?.length).toBe(ARTIFACT_LEN);
        expect(postSource[0]?.normalized_text).not.toBe(REWRITE_PLACEHOLDER);
        expect(postSource[0]?.content_hash).toBe(fx.digest);

        const recomputed = quoteOffset(postSource[0]?.normalized_text ?? '', QUOTE);
        expect(recomputed).toBe(QUOTE_OFFSET);
        expect(recomputed).not.toBe(0);

        const postClaim = await owner<
          { passes_gate: boolean | null; qualifying_grade: number | null }[]
        >`
          SELECT passes_gate, qualifying_grade FROM claims WHERE id = ${fx.claimId}
        `;
        expect(postClaim[0]?.passes_gate).toBe(true);
        expect(postClaim[0]?.qualifying_grade).toBe(0.92);

        const digestCount = await owner<{ count: number }[]>`
          SELECT count(*)::int AS count FROM sources WHERE content_hash = ${fx.digest}
        `;
        expect(digestCount[0]?.count).toBe(1);

        const payload = {
          current_user: mortalWho[0]?.u,
          update_error: upd?.message,
          length: postSource[0]?.length,
          quote_offset: recomputed,
          passes_gate: postClaim[0]?.passes_gate,
          qualifying_grade: postClaim[0]?.qualifying_grade,
          digest_count: digestCount[0]?.count,
        };
        emitDbQuery('AC-1', payload);
        writeEvidence('AC-1-seeded-artifact.json', payload);
        writeEvidence('AC-1-green.txt', JSON.stringify(payload, null, 2));
      },
      TIMEOUT
    );
  });

  describe('AC-2: content_hash CHECK binds the digest to normalized_text', () => {
    itLive(
      'AC-2: a copied digest on different text raises sources_content_hash_binds_text',
      async () => {
        const textA = buildNormalizedText(
          ARTIFACT_LEN,
          QUOTE,
          QUOTE_OFFSET,
          `ac2a-${randomUUID().slice(0, 8)}`
        );
        const digestA = sha256Hex(textA);
        expect(digestA).toHaveLength(64);
        const textB = buildNormalizedText(
          ARTIFACT_LEN,
          'Independent filing language that is not the original quote text at all.',
          QUOTE_OFFSET,
          `ac2b-${randomUUID().slice(0, 8)}`
        );
        expect(textB).not.toBe(textA);
        expect(sha256Hex(textB)).not.toBe(digestA);

        await owner`DELETE FROM sources WHERE metadata_json->>${META_KEY} = ${runId} AND title LIKE ${'FUL-FIX-001 AC-2%'}`;

        const inserted = await owner<{ id: string }[]>`
          INSERT INTO sources (source_kind, content_hash, title, url, normalized_text, metadata_json)
          VALUES (
            'other',
            ${digestA},
            'FUL-FIX-001 AC-2 first',
            ${`https://holocron.local/ful-fix-001/${runId}/ac2-a`},
            ${textA},
            ${owner.json({ [META_KEY]: runId, ac: 'AC-2' })}::jsonb
          )
          RETURNING id::text AS id
        `;
        expect(inserted[0]?.id, 'first INSERT must succeed').toBeTruthy();

        const afterFirst = await owner<{ count: number }[]>`
          SELECT count(*)::int AS count FROM sources
          WHERE metadata_json->>${META_KEY} = ${runId} AND metadata_json->>'ac' = 'AC-2'
        `;
        expect(afterFirst[0]?.count).toBe(1);

        const second = await attempt(
          owner`INSERT INTO sources (source_kind, content_hash, title, url, normalized_text, metadata_json)
            VALUES (
              'other',
              ${digestA},
              'FUL-FIX-001 AC-2 second',
              ${`https://holocron.local/ful-fix-001/${runId}/ac2-b`},
              ${textB},
              ${owner.json({ [META_KEY]: runId, ac: 'AC-2' })}::jsonb
            )`
        );
        expect(second, 'second INSERT must raise').not.toBeNull();
        const named =
          (second?.constraint ?? '') === 'sources_content_hash_binds_text' ||
          (second?.message ?? '').includes('sources_content_hash_binds_text');
        expect(
          named,
          `second INSERT must name sources_content_hash_binds_text; got ${second?.message}`
        ).toBe(true);

        const afterSecond = await owner<{ count: number }[]>`
          SELECT count(*)::int AS count FROM sources
          WHERE metadata_json->>${META_KEY} = ${runId} AND metadata_json->>'ac' = 'AC-2'
        `;
        expect(afterSecond[0]?.count).toBe(1);

        const surviving = await owner<{ content_hash: string | null }[]>`
          SELECT content_hash FROM sources
          WHERE metadata_json->>${META_KEY} = ${runId} AND metadata_json->>'ac' = 'AC-2'
        `;
        expect(surviving[0]?.content_hash).toHaveLength(64);
        expect(surviving[0]?.content_hash).toBeTruthy();

        const bound = await owner<{ count: number }[]>`
          SELECT count(*)::int AS count FROM sources
          WHERE metadata_json->>${META_KEY} = ${runId}
            AND metadata_json->>'ac' = 'AC-2'
            AND content_hash = encode(sha256(normalized_text::bytea), 'hex')
        `;
        expect(bound[0]?.count).toBe(1);

        const mismatched = await owner<{ count: number }[]>`
          SELECT count(*)::int AS count FROM sources
          WHERE metadata_json->>${META_KEY} = ${runId}
            AND metadata_json->>'ac' = 'AC-2'
            AND content_hash <> encode(sha256(normalized_text::bytea), 'hex')
        `;
        expect(mismatched[0]?.count).toBe(0);

        const payload = {
          first_count: afterFirst[0]?.count,
          second_error: second?.message,
          surviving_hash_len: surviving[0]?.content_hash?.length,
          bound_count: bound[0]?.count,
        };
        emitDbQuery('AC-2', payload);
        writeEvidence('AC-2-seeded-artifact.json', payload);
        writeEvidence('AC-2-green.txt', JSON.stringify(payload, null, 2));
      },
      TIMEOUT
    );
  });

  describe('AC-3: freeze fires for holocron_app and mortal_context', () => {
    let fixture: AdmittedFixture | undefined;
    let candidateId = '';

    beforeAll(async () => {
      if (!PLATFORM_IT) return;
      candidateId = await seedFulcrumLadder();
      fixture = await seedAdmittedFixture(candidateId);
    }, TIMEOUT);

    itLive(
      'AC-3: both holocron_app and mortal_context UPDATE raise SOURCE_EVIDENCE_FROZEN',
      async () => {
        expect(fixture, 'admitted_claim_bound_to_artifact').toBeTruthy();
        const fx = fixture as AdmittedFixture;

        const appWho = await app<{ u: string }[]>`SELECT current_user::text AS u`;
        const mortalWho = await mortal<{ u: string }[]>`SELECT current_user::text AS u`;
        const roles = [appWho[0]?.u ?? '', mortalWho[0]?.u ?? ''];
        expect(roles, 'captured current_user values').toEqual([HOLOCRON_APP_ROLE, MORTAL_ROLE]);
        expect(new Set(roles).size, 'two distinct role identities').toBe(2);

        const appUpd = await attempt(
          app`UPDATE sources SET normalized_text = ${'rewritten by app'} WHERE id = ${fx.sourceId}`
        );
        expect(appUpd, 'holocron_app UPDATE must raise').not.toBeNull();
        expect(appUpd?.message).toContain('SOURCE_EVIDENCE_FROZEN');

        const mortalUpd = await attempt(
          mortal`UPDATE sources SET normalized_text = ${'rewritten by app'} WHERE id = ${fx.sourceId}`
        );
        expect(mortalUpd, 'mortal_context UPDATE must raise').not.toBeNull();
        expect(mortalUpd?.message).toContain('SOURCE_EVIDENCE_FROZEN');

        const post = await owner<{ length: number }[]>`
          SELECT length(normalized_text)::int AS length FROM sources WHERE id = ${fx.sourceId}
        `;
        expect(post[0]?.length).toBe(ARTIFACT_LEN);
        expect(post[0]?.length).not.toBe(0);

        const payload = {
          roles,
          app_error: appUpd?.message,
          mortal_error: mortalUpd?.message,
          length: post[0]?.length,
        };
        emitDbQuery('AC-3', payload);
        writeEvidence('AC-3-seeded-artifact.json', payload);
        writeEvidence('AC-3-green.txt', JSON.stringify(payload, null, 2));
      },
      TIMEOUT
    );
  });

  describe('AC-4: unbound ingested source stays editable', () => {
    itLive(
      'AC-4: a source with 0 admitted bindings can be re-normalized with a matching digest',
      async () => {
        const triggers = await owner<{ tgname: string }[]>`
          SELECT tgname::text AS tgname
          FROM pg_trigger
          WHERE tgrelid = 'sources'::regclass
            AND NOT tgisinternal
            AND tgname = 'sources_evidence_frozen_guard'
        `;
        expect(
          triggers.map((t) => t.tgname),
          'sources_evidence_frozen_guard must be installed so the freeze is conditional, not absent'
        ).toEqual(['sources_evidence_frozen_guard']);

        const ingested = await seedIngestedSource(`unbound-${randomUUID().slice(0, 8)}`);
        const bindings = await owner<{ count: number }[]>`
          SELECT count(*)::int AS count FROM claim_evidence_bindings
          WHERE source_id = ${ingested.sourceId}
        `;
        expect(bindings[0]?.count).toBe(0);

        const preHash = ingested.digest;
        const newText = buildNormalizedText(
          RENORM_LEN,
          '',
          0,
          `renorm-${randomUUID().slice(0, 8)}`
        );
        expect(newText).toHaveLength(RENORM_LEN);
        const newHash = sha256Hex(newText);
        expect(newHash).toHaveLength(64);
        expect(newHash).not.toBe(preHash);

        const updated = await owner<{ id: string }[]>`
          UPDATE sources SET
            normalized_text = ${newText},
            content_hash = ${newHash}
          WHERE id = ${ingested.sourceId}
          RETURNING id::text AS id
        `;
        expect(updated, 'unbound UPDATE must succeed').toHaveLength(1);
        const updateCount = Number((updated as unknown as { count: number }).count);
        expect(updateCount, 'UPDATE 1').toBe(1);

        const post = await owner<{ length: number; content_hash: string | null }[]>`
          SELECT length(normalized_text)::int AS length, content_hash
          FROM sources WHERE id = ${ingested.sourceId}
        `;
        expect(post[0]?.length).toBe(RENORM_LEN);
        expect(post[0]?.content_hash).toBe(newHash);
        expect(post[0]?.content_hash).toHaveLength(64);
        expect(post[0]?.content_hash).not.toBe(preHash);

        const bound = await owner<{ count: number }[]>`
          SELECT count(*)::int AS count FROM sources
          WHERE id = ${ingested.sourceId}
            AND content_hash = encode(sha256(normalized_text::bytea), 'hex')
        `;
        expect(bound[0]?.count).toBe(1);

        const stillThere = await owner<{ count: number }[]>`
          SELECT count(*)::int AS count FROM sources WHERE id = ${ingested.sourceId}
        `;
        expect(stillThere[0]?.count).not.toBe(0);

        const payload = {
          binding_count: bindings[0]?.count,
          update_count: updateCount,
          length: post[0]?.length,
          new_hash_len: post[0]?.content_hash?.length,
          hash_changed: post[0]?.content_hash !== preHash,
          bound_count: bound[0]?.count,
        };
        emitDbQuery('AC-4', payload);
        writeEvidence('AC-4-seeded-artifact.json', payload);
        writeEvidence('AC-4-green.txt', JSON.stringify(payload, null, 2));
      },
      TIMEOUT
    );
  });
});
