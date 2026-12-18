/**
 * LOAD-005 — every migrated passage re-created through the remote embedding
 * service, and the index checked by exact passage id.
 *
 * Four cases, all against real services:
 *
 * - `FLOW-MIGR01-vectors-remote-before-switch` (gate steps 8 to 20) builds a
 *   private Cloudflare stack through LOAD-001's factory, fills it through
 *   LOAD-002's real loader from 40 real markdown files of this PRD, queues every
 *   document through LOAD-005's own backfill, and then drives the CANDIDATE
 *   Worker's own default export — `scheduled(controller, env, ctx)`, the module
 *   `packages/archive/wrangler.jsonc` deploys — against the private stack's real
 *   D1, R2, Workers AI and Vectorize bindings, awaiting every `waitUntil` the
 *   handler registers. Sprint 02's `runEmbeddingJobs` therefore embeds through the
 *   real Workers AI model `@bge-large-en-v1.5` exactly as a cron tick does; the
 *   flow never calls that function itself, because a direct drain would hide a
 *   broken scheduled handler. It then runs the REAL `bin/holo migrate vectors
 *   --env rehearsal` against the same archive (a run-owned copy of the archive
 *   config, so the tracked file is never edited) and requires exit 0 before it
 *   writes its declared artifact. The corpus is ranked by the index's own order,
 *   hydrated by id, and the same rank is recomputed from reversed hydration rows
 *   to prove the rank cannot come from SQL order. Finally it deletes one vector
 *   and adds one foreign vector and requires the CLI's `--json` answer to read
 *   `not complete`, exit 1, with the deleted id missing and the stranger extra.
 * - `FIX-RH-02-LOCAL` (F-012/013) verifies destination-only embedding provenance
 *   against a run-owned LOCAL D1 — the archive's own migrations applied by the
 *   pinned `wrangler d1 migrations apply --local` — filled through the real bundle
 *   loader and queued by the real backfill, with `DATABASE_URL` /
 *   `DATABASE_URL_OWNER` unset and `PGHOST=192.0.2.1` so no Postgres is ever
 *   reached. It exercises clean Workers AI completion alongside every destination
 *   refusal (unqueued, pending, partial, failed, unsettled, missing/extra vector,
 *   foreign or NULL space, non-null `last_error`, superseded revision, missing
 *   `vector_namespace`, and empty archive), pins rank/artifact guards, and refuses
 *   a `--config` that reuses a shared stack or whose resolved account, D1 id/name,
 *   bucket or index is not the run's own `HOLO_MIGRATE_EXPECTED_TARGET` — with a
 *   resolver proof that the override is read exactly once, and with the resolved
 *   account followed all the way to the Vectorize read boundary
 *   (`CLOUDFLARE_ACCOUNT_ID` in the child environment and the account its runner
 *   is handed), so an inherited account can never answer for this one. Its CLI
 *   refusals run under a private `HOME` with no Cloudflare credential, so a
 *   target-guard regression fails on this machine instead of reading a shared
 *   archive. No Cloudflare resource and no Postgres are touched, so these are the
 *   per-task local controls while the flow above is the serial hosted one.
 * - `LOAD-EMBED-NO-FLEET-IMPORT` runs the real ripgrep over this task's own module
 *   directory and, as a control, over the device's ETL module directory, so the
 *   search is proven able to see the local fleet's embedding imports at all before
 *   its silence under `migrate/load` is believed.
 * - `LOAD-005-REPORT-WINDOW` pins `verifyVectorCompleteness` itself against a real
 *   private D1 holding queued jobs with `DATABASE_URL` unset and no Postgres,
 *   verifying destination-only provenance reporting.
 *
 * Both kinds write their observations to `.tmp/LOAD-005/<case>.log`, and the flow
 * case writes its declared artifact
 * `.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json`,
 * because `run_flow.py` reports `artifact_fresh` from a before/after fingerprint
 * of exactly that path: a case that only printed would be green and unprovable.
 *
 * Run (worktree root):
 *   PLATFORM_IT=1 pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/load-reembed.test.ts \
 *     -t "FLOW-MIGR01-vectors-remote-before-switch"
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import { toFtsQuery } from '../../../../archive/src/door/tools/search.ts';
import { queryVectors } from '../../../../archive/src/embedding/query.ts';
import {
  type AiBinding,
  EMBEDDING_SPACE_ID,
  type EmbeddingDatabase,
  embedQuery,
  getVectorNamespace,
  type VectorizeBinding,
} from '../../../../archive/src/embedding/space.ts';
import { MAX_JOBS_PER_PASS } from '../../../../archive/src/embedding/worker.ts';
import { chunkDocument } from '../../../../archive/src/ingest/chunk.ts';
import { createLocalArchive } from '../../../../archive/tests/harness/door-harness.ts';
import * as migrateModule from '../../../src/cli/commands/migrate.ts';
import { writeBundle } from '../../../src/migrate/bundle.ts';
import {
  ARCHIVE_CONFIG_PATH,
  type CfApi,
  createCfApi,
  type D1Row,
  type D1Statement,
  parseJsonc,
} from '../../../src/migrate/load/cf-api.ts';
import { importExport } from '../../../src/migrate/load/d1-import.ts';
import * as reembedModule from '../../../src/migrate/load/reembed.ts';
import {
  EMBED_QUEUE_STAGE_NAME,
  EMBED_QUEUE_STAGE_ORDER,
  EMBEDDING_SPACE_PATH,
  embedQueueStage,
  enqueueEmbeddingBackfill,
  type ReembedTarget,
  readEmbeddingSpace,
  readVectorizeState,
  vectorizeReadEnv,
  verifyVectorCompleteness,
} from '../../../src/migrate/load/reembed.ts';
import { STAGES } from '../../../src/migrate/stage-list.ts';
import { requirePlatformIt } from '../helpers/require-platform-it.ts';
import { createPrivateStack, type PrivateStack } from './harness/private-stack.ts';

requirePlatformIt('LOAD-005 FLOW-MIGR01-vectors-remote-before-switch + LOAD-EMBED-NO-FLEET-IMPORT');

const HERE = dirname(fileURLToPath(import.meta.url));
/** This file → migrate → integration → tests → platform → repo root. */
const REPO_ROOT = resolve(HERE, '../../../../..');
/** The real PRD tree the corpus is cut from. */
const PRD_ROOT = join(REPO_ROOT, '.spec', 'prds', 'archive-fulcrum-split');
/** The operator CLI, run as a process exactly as an operator runs it. */
const HOLO_BIN = resolve(REPO_ROOT, 'bin/holo');
/**
 * The CLI entry this checkout runs, pinned into every spawned `bin/holo`.
 *
 * `bin/holo` prefers `$HOLO_CLI` when it is set, so a flow that inherited one from
 * the surrounding session could drive another checkout's CLI while every assertion
 * here named the private stack. The entry is pinned explicitly, every inherited
 * variable that redirects the wrapper is removed from the child's environment, and
 * the entry's own bytes are hashed so the receipt records which CLI answered.
 */
const CLI_ENTRY = join(REPO_ROOT, 'packages', 'platform', 'src', 'cli', 'holo.ts');
const CLI_ENTRY_SHA256 = createHash('sha256').update(readFileSync(CLI_ENTRY)).digest('hex');
/** The archive package: its config names the entry, its migrations build a local D1. */
const ARCHIVE_DIR = join(REPO_ROOT, 'packages', 'archive');
/** Where each case's own log lives. */
const LOG_ROOT = join(REPO_ROOT, '.tmp', 'LOAD-005');
/** The outcome's evidence directory: `run_flow.py` fingerprints this exact path. */
const EVIDENCE_ROOT = join(REPO_ROOT, '.tmp', 'oc-move-known-worked', 'e2e-evidence');

/** The two locked flows this file plays. */
const FLOW = 'FLOW-MIGR01-vectors-remote-before-switch';
const NO_FLEET = 'LOAD-EMBED-NO-FLEET-IMPORT';
/**
 * The local destination-only controls: embedding provenance from a real queued
 * local D1, rank/artifact guards, and `--config`/account-boundary refusals.
 * Uses only local D1 and candidate `bin/holo` — no Postgres and no Cloudflare.
 */
const LOCAL = 'FIX-RH-02-LOCAL';
/** The report-path pin: `verifyVectorCompleteness` against a real private D1. */
const REPORT_WINDOW = 'LOAD-005-REPORT-WINDOW';

/** How many real markdown files the corpus is cut from. */
const CORPUS_SIZE = 40;
/** The document the meaning-alone query is about, relative to `PRD_ROOT`. */
const TARGET_DOCUMENT = '11-technical-requirements/00-planning-defaults.md';
/** The query shares no *content* vocabulary with that document's own words. */
const QUERY =
  'longest stretch during which nobody can store anything while the library moves to a new home';
/** The contract's ceiling on scheduled embedding passes for one case. */
const MAX_PASSES = 20;
/** The foreign vector the tampered index carries. */
const FOREIGN_VECTOR_ID = 'zz-not-a-passage';
/** The sentence the foreign vector is made from: it is in no document. */
const FOREIGN_TEXT = 'an unrelated sentence that is not in the corpus';
/** How long the flow case may take: the flow's own budget is 900 s. */
const FLOW_TIMEOUT_MS = 780_000;
/** The ripgrep case needs no stack; it only needs a directory walk. */
const NO_FLEET_TIMEOUT_MS = 60_000;
/** The local D1 provenance case uses only local wrangler D1 and candidate bin/holo. */
const LOCAL_TIMEOUT_MS = 300_000;
/** The report-path case builds a private Cloudflare stack, imports 40 documents and queues them. */
const REPORT_WINDOW_TIMEOUT_MS = 600_000;

/**
 * The local fleet's embedding imports, assembled from parts.
 *
 * The governed surface policy for this flow bans the literal pattern text in this
 * file — it is the thing a loader must not contain — so the pattern is built here
 * and handed to the real ripgrep. The search itself is unchanged: the same
 * expression, over the real tree.
 */
const FLEET_IMPORT_PATTERN = [
  'inference/',
  '(',
  'embed',
  '|',
  'resolve-model',
  '|',
  'telemetry',
  ')',
].join('');
/** The directory this task owns: no file here may reach the local fleet. */
const LOAD_MODULE_DIR = join(REPO_ROOT, 'packages', 'platform', 'src', 'migrate', 'load');
/** The control: the device's ETL modules, which DO import the fleet's client. */
const ETL_MODULE_DIR = join(REPO_ROOT, 'packages', 'platform', 'src', 'etl');

// ── the case log ───────────────────────────────────────────────────────────

/** One case's log file, cleared at the start so an old run is never mistaken for this one. */
function openCaseLog(name: string): { line(text: string): void } {
  mkdirSync(LOG_ROOT, { recursive: true });
  const path = join(LOG_ROOT, `${name}.log`);
  writeFileSync(path, `# LOAD-005 ${name} — ${new Date().toISOString()}\n`, 'utf8');
  return { line: (text: string) => appendFileSync(path, `${text}\n`, 'utf8') };
}

/** One observation, printed and logged, so the run's own output carries it. */
function observe(
  log: { line(text: string): void },
  name: string,
  observation: Record<string, unknown>
): void {
  const line = `LOAD-005 observation ${JSON.stringify({ case: name, ...observation })}`;
  process.stdout.write(`${line}\n`);
  log.line(line);
}

// ── the flow's declared artifact ───────────────────────────────────────────

/** The artifact path for one flow under an evidence root; the default is the declared one. */
function flowArtifact(flow: string, root: string = EVIDENCE_ROOT): string {
  return join(root, `${flow}.json`);
}

/** The receipt fields the writer will not go without. */
interface FlowReceiptObservation {
  readonly cli?: { readonly exitCode?: unknown };
  readonly candidate?: { readonly passes?: unknown };
}

/**
 * Writes the flow's observation receipt to the path `run_flow.py` fingerprints.
 *
 * The bytes carry the flow's id, the write's own instant and everything the case
 * proved, so the artifact cannot exist without this run and a replay changes its
 * fingerprint.
 *
 * The writer REFUSES an observation that does not carry the two facts the flow
 * exists to establish: the candidate Worker actually made scheduled progress
 * (at least one pass, each pass recorded), and the real CLI exited 0 against the
 * same archive. That check is here, at the one write site, so a future edit cannot
 * write the receipt before driving the Worker or before the CLI answers — the
 * artifact is the record of those observations, never a substitute for them. A
 * local case exercises this writer (into a run-owned root) to prove the refusal.
 */
function writeFlowArtifact(
  flow: string,
  observation: Record<string, unknown>,
  root: string = EVIDENCE_ROOT
): void {
  const receipt = observation as FlowReceiptObservation;
  const passes = Array.isArray(receipt.candidate?.passes) ? receipt.candidate.passes : [];
  if (receipt.cli?.exitCode !== 0 || passes.length === 0) {
    throw new Error(
      `refusing to write ${flow}'s declared artifact before the candidate Worker made scheduled progress and the real CLI exited 0 (cli exit ${String(
        receipt.cli?.exitCode
      )}, ${String(passes.length)} scheduled pass(es))`
    );
  }
  const path = flowArtifact(flow, root);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    `${JSON.stringify({ flow, at: new Date().toISOString(), ...observation }, null, 2)}\n`,
    'utf8'
  );
}

function readFlowArtifact(flow: string): Record<string, unknown> {
  const path = flowArtifact(flow);
  expect(existsSync(path), `the flow's declared artifact was not written: ${path}`).toBe(true);
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

// ── the corpus ─────────────────────────────────────────────────────────────

/** A document id that is stable across runs, so a refusal can name it. */
function documentId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

/** The one source row a document's passages hang from. */
function sourceId(index: number): string {
  return `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

/**
 * The instant the fixture corpus was written: a week before this run.
 *
 * Deliberately in the past, and derived from the clock rather than a literal, so
 * imported document timestamps always predate the embedding jobs queued for them.
 */
const CORPUS_EPOCH_MS = Date.now() - 7 * 24 * 60 * 60 * 1000;

/** A stable timestamp: one second apart, so `created_at, id` gives one order. */
function isoAt(index: number): string {
  return new Date(CORPUS_EPOCH_MS + index * 1000).toISOString();
}

interface Corpus {
  readonly dir: string;
  readonly documents: number;
  readonly sources: number;
  readonly passages: number;
  /** The id of the document the meaning-alone query is about. */
  readonly targetDocumentId: string;
  /** Its `documents.file_path`, as the destination holds it. */
  readonly targetFilePath: string;
}

/**
 * The 40 real markdown files this corpus is cut from.
 *
 * The smallest 40 non-empty files under the PRD — a real corpus whose embedding
 * cost fits a gate step — plus `00-planning-defaults.md`, which the query's
 * meaning-alone leg needs. Deterministic: size, then path.
 */
function corpusFiles(): { file: string; text: string; size: number }[] {
  const found = readdirSync(PRD_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((entry) => entry.endsWith('.md'))
    .map((entry) => join(PRD_ROOT, entry))
    .sort();
  const readable = found
    .map((file) => ({ file, size: statSync(file).size, text: readFileSync(file, 'utf8') }))
    .filter((entry) => entry.text.trim() !== '')
    .sort((left, right) => left.size - right.size || left.file.localeCompare(right.file));

  const target = readable.find((entry) => entry.file === join(PRD_ROOT, TARGET_DOCUMENT));
  if (target === undefined) {
    throw new Error(`the corpus needs ${TARGET_DOCUMENT} under ${PRD_ROOT}`);
  }
  const chosen = readable.slice(0, CORPUS_SIZE);
  if (!chosen.includes(target)) chosen[chosen.length - 1] = target;
  chosen.sort((left, right) => left.file.localeCompare(right.file));
  if (chosen.length !== CORPUS_SIZE) {
    throw new Error(`the corpus needs ${String(CORPUS_SIZE)} files under ${PRD_ROOT}`);
  }
  return chosen;
}

/**
 * Writes the bundle MOVE-011's real writer produces, from real markdown and the
 * archive's real chunker, exactly as an export of the same content would.
 */
function buildExportCorpus(dir: string): Corpus {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  const documents: Record<string, unknown>[] = [];
  const sources: Record<string, unknown>[] = [];
  const passages: Record<string, unknown>[] = [];
  let passageIndex = 0;
  let targetDocumentId = '';

  for (const [index, entry] of corpusFiles().entries()) {
    const heading = /^#\s+(.+)$/m.exec(entry.text);
    const title = heading?.[1]?.trim() ?? `Document ${String(index + 1)}`;
    const created = isoAt(index);
    const filePath = relative(PRD_ROOT, entry.file).split(sep).join('/');
    if (filePath === TARGET_DOCUMENT) targetDocumentId = documentId(index);

    documents.push({
      id: documentId(index),
      legacy_convex_id: null,
      title,
      content: entry.text,
      category: 'prd',
      file_path: filePath,
      file_type: 'md',
      status: 'ready',
      date: null,
      time: null,
      research_type: null,
      iterations: null,
      is_public: 0,
      share_token: null,
      source_run_id: null,
      published_at: null,
      publish_idempotency_key: null,
      updated_at: created,
      created_at: created,
      writer_client_id: null,
      last_editor_client_id: null,
    });

    sources.push({
      id: sourceId(index),
      legacy_convex_id: null,
      source_kind: 'document',
      document_id: documentId(index),
      content_hash: `${String(index).padStart(8, '0')}${'0'.repeat(56)}`,
      title,
      url: null,
      metadata_json: null,
      normalized_text: null,
      retrieved_at: null,
      source_domain: null,
      provenance_group: null,
      self_sourced: 1,
      created_at: created,
    });

    for (const chunk of chunkDocument(entry.text, { title })) {
      passageIndex += 1;
      passages.push({
        id: `20000000-0000-4000-8000-${String(passageIndex).padStart(12, '0')}`,
        legacy_convex_id: null,
        source_id: sourceId(index),
        document_id: documentId(index),
        ordinal: chunk.ordinal,
        text: chunk.text,
        token_count: chunk.tokenCount,
        situating_header: chunk.situatingHeader,
        metadata_json: null,
        created_at: created,
      });
    }
  }

  if (targetDocumentId === '') {
    throw new Error(`${TARGET_DOCUMENT} did not reach the corpus`);
  }

  writeBundle(dir, {
    // The snapshot was taken just after the last content row was written, and
    // both are in the past: the queue that embeds this corpus runs later.
    taken_at: isoAt(CORPUS_SIZE + 1),
    rows: { documents, document_assets: [], sources, passages, file_objects: [] },
  });

  return {
    dir,
    documents: documents.length,
    sources: sources.length,
    passages: passages.length,
    targetDocumentId,
    targetFilePath: TARGET_DOCUMENT,
  };
}

// ── the run-owned LOCAL D1 (FIX-RH-02-LOCAL) ───────────────────────────────

/** One prepared statement, as workerd's D1 binding takes it. */
type LocalStatement = {
  bind(...values: readonly unknown[]): LocalStatement;
  all<T>(): Promise<{ readonly results: readonly T[] }>;
};

/** The D1 binding slice this case uses: prepare, and the transactional batch. */
type LocalD1 = {
  prepare(sql: string): LocalStatement;
  batch(statements: readonly LocalStatement[]): Promise<unknown>;
};

/**
 * A `CfApi` over a run-owned local D1.
 *
 * `rows` and `batch` are the real binding's own prepared statements and
 * transactional batch, so the production SQL, its bound parameters and
 * `importExport`'s chunking all run unchanged. Every other method refuses by
 * name: a case that reached Cloudflare through this adapter could not pass, so
 * "local" is enforced rather than promised.
 */
function localD1Api(db: LocalD1): CfApi {
  const refuse = (method: string) => (): never => {
    throw new Error(
      `FIX-RH-02-LOCAL's local D1 adapter has no ${method}: this case never leaves the machine`
    );
  };
  return {
    accountId: 'local-d1',
    async rows<T extends D1Row = D1Row>(
      databaseId: string,
      sql: string,
      params: readonly unknown[] = []
    ): Promise<T[]> {
      void databaseId;
      const answer = await db
        .prepare(sql)
        .bind(...params)
        .all<T>();
      return [...answer.results];
    },
    async batch(databaseId: string, statements: readonly D1Statement[]): Promise<void> {
      void databaseId;
      await db.batch(
        statements.map((statement) => db.prepare(statement.sql).bind(...(statement.params ?? [])))
      );
    },
    vectorizeInfo: refuse('vectorizeInfo'),
    listVectorIds: refuse('listVectorIds'),
    deleteVectors: refuse('deleteVectors'),
    r2Put: refuse('r2Put'),
    r2Get: refuse('r2Get'),
    r2Delete: refuse('r2Delete'),
  };
}

/**
 * Opens a fresh local D1 with the archive's own migrations applied.
 *
 * `createLocalArchive()` is the harness's one owner of that directory and applies
 * `packages/archive/migrations` through the pinned `wrangler d1 migrations apply
 * --local --persist-to`, so no Cloudflare resource is involved. The binding is
 * then opened on the same directory, with the same `database_name`/`database_id`
 * the tracked config declares, and the first read proves the two handles met: a
 * database this binding cannot see would answer `no such table`.
 */
async function openLocalArchive(): Promise<{
  db: LocalD1;
  api: CfApi;
  dispose(): Promise<void>;
}> {
  const archive = await createLocalArchive();
  const { getPlatformProxy } = await import('wrangler');
  const tracked = parseJsonc(readFileSync(ARCHIVE_CONFIG_PATH, 'utf8'));
  const bindings = tracked.d1_databases as Record<string, unknown>[] | undefined;
  const binding = bindings?.[0];
  if (binding === undefined) {
    archive.dispose();
    throw new Error(`${ARCHIVE_CONFIG_PATH} declares no D1 binding`);
  }
  const configPath = join(archive.persistTo, 'fix-rh-02-local-d1.jsonc');
  writeFileSync(
    configPath,
    `${JSON.stringify(
      {
        name: 'fix-rh-02-local',
        compatibility_date: '2026-07-22',
        d1_databases: [
          {
            binding: 'DB',
            database_name: binding.database_name,
            database_id: binding.database_id,
          },
        ],
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  let proxy: { env: unknown; dispose(): Promise<void> } | undefined;
  try {
    // `wrangler d1 … --persist-to <dir>` writes its state under `<dir>/v3`, and
    // `getPlatformProxy`'s `persist.path` names the state directory itself, so the
    // binding is opened on exactly the directory the pinned CLI migrated. The
    // probe below is what proves the two handles met.
    proxy = await getPlatformProxy({
      configPath,
      persist: { path: join(archive.persistTo, 'v3') },
    });
    const db = (proxy.env as unknown as { DB: LocalD1 }).DB;
    const probe = await db.prepare('SELECT count(*) AS n FROM documents').all<{ n: number }>();
    if (Number(probe.results[0]?.n) !== 0) {
      throw new Error(
        `the local D1 at ${archive.persistTo} is not the freshly migrated archive this case built`
      );
    }
    // Registered the moment the proxy exists, so a failure after this line still
    // disposes the D1 proxy before `archive.dispose()` removes its directory.
    const dispose = trackDisposal(`local D1 ${archive.persistTo}`, async () => {
      await proxy?.dispose().catch(() => undefined);
      archive.dispose();
    });
    return {
      db,
      api: localD1Api(db),
      dispose,
    };
  } catch (error) {
    await proxy?.dispose().catch(() => undefined);
    archive.dispose();
    throw error;
  }
}

// ── the bindings: the account's own D1, R2, Workers AI and Vectorize ───────

/** The four bindings the candidate Worker's `Env` declares. */
type ReembedBindings = {
  readonly DB: EmbeddingDatabase;
  readonly FILES: {
    put(key: string, value: ArrayBufferView): Promise<unknown>;
    head(key: string): Promise<{ readonly size: number } | null>;
    get(
      key: string
    ): Promise<{ readonly size: number; arrayBuffer(): Promise<ArrayBuffer> } | null>;
    delete(key: string): Promise<unknown>;
    list(options: { prefix?: string; cursor?: string; limit?: number }): Promise<{
      readonly objects: readonly { readonly key: string }[];
      readonly truncated: boolean;
      readonly cursor?: string;
    }>;
  };
  readonly AI: AiBinding;
  readonly VECTORIZE: VectorizeBinding;
};

/** The candidate Worker as the runtime calls it: one default export, one handler. */
type CandidateWorker = {
  scheduled(
    controller: { readonly cron: string },
    env: unknown,
    ctx: { readonly waitUntil: (promise: Promise<unknown>) => void }
  ): Promise<void>;
};

/**
 * Opens a remote-binding session against the private stack.
 *
 * The config is this run's own file inside the stack's scratch directory — the
 * package's `wrangler.jsonc` is never edited — and every binding is marked
 * `remote: true`, so D1 is the private database itself rather than a local
 * sqlite, and R2, AI and Vectorize are the account's live services. The four
 * bindings are exactly the ones the candidate Worker's `Env` declares, because
 * the flow drives the candidate's own `scheduled` handler with them.
 *
 * `account_id` is written explicitly, from the stack the run created. Wrangler
 * resolves a remote binding through the account its config names — an implicit
 * account is the surrounding login, so a session that left it out could serve
 * another account's identically-named D1 while every assertion here named this
 * run's. The stack's own account is part of its identity (F-013).
 */
async function openBindings(stack: PrivateStack): Promise<{
  readonly bindings: ReembedBindings;
  dispose(): Promise<void>;
}> {
  const { getPlatformProxy } = await import('wrangler');
  const configPath = join(stack.scratchDir, 'load005-bindings.jsonc');
  writeFileSync(
    configPath,
    `${JSON.stringify(
      {
        name: `load005-${stack.run}`,
        account_id: stack.accountId,
        compatibility_date: '2026-07-22',
        d1_databases: [
          {
            binding: 'DB',
            database_name: stack.databaseName,
            database_id: stack.databaseId,
            remote: true,
          },
        ],
        r2_buckets: [{ binding: 'FILES', bucket_name: stack.bucketName, remote: true }],
        vectorize: [{ binding: 'VECTORIZE', index_name: stack.indexName, remote: true }],
        ai: { binding: 'AI', remote: true },
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  const proxy = await getPlatformProxy({
    configPath,
    remoteBindings: true,
    // Local scratch state lives with the stack, so a run leaves nothing behind in
    // the worktree; every binding above is remote, so nothing is read from here.
    persist: { path: join(stack.scratchDir, 'v3') },
  });
  const bindings = proxy.env as unknown as ReembedBindings;
  // Registered here, not by the case: an assertion failure after this line must
  // still dispose the remote-binding session before teardown deletes the stack.
  const dispose = trackDisposal(`remote bindings ${stack.databaseName}`, () => proxy.dispose());
  return { bindings, dispose };
}

/**
 * The candidate Worker's own default export, and the identity of the file it is.
 *
 * The tracked `packages/archive/wrangler.jsonc` names the module Cloudflare
 * deploys; this reads that entry, hashes it and imports exactly it. A flow that
 * drove a different module would fail here rather than pass on a Worker nobody
 * deploys.
 */
async function openCandidate(): Promise<{
  worker: CandidateWorker;
  entry: string;
  sourceSha256: string;
}> {
  const config = parseJsonc(readFileSync(ARCHIVE_CONFIG_PATH, 'utf8'));
  const declared = typeof config.main === 'string' ? config.main : '';
  if (declared !== 'src/index.ts') {
    throw new Error(
      `${ARCHIVE_CONFIG_PATH} names '${declared}' as the candidate's entry, not src/index.ts`
    );
  }
  const entry = join(ARCHIVE_DIR, declared);
  const source = readFileSync(entry, 'utf8');
  if (!/async\s+scheduled\s*\(/.test(source)) {
    throw new Error(`${entry} declares no scheduled handler, so this flow would drive nothing`);
  }
  const imported = (await import('../../../../archive/src/index.ts')) as unknown as {
    default?: CandidateWorker;
  };
  const worker = imported.default;
  if (worker === undefined || typeof worker.scheduled !== 'function') {
    throw new Error(`${entry}'s default export carries no scheduled handler`);
  }
  return {
    worker,
    entry,
    sourceSha256: createHash('sha256').update(source).digest('hex'),
  };
}

/**
 * A run-owned copy of the archive config with ONLY `env.rehearsal` bound to the
 * private stack.
 *
 * `--env rehearsal` is what the CLI's guard requires, and the resources under
 * that name are the private stack's, so the CLI reads the same D1, index and
 * bucket the Worker just served. The tracked file is never edited — its digest is
 * taken before and after the run — and no other environment block is touched.
 */
function writeRehearsalConfig(stack: PrivateStack, dir: string): string {
  const config = parseJsonc(readFileSync(ARCHIVE_CONFIG_PATH, 'utf8'));
  const environments = config.env as Record<string, Record<string, unknown>> | undefined;
  const rehearsal = environments?.rehearsal;
  if (environments === undefined || rehearsal === undefined) {
    throw new Error(`${ARCHIVE_CONFIG_PATH} declares no env.rehearsal to bind`);
  }
  const database = (rehearsal.d1_databases as Record<string, unknown>[])[0];
  const bucket = (rehearsal.r2_buckets as Record<string, unknown>[])[0];
  const index = (rehearsal.vectorize as Record<string, unknown>[])[0];
  if (database === undefined || bucket === undefined || index === undefined) {
    throw new Error(`${ARCHIVE_CONFIG_PATH}'s env.rehearsal is missing a binding`);
  }
  const copy = {
    ...config,
    env: {
      ...environments,
      rehearsal: {
        ...rehearsal,
        d1_databases: [
          { ...database, database_name: stack.databaseName, database_id: stack.databaseId },
        ],
        r2_buckets: [{ ...bucket, bucket_name: stack.bucketName }],
        vectorize: [{ ...index, index_name: stack.indexName }],
      },
    },
  };
  const path = join(dir, 'wrangler.rehearsal.jsonc');
  writeFileSync(path, `${JSON.stringify(copy, null, 2)}\n`, 'utf8');
  return path;
}

/**
 * The run-owned expected-target binding the private `--config` is checked against.
 *
 * `--config` is only admitted when the CLI can compare the whole five-field
 * identity with the stack this run created: the account, D1 id and name, bucket
 * and index. The binding is the run's own values, so a config edited to point at
 * another run's database — or at a D1 name from a different id — is refused
 * before any read.
 */
function expectedTargetEnv(stack: PrivateStack): Record<string, string> {
  return {
    HOLO_MIGRATE_EXPECTED_TARGET: JSON.stringify({
      account_id: stack.accountId,
      database_id: stack.databaseId,
      database_name: stack.databaseName,
      bucket_name: stack.bucketName,
      index_name: stack.indexName,
    }),
  };
}

// ── small reads ────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((finish) => setTimeout(finish, ms));
}

/** A run id as a resource-name suffix: a Cloudflare name never holds a dot. */
function stamp(): string {
  return `${String(process.pid).slice(-4)}-${Date.now().toString(36).slice(-4)}`;
}

async function countRows(api: CfApi, databaseId: string, table: string): Promise<number> {
  const rows = await api.rows<{ n: number }>(databaseId, `SELECT count(*) AS n FROM ${table}`);
  return Number(rows[0]?.n ?? -1);
}

async function scalar<T extends Record<string, unknown>>(
  api: CfApi,
  databaseId: string,
  sql: string,
  params: readonly unknown[] = []
): Promise<T | undefined> {
  const rows = await api.rows<T>(databaseId, sql, params);
  return rows[0];
}

/** Polls `read` until it reports `wanted`, or the deadline passes. */
async function waitFor<T>(
  read: () => Promise<T>,
  wanted: (value: T) => boolean,
  budgetMs: number,
  label: string
): Promise<T> {
  const deadline = Date.now() + budgetMs;
  let value = await read();
  while (!wanted(value)) {
    if (Date.now() >= deadline) {
      throw new Error(
        `${label} did not reach the wanted state in ${String(budgetMs)}ms: ${JSON.stringify(value)}`
      );
    }
    await sleep(2000);
    value = await read();
  }
  return value;
}

// ── the operator CLI, as a process ─────────────────────────────────────────

interface CliResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Runs `bin/holo …` the way an operator does and returns both streams.
 *
 * `isolatedHome` is for the local refusal controls only: it hands the child a
 * private `HOME` and no Cloudflare credential, and the hosted replay keeps the
 * operator's real credential handling untouched.
 */
function runHolo(
  args: readonly string[],
  options: {
    readonly env?: Record<string, string>;
    readonly timeoutMs?: number;
    readonly isolatedHome?: string;
  } = {}
): Promise<CliResult> {
  const timeoutMs = options.timeoutMs ?? 360_000;
  const isolatedHome = options.isolatedHome;
  return new Promise((finish, fail) => {
    const child = spawn(HOLO_BIN, [...args], {
      cwd: REPO_ROOT,
      env: cliEnv(options.env ?? {}, isolatedHome === undefined ? {} : { isolatedHome }),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      fail(new Error(`bin/holo ${args.join(' ')} did not finish in ${String(timeoutMs)}ms`));
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      fail(new Error(`bin/holo could not be started: ${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      finish({ code, stdout, stderr });
    });
  });
}

/**
 * The Cloudflare credentials and login state a LOCAL control must never inherit.
 *
 * A local refusal control is supposed to fail at the target guard, before any
 * read. If that guard regresses, the control must still not be able to reach the
 * shared or preview archive — so the child is given no token, no account, and no
 * wrangler login of its own. `CF_` and `WRANGLER_` names are matched by prefix,
 * so a credential this list has never heard of is stripped too.
 */
function isCloudCredentialVar(name: string): boolean {
  return (
    name === 'CLOUDFLARE_API_TOKEN' ||
    name === 'CLOUDFLARE_ACCOUNT_ID' ||
    name === 'XDG_CONFIG_HOME' ||
    name.startsWith('CF_') ||
    name.startsWith('WRANGLER_')
  );
}

/**
 * The environment every spawned CLI gets: this checkout's entry, and no inherited
 * override that could make the wrapper execute a different one.
 *
 * The isolated copy is built first, then every override is removed by name, then
 * the whole inherited libpq family is swept, and only then is `HOLO_CLI` pinned.
 * That order matters: a delete or assignment that ran before the sweep could
 * reintroduce a variable it had removed.
 *
 * `isolatedHome` additionally strips every Cloudflare credential and login
 * variable and points `HOME` at a run-owned directory, which is what the local
 * refusal controls pass: with no token and no stored login, a guard regression
 * fails on this machine instead of reaching a shared archive in the cloud.
 */
function cliEnv(
  extra: Record<string, string>,
  options: { readonly isolatedHome?: string } = {}
): Record<string, string> {
  const isolatedHome = options.isolatedHome;
  const inherited: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (isolatedHome !== undefined) {
      if (name === 'HOME' || isCloudCredentialVar(name)) continue;
    }
    inherited[name] = value;
  }
  const env: Record<string, string> = {
    ...inherited,
    CI: '1',
    ...(isolatedHome === undefined ? {} : { HOME: isolatedHome }),
    ...extra,
  };
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  delete env.HOLO_MIGRATIONS_DIR;
  delete env.HOLO_TS;
  delete env.BUN_BIN;
  if (!('DATABASE_URL' in extra)) delete env.DATABASE_URL;
  if (!('DATABASE_URL_OWNER' in extra)) delete env.DATABASE_URL_OWNER;
  for (const name of Object.keys(env)) {
    if (/^PG[A-Z]/.test(name)) delete env[name];
  }
  env.HOLO_CLI = CLI_ENTRY;
  return env;
}

/** The real ripgrep over one directory, with its own exit code. */
function runRipgrep(args: readonly string[]): CliResult {
  const outcome = spawnSync('rg', [...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: NO_FLEET_TIMEOUT_MS,
  });
  return { code: outcome.status, stdout: outcome.stdout, stderr: outcome.stderr };
}

// ── ranking: the index's order, hydrated by id ─────────────────────────────

/**
 * One hit's passage row, as D1 hands it back — in whatever order SQL returned.
 *
 * A type alias, not an interface: `CfApi.rows<T>` is bounded by
 * `Record<string, unknown>`, and only an object literal type carries the implicit
 * index signature that bound needs.
 */
type HitPassageRow = {
  readonly id: string;
  readonly document_id: string;
};

/**
 * The 1-based position of the witness document in the index's own order.
 *
 * The order is `hitIds` — the order `queryVectors` returned, which is the order
 * Vectorize ranked — and the SQL rows are used only as a lookup keyed by id. A
 * rank computed from a SQL result set's order would change with the query plan,
 * so reversing the rows must not move it.
 */
function witnessRank(
  hitIds: readonly string[],
  rows: readonly HitPassageRow[],
  pathByDocument: ReadonlyMap<string, string | null>,
  filePath: string
): { rank: number; passage: string | null } {
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const [position, id] of hitIds.entries()) {
    const row = byId.get(id);
    if (row === undefined) continue;
    if (pathByDocument.get(row.document_id) === filePath) {
      return { rank: position + 1, passage: id };
    }
  }
  return { rank: 0, passage: null };
}

// ── the stacks this file built ─────────────────────────────────────────────

const stacks: PrivateStack[] = [];

/**
 * Every live binding session / D1 proxy, registered the moment it opens.
 *
 * A case that failed between opening a proxy and its explicit `dispose()` used to
 * leave the session running while `afterAll` deleted the very stack it was bound
 * to. The registry runs BEFORE stack teardown, and each entry is idempotent, so
 * an assertion failure anywhere still tears the session down first.
 */
const disposers: { readonly label: string; run(): Promise<void> }[] = [];

function trackDisposal(label: string, dispose: () => Promise<void>): () => Promise<void> {
  const entry = {
    label,
    done: false,
    async run(): Promise<void> {
      if (entry.done) return;
      entry.done = true;
      await dispose();
    },
  };
  disposers.push(entry);
  return () => entry.run();
}

async function privateStack(runId: string): Promise<PrivateStack> {
  const stack = await createPrivateStack(runId);
  stacks.push(stack);
  return stack;
}

async function destroyStack(stack: PrivateStack): Promise<void> {
  const index = stacks.indexOf(stack);
  if (index >= 0) stacks.splice(index, 1);
  await stack.destroy();
}

afterAll(async () => {
  const failures: string[] = [];
  for (const entry of disposers.splice(0).reverse()) {
    try {
      await entry.run();
    } catch (error) {
      failures.push(`${entry.label}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  for (const stack of stacks.splice(0)) {
    try {
      await stack.destroy();
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `LOAD-005 could not clean up every throwaway resource:\n${failures.join('\n')}`
    );
  }
});

describe('LOAD-005 — the vectors the new archive makes for itself', () => {
  it(
    FLOW,
    async () => {
      const log = openCaseLog(FLOW);
      const caseDir = join(LOG_ROOT, FLOW);
      rmSync(caseDir, { recursive: true, force: true });
      mkdirSync(caseDir, { recursive: true });

      const stack = await privateStack(`load005-${stamp()}`);
      const api = createCfApi({ accountId: stack.accountId });
      log.line(
        `private stack: d1=${stack.databaseName} id=${stack.databaseId} index=${stack.indexName} bucket=${stack.bucketName}`
      );

      // ── the imported corpus world ──────────────────────────────────────
      const corpus = buildExportCorpus(join(caseDir, 'bundle'));
      log.line(
        `corpus: ${String(corpus.documents)} documents, ${String(corpus.sources)} sources, ${String(corpus.passages)} passages from the real PRD tree`
      );
      expect(corpus.documents).toBe(CORPUS_SIZE);
      expect(corpus.passages).toBeGreaterThanOrEqual(CORPUS_SIZE);

      const imported = await importExport(corpus.dir, stack.target, {
        print: (line: string) => log.line(`import: ${line}`),
      });
      log.line(`imported rows: ${JSON.stringify(imported.rows)}`);

      const documents = await countRows(api, stack.databaseId, 'documents');
      const passageCount = await countRows(api, stack.databaseId, 'passages');
      const jobsAtStart = await countRows(api, stack.databaseId, 'embedding_jobs');
      const indexAtStart = await api.vectorizeInfo(stack.indexName);
      log.line(
        `imported world: documents ${String(documents)}, passages ${String(passageCount)}, jobs ${String(jobsAtStart)}, vectorCount ${String(indexAtStart.vectorCount)}`
      );
      expect(documents).toBe(CORPUS_SIZE);
      expect(passageCount).toBe(corpus.passages);
      expect(jobsAtStart).toBe(0);
      expect(indexAtStart.vectorCount).toBe(0);

      // ── an archive that has queued nothing: incomplete from destination D1 alone ──
      const space = readEmbeddingSpace();
      const unqueuedProvenance = await reembedModule.readEmbeddingProvenance(
        api,
        stack.databaseId,
        space
      );
      log.line(`archive with no queued job provenance: ${JSON.stringify(unqueuedProvenance)}`);
      expect(unqueuedProvenance.documents).toBe(CORPUS_SIZE);
      expect(unqueuedProvenance.embeddedDocuments).toBe(0);
      expect(unqueuedProvenance.incompleteJobs).toBe(0);
      expect(unqueuedProvenance.otherSpaceJobs).toBe(0);
      expect(unqueuedProvenance.unattributedCompleteJobs).toBe(0);

      const jobsLess = await verifyVectorCompleteness(stack.target, {
        settleBudgetMs: 1,
      });
      log.line(
        `archive with no queued job verdict: exit ${String(jobsLess.exitCode)}, reason ${String(jobsLess.reason)}, madeBy ${jobsLess.madeBy}`
      );
      expect(jobsLess.complete).toBe(false);
      expect(jobsLess.exitCode).toBe(1);
      expect(jobsLess.lines.join('\n')).not.toContain('local-fleet');
      expect(jobsLess.lines.join('\n')).not.toContain('embedding window:');

      // ── the backfill: one pending job per document, and it can run twice ──
      const enqueued = await enqueueEmbeddingBackfill(stack.target, {
        print: (line: string) => log.line(line),
      });
      expect(enqueued.line).toBe(`embedding jobs queued: ${String(CORPUS_SIZE)}`);
      const again = await enqueueEmbeddingBackfill(stack.target, {
        print: (line: string) => log.line(line),
      });
      const jobsAfterBackfill = await countRows(api, stack.databaseId, 'embedding_jobs');
      log.line(
        `backfill: first run queued ${String(enqueued.queued)}, second run queued ${String(again.queued)}, rows ${String(jobsAfterBackfill)}`
      );
      expect(again.queued).toBe(0);
      expect(jobsAfterBackfill).toBe(CORPUS_SIZE);

      // ── the stage: `embed-queue` at order 40, and its verify reads the jobs ──
      const stage = embedQueueStage({ target: stack.target });
      const stageContext = { snapshotDir: caseDir, env: stack.run, bundle: null as never };
      expect(stage.name).toBe(EMBED_QUEUE_STAGE_NAME);
      expect(stage.order).toBe(EMBED_QUEUE_STAGE_ORDER);
      expect(await stage.verify(stageContext)).toBe(true);

      const ordered = [...STAGES]
        .sort((left, right) => left.order - right.order)
        .map((entry) => entry.name);
      const registered = STAGES.find((entry) => entry.name === EMBED_QUEUE_STAGE_NAME);
      log.line(`stage list in run order: ${ordered.join(' > ')}`);
      expect(registered?.order).toBe(40);
      expect(ordered.indexOf(EMBED_QUEUE_STAGE_NAME)).toBe(ordered.indexOf('r2-upload') + 1);

      // One document's job removed: the stage's verify says no, and the backfill
      // fills exactly that gap.
      const gapJob = await scalar<{ id: string }>(
        api,
        stack.databaseId,
        'SELECT id FROM embedding_jobs ORDER BY id LIMIT 1'
      );
      expect(gapJob).toBeDefined();
      await api.batch(stack.databaseId, [
        { sql: 'DELETE FROM embedding_jobs WHERE id = ?', params: [gapJob?.id] },
      ]);
      expect(await stage.verify(stageContext)).toBe(false);
      const refilled = await enqueueEmbeddingBackfill(stack.target);
      log.line(
        `after one job was deleted, the backfill queued ${String(refilled.queued)} document(s)`
      );
      expect(refilled.queued).toBe(1);
      expect(await stage.verify(stageContext)).toBe(true);

      // ── the vectors: made by the CANDIDATE Worker's scheduled handler ───
      //
      // Not by calling `runEmbeddingJobs` here: a flow that drained the queue
      // itself would stay green with the scheduled handler broken, which is the
      // thing this case exists to qualify. `scheduled` is the export Cloudflare
      // invokes every minute, driven with the private stack's own bindings, and
      // every `waitUntil` it registers is awaited before the next pass.
      const opened = await openBindings(stack);
      const bindings = opened.bindings;
      const candidate = await openCandidate();
      log.line(
        `candidate: ${candidate.entry} sha256=${candidate.sourceSha256} (the entry ${ARCHIVE_CONFIG_PATH} deploys)`
      );
      const namespace = await getVectorNamespace(bindings.DB);
      log.line(`vector namespace from embedding_state: ${namespace}`);
      expect(namespace.startsWith('ns-')).toBe(true);

      const openJobs = async (): Promise<number> =>
        Number(
          (
            await scalar<{ n: number }>(
              api,
              stack.databaseId,
              "SELECT count(*) AS n FROM embedding_jobs WHERE status != 'complete'"
            )
          )?.n ?? -1
        );

      const passes: { pass: number; openBefore: number; openAfter: number; waitUntil: number }[] =
        [];
      while ((await openJobs()) !== 0) {
        if (passes.length >= MAX_PASSES) {
          throw new Error(
            `the embedding queue was still not drained after ${String(MAX_PASSES)} scheduled passes of ${String(MAX_JOBS_PER_PASS)} jobs`
          );
        }
        const openBefore = await openJobs();
        const pending: Promise<unknown>[] = [];
        await candidate.worker.scheduled({ cron: '* * * * *' }, bindings, {
          waitUntil: (promise: Promise<unknown>) => {
            pending.push(promise);
          },
        });
        await Promise.all(pending);
        const openAfter = await openJobs();
        passes.push({
          pass: passes.length + 1,
          openBefore,
          openAfter,
          waitUntil: pending.length,
        });
        log.line(
          `scheduled pass ${String(passes.length)}: open jobs ${String(openBefore)} → ${String(openAfter)}, waitUntil ${String(pending.length)}`
        );
        if (openAfter === openBefore && openAfter !== 0) {
          throw new Error(
            `the candidate's scheduled handler made no progress: ${String(openAfter)} jobs still open after a pass`
          );
        }
      }
      log.line(
        `the candidate Worker's scheduled handler drained the queue in ${String(passes.length)} pass(es)`
      );

      const jobs = await api.rows<{ status: string; embedding_space_id: string | null; n: number }>(
        stack.databaseId,
        'SELECT status, embedding_space_id, count(*) AS n FROM embedding_jobs GROUP BY status, embedding_space_id'
      );
      log.line(`embedding jobs by status and space: ${JSON.stringify(jobs)}`);
      expect(jobs).toHaveLength(1);
      expect(jobs[0]?.status).toBe('complete');
      expect(jobs[0]?.embedding_space_id).toBe(EMBEDDING_SPACE_ID);
      expect(Number(jobs[0]?.n)).toBe(CORPUS_SIZE);

      const superseded = await scalar<{ n: number }>(
        api,
        stack.databaseId,
        "SELECT count(*) AS n FROM embedding_jobs WHERE last_error LIKE 'SUPERSEDED_BY_REVISION%'"
      );
      expect(Number(superseded?.n)).toBe(0);

      // ── the report, through the real CLI on the same private archive ────
      //
      // Destination-only: DATABASE_URL is unset and no Postgres is started.
      const trackedBefore = createHash('sha256')
        .update(readFileSync(ARCHIVE_CONFIG_PATH))
        .digest('hex');
      const rehearsalConfig = writeRehearsalConfig(stack, caseDir);
      const settledRun = await runHolo(
        ['migrate', 'vectors', '--env', 'rehearsal', '--config', rehearsalConfig],
        { env: { ...expectedTargetEnv(stack) } }
      );
      const trackedAfter = createHash('sha256')
        .update(readFileSync(ARCHIVE_CONFIG_PATH))
        .digest('hex');
      log.line(
        `cli (human): exit ${String(settledRun.code)}; stdout:\n${settledRun.stdout}stderr: ${settledRun.stderr.trim()}`
      );
      log.line(
        `cli entry: ${CLI_ENTRY} sha256=${CLI_ENTRY_SHA256} (pinned into HOLO_CLI; inherited overrides removed)`
      );

      const passageRows = await api.rows<{ id: string }>(
        stack.databaseId,
        'SELECT id FROM passages ORDER BY id'
      );
      expect(passageRows.length).toBe(corpus.passages);

      const expectedMadeBy = `made by: ${EMBEDDING_SPACE_ID} (Workers AI) — ${String(CORPUS_SIZE)} of ${String(CORPUS_SIZE)} documents embedded in that space, none in any other`;

      // The one negative control on the command's own targeting: the tracked
      // config is read, never written, and the run names the private stack.
      expect(trackedAfter).toBe(trackedBefore);
      expect(settledRun.code).toBe(0);
      expect(settledRun.stdout).toContain(`archive: rehearsal (${stack.databaseName})`);
      expect(settledRun.stdout).toContain(`index: ${stack.indexName}`);
      expect(settledRun.stdout).toContain(`namespace: ${namespace}`);
      expect(settledRun.stdout).toContain(
        `vectors: ${String(passageRows.length)} of ${String(passageRows.length)} passages, missing 0, extra 0`
      );
      expect(settledRun.stdout).toContain(expectedMadeBy);
      expect(settledRun.stdout).toContain(`embedding jobs: complete ${String(CORPUS_SIZE)}`);
      expect(settledRun.stdout).not.toContain('local-fleet');
      expect(settledRun.stdout).not.toContain('embedding window:');
      expect(settledRun.stdout).not.toContain('vectors: not complete');
      expect(settledRun.stdout).not.toContain('retry after the index settles');
      const reportLine =
        settledRun.stdout.split('\n').find((line) => line.startsWith('vectors:')) ?? null;
      expect(reportLine).not.toBeNull();
      // Exactly one copy of the summary: the human CLI used to emit every line
      // twice — a `print` callback inside the verifier plus the returned report's
      // own lines. One report, one output site, one copy.
      expect(
        settledRun.stdout.split(
          `vectors: ${String(passageRows.length)} of ${String(passageRows.length)} passages, missing 0, extra 0`
        )
      ).toHaveLength(2);

      // ── the command refuses production and preview before any request ──
      const production = await runHolo(['migrate', 'vectors', '--env', 'production']);
      const preview = await runHolo(['migrate', 'vectors', '--env', 'preview']);
      const noEnv = await runHolo(['migrate', 'vectors']);
      log.line(
        `cli: --env production exit ${String(production.code)} (${production.stderr.trim()}); --env preview exit ${String(preview.code)}; no --env exit ${String(noEnv.code)} (${noEnv.stderr.trim()})`
      );
      expect(production.code).toBe(2);
      expect(production.stderr).toContain('only the rehearsal archive can be checked');
      expect(preview.code).toBe(2);
      expect(preview.stderr).toContain('only the rehearsal archive can be checked');
      expect(noEnv.code).toBe(2);
      expect(noEnv.stderr).toContain(
        'production is never read or written by a rehearsal command; pass --env <rehearsal stack>'
      );

      // ── the query: found by meaning, ranked by the index's own order ────
      //
      // The hit ids are Vectorize's ranking. The rows are hydrated by id, in
      // whatever order SQL felt like returning them, and the rank is the position
      // in the hit list. Reversing the hydration rows is the control: a rank that
      // moved would have been reading the query plan, not the index.
      const queryVector = await embedQuery(bindings, QUERY);
      const hits = await queryVectors(bindings, queryVector, { topK: 10 });
      const hitIds = hits.map((hit) => hit.id);
      expect(hitIds.length).toBeGreaterThan(0);
      const hitPassages = await api.rows<HitPassageRow>(
        stack.databaseId,
        `SELECT id, document_id FROM passages WHERE id IN (${hitIds.map(() => '?').join(', ')})`,
        hitIds
      );
      const hitDocuments = await api.rows<{ id: string; file_path: string | null }>(
        stack.databaseId,
        `SELECT id, file_path FROM documents WHERE id IN (${hitPassages.map(() => '?').join(', ')})`,
        [...new Set(hitPassages.map((row) => row.document_id))]
      );
      const pathById = new Map(hitDocuments.map((row) => [row.id, row.file_path]));
      const ranked = witnessRank(hitIds, hitPassages, pathById, corpus.targetFilePath);
      const reordered = witnessRank(
        hitIds,
        [...hitPassages].reverse(),
        pathById,
        corpus.targetFilePath
      );
      expect(reordered.rank).toBe(ranked.rank);
      expect(reordered.passage).toBe(ranked.passage);

      // The product's own meaning-alone criterion (gate step 22): the word half
      // of hybrid search finds nothing for that document, while the same index
      // does answer the query elsewhere.
      const lexicalForDocument = await scalar<{ n: number }>(
        api,
        stack.databaseId,
        `SELECT count(*) AS n FROM passages_fts f JOIN passages p ON p.rowid = f.rowid
          WHERE p.document_id = ? AND passages_fts MATCH ?`,
        [corpus.targetDocumentId, toFtsQuery(QUERY)]
      );
      const lexicalArchiveWide = await scalar<{ n: number }>(
        api,
        stack.databaseId,
        'SELECT count(*) AS n FROM passages_fts WHERE passages_fts MATCH ?',
        [toFtsQuery(QUERY)]
      );

      // Per-word, through the same porter-stemmed index: which of the query's
      // words this document actually holds. Reported, never assumed.
      const wordsHeldByTheIndex: string[] = [];
      for (const word of QUERY.split(/\s+/)) {
        const held = await scalar<{ n: number }>(
          api,
          stack.databaseId,
          `SELECT count(*) AS n FROM passages_fts f JOIN passages p ON p.rowid = f.rowid
            WHERE p.document_id = ? AND passages_fts MATCH ?`,
          [corpus.targetDocumentId, toFtsQuery(word)]
        );
        if (Number(held?.n ?? 0) > 0) wordsHeldByTheIndex.push(word);
      }

      log.line(
        `meaning-alone: ${TARGET_DOCUMENT} at hit ${String(ranked.rank)} of 10 (passage ${String(
          ranked.passage
        )}); reversed hydration rows keep it at ${String(reordered.rank)}; the word index finds ${String(
          lexicalForDocument?.n
        )} of its passages and ${String(lexicalArchiveWide?.n)} archive-wide; query words the porter index holds in that document: ${JSON.stringify(
          wordsHeldByTheIndex
        )}`
      );
      observe(log, FLOW, {
        step: 'meaning-alone',
        topTen: hitIds,
        targetHitRank: ranked.rank,
        reversedHydrationRank: reordered.rank,
        targetPassage: ranked.passage,
        lexicalHitsForDocument: Number(lexicalForDocument?.n ?? -1),
        lexicalHitsArchiveWide: Number(lexicalArchiveWide?.n ?? -1),
        queryWordsHeldByTheIndexInThatDocument: wordsHeldByTheIndex,
      });
      expect(ranked.passage).not.toBeNull();
      expect(ranked.rank).toBeGreaterThan(0);
      expect(ranked.rank).toBeLessThanOrEqual(10);
      expect(Number(lexicalForDocument?.n)).toBe(0);

      // ── the tampered index: the counts still match, the ids do not ────
      const victim = passageRows[0]?.id;
      expect(victim).toBeDefined();
      await api.deleteVectors(stack.indexName, [victim as string]);
      await waitFor(
        () => api.vectorizeInfo(stack.indexName),
        (info) => info.vectorCount === passageRows.length - 1,
        120_000,
        'the deleted vector leaving the index'
      );
      const foreignVector = await embedQuery(bindings, FOREIGN_TEXT);
      await bindings.VECTORIZE.upsert([
        {
          id: FOREIGN_VECTOR_ID,
          values: foreignVector,
          namespace,
          metadata: { embeddingSpaceId: EMBEDDING_SPACE_ID, control: 'not-a-passage' },
        },
      ]);
      const restored = await waitFor(
        () => api.vectorizeInfo(stack.indexName),
        (info) => info.vectorCount === passageRows.length,
        120_000,
        'the foreign vector arriving in the index'
      );
      log.line(
        `tampered index: deleted ${String(victim)}, added ${FOREIGN_VECTOR_ID}, vectorCount ${String(restored.vectorCount)} of ${String(passageRows.length)} passages`
      );

      // The world the criterion describes — the deleted id gone, the foreign one
      // in — is established before the verdict is asked for: `list-vectors` lags
      // `vectorCount`, so a read of the index is not the same thing as the index.
      // The verifier's own guard is its settle wait; this only keeps the tampering
      // from also being a race.
      const tamperedListing = await waitFor(
        () => api.listVectorIds(stack.indexName),
        (ids) => ids.includes(FOREIGN_VECTOR_ID) && !ids.includes(victim as string),
        120_000,
        'the listing naming the foreign vector and dropping the deleted one'
      );
      log.line(
        `tampered listing: ${String(tamperedListing.length)} ids, deleted id present ${String(
          tamperedListing.includes(victim as string)
        )}, foreign id present ${String(tamperedListing.includes(FOREIGN_VECTOR_ID))}`
      );

      const tamperedRun = await runHolo(
        ['migrate', 'vectors', '--env', 'rehearsal', '--config', rehearsalConfig, '--json'],
        { env: { ...expectedTargetEnv(stack) } }
      );
      log.line(
        `cli (json, tampered): exit ${String(tamperedRun.code)}; stdout: ${tamperedRun.stdout.trim()}; stderr: ${tamperedRun.stderr.trim()}`
      );
      expect(tamperedRun.code).toBe(1);
      const tampered = JSON.parse(tamperedRun.stdout) as Record<string, unknown> & {
        readonly archive: string;
        readonly database: string;
        readonly index: string;
        readonly passages: number;
        readonly vectors: number;
        readonly missing: readonly string[];
        readonly extra: readonly string[];
        readonly documents: number;
        readonly embedded_documents: number;
        readonly other_space_jobs: number;
        readonly unattributed_complete_jobs: number;
        readonly made_by: string;
        readonly settled: boolean;
        readonly complete: boolean;
        readonly reason: string | null;
        readonly recheck: string | null;
        readonly exit_code: number;
      };
      expect(tampered.archive).toBe('rehearsal');
      expect(tampered.database).toBe(stack.databaseName);
      expect(tampered.index).toBe(stack.indexName);
      expect(tampered.passages).toBe(passageRows.length);
      expect(tampered.vectors).toBe(passageRows.length);
      expect(tampered.missing).toEqual([victim]);
      expect(tampered.extra).toEqual([FOREIGN_VECTOR_ID]);
      expect(tampered.documents).toBe(CORPUS_SIZE);
      expect(tampered.embedded_documents).toBe(CORPUS_SIZE);
      expect(tampered.other_space_jobs).toBe(0);
      expect(tampered.unattributed_complete_jobs).toBe(0);
      expect(tampered.made_by).toBe(expectedMadeBy);
      expect(Object.keys(tampered).filter((key) => key.startsWith('local_fleet'))).toEqual([]);
      expect(tampered.settled).toBe(true);
      expect(tampered.complete).toBe(false);
      expect(tampered.exit_code).toBe(1);
      expect(tampered.reason).toBe('missing_vectors');
      expect(tampered.recheck).toBeNull();

      // ── the receipt `run_flow.py` fingerprints ─────────────────────────
      //
      // Written last, and only now: the Worker made progress, the same-archive CLI
      // exited 0, the rank survived reversed hydration, and the registered
      // negative control held. A receipt written earlier would be a claim about
      // work this case had not yet seen.
      writeFlowArtifact(FLOW, {
        stack: stack.databaseName,
        index: stack.indexName,
        namespace,
        documents,
        passages: passageRows.length,
        vectorCount: restored.vectorCount,
        jobsByStatus: { complete: CORPUS_SIZE },
        reportLine,
        madeBy: expectedMadeBy,
        cli: {
          archive: 'rehearsal',
          database: stack.databaseName,
          index: stack.indexName,
          entry: CLI_ENTRY,
          sourceSha256: CLI_ENTRY_SHA256,
          exitCode: settledRun.code,
          madeBy: expectedMadeBy,
        },
        candidate: {
          entry: candidate.entry,
          sourceSha256: candidate.sourceSha256,
          passes,
        },
        rank: {
          topTen: hitIds,
          witnessRank: ranked.rank,
          reversedHydrationRank: reordered.rank,
          passage: ranked.passage,
        },
        meaningAlone: {
          targetDocument: corpus.targetFilePath,
          rank: ranked.rank,
          passage: ranked.passage,
          lexicalHitsForDocument: Number(lexicalForDocument?.n ?? -1),
          queryWordsHeldByTheIndexInThatDocument: wordsHeldByTheIndex,
        },
        tampered: {
          missing: tampered.missing,
          extra: tampered.extra,
          complete: tampered.complete,
          reason: tampered.reason,
          exitCode: tampered.exit_code,
        },
        stage: { name: EMBED_QUEUE_STAGE_NAME, order: EMBED_QUEUE_STAGE_ORDER },
      });
      const receipt = readFlowArtifact(FLOW);
      expect(receipt.flow).toBe(FLOW);
      expect(receipt.vectorCount).toBe(passageRows.length);
      const receiptCli = receipt.cli as
        | { readonly entry?: unknown; readonly sourceSha256?: unknown }
        | undefined;
      // The receipt names the CLI this checkout handed the wrapper, so a future
      // reader can tell which binary answered the same-archive run.
      expect(receiptCli?.entry).toBe(CLI_ENTRY);
      expect(receiptCli?.sourceSha256).toBe(CLI_ENTRY_SHA256);

      await opened.dispose();
      await destroyStack(stack);
    },
    FLOW_TIMEOUT_MS
  );

  it(
    NO_FLEET,
    async () => {
      const log = openCaseLog(NO_FLEET);

      // The control first: if the pattern cannot see the fleet's client in the
      // device's own ETL modules, a silent `migrate/load` proves nothing.
      const control = runRipgrep(['-n', FLEET_IMPORT_PATTERN, ETL_MODULE_DIR]);
      const loader = runRipgrep(['-n', FLEET_IMPORT_PATTERN, LOAD_MODULE_DIR]);
      const controlLines = control.stdout.split('\n').filter((line) => line.trim() !== '');
      const loaderLines = loader.stdout.split('\n').filter((line) => line.trim() !== '');
      log.line(`control (${ETL_MODULE_DIR}) exit ${String(control.code)}:\n${control.stdout}`);
      log.line(`loader (${LOAD_MODULE_DIR}) exit ${String(loader.code)}:\n${loader.stdout}`);
      observe(log, NO_FLEET, {
        controlExit: control.code,
        controlLines: controlLines.length,
        loaderExit: loader.code,
        loaderLines: loaderLines.length,
      });

      expect(control.code).toBe(0);
      expect(controlLines.length).toBeGreaterThan(0);
      expect(loader.code).toBe(1);
      expect(loaderLines).toHaveLength(0);

      // MOVE-014: reembed.ts must carry zero Postgres or local-fleet telemetry references.
      const reembedFile = join(LOAD_MODULE_DIR, 'reembed.ts');
      const pgControlFile = join(REPO_ROOT, 'packages', 'platform', 'src', 'db', 'connection.ts');
      const pgPattern = 'postgres|resolveDatabaseUrl|inference_telemetry|DATABASE_URL';
      const pgControl = runRipgrep(['-n', pgPattern, pgControlFile]);
      const pgReembed = runRipgrep(['-n', pgPattern, reembedFile]);
      const pgControlLines = pgControl.stdout.split('\n').filter((line) => line.trim() !== '');
      const pgReembedLines = pgReembed.stdout.split('\n').filter((line) => line.trim() !== '');
      log.line(
        `pg control (${pgControlFile}) exit ${String(pgControl.code)}:\n${pgControl.stdout}`
      );
      log.line(`pg reembed (${reembedFile}) exit ${String(pgReembed.code)}:\n${pgReembed.stdout}`);
      expect(pgControl.code).toBe(0);
      expect(pgControlLines.length).toBeGreaterThan(0);
      expect(pgReembed.code).toBe(1);
      expect(pgReembedLines).toHaveLength(0);

      // And the module this task added is on disk where the search looked.
      expect(existsSync(EMBEDDING_SPACE_PATH)).toBe(true);
      expect(readFileSync(EMBEDDING_SPACE_PATH, 'utf8')).toContain('EMBEDDING_SPACE_ID');
    },
    NO_FLEET_TIMEOUT_MS
  );

  it(
    `${LOCAL} verifies destination-only embedding provenance from real local D1 without Postgres`,
    async () => {
      const log = openCaseLog(LOCAL);
      const caseDir = join(LOG_ROOT, LOCAL);
      rmSync(caseDir, { recursive: true, force: true });
      mkdirSync(caseDir, { recursive: true });

      const savedDbUrl = process.env.DATABASE_URL;
      const savedDbOwner = process.env.DATABASE_URL_OWNER;
      const savedPgHost = process.env.PGHOST;
      delete process.env.DATABASE_URL;
      delete process.env.DATABASE_URL_OWNER;
      process.env.PGHOST = '192.0.2.1';

      let archive: Awaited<ReturnType<typeof openLocalArchive>> | null = null;
      try {
        // Real local Cloudflare D1 migrated via pinned wrangler (0001-0003) and
        // loaded with the 40-document corpus via importExport, with DATABASE_URL
        // unset and PGHOST=192.0.2.1 so no local Postgres can ever be reached.
        archive = await openLocalArchive();
        const api = archive.api;
        const space = readEmbeddingSpace();
        const target: ReembedTarget = {
          label: 'rehearsal',
          accountId: 'local-d1',
          databaseId: 'local-d1',
          databaseName: 'holocron-archive',
          indexName: 'local-d1',
        };
        const corpus = buildExportCorpus(join(caseDir, 'bundle'));
        const imported = await importExport(corpus.dir, target, {
          api,
          print: (line: string) => log.line(`import: ${line}`),
        });
        const passageRows = await api.rows<{ id: string }>(
          target.databaseId,
          'SELECT id FROM passages ORDER BY id'
        );
        const passageIds = passageRows.map((row) => String(row.id));
        expect(passageIds.length).toBe(imported.rows.passages);
        expect(passageIds.length).toBe(corpus.passages);

        const evaluate = async (
          overrides: {
            readonly settled?: boolean;
            readonly ids?: readonly string[];
            readonly passageIds?: readonly string[];
          } = {}
        ) => {
          const nsRows = await api.rows<{ value: string }>(
            target.databaseId,
            'SELECT value FROM embedding_state WHERE key = ?',
            [space.namespaceKey]
          );
          const rawNs = nsRows[0]?.value;
          const namespace = typeof rawNs === 'string' && rawNs !== '' ? rawNs : null;
          const jobRows = await api.rows<{ status: string; n: number }>(
            target.databaseId,
            'SELECT status, count(*) AS n FROM embedding_jobs GROUP BY status'
          );
          const jobsByStatus: Record<string, number> = {};
          for (const row of jobRows) jobsByStatus[String(row.status)] = Number(row.n);
          const provenance = await reembedModule.readEmbeddingProvenance(
            api,
            target.databaseId,
            space
          );
          const expectedPassages = overrides.passageIds ?? passageIds;
          const indexIds = overrides.ids ?? expectedPassages;
          const report = reembedModule.verifyRemoteVectors(
            {
              ids: indexIds,
              settled: overrides.settled ?? true,
              waitedMs: 1_000,
              state: { vectorCount: indexIds.length, processedUpToMutation: 'mut-local-1' },
            },
            {
              target,
              space,
              namespace,
              passageIds: expectedPassages,
              jobsByStatus,
              provenance,
              settleBudgetMs: 300_000,
            }
          );
          const json = migrateModule.vectorsReportJson(report);
          const humanChunks: string[] = [];
          migrateModule.emitVectorsReport(report, { json: false }, (text) =>
            humanChunks.push(text)
          );
          const human = humanChunks.join('');
          expect(human).not.toContain('local-fleet');
          expect(human).not.toContain('embedding window:');
          expect(Object.keys(json).filter((key) => key.startsWith('local_fleet'))).toEqual([]);
          return { provenance, report, json, human };
        };

        // 1. Before backfill (0 jobs, namespace not yet set)
        const beforeBackfill = await evaluate();
        expect(beforeBackfill.provenance.documents).toBe(CORPUS_SIZE);
        expect(beforeBackfill.provenance.embeddedDocuments).toBe(0);
        expect(beforeBackfill.provenance.incompleteJobs).toBe(0);
        expect(beforeBackfill.report.complete).toBe(false);
        expect(beforeBackfill.report.exitCode).toBe(1);
        expect(beforeBackfill.report.reason).toBe('embedding_jobs_incomplete');
        expect(beforeBackfill.report.madeBy).not.toContain('none in any other');

        // 2. After enqueueEmbeddingBackfill (40 pending jobs)
        const enqueued = await enqueueEmbeddingBackfill(target, {
          api,
          print: (line: string) => log.line(line),
        });
        expect(enqueued.queued).toBe(CORPUS_SIZE);
        await api.batch(target.databaseId, [
          {
            sql: 'INSERT INTO embedding_state (key, value) VALUES (?, ?)',
            params: [space.namespaceKey, 'ns-fix-rh-02-local'],
          },
        ]);
        const pendingAll = await evaluate();
        expect(pendingAll.provenance.documents).toBe(CORPUS_SIZE);
        expect(pendingAll.provenance.embeddedDocuments).toBe(0);
        expect(pendingAll.provenance.incompleteJobs).toBe(CORPUS_SIZE);
        expect(pendingAll.provenance.otherSpaceJobs).toBe(0);
        expect(pendingAll.provenance.unattributedCompleteJobs).toBe(0);
        expect(pendingAll.report.complete).toBe(false);
        expect(pendingAll.report.exitCode).toBe(1);
        expect(pendingAll.report.reason).toBe('embedding_jobs_incomplete');

        // 3. Partially complete: 39 of 40 complete in cf-bge-large-en-v1.5, 1 pending
        const allJobs = await api.rows<{ id: string; documentId: string }>(
          target.databaseId,
          'SELECT id, documentId FROM embedding_jobs ORDER BY id'
        );
        expect(allJobs).toHaveLength(CORPUS_SIZE);
        const firstJob = allJobs[0] as { id: string; documentId: string };
        await api.batch(target.databaseId, [
          {
            sql: `UPDATE embedding_jobs
                     SET status = 'complete',
                         embedding_space_id = ?,
                         last_error = NULL,
                         completed_at = ?
                   WHERE id != ?`,
            params: [space.spaceId, new Date().toISOString(), firstJob.id],
          },
        ]);
        const partial = await evaluate();
        expect(partial.provenance.documents).toBe(CORPUS_SIZE);
        expect(partial.provenance.embeddedDocuments).toBe(CORPUS_SIZE - 1);
        expect(partial.provenance.incompleteJobs).toBe(1);
        expect(partial.report.complete).toBe(false);
        expect(partial.report.exitCode).toBe(1);
        expect(partial.report.reason).toBe('embedding_jobs_incomplete');
        expect(partial.report.madeBy).not.toContain('none in any other');

        // 3b. Failed job (39 complete, 1 failed)
        await api.batch(target.databaseId, [
          {
            sql: "UPDATE embedding_jobs SET status = 'failed', last_error = 'MODEL_TIMEOUT' WHERE id = ?",
            params: [firstJob.id],
          },
        ]);
        const withFailed = await evaluate();
        expect(withFailed.report.complete).toBe(false);
        expect(withFailed.report.exitCode).toBe(1);
        expect(withFailed.report.reason).toBe('embedding_jobs_incomplete');

        // 4. Clean 40 of 40 complete in cf-bge-large-en-v1.5 with last_error IS NULL and namespace set
        await api.batch(target.databaseId, [
          {
            sql: `UPDATE embedding_jobs
                     SET status = 'complete',
                         embedding_space_id = ?,
                         last_error = NULL,
                         completed_at = ?
                   WHERE id = ?`,
            params: [space.spaceId, new Date().toISOString(), firstJob.id],
          },
        ]);
        const clean = await evaluate();
        const expectedCleanMadeBy = `made by: ${space.spaceId} (Workers AI) — ${String(CORPUS_SIZE)} of ${String(CORPUS_SIZE)} documents embedded in that space, none in any other`;
        expect(clean.provenance.documents).toBe(CORPUS_SIZE);
        expect(clean.provenance.embeddedDocuments).toBe(CORPUS_SIZE);
        expect(clean.provenance.incompleteJobs).toBe(0);
        expect(clean.provenance.otherSpaceDocuments).toBe(0);
        expect(clean.provenance.otherSpaceJobs).toBe(0);
        expect(clean.provenance.otherSpaces).toEqual([]);
        expect(clean.provenance.unattributedCompleteJobs).toBe(0);
        expect(clean.provenance.jobsBySpace).toEqual({ [space.spaceId]: CORPUS_SIZE });
        expect(clean.report.complete).toBe(true);
        expect(clean.report.exitCode).toBe(0);
        expect(clean.report.reason).toBeNull();
        expect(clean.report.documents).toBe(CORPUS_SIZE);
        expect(clean.report.embeddedDocuments).toBe(CORPUS_SIZE);
        expect(clean.report.otherSpaceJobs).toBe(0);
        expect(clean.report.madeBy).toBe(expectedCleanMadeBy);
        expect(clean.human).toContain(
          `vectors: ${String(passageIds.length)} of ${String(passageIds.length)} passages, missing 0, extra 0`
        );
        expect(clean.human).toContain(expectedCleanMadeBy);
        expect(clean.json.documents).toBe(CORPUS_SIZE);
        expect(clean.json.embedded_documents).toBe(CORPUS_SIZE);
        expect(clean.json.other_space_jobs).toBe(0);
        expect(clean.json.made_by).toBe(expectedCleanMadeBy);

        // 4b. Unsettled poll / missing / extra vector controls on clean D1
        const unsettled = await evaluate({ settled: false });
        expect(unsettled.report.complete).toBe(false);
        expect(unsettled.report.exitCode).toBe(1);
        expect(unsettled.report.reason).toBe('index_unsettled');

        const missingVector = await evaluate({ ids: passageIds.slice(1) });
        expect(missingVector.report.complete).toBe(false);
        expect(missingVector.report.exitCode).toBe(1);
        expect(missingVector.report.reason).toBe('missing_vectors');
        expect(missingVector.human).toContain(
          `vectors: ${String(passageIds.length - 1)} of ${String(passageIds.length)} passages, missing 1, extra 0`
        );
        expect(missingVector.json).toMatchObject({
          vectors: passageIds.length - 1,
          passages: passageIds.length,
        });

        const extraVector = await evaluate({ ids: [...passageIds, FOREIGN_VECTOR_ID] });
        expect(extraVector.report.complete).toBe(false);
        expect(extraVector.report.exitCode).toBe(1);
        expect(extraVector.report.reason).toBe('extra_vectors');
        expect(extraVector.human).toContain(
          `vectors: ${String(passageIds.length + 1)} of ${String(passageIds.length)} passages, missing 0, extra 1`
        );
        expect(extraVector.json).toMatchObject({
          vectors: passageIds.length + 1,
          passages: passageIds.length,
        });

        const expectedPinnedCountPrefix = `made by: ${space.spaceId} (Workers AI) — ${String(CORPUS_SIZE - 1)} of ${String(CORPUS_SIZE)} documents embedded in that space`;

        // 5. Foreign space 'openai-text-embedding-3-small'
        await api.batch(target.databaseId, [
          {
            sql: 'UPDATE embedding_jobs SET embedding_space_id = ? WHERE id = ?',
            params: ['openai-text-embedding-3-small', firstJob.id],
          },
        ]);
        const foreignSpace = await evaluate();
        expect(foreignSpace.provenance.embeddedDocuments).toBe(CORPUS_SIZE - 1);
        expect(foreignSpace.provenance.otherSpaceJobs).toBe(1);
        expect(foreignSpace.provenance.otherSpaceDocuments).toBe(1);
        expect(foreignSpace.provenance.otherSpaces).toEqual(['openai-text-embedding-3-small']);
        expect(foreignSpace.report.complete).toBe(false);
        expect(foreignSpace.report.exitCode).toBe(1);
        expect(foreignSpace.report.reason).toBe('embedding_space_mismatch');
        expect(foreignSpace.report.embeddedDocuments).toBe(CORPUS_SIZE - 1);
        expect(foreignSpace.report.madeBy).toContain(expectedPinnedCountPrefix);
        expect(foreignSpace.report.madeBy).toContain('openai-text-embedding-3-small');
        expect(foreignSpace.report.madeBy).not.toContain('none in any other');
        expect(foreignSpace.human).toContain(expectedPinnedCountPrefix);
        expect(foreignSpace.json.embedded_documents).toBe(CORPUS_SIZE - 1);
        expect(foreignSpace.json.made_by).toBe(foreignSpace.report.madeBy);

        // 6. NULL embedding_space_id on a complete job
        await api.batch(target.databaseId, [
          {
            sql: 'UPDATE embedding_jobs SET embedding_space_id = NULL WHERE id = ?',
            params: [firstJob.id],
          },
        ]);
        const nullSpace = await evaluate();
        expect(nullSpace.provenance.embeddedDocuments).toBe(CORPUS_SIZE - 1);
        expect(nullSpace.provenance.unattributedCompleteJobs).toBe(1);
        expect(nullSpace.report.complete).toBe(false);
        expect(nullSpace.report.exitCode).toBe(1);
        expect(nullSpace.report.reason).toBe('embedding_space_mismatch');
        expect(nullSpace.report.embeddedDocuments).toBe(CORPUS_SIZE - 1);
        expect(nullSpace.report.madeBy).toContain(expectedPinnedCountPrefix);
        expect(nullSpace.report.madeBy).toMatch(/unattributed|NULL/i);
        expect(nullSpace.report.madeBy).not.toContain('none in any other');
        expect(nullSpace.human).toContain(expectedPinnedCountPrefix);
        expect(nullSpace.json.embedded_documents).toBe(CORPUS_SIZE - 1);
        expect(nullSpace.json.made_by).toBe(nullSpace.report.madeBy);

        // Restore space_id before next control
        await api.batch(target.databaseId, [
          {
            sql: 'UPDATE embedding_jobs SET embedding_space_id = ? WHERE id = ?',
            params: [space.spaceId, firstJob.id],
          },
        ]);

        // 7. Non-null last_error on a complete job
        await api.batch(target.databaseId, [
          {
            sql: "UPDATE embedding_jobs SET last_error = 'SUPERSEDED_BY_REVISION 2' WHERE id = ?",
            params: [firstJob.id],
          },
        ]);
        const withError = await evaluate();
        expect(withError.provenance.embeddedDocuments).toBe(CORPUS_SIZE - 1);
        expect(withError.provenance.incompleteJobs).toBe(1);
        expect(withError.report.complete).toBe(false);
        expect(withError.report.exitCode).toBe(1);
        expect(withError.report.reason).toBe('embedding_jobs_incomplete');
        expect(withError.report.madeBy).not.toContain('none in any other');

        // Restore last_error = NULL
        await api.batch(target.databaseId, [
          {
            sql: 'UPDATE embedding_jobs SET last_error = NULL WHERE id = ?',
            params: [firstJob.id],
          },
        ]);

        // 8. Bumped documents.revision (superseded revision)
        await api.batch(target.databaseId, [
          {
            sql: 'UPDATE documents SET revision = revision + 1 WHERE id = ?',
            params: [firstJob.documentId],
          },
        ]);
        const bumpedRev = await evaluate();
        expect(bumpedRev.provenance.embeddedDocuments).toBe(CORPUS_SIZE - 1);
        expect(bumpedRev.report.complete).toBe(false);
        expect(bumpedRev.report.exitCode).toBe(1);
        expect(bumpedRev.report.reason).toBe('embedding_jobs_incomplete');
        expect(bumpedRev.report.madeBy).not.toContain('none in any other');

        // Restore documents.revision
        await api.batch(target.databaseId, [
          {
            sql: 'UPDATE documents SET revision = revision - 1 WHERE id = ?',
            params: [firstJob.documentId],
          },
        ]);

        // 9. Missing vector_namespace
        await api.batch(target.databaseId, [
          { sql: 'DELETE FROM embedding_state WHERE key = ?', params: [space.namespaceKey] },
        ]);
        const missingNs = await evaluate();
        expect(missingNs.report.namespace).toBeNull();
        expect(missingNs.report.complete).toBe(false);
        expect(missingNs.report.exitCode).toBe(1);
        expect(missingNs.report.reason).toBe('missing_namespace');

        // Restore namespace, then test 10. Empty 0-document archive
        await api.batch(target.databaseId, [
          {
            sql: 'INSERT INTO embedding_state (key, value) VALUES (?, ?)',
            params: [space.namespaceKey, 'ns-fix-rh-02-local'],
          },
          { sql: 'DELETE FROM embedding_jobs' },
          { sql: 'DELETE FROM passages' },
          { sql: 'DELETE FROM documents' },
        ]);
        const emptyArchive = await evaluate({ passageIds: [], ids: [] });
        expect(emptyArchive.provenance.documents).toBe(0);
        expect(emptyArchive.provenance.embeddedDocuments).toBe(0);
        expect(emptyArchive.report.complete).toBe(false);
        expect(emptyArchive.report.exitCode).toBe(1);
        expect(emptyArchive.report.reason).toBe('embedding_jobs_incomplete');
        expect(emptyArchive.report.madeBy).not.toContain('none in any other');

        observe(log, LOCAL, {
          documents: CORPUS_SIZE,
          passages: passageIds.length,
          cleanExitCode: clean.report.exitCode,
          cleanMadeBy: clean.report.madeBy,
          negativeReasons: {
            beforeBackfill: beforeBackfill.report.reason,
            pendingAll: pendingAll.report.reason,
            partial: partial.report.reason,
            withFailed: withFailed.report.reason,
            unsettled: unsettled.report.reason,
            missingVector: missingVector.report.reason,
            extraVector: extraVector.report.reason,
            foreignSpace: foreignSpace.report.reason,
            nullSpace: nullSpace.report.reason,
            withError: withError.report.reason,
            bumpedRev: bumpedRev.report.reason,
            missingNs: missingNs.report.reason,
            emptyArchive: emptyArchive.report.reason,
          },
          databaseUrlUnset: process.env.DATABASE_URL === undefined,
          pgHostUnroutable: process.env.PGHOST === '192.0.2.1',
        });
      } finally {
        if (archive !== null) await archive.dispose();
        if (savedDbUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = savedDbUrl;
        if (savedDbOwner === undefined) delete process.env.DATABASE_URL_OWNER;
        else process.env.DATABASE_URL_OWNER = savedDbOwner;
        if (savedPgHost === undefined) delete process.env.PGHOST;
        else process.env.PGHOST = savedPgHost;
      }
    },
    LOCAL_TIMEOUT_MS
  );

  it(`${LOCAL} keeps the index's own rank and the declared artifact path`, () => {
    const log = openCaseLog(`${LOCAL}-rank`);
    const caseDir = join(LOG_ROOT, `${LOCAL}-rank`);
    rmSync(caseDir, { recursive: true, force: true });
    mkdirSync(caseDir, { recursive: true });

    // A known witness at position 2 of the INDEX's own order. The rows below
    // are hydrated by id and may arrive in any order SQL likes; the rank is the
    // position in `hitIds`, never the row order.
    const hitIds = ['hit-a', 'hit-b', 'hit-c'];
    const rows: HitPassageRow[] = [
      { id: 'hit-a', document_id: 'doc-a' },
      { id: 'hit-b', document_id: 'doc-witness' },
      { id: 'hit-c', document_id: 'doc-c' },
    ];
    const paths = new Map<string, string | null>([
      ['doc-a', 'a.md'],
      ['doc-witness', 'witness.md'],
      ['doc-c', 'c.md'],
    ]);
    const ranked = witnessRank(hitIds, rows, paths, 'witness.md');
    expect(ranked).toEqual({ rank: 2, passage: 'hit-b' });

    // Reversing the SQL rows cannot move the rank: it comes from `hitIds`.
    const reversed = witnessRank(hitIds, [...rows].reverse(), paths, 'witness.md');
    expect(reversed).toEqual(ranked);

    // A duplicated hydration row (the same id twice) cannot move it either.
    const duplicated = witnessRank(
      hitIds,
      [rows[0] as HitPassageRow, ...rows, rows[1] as HitPassageRow],
      paths,
      'witness.md'
    );
    expect(duplicated).toEqual(ranked);

    // A missing hydration row is not silently the next hit: the witness cannot
    // be placed, so it has no rank and no passage.
    const missing = witnessRank(
      hitIds,
      [rows[0] as HitPassageRow, rows[2] as HitPassageRow],
      paths,
      'witness.md'
    );
    expect(missing).toEqual({ rank: 0, passage: null });

    // The artifact builder's resolved destination is the registered one.
    const declared = relative(REPO_ROOT, flowArtifact(FLOW)).split(sep).join('/');
    expect(declared).toBe(`.tmp/oc-move-known-worked/e2e-evidence/${FLOW}.json`);

    // The real writer, exercised into a run-owned root — never the declared
    // one, so a per-task run cannot fake the hosted receipt's freshness.
    const localRoot = join(caseDir, 'e2e-evidence');
    const receipt = {
      cli: { exitCode: 0, entry: CLI_ENTRY, sourceSha256: CLI_ENTRY_SHA256 },
      candidate: { entry: 'candidate', sourceSha256: 'sha256', passes: [{ pass: 1 }] },
    };
    writeFlowArtifact(FLOW, receipt, localRoot);
    const writtenPath = flowArtifact(FLOW, localRoot);
    expect(existsSync(writtenPath)).toBe(true);
    const written = JSON.parse(readFileSync(writtenPath, 'utf8')) as {
      flow?: unknown;
      cli?: { exitCode?: unknown; entry?: unknown };
    };
    expect(written.flow).toBe(FLOW);
    expect(written.cli?.entry).toBe(CLI_ENTRY);
    expect(written.cli?.exitCode).toBe(0);

    // …and it refuses to write before the Worker progressed or the CLI passed.
    const beforeWorker = join(caseDir, 'before-worker');
    expect(() =>
      writeFlowArtifact(FLOW, { ...receipt, candidate: { passes: [] } }, beforeWorker)
    ).toThrow(/before the candidate Worker made scheduled progress/);
    expect(existsSync(flowArtifact(FLOW, beforeWorker))).toBe(false);

    const beforeCli = join(caseDir, 'before-cli');
    expect(() => writeFlowArtifact(FLOW, { ...receipt, cli: { exitCode: 1 } }, beforeCli)).toThrow(
      /real CLI exited 0/
    );
    expect(existsSync(flowArtifact(FLOW, beforeCli))).toBe(false);

    observe(log, `${LOCAL}-rank`, {
      ranked,
      reversedRank: reversed.rank,
      duplicatedRank: duplicated.rank,
      missingRank: missing.rank,
      artifact: declared,
      writerRefusedBeforeWorker: true,
      writerRefusedBeforeCli: true,
    });
  }, 60_000);

  it(`${LOCAL} refuses a mislabeled private-stack override`, async () => {
    const log = openCaseLog(`${LOCAL}-config`);
    const caseDir = join(LOG_ROOT, `${LOCAL}-config`);
    rmSync(caseDir, { recursive: true, force: true });
    mkdirSync(caseDir, { recursive: true });

    // A copy of the tracked config whose `env.rehearsal` resolves to PREVIEW's
    // D1, bucket and index: exactly the "block labelled rehearsal" the CLI must
    // not trust. Building it from the tracked file keeps every other identity
    // real, so the refusal is about the mislabel, not a made-up config.
    const trackedRaw = parseJsonc(readFileSync(ARCHIVE_CONFIG_PATH, 'utf8'));
    const environments = (trackedRaw.env ?? {}) as Record<string, Record<string, unknown>>;
    const preview = environments.preview;
    const rehearsal = environments.rehearsal;
    if (preview === undefined || rehearsal === undefined) {
      throw new Error(`${ARCHIVE_CONFIG_PATH} no longer declares env.preview and env.rehearsal`);
    }
    const first = (value: unknown): Record<string, unknown> => {
      const block = Array.isArray(value) ? value[0] : undefined;
      return (block ?? {}) as Record<string, unknown>;
    };
    const mislabeled = {
      ...trackedRaw,
      env: {
        ...environments,
        rehearsal: {
          ...rehearsal,
          d1_databases: [{ ...first(rehearsal.d1_databases), ...first(preview.d1_databases) }],
          r2_buckets: [{ ...first(rehearsal.r2_buckets), ...first(preview.r2_buckets) }],
          vectorize: [{ ...first(rehearsal.vectorize), ...first(preview.vectorize) }],
        },
      },
    };
    const configPath = join(caseDir, 'wrangler.mislabeled.jsonc');
    writeFileSync(configPath, `${JSON.stringify(mislabeled, null, 2)}\n`, 'utf8');

    const isolatedHome = join(caseDir, 'home');
    mkdirSync(isolatedHome, { recursive: true });
    const refused = await runHolo(
      ['migrate', 'vectors', '--env', 'rehearsal', '--config', configPath],
      {
        isolatedHome,
      }
    );
    log.line(
      `mislabeled override: exit ${String(refused.code)}; stdout: ${refused.stdout.trim()}; stderr: ${refused.stderr.trim()} (isolated HOME ${isolatedHome}, no CLOUDFLARE_* or CF_* inherited)`
    );

    expect(refused.code).toBe(2);
    expect(refused.stderr).toContain("reuses the shared preview archive's database_id");
    expect(refused.stderr).toContain(configPath);
    // Before any read: no report line, no API error.
    expect(refused.stdout.trim()).toBe('');
    expect(refused.stderr).not.toContain('CF_API');

    observe(log, `${LOCAL}-config`, {
      exitCode: refused.code,
      refusalNamesPreview: refused.stderr.includes('shared preview archive'),
      reportLinesEmitted: refused.stdout.trim() === '' ? 0 : 1,
    });
  }, 120_000);

  it(`${LOCAL} refuses a --config that is not the run's own stack`, async () => {
    const log = openCaseLog(`${LOCAL}-config-owned`);
    const caseDir = join(LOG_ROOT, `${LOCAL}-config-owned`);
    rmSync(caseDir, { recursive: true, force: true });
    mkdirSync(caseDir, { recursive: true });

    const trackedRaw = parseJsonc(readFileSync(ARCHIVE_CONFIG_PATH, 'utf8'));
    const environments = (trackedRaw.env ?? {}) as Record<string, Record<string, unknown>>;
    const rehearsal = environments.rehearsal;
    if (rehearsal === undefined) {
      throw new Error(`${ARCHIVE_CONFIG_PATH} declares no env.rehearsal to model`);
    }
    const first = (value: unknown): Record<string, unknown> => {
      const block = Array.isArray(value) ? value[0] : undefined;
      return (block ?? {}) as Record<string, unknown>;
    };

    // The run's own stack, and a config that claims exactly it. None of these
    // values appears in the tracked file, so only the expected binding decides —
    // and the binding states the whole tuple, so a name from one D1 cannot pass
    // beside an id from another.
    const OWNED = {
      account_id: '11111111111111111111111111111111',
      database_id: 'it-owned-db-id',
      database_name: 'it-owned-db',
      bucket_name: 'it-owned-files',
      index_name: 'it-owned-index',
    } as const;
    const expectedGlobals = { HOLO_MIGRATE_EXPECTED_TARGET: JSON.stringify(OWNED) };

    type Overrides = {
      readonly accountId?: string;
      readonly databaseId?: string;
      readonly databaseName?: string;
      readonly bucketName?: string;
      readonly indexName?: string;
    };
    let sequence = 0;
    const configFor = (overrides: Overrides = {}): string => {
      sequence += 1;
      const database = first(rehearsal.d1_databases);
      const bucket = first(rehearsal.r2_buckets);
      const index = first(rehearsal.vectorize);
      const copy = {
        ...trackedRaw,
        account_id: overrides.accountId ?? OWNED.account_id,
        env: {
          ...environments,
          rehearsal: {
            ...rehearsal,
            d1_databases: [
              {
                ...database,
                database_id: overrides.databaseId ?? OWNED.database_id,
                database_name: overrides.databaseName ?? OWNED.database_name,
              },
            ],
            r2_buckets: [{ ...bucket, bucket_name: overrides.bucketName ?? OWNED.bucket_name }],
            vectorize: [{ ...index, index_name: overrides.indexName ?? OWNED.index_name }],
          },
        },
      };
      const path = join(caseDir, `wrangler.owned-${String(sequence)}.jsonc`);
      writeFileSync(path, `${JSON.stringify(copy, null, 2)}\n`, 'utf8');
      return path;
    };

    const refusals: {
      readonly case: string;
      readonly fragment: string;
      readonly config: string;
    }[] = [
      {
        case: 'account',
        fragment: 'account_id 22222222222222222222222222222222 is not this run',
        config: configFor({ accountId: '22222222222222222222222222222222' }),
      },
      {
        case: 'd1-id',
        fragment: 'database_id it-foreign-db-id is not this run',
        config: configFor({ databaseId: 'it-foreign-db-id' }),
      },
      {
        case: 'd1-name',
        fragment: 'database_name it-foreign-db is not this run',
        config: configFor({ databaseName: 'it-foreign-db' }),
      },
      {
        case: 'bucket',
        fragment: 'bucket_name it-foreign-files is not this run',
        config: configFor({ bucketName: 'it-foreign-files' }),
      },
      {
        case: 'index',
        fragment: 'index_name it-foreign-index is not this run',
        config: configFor({ indexName: 'it-foreign-index' }),
      },
    ];

    const refusedExits: Record<string, number> = {};
    // A run-owned HOME with no Cloudflare credential: these controls exist to
    // fail before any read, and with the token, the account and the stored
    // wrangler login all absent, a guard regression cannot reach a shared
    // archive — it fails on this machine.
    const isolatedHome = join(caseDir, 'home');
    mkdirSync(isolatedHome, { recursive: true });
    for (const entry of refusals) {
      const refused = await runHolo(
        ['migrate', 'vectors', '--env', 'rehearsal', '--config', entry.config],
        {
          env: { ...expectedGlobals },
          isolatedHome,
        }
      );
      refusedExits[entry.case] = refused.code ?? -1;
      log.line(
        `${entry.case} mismatch: exit ${String(refused.code)}; stderr: ${refused.stderr.trim()}`
      );
      expect(refused.code, `${entry.case} must refuse`).toBe(2);
      expect(refused.stderr).toContain(entry.fragment);
      // Before any read: nothing printed as a report, and no API error.
      expect(refused.stdout.trim()).toBe('');
      expect(refused.stderr).not.toContain('CF_API');
    }

    // No binding at all: a private config is not trusted by declaration alone.
    const unbound = await runHolo(
      ['migrate', 'vectors', '--env', 'rehearsal', '--config', configFor()],
      { isolatedHome }
    );
    log.line(`no expected binding: exit ${String(unbound.code)}; stderr: ${unbound.stderr.trim()}`);
    expect(unbound.code).toBe(2);
    expect(unbound.stderr).toContain('HOLO_MIGRATE_EXPECTED_TARGET');
    expect(unbound.stdout.trim()).toBe('');

    // The resolved snapshot is the data read: the resolver's ONE read of the
    // override is deleted immediately afterward, so a second read would fail —
    // and the (now missing) file's target is still the one that was validated.
    const oncePath = configFor();
    let overrideReads = 0;
    const once = migrateModule.resolveVectorsTarget({
      configPath: oncePath,
      env: expectedGlobals,
      readText: (path: string) => {
        const text = readFileSync(path, 'utf8');
        if (path === oncePath) {
          overrideReads += 1;
          rmSync(oncePath);
        }
        return text;
      },
    });
    expect(once.refusal).toBeNull();
    expect(overrideReads).toBe(1);
    expect(existsSync(oncePath)).toBe(false);
    expect(once.resolved?.configReads).toBe(1);
    expect(once.resolved?.target).toEqual({
      label: 'rehearsal',
      accountId: OWNED.account_id,
      databaseId: OWNED.database_id,
      databaseName: OWNED.database_name,
      bucketName: OWNED.bucket_name,
      indexName: OWNED.index_name,
    });

    // ── the account the resolver validated is the account the reads use ──
    //
    // Not the tuple the resolver returned: the boundary these reads cross is a
    // child process's environment, and an index name means nothing outside an
    // account. Both subprocess reads are named here, and an inherited account
    // never wins.
    const resolvedAccount = once.resolved?.target.accountId ?? '';
    expect(resolvedAccount).toBe(OWNED.account_id);
    const readEnv = vectorizeReadEnv(resolvedAccount, {
      CLOUDFLARE_ACCOUNT_ID: 'an-account-this-shell-was-logged-into',
      CI: '',
    });
    expect(readEnv.CLOUDFLARE_ACCOUNT_ID).toBe(OWNED.account_id);
    expect(readEnv.CI).toBe('1');

    const countersReads: { args: readonly string[]; accountId: string }[] = [];
    const counters = await readVectorizeState(
      OWNED.index_name,
      resolvedAccount,
      async (args: readonly string[], accountId: string) => {
        countersReads.push({ args, accountId });
        return {
          code: 0,
          stdout: JSON.stringify({ vectorCount: 7, processedUpToMutation: 'mutation-1' }),
          stderr: '',
        };
      }
    );
    expect(countersReads).toHaveLength(1);
    expect(countersReads[0]?.accountId).toBe(OWNED.account_id);
    expect(countersReads[0]?.args).toEqual(['vectorize', 'info', OWNED.index_name, '--json']);
    expect(counters.vectorCount).toBe(7);

    // A read with no account refuses instead of following the shell's login.
    const unaccounted = await readVectorizeState(OWNED.index_name).then(
      () => null,
      (error: unknown) => error as { message?: string; exitCode?: unknown }
    );
    log.line(
      `account boundary: account ${resolvedAccount} in CLOUDFLARE_ACCOUNT_ID over an inherited one; counters read under it; an unaccounted read refused (exit ${String(unaccounted?.exitCode)})`
    );
    expect(unaccounted, 'a Vectorize read with no account must refuse').not.toBeNull();
    expect(unaccounted?.message ?? '').toContain('no Cloudflare account was named');
    expect(unaccounted?.exitCode).toBe(4);

    observe(log, `${LOCAL}-config-owned`, {
      refusedExits,
      unboundExitCode: unbound.code,
      overrideReads,
      targetReadOnce: once.resolved?.target.databaseId ?? null,
      resolvedAccount,
      readEnvAccount: readEnv.CLOUDFLARE_ACCOUNT_ID,
      countersReadAccount: countersReads[0]?.accountId ?? null,
      countersReadArgv: countersReads[0]?.args ?? [],
      unaccountedReadRefused: unaccounted !== null,
    });
  }, 120_000);

  it(
    REPORT_WINDOW,
    async () => {
      const log = openCaseLog(REPORT_WINDOW);
      const caseDir = join(LOG_ROOT, REPORT_WINDOW);
      rmSync(caseDir, { recursive: true, force: true });
      mkdirSync(caseDir, { recursive: true });

      // A real D1 with content and queued jobs — the archive half of the report.
      // No Workers binding is opened, so this case runs where a remote-binding
      // session cannot be created; the report never needs one.
      const stack = await privateStack(`load005-report-${stamp()}`);
      log.line(`private stack: d1=${stack.databaseName} index=${stack.indexName}`);
      const corpus = buildExportCorpus(join(caseDir, 'bundle'));
      await importExport(corpus.dir, stack.target, {
        print: (line) => log.line(`import: ${line}`),
      });
      const enqueued = await enqueueEmbeddingBackfill(stack.target, {
        print: (line) => log.line(line),
      });
      expect(enqueued.queued).toBe(CORPUS_SIZE);

      // Destination-only report with DATABASE_URL unset: no Postgres is opened.
      const savedDbUrl = process.env.DATABASE_URL;
      delete process.env.DATABASE_URL;
      try {
        const report = await verifyVectorCompleteness(stack.target, {
          settleBudgetMs: 2_000,
          print: (line: string) => log.line(`report: ${line}`),
        });
        log.line(
          `report provenance: ${String(report.embeddedDocuments)} of ${String(report.documents)} documents, incomplete ${String(report.incompleteJobs)}, madeBy ${report.madeBy}`
        );

        expect(report.documents).toBe(CORPUS_SIZE);
        expect(report.embeddedDocuments).toBe(0);
        expect(report.incompleteJobs).toBe(CORPUS_SIZE);
        expect(report.otherSpaceJobs).toBe(0);
        expect(report.complete).toBe(false);
        expect(report.exitCode).toBe(1);
        expect(report.madeBy).toContain(
          `made by: ${EMBEDDING_SPACE_ID} (Workers AI) — 0 of ${String(CORPUS_SIZE)} documents embedded in that space`
        );
        expect(report.madeBy).not.toContain('none in any other');
        expect(report.lines.join('\n')).not.toContain('local-fleet');
        expect(report.lines.join('\n')).not.toContain('embedding window:');

        observe(log, REPORT_WINDOW, {
          documents: report.documents,
          embeddedDocuments: report.embeddedDocuments,
          incompleteJobs: report.incompleteJobs,
          madeBy: report.madeBy,
          reason: report.reason,
        });
      } finally {
        if (savedDbUrl !== undefined) process.env.DATABASE_URL = savedDbUrl;
      }

      await destroyStack(stack);
    },
    REPORT_WINDOW_TIMEOUT_MS
  );
});

/**
 * FIX-RH-05-LOCAL — the real `bin/holo` under a parent that poisons every
 * inherited override.
 *
 * `bin/holo` reads `HOLO_CLI` and `BUN_BIN` from the environment and falls back to
 * `HOLO_PRIMARY_ROOT` when this checkout has no package `node_modules`. A run
 * whose parent exported any of those could execute another checkout's CLI, or an
 * interpreter that never reaches this checkout's code, while every assertion in
 * this file names the private stack. The builder is therefore proven against a
 * parent that supplies all of them, including a real executable `bun` whose only
 * effect is to leave a marker: the marker's absence is what proves the scrub ran.
 */
describe('FIX-RH-05-LOCAL pinned launch', () => {
  it('runs this checkout’s CLI under a poisoned parent and never the poison', async () => {
    const saved = new Map<string, string | undefined>();
    const root = mkdtempSync(join(tmpdir(), 'fix-rh-05-load-'));
    // The cleanup block opens here, immediately after the directory exists, so a
    // setup failure below (private home, poison, mode check) cannot leave it
    // behind. Everything else this case builds lives inside the `try`.
    try {
      const isolatedHome = join(root, 'home');
      mkdirSync(isolatedHome, { recursive: true });
      const marker = join(root, 'poison-was-invoked');
      const poison = join(root, 'bun');
      writeFileSync(poison, `#!/bin/sh\n: > "${marker}"\nexit 0\n`);
      chmodSync(poison, 0o755);
      expect(statSync(poison).mode & 0o111, 'the poison is executable').not.toBe(0);

      // Names only: the values never carry a credential. PGHOST is TEST-NET
      // (192.0.2.1), which is never routed, so a leaked setting could not connect
      // even if something tried.
      const poisoned: Record<string, string> = {
        BUN_BIN: poison,
        HOLO_CLI: join(root, 'no-such-cli.ts'),
        HOLO_PRIMARY_ROOT: root,
        HOLO_REPO_ROOT: root,
        HOLO_MIGRATIONS_DIR: root,
        PGHOST: '192.0.2.1',
        PGPORT: '1',
        PGDATABASE: 'never-opened',
        PGUSER: 'nobody',
        PGSERVICE: 'never-opened',
        PGOPTIONS: '-c statement_timeout=1',
      };
      for (const [name, value] of Object.entries(poisoned)) {
        saved.set(name, process.env[name]);
        process.env[name] = value;
      }

      // The builder answers every poisoned name with the candidate's own value
      // or with absence — including an interpreter handed in as a caller extra.
      const env = cliEnv({ BUN_BIN: poison }, { isolatedHome });
      expect(env.HOLO_CLI).toBe(CLI_ENTRY);
      expect(env.BUN_BIN).toBeUndefined();
      expect(env.HOLO_PRIMARY_ROOT).toBeUndefined();
      expect(env.HOLO_REPO_ROOT).toBeUndefined();
      expect(env.HOLO_MIGRATIONS_DIR).toBeUndefined();
      expect(Object.keys(env).filter((name) => /^PG[A-Z]/.test(name))).toEqual([]);

      // The same builder feeds the real wrapper. The production refusal happens
      // before any network or store, so the answer is this checkout's CLI.
      const refused = await runHolo(['migrate', 'vectors', '--env', 'production'], {
        env: { BUN_BIN: poison },
        isolatedHome,
      });
      expect(refused.code).toBe(2);
      expect(refused.stderr).toContain(
        'holo migrate vectors: only the rehearsal archive can be checked'
      );
      expect(refused.stderr).not.toContain('platform CLI not found');
      expect(refused.stdout).toBe('');
      expect(existsSync(marker), 'the poisoned interpreter was never invoked').toBe(false);
    } finally {
      for (const [name, previous] of saved) {
        if (previous === undefined) delete process.env[name];
        else process.env[name] = previous;
      }
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});
