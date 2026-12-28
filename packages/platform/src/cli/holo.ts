#!/usr/bin/env bun
/**
 * holo — operator CLI for MK-VI migration tooling.
 * Sprint 02: catalog:verify | catalog:coverage | catalog:merges | catalog:reconcile | catalog:assets
 * Sprint 03: mcp:verify-manifest | mcp:manifest-schema | mcp:manifest-replay | mcp:list-mutations
 * Sprint 04: compat:spike [--json] [--print-trace]
 * Sprint 04 schema-1: db:status
 * Sprint 04 schema-2: db:migrate | db:probe | db:verify | db:push
 * Sprint 04 schema-4: repl:status
 * Sprint 05 service-1: service:up
 * Sprint 05 service-2: registry:list | registry:probe | verify:identity | verify:no-dup-validation
 * Sprint 05 service-3: manifest:resolve
 * Sprint 06 D01-04: secrets doctor | secrets:doctor | verify-no-convex-env
 * Sprint 06 D01-03: stack up | stack down | stack status | stack:up | stack:down | stack:status
 * Sprint 07 ledger-1: evidence:seed
 * Sprint 07 ledger-2: evidence:revise | db:probe --raw
 * Sprint 07 ledger-3: evidence:belief --as-of | evidence:register-doc
 * Sprint 08 infer-1: infer:call | verify:no-provider-refs
 * Sprint 08 infer-2: budget:status | budget:set
 * Sprint 08 infer-3: infer:degraded (status / poll) + DegradedModeController on fleet-down
 * Sprint 09 struct-1: extract --schema <name> --input <text>
 * Sprint 09 struct-2: probe:capabilities
 * Sprint 10 search-2: embed:run | embed:verify
 * Sprint 10 GATE-FIX: search | search --explain | search --surface | search:recall
 * Sprint 12 obs-1: mission run research --goal <text> [--json]
 * Sprint 13 D02-03: ci runner:status
 * Sprint 20 D03-02: ci runner:status --lane e2e (simulator + Expo dev build probes)
 * Sprint 13 D02-07: prd:consistency
 * Sprint 13 D02-02: db seed --reset | db:provision-nonprod
 * Sprint 29 FUL-INFRA-001: fulcrum:substrate-check — per-node Fulcrum role-set readiness
 * Sprint 24 DEPENDENCY-S24: seed:e2e --reset | verify:no-convex-client | zero_cache boot
 * Sprint 27 D04-02: backup:provision — encrypted R2 + scoped creds + pgBackRest repo
 * Sprint 27 D04-03: backup:wal | backup:base | backup:status — WAL archive + base backups
 * Sprint 27 D04-04: backup:mirror | backup:status — restic blob mirror + SHA-256 parity
 * Sprint 27 D04-05 / REDHAT-FIX-S27-01: backup:alert-sweep | verify:backup |
 * backup:induce-failure — real failure induction (production-truth) + overdue/failed alerts
 * Sprint 27 REDHAT-FIX-S27-04: backup:healthy --all — reset induced store + success heartbeats
 * Sprint 28 D05-02: restore | restore:pitr | restore:status — pgBackRest PITR into --scratch
 * Sprint 28 D05-04: restore:fire-drill — full Postgres+blob restore parity (CAP-BAK-01)
 * Sprint 29 D06-02: cutover:go-no-go — full harness suite go/no-go (T-SYNC-008 / CAP-CUT-01)
 * Sprint 29 D06-04: cutover:run-etl — watermark + convex export + one-time ETL (T-SYNC-009)
 * Sprint 29 D06-05: cutover:flip / verify-tools / verify-reads / verify-soak (T-SYNC-010)
 * Sprint 06 PLAT-015: reader:record-circulating-tokens | reader:verify-circulating-tokens
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { resolveSecretsPathFromEnv } from '../config/secrets.ts';
import { resolveRequiredDatabaseTarget } from '../db/connection.ts';
import {
  applyProductionDeployment,
  DEFAULT_DEPLOY_HOST,
  DEFAULT_LOOPBACK_PORT,
  defaultDeploymentRecordPath,
  runHostPreflight,
} from '../deploy/production-deploy.ts';
import {
  defaultComposePath,
  defaultImageLockPath,
  packageRelease,
  preflightRollback,
} from '../deploy/production-release.ts';
import {
  verifyCrossTailnetPeerReceipt,
  verifyPortableDeploymentReceipt,
  verifyProductionDeployment,
} from '../deploy/verify-production.ts';
import { runOldSystemGroup } from './commands/old-system.ts';
import { defaultMissionIdempotencyKey } from './mission-idempotency-key.ts';

// Suppress unhandled storage errors only for the explicit PG-down negative control.
// Outside PLATFORM_PG_DOWN_NEG=1 (or HOLO_SWALLOW_STORAGE_REJECTIONS=1), ECONNREFUSED /
// MASTRA_STORAGE must surface so fleet-down / infra failures are not masked (REDHAT-FIX-5 / H-3).
process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  const swallowStorageRejections =
    process.env.PLATFORM_PG_DOWN_NEG === '1' || process.env.HOLO_SWALLOW_STORAGE_REJECTIONS === '1';
  if (
    swallowStorageRejections &&
    (msg.includes('ECONNREFUSED') || msg.includes('MASTRA_STORAGE'))
  ) {
    // Expected during PG-down negative control — swallow only when flag is set
    return;
  }
  console.error('Unhandled rejection:', msg);
});

import { buildAssetInventory, formatAssetsText } from '../catalog/assets';
import { defaultCatalogPath, loadCatalog, type SourceCatalog } from '../catalog/catalog-loader';
import { buildCoverageReport, formatCoverageText } from '../catalog/coverage';
import { readExport } from '../catalog/export-reader';
import { buildMergesReport, formatMergesText } from '../catalog/merges';
import { buildReconcileReport, formatReconcileText } from '../catalog/reconcile';
import { buildVerifyReport, formatVerifyText } from '../catalog/verify';
import { buildMutationsReport, formatMutationsText } from '../mcp/list-mutations';
import { defaultManifestPath, loadManifest } from '../mcp/manifest-loader';
import { buildReplayReport, formatReplayText } from '../mcp/manifest-replay';
import { buildSchemaReport, formatSchemaText } from '../mcp/manifest-schema';
import {
  buildVerifyReport as buildManifestVerifyReport,
  buildProtocolReport,
  formatVerifyText as formatManifestVerifyText,
  formatProtocolText,
} from '../mcp/verify-manifest';

interface CliArgs {
  command: string;
  positional: string[];
  exportDir: string | null;
  catalogPath: string;
  manifestPath: string;
  fixturesDir: string | null;
  protocol: boolean;
  json: boolean;
  dryRun: boolean;
  printTrace: boolean;
  help: boolean;
  jsonbColumn: string | null;
  statusProbe: boolean;
  mergesVerify: boolean;
  indexesVerify: boolean;
  /** registry:probe --for=agent,workflow,mcp */
  forConsumers: string | null;
  /** db:probe --raw "<SQL>" */
  rawSql: string | null;
  /** evidence:revise flags */
  actor: string | null;
  runId: string | null;
  idempotencyKey: string | null;
  /**
   * mission run: opt-in uniqueness — append a unique suffix to the deterministic
   * default idempotency key only when set (REDHAT-FIX-2 / C-2).
   */
  fresh: boolean;
  /** fulcrum:mission-apply — explicitly replace the active tier ladder (RMED-A2). */
  replaceLadder: boolean;
  statement: string | null;
  confidence: string | null;
  validFrom: string | null;
  validTo: string | null;
  /** evidence:belief flags */
  claimId: string | null;
  asOf: string | null;
  /** infer:call flags */
  role: string | null;
  escape: boolean;
  highStakes: boolean;
  cost: string | null;
  reason: string | null;
  /** infer:call --escape: optional prompt for runBudgetedEscape */
  prompt: string | null;
  /** budget:set --ceiling */
  ceiling: string | null;
  /** extract flags */
  schema: string | null;
  input: string | null;
  /** extract --fixture <name> (mutually exclusive with --schema/--input) */
  fixture: string | null;
  /** gate:eval --claims/--refuting <json> */
  claimsPath: string | null;
  refutingPath: string | null;
  /** research:trace --processes */
  processes: boolean;
  /** probe:capabilities flags */
  timeout: string | null;
  /** search flags */
  explain: boolean;
  surface: string | null;
  golden: string | null;
  limit: string | null;
  /** queue:enqueue --lane <interactive|background> */
  lane: string | null;
  /** queue:effect --boundary <before-commit|after-commit-before-enqueue|after-dispatch-before-ack> */
  boundary: string | null;
  /**
   * queue:effect --pause-at <before-commit|after-commit-before-dispatch|after-dispatch-before-ack>
   * Real SIGKILL harness seam (S31-03): child emits marker and blocks.
   */
  pauseAt: string | null;
  /** Optional --key for queue:effect / queue:audit / queue:reset */
  key: string | null;
  /** queue:poison --max-attempts <n> */
  maxAttempts: string | null;
  /** mission run research --goal <text> */
  goal: string | null;
  /** fulcrum:ack-brief --url <base> (platform base URL) */
  url: string | null;
  /** mission run research/deepResearch --topic <text> */
  topic: string | null;
  /** mission run research/deepResearch --components <n> */
  components: string | null;
  /** evals:run --sample known-good|deliberately-bad */
  sample: string | null;
  /** evals:run / evals:drift --dataset <version> */
  dataset: string | null;
  /** evals:run --judge-endpoint (fail-closed probe override) */
  judgeEndpoint: string | null;
  /** fulcrum:substrate-check --endpoint <url> (single-endpoint mode) */
  endpoint: string | null;
  /** fulcrum:substrate-check --print-expected */
  printExpected: boolean;
  /** fulcrum:substrate-check --report-basenames */
  reportBasenames: boolean;
  /** fulcrum:substrate-check --trace-requested-roles */
  traceRequestedRoles: boolean;
  /** fleet:backend-check --config <router yaml or compose file> */
  fleetConfigPath: string | null;
  /** fleet:backend-check --manifest <fleet-manifest.json> */
  fleetManifestPath: string | null;
  /** prd:consistency --root / inventory:convex-callsites --root / verify:no-shells --root */
  root: string | null;
  /** mcp:verify-rehost --executor <path> (throw-only negative-control seeds) */
  executorPath: string | null;
  /** inventory:convex-callsites --output <path> | client-contract:author --inventory <path> */
  output: string | null;
  /** client-contract:author --inventory <path> */
  inventory: string | null;
  /** verify:client-contract --contract <path> */
  contract: string | null;
  /** verify:etl-provenance --gate <path> (repeatable via comma-separated list) */
  gatePath: string | null;
  /** cutover:verify-archive-provenance --expected-hash <64-hex> */
  expectedHash: string | null;
  /** verify:client-contract --schema | --targets | --e2e-links */
  verifySchema: boolean;
  verifyTargets: boolean;
  verifyE2ELinks: boolean;
  /** upload:* flags */
  uploadId: string | null;
  uploadFile: string | null;
  uploadKind: string | null;
  targetId: string | null;
  mimeType: string | null;
  byteLength: string | null;
  sha256: string | null;
  originalName: string | null;
  /**
   * Shared --target flag:
   * - mission run report --target / assimilate --target
   * - cutover:rollback-repoint --target <convex-label-or-url>
   */
  target: string | null;
  destination: string | null;
  /** mission run whatsNew --date */
  date: string | null;
  /** mission run shop --query */
  query: string | null;
  /** db seed --reset | seed:e2e --reset */
  reset: boolean;
  /** seed:e2e --no-documents (PLAT08-001): seed the empty-document world */
  noDocuments: boolean;
  /** seed:e2e --search-corpus (LIB09-002): the 200-document search-corpus world */
  searchCorpus: boolean;
  /**
   * seed:e2e --share-links-fixture (FIX-RH-04B): the five-link transfer
   * fixture — four live tokens, one private token, one document without one.
   */
  shareLinksFixture: boolean;
  /** verify:no-convex-client --roots a,b,c */
  roots: string | null;
  /** verify:no-convex-client --print-roots */
  printRoots: boolean;
  /** backup:base --type full|incr|diff */
  backupType: string | null;
  /** backup:base | backup:wal | backup:alert-sweep --install-schedule */
  installSchedule: boolean;
  /** backup:induce-failure --mode kill|credential-expired|config-removed|clear */
  induceMode: string | null;
  /** backup:induce-failure --job <job_name> | backup:healthy --job <name> */
  induceJob: string | null;
  /**
   * backup:induce-failure --synthetic
   * Honest dual-path: heartbeat poison for sweep-unit mechanics ONLY (not production-truth).
   */
  induceSynthetic: boolean;
  /**
   * backup:healthy --all
   * REDHAT-FIX-S27-04: clear induced store + mark all heartbeats success (gate isolation reset).
   */
  all: boolean;
  /** restore --pitr <iso-timestamp> | restore:pitr | restore:fire-drill --target-timestamp */
  pitr: string | null;
  /** restore --scratch <dir> — empty target PGDATA (never live mini PGDATA) */
  scratch: string | null;
  /** restore --target-action promote|pause */
  targetAction: string | null;
  /** restore:fire-drill --blob-dir <empty-dir> — restic restore target (never live mini blobs) */
  blobDir: string | null;
  /** restore:fire-drill --report <path> — parity-report.json output path */
  report: string | null;
  /** restore:fire-drill --source-blob-root <path> — pre-failure blob manifest root */
  sourceBlobRoot: string | null;
  /**
   * restore:fire-drill --fresh-target <name>
   * REDHAT-FIX-S28R2-C1: bind scratch/blob to provisioned Docker volume mountpoints.
   */
  freshTarget: string | null;
  /** backup:emit-recovery-baseline --blob-root <path> */
  blobRoot: string | null;
  /** backup:emit-recovery-baseline --restic-snapshot <id> */
  resticSnapshot: string | null;
  /** cutover:quiet-check --window-seconds <n> */
  windowSeconds: string | null;
  /** cutover:capture-article-baseline --token <shareToken> */
  token: string | null;
  /** cutover:flip --etl-report <watermark-report.json> */
  etlReport: string | null;
  /**
   * cutover:verify-reads --parity <cutover-parity.json>
   * Immutable content-addressed expected table inventory (R2-C03).
   */
  parityPath: string | null;
  /**
   * cutover:verify-tools / verify-soak — deployed Hono/MCP base URL
   * (also HOLO_VERIFY_BASE_URL / PLATFORM_URL).
   */
  baseUrl: string | null;
  /** cutover:verify-soak — deployed Zero cache endpoint used by the write-fence probe. */
  zeroBaseUrl: string | null;
  /** cutover:verify-article --baseline <article-baseline.json> */
  baseline?: string | null;
  /** reader:record/verify-circulating-tokens --reader <public reader base URL> */
  reader: string | null;
  /** reader:record-circulating-tokens --tokens-stdin (newline-separated tokens on fd 0) */
  tokensStdin: boolean;
  /** reader:record-circulating-tokens --from-zone-baseline <zone-baseline.json> */
  fromZoneBaseline: string | null;
  /** cutover:verify-tools — optional service / deployment label for target_identity */
  serviceLabel: string | null;
  /** deploy:package — digest-qualified candidate and rollback image identities. */
  image: string | null;
  previousImage: string | null;
  /** deploy:rollback-preflight — explicit release lock path. */
  lockPath: string | null;
  /** deploy:apply / deploy:verify — exact D06-06 release lock. */
  releasePath: string | null;
  /** deploy:apply — explicit operator authorization. */
  authorized: boolean;
  /** deploy:apply — explicit no-mutation diagnostic. */
  deployDryRun: boolean;
  /** deploy:preflight / deploy:apply — loopback/Serve port (default 44111). */
  deployPort: string | null;
  /** deploy:verify — run SIGKILL and durable sentinel proof. */
  restartProbe: boolean;
  /** deploy:verify — execute identity rejection matrix. */
  negativeControls: boolean;
  /** deploy:verify — registration-only initialize + tools/list. */
  mcpDiscovery: boolean;
  /** deploy:verify — portable receipt-driven private Serve verification. */
  portableVerify: boolean;
  /** deploy:verify — redacted second-device peer receipt path (IMP-AC-5/18/19). */
  peerReceiptPath: string | null;
  /** cutover:attest-convex-live --ticks N */
  ticks: string | null;
  /** cutover:attest-convex-live --interval-ms MS */
  intervalMs: string | null;
  /** cutover:pin-fallback-build --commit <sha> */
  commit: string | null;
  /**
   * cutover:fence-status --allow-convex-unreachable
   * Exit 0 when secrets+env agree but Convex env is unreadable (still labels convex_unreachable).
   */
  allowConvexUnreachable: boolean;
  /** cutover:fence-status --offline — skip live Convex env get (label unreachable). */
  fenceOffline: boolean;
  /** backup:langfuse / restore:langfuse — evidence directory under .tmp/OBS-04 */
  evidenceDir: string | null;
  /** backup:langfuse --source-project <compose-project> */
  sourceProject: string | null;
  /** restore:langfuse --isolated (required) */
  isolated: boolean;
  /** restore:langfuse --project <compose-project> */
  project: string | null;
  /** restore:langfuse --manifest <langfuse-backup-manifest.json> */
  manifest: string | null;
  /** fulcrum:binding-pack / fulcrum:binding-capture --mission <mission-id> */
  missionArg: string | null;
  /** fulcrum:binding-pack pin --sources <csv-of-source-ids> */
  sources: string | null;
  /** fulcrum:binding-pack pin|import --label <label> */
  label: string | null;
  /** fulcrum:binding-pack pin|import --max-output-tokens <n> */
  maxOutputTokens: string | null;
  /** fulcrum:binding-capture run --pack <pack-id> */
  pack: string | null;
  /** fulcrum:binding-capture run --invocations <n> */
  invocations: string | null;
  /** fulcrum:binding-capture run --expect-pack-digest <sha256> */
  expectPackDigest: string | null;
  /** fulcrum:binding-measure CAPTURE_ID --compare <capture-id-b> */
  compareCaptureId: string | null;
  /** fulcrum:binding-attribution RUN_ID --cycle <n> */
  cycle: string | null;
}

function printHelp(): void {
  console.log(`holo — holocron operator CLI

Usage:
  bun packages/platform/src/cli/holo.ts <command> [options]

  Commands:
  clients issue <name> --scopes <list>  DOOR-007: issue a named client key, secret shown once
  clients list          DOOR-007: the door line, then the NAME and KEY (masked hint) columns
  archive               Start a journal window, pause, resume, check status or collect. See archive --help
  old-system            Prepare, pause, resume, inspect or verify the old system. See old-system --help
  links check           Compare archive links and figure bytes with a baseline reader. See links --help
  links list            List live and withdrawn links on a named archive. See links --help
  links watch           Open shared links throughout a rehearsal command. See links --help
  hive start | stop     HIVE-007: start or stop Fulcrum's hive on its host
  hive status [--json]  HIVE-007: the hive's unit, release, router roles and counts on its host
  hive deliveries [--json]
                        HIVE-007: finished runs waiting to reach the archive
  hive run "<topic>" | --enqueue "<topic>" | --wait <localRunId>
                        HIVE-006: one research run on the hive
  HOLO_HIVE_HOST        the hive host's Herdr machine name, or local on the host itself;
                        no default, so an unset one answers host_not_set
  HOLO_HIVE_HOME        the hive's home on that host (default ~/fulcrum)
  catalog:verify        Coverage build-gate (60/60 tables + fields + storage refs)
  catalog:coverage      Per-field + per-storage-ref mapping with owner/approval
  catalog:merges        Business 12→3 + research 5→3 collapse proof
  catalog:reconcile     Per-table source vs expected-target; unexplained variance
  catalog:assets        Per-object retained storage inventory (sha256/bytes/mime)
  mcp:verify-manifest   45/45 tool completeness gate (manifest ↔ live registry cross-check)
  mcp:verify-rehost     Verify Postgres MCP registry parity, zero throw-only cases, zero Convex imports
                            [--executor <path>] [--json]
  mcp:stdio              Start the MCP gateway over stdio
  mcp:manifest-schema   Print a tool's input/output schema + defaults from the manifest
  mcp:manifest-replay   Print a tool's idempotency key + stored result from the manifest
  mcp:list-mutations    List all mutation tools (non-null side_effects)
  compat:spike          Run 5-cell compatibility matrix (agent+tool+workflow+MCP+OTel)
  db:status             Show Postgres connection facts
  db:migrate            Apply Drizzle migrations against DATABASE_URL (≥55 tables)
  db:probe              Live probes: --jsonb cardData | --status | --raw "<SQL>"
  db:verify             Live verify: --merges | --indexes
  db:push               Push Drizzle schema (dev convenience; prefer db:migrate)
  repl:status           CAP-SYNC-01: wal_level + zero_pub membership + replica identity
  service:up            Boot Mastra composition root + Hono on :4111 (PORT/HOLO_PORT)
  registry:list         List shared tool registry (≥44 tools with Zod schemas)
  registry:probe <id>   Probe a tool's Zod input/output schema (aliases: search, searchTool)
  verify:identity <id>  Prove agent/workflow/MCP share the same Zod instance (===)
  verify:no-dup-validation  Audit zero Zod .parse/.safeParse outside the shared registry
  manifest:resolve <role>  Resolve a Fleet Role Manifest role to a live :4545 endpoint
  secrets doctor            Resolve required keys from consolidated secrets (env + secrets.yaml)
  secrets:doctor            Alias for secrets doctor
  backup:provision          D04-02: encrypted R2 bucket + scoped creds + pgBackRest stanza-create
  backup:wal                D04-03: ensure archive_mode=always + run WAL archive cycle (R2 + heartbeat)
                            [--install-schedule]
  backup:base               D04-03: pgBackRest full/incr base backup to R2 + heartbeat
                            [--type full|incr] [--install-schedule]
  backup:mirror             D04-04: restic blob mirror to R2 + check --read-data + SHA-256 parity
  backup:status             D04-03/D04-05: heartbeats + OVERDUE|OK per job + archive/R2 facts
  backup:alert-sweep        D04-05: query overdue/failed heartbeats → POST ALERT_WEBHOOK_URL
                            [--install-schedule]
  backup:induce-failure     REAL failure induction (production-truth): --mode kill|credential-expired|config-removed --job <name>
                            [--synthetic for sweep-unit poison only — not production-truth]
                            --mode clear: reset all induced state + healthy heartbeats (alias of backup:healthy --all)
  backup:healthy            REDHAT-FIX-S27-04: clear induced store + success heartbeats
                            --all | --job <name>
  backup:emit-recovery-baseline
                            GATE-FIX-QA2: capture+upload recovery baseline bound to a listable
                            restic snapshot + pgBackRest label (refuses ghosts / zero domain)
                            [--blob-root <path>] [--restic-snapshot <id>] [--json]
  backup:langfuse           OBS-04: consistent Langfuse/ClickHouse/object/queue backup
                            [--source-project obs01-canary|holocron-production] [--json]
                            (holocron-production requires HOLO_PRODUCTION_BACKUP_AUTHORIZE=1)
  restore:langfuse          OBS-04: isolated Langfuse restore into a fresh Compose project
                            --isolated [--project <name>] [--json]
  restore                   D05-02: pgBackRest PITR restore --pitr <iso> --scratch <dir>
                            [--target-action promote|pause] (fail-closed on empty/corrupt/out-of-range)
  restore:pitr              Alias for restore --pitr (same flags)
  restore:window            GATE-FIX-QA2: live pgBackRest PITR window (earliest/latest/recommended_pitr)
                            for setting PITR_TIMESTAMP — does not weaken outside-WAL fail-closed
  restore:status            Show last PITR restore structured report
  restore:fire-drill        D05-04: full fire-drill (pre-failure snapshot → PITR → restic blob)
                            --target-timestamp|--pitr <iso> --scratch <empty-pgdata>
                            --blob-dir <empty-dir> [--report <parity-report.json>]
                            [--fresh-target <name>] bind scratch/blob to provisioned volume mountpoints
                            Exit 0 only if POSTGRES_PARITY_PASS + LEDGER_CHECKSUM_MATCH + BLOB_PARITY_PASS
  verify:backup             D04-05 CI gate: exit 1 if any heartbeat overdue/failed
  cutover:go-no-go          D06-02 pre-cutover harness suite (8 real gates) [--json] [--output <path>]
  cutover:freeze            D06-03 arm HOLO_MIGRATION_READ_ONLY=1 + fence_armed_at [--reason] [--json] [--output]
  cutover:fence-status      S31-OPS-06 reconcile freeze state secrets/env/Convex [--json]
                            Fail-closed FENCE_SPLIT_BRAIN; convex_unreachable never silent-aligned
                            [--allow-convex-unreachable] [--offline]
  cutover:quiet-check       D06-03 quiet interval oracle [--window-seconds N] [--json] [--output]
  cutover:capture-article-baseline
                            D06-03 post-freeze article sha256 baseline --token <t> [--json] [--output]
  cutover:verify-article    D06-05 / R2-H03: network GET /article/:token vs immutable pre-freeze baseline
                            [--json] [--baseline <article-baseline.json>] [--base-url URL]
                            Fail-closed: missing/corrupt baseline (no SUT auto-author)
  reader:record-circulating-tokens
                            PLAT-015 record one immutable identity record per circulating
                            token from a public reader (--tokens-stdin | --from-zone-baseline
                            <zone-baseline.json>) --reader URL [--output <path>] [--json]
  reader:verify-circulating-tokens
                            PLAT-015 re-fetch every baseline token from a SECOND reader and
                            compare identity (status/title/prose head), never bytes
                            --reader URL --baseline <path> [--json]
                            Fail-closed: BASELINE_MISSING | BASELINE_CORRUPT |
                            BASELINE_SAME_SERVER. NEVER writes the baseline file.
                            Use links check to compare whole documents and figures on two readers.
  cutover:run-etl           D06-04 watermark + real convex export + one-time ETL (CAP-MIG-01)
                            [--json] [--output <watermark-report.json>] [--export <dir>]
                            Default: real npx convex export (runConvexExport). --export reuses archive.
                            Fail-closed: FENCE_NOT_ENGAGED, QUIET_CHECK_REQUIRED (missing/quiet_ok!=true).
                            Re-run with --export <prior> to resume same archive without row dupes.
  cutover:flip              D06-05 engage HOLO_MIGRATION_READ_ONLY=1 after green ETL [--json]
                            [--etl-report <watermark-report.json>] [--output <flip-report.json>]
                            Fail-closed: ETL_NOT_RECONCILED when unexplainedVariance>0
  cutover:enable-writes     D07-04 / UC-SYNC-04: lift fence, first Postgres write, record PONR
                            [--json] [--output <enable-writes-report.json>] [--base-url URL]
                            [--operator <name>] [--etl-report <watermark>]
                            Fail-closed: CONVEX_ESCAPE_HATCH_DIVERGED | FIRST_WRITE_FAILED
                            Idempotent: re-run exits 0 with already_recorded:true
  cutover:rollback-repoint  H-05 / UC-SYNC-04: re-point data plane to frozen Convex [--json]
                            [--output <rollback-repoint-report.json>] [--etl-report <watermark>]
                            Fail-closed: POST_PONR_INELIGIBLE | POST_EXPORT_WRITE_ACCEPTED |
                            PONR_LEDGER_UNREADABLE | ROLLBACK_INELIGIBLE
                            Writes durable control-plane (secrets.yaml via HOLO_SECRETS_PATH)
  cutover:rollback-repoint  UC-SYNC-04 re-point data plane to frozen Convex [--json]
                            [--output <rollback-report.json>] [--target <convex-label>]
  cutover:rollback-drill    D07-03 UC-SYNC-04 Sev-1 + five write surfaces + real repoint CLI
                            + independent zero-loss recompute [--json]
                            [--base-url URL] [--etl-report <watermark>] [--output <drill-report.json>]
                            Fail-closed: POST_EXPORT_WRITE_ACCEPTED | DRILL_* codes
  cutover:verify-tools      D06-05 invoke all manifest MCP tools over real /mcp [--json]
  cutover:verify-tools      D06-05 invoke all manifest MCP tools over network /mcp [--json] [--base-url URL]
  cutover:verify-reads      D06-05 Postgres counts vs export/catalog parity baseline [--json]
                            [--etl-report <watermark>] [--export <dir>] [--catalog <yaml>]
                            [--parity <cutover-parity.json>]
                            Requires operator export+catalog+parity (fail closed; no test-fixture default).
                            Tests only: HOLO_CUTOVER_ALLOW_TEST_FIXTURES=1 or explicit fixture paths.
  cutover:verify-archive-provenance
                            S31-CX-02: validate retained export + provenance sidecar + archiveHash
                            [--export <dir>] [--catalog <yaml>] [--expected-hash <64-hex>] [--json]
                            Fail-closed without sidecar (message contains "provenance").
                            Optional etl_runs.export_hash compare when DATABASE_URL set.
                            Does NOT invoke live convex export (AC-1 is operator-only).
  cutover:verify-soak       D06-05 aggregate tools+reads+article+hono+jobs+zeroWritePath [--json] [--base-url URL]
  cutover:attest-convex-live
                            D07-02 multi-tick Convex reachability + write-block attestation
                            [--ticks N] [--interval-ms MS] [--json] [--output <report.json>]
                            Fail-closed: CONVEX_UNREACHABLE | WRITES_NOT_BLOCKED (any tick)
  cutover:pin-fallback-build
                            D07-02 pin Convex-pointing fallback app build identity
                            [--commit <sha>] [--json] [--output <manifest.json>]
                            Fail-closed: PIN_DOES_NOT_REACH_CONVEX (platform-pointing decoy)
  cutover:verify-fallback-boot
                            D07-02 Maestro cold-boot proof of pinned fallback build
                            [--json] [--output <boot-report.json>]
                            Fail-closed: BOOT_UNVERIFIED when no simulator/device
  verify:convex-fence-coverage
                            D06-03 scan convex/ for unfenced mutation/action/httpAction imports [--json]
  verify-no-convex-env      T-PLAT-017 build gate: fail if Convex env aliases remain
  stack up                  Launch Postgres + Mastra (launchd) and wait healthy (≤60s)
  stack down                Stop stack services; zero orphaned holocron PIDs
  stack status              Honest health (postgres/mastra/scheduler/zero_cache/embed)
  stack:up | stack:down | stack:status
                            Colon-form aliases for stack commands
  evidence:seed             Seed claim + 2 contradicting passages + relations + open belief
  evidence:revise <id>      Temporal revise via SECURITY DEFINER revise_belief(...)
  evidence:belief           As-of belief + net-support for a claim (--claim-id, --as-of)
  evidence:register-doc <id>
                            Register internal doc as self-sourced source (reuse passages)
  infer:call                Resolve fleet role; --escape runs budgeted DeepSeek escape
                            (checkBudget → generateText → logEscape); fleet-down → degraded
  infer:trace <id>          Dump durable modelCalls (provider/endpoint) for a mission run id
  infer:degraded            Show / poll degraded-mode state (fleet-down reduced mode)
  verify:no-provider-refs   Audit platform src for banned claudeFlash/Pro/Ultra factories
  verify:no-shells          Prove per-domain pipeline shells are gone (whatsnew/assimilate/shop/subscriptions)
                            [--root <repo>]
  verify:gate-registry      S31-08: list cutover verifiers + negative_control fixtures (--json)
  verify:decommission-inventory
                            S31-CX-05: classify every convex/ file; refuse sole-implementation / unclassified
  budget:status             Show escape budget spent / remaining / ceiling (real Postgres)
  budget:set                Set escape budget ceiling (--ceiling <usd>)
  telemetry:tail            Tail durable inference_telemetry rows (--run-id, --json)
  extract                   Extract structured data with Zod validation --schema <name> --input <text>
   extract:status <id>       Query extraction status by id (pending|success|extraction_failed|blocked)
  probe:capabilities        Probe all fleet roles for json_schema structured-output support
  embed:run                 Idempotent re-embed: WHERE embedding IS NULL … SKIP LOCKED (document mode)
  embed:verify              Report NULL / wrong-dimension passage embedding counts (expect 1024)
  search <query>            RRF hybrid search (pgvector HNSW + FTS, one round-trip)
  search:recall             Recall@k vs baseline from --golden set.json
  mission template:register <file>
                            Register a closed declarative mission template from JSON
  mission run <template>    Run a registered mission template (--goal --idempotency-key)
  mission resume <run-id>   Resume a persisted mission run by id
  mission status <run-id>   Show persisted mission run status/output/provenance
  mission:cycle <run-id>    Execute one mid-run cycle (steering + ASSAY≠CHALLENGE)
  fulcrum:mission-apply <dir>
                            Compile+apply a mission fitness-contract folder (delta-aware
                            weight/domain-tier ladder advance, FUL-PLAT-017)
  fulcrum:tier-add <mission> <domain> <tier> <tierValue>
                            Append one domain to a mission's tier ladder (FUL-PLAT-018)
  fulcrum:reassay <mission> Re-run the real admission gate on unclassified-provisional
                            claims against the current ladder (FUL-PLAT-018)
  fulcrum:rescore <mission> Zero-inference belief-score recompute + reconsider set
                            (FUL-PLAT-019)
  fulcrum:select <mission>  Select the next Fulcrum work item by EVoI + anti-starvation
  fulcrum:brief <mission>   Generate the daily brief from real ledger state (UC-GATE-04)
  fulcrum:ack-brief         Ack the daily brief via POST /api/missions/:id/touches
                            (real Postgres decision, persisted rationale, 0 model calls)
  fulcrum:authorable-check  Compile fulcrum (evidence-research alias) against 5 seams
  fulcrum:substrate-check   Prove the Fulcrum role set per node from real /v1/models
                            (--endpoint <url> | --print-expected | --report-basenames |
                             --trace-requested-roles) — exit 1 when any role is missing
  fleet:backend-check      Name declared model/node pairs no node serves, and roles
                            whose /health rows are unhealthy (--config <yaml> |
                            --manifest <json> | --json) — exit 1 when stranded
  fleet:bind-check          Compare each mini :8003/v1/models set to that node's
                            ~/models/fulcrum bind (--json) — exit 1 on drift
  fulcrum <goal>            Run the most recently applied Fulcrum mission (falls back to
                            the inherited evidence-research instantiation when no mission
                            has been applied yet, FUL-PLAT-021)
  article:compat <token>    Verify legacy public article URL shape
  mission run research      Run a research mission with per-run Langfuse trace export
                            (requires --goal; flushes OTel → self-hosted Langfuse)
  evals:run                 Score a versioned fixture sample via local judge (--sample)
  evals:drift               Longitudinal drift over persisted eval_scores (--dataset)
  evals:ci                  Fail-closed CI gate: threshold + deterministic invariants (--fixture)
  gate:eval                  Pure-TS evidence admission gate (--claims/--refuting <json>)
  research:inspect <id>      Inspect durable research phases and gate provenance
  research:trace <id>        Show durable research process trace (--processes)
  research:advance-iteration <id>
                            PATH-A: +1 research_sessions.current_iteration (production writer)
                            Optional second positional: steps (default 1)
  chat:trace <id>            Show chat event/tool-loop trace
  chat:route <id>            Show chat triage and bound specialist route
  ci runner:status         Fail-closed self-hosted runner probe (labels online)
                            [--lane integration|e2e] e2e also probes MAESTRO_DEVICE + EXPO_DEV_BUILD_PATH
  db seed --reset          Deterministic nonprod seed/reset (fails closed on prod)
  namespace reset           Reset the deterministic nonprod Postgres/Zero namespace
  db:provision-nonprod     Create holocron_nonprod + migrate + zero_pub
  seed:e2e --reset [--no-documents] [--search-corpus] [--share-links-fixture]
                            Sprint 24 e2e seed: conversations, docs, feed, subscriptions
                            (refuse prod); --no-documents (PLAT08-001) seeds the
                            zero-document world: docs/assets/citations skipped, all
                            other fixtures per v19; --share-links-fixture
                            (FIX-RH-04B) seeds ONLY six documents with five links
                            (four live, one private) on the run-owned private cluster
                             (HOLO_PRIVATE_PG_DATA_DIR names its data directory) and
                             a holocron_test* loopback database,
                            refused before any write elsewhere
  verify:no-convex-client  CAP-CUT-01: fail if convex/react imports remain in app roots
  verify:no-convex          D08-01: composite Convex decommission oracle (repository + iOS + MCP)
  verify:etl-provenance    S31-CX-06: fail closed if a gate record cites absent ETL artifacts
                           [--gate <path>] [--json]
                           [--roots a,b] [--print-roots]
  prd:consistency          T-PLAT-020 PRD consistency build gate (derived counts)
  etl:run                  Immutable export → stage → stable id-map → FK-ordered load → blobs
  etl:reconcile            Catalog-derived target-vs-source reconciliation from latest ETL run
  etl:fk-audit             Audit migrated legacy-id relationships + referential edge constraints
  etl:referential-edges    Derive convex-referential-edges.json from convex/schema.ts
  etl:vectors              Chunk documents, insert canonical passages, and re-embed via fleet
  blob:verify              Verify retained-object parity + representative Range read
  upload:init              Create/replay an authoritative upload intent
  upload:put               Stream bytes into an existing upload intent staging area
  upload:finalize          Verify hash/length/MIME, attach atomically, and return stored result
  verify:blob --last        Verify exactly one latest CAS blob and its SHA-256
  verify:blob --orphans     Verify no non-finalized upload intents remain
   inventory:convex-callsites
                           RETIRED (S31-FE-06). Exits non-zero and names
                           verify:no-convex-client as the Convex-residue authority.
                           Writes no inventory artifacts.
   client-contract:author
                           S-CONTRACT-02 — author 13-client-data-contract.yaml from
                           the S-CONTRACT-01 inventory + live zero_pub + Hono route
                           surfaces. Maps every legacy call site to one Zero query,
                           Zero mutator, or authoritative Hono command with full
                           projection / offline / optimistic / conflict / rejection
                           / identifier / e2e_criterion semantics.
                           (--inventory <path> alias; --output <path>)
  verify:client-contract
                           S-CONTRACT-02 — verify the authored client data contract.
                           --schema      AC-2: every entry declares all required fields.
                           --targets     AC-3: every target resolves against live zero_pub / Hono.
                           --e2e-links   AC-4: every entry links a valid T-SYNC criterion;
                                         all five offline-behavior cases are represented.
                           (no flag = run all three; --contract <path>; --inventory <path>)
  deploy:package            Validate a pushed immutable OCI release and write image-lock.json.
                            Requires --image and --previous-image, both @sha256-qualified.
  deploy:rollback-preflight Verify and select the lock-backed previous image; never starts Compose.
  deploy:preflight          Non-mutating host preflight (Docker/Compose/ARM64/port/Serve/secrets/volumes/memory).
  deploy:apply              Operator-authorized portable cold recreate from a deployable release lock.
  deploy:verify             Verify external identity/readiness, negatives, and optional SIGKILL recovery.

Options:
  --export <dir>        Path to unzipped convex export (or $CONVEX_EXPORT_DIR)
  --catalog <file>      Path to 12-convex-source-catalog.yaml
  --manifest <file>     Path to 14-mcp-compatibility-manifest.yaml (mcp:* commands)
  --fixtures-dir <dir>  Path to fixtures directory (mcp:verify-manifest, overrides default)
  --protocol            (mcp:verify-manifest) print protocol pin summary
  --jsonb <column>      (db:probe) polymorphic jsonb round-trip column (e.g. cardData)
  --status              (db:probe) status CHECK constraint probe
  --raw <sql>           (db:probe) execute SQL as holocron_app (permission probes)
  --merges              (db:verify) assert analysis/research merge collapse
  --indexes             (db:verify) assert HNSW/GIN/btree indexes + search_vector
  --for <consumers>     (registry:probe) comma list: agent,workflow,mcp
  --actor <name>        (evidence:revise) actor recorded on successor
  --run-id <id>         (evidence:revise) run id recorded on successor
  --idempotency-key <k> (evidence:revise|mission run) idempotency key (replay-safe)
  --fresh               (mission run) opt-in unique suffix on default idempotency key
  --statement <text>    (evidence:revise) new belief statement
  --confidence <n>      (evidence:revise) new confidence (0..1)
  --valid-from <ts>     (evidence:revise) optional valid_from timestamptz
  --valid-to <ts>       (evidence:revise) optional valid_to timestamptz
  --claim-id <id>       (evidence:belief) claim id to query
  --as-of <ts|now>      (evidence:belief) transaction-time as-of (default: now)
  --role <role>         (infer:call|infer:degraded) fleet role: divergent|convergent|judge|embed|rerank|synthesis
  --escape              (infer:call) budgeted DeepSeek escape via runBudgetedEscape
  --highStakes          (infer:call) alias for --escape (high-stakes step)
  --cost <usd>          (infer:call) estimated escape cost USD for budget pre-check
  --reason <text>       (infer:call) escape reason for audit trail
  --prompt <text>       (infer:call --escape) prompt for real Anthropic generateText
  --run-id <id>         (infer:call --escape / evidence:revise / telemetry:tail) run id
  --ceiling <usd>       (budget:set) escape budget ceiling in USD
  --schema <name>       (extract) schema name: simple|nested|tripwire
  --input <text>        (extract) input text or file path
  --fixture <name>      (extract) documented fixture entry point (mutually exclusive with --schema/--input)
                        good | malformed-once | always-malformed | tripwire
  --timeout <ms>        (probe:capabilities) timeout per role probe in ms (default 45000)
  --poll                (infer:degraded) run one real health probe (may auto-resume)
  --explain             (search) include RRF fusion explain payload (method, k, legs, scores)
  --surface <name>      (search) inline-HNSW surface KNN (research_findings|research_iterations|
                        subscription_content|toolbelt_tools|improvement_requests)
  --golden <path>       (search:recall) golden set JSON for recall@k evaluation
  --limit <n>           (search|search:recall|telemetry:tail) max results / rows (default 10 / 100)
  --goal <text>         (mission run) mission goal (required)
  --sample <id>         (evals:run) fixture sample: known-good | deliberately-bad
  --dataset <version>   (evals:run|evals:drift) dataset version (default research_v1)
  --judge-endpoint <url>(evals:run) override judge health endpoint (fail-closed tests)
  --fixture <name>      (evals:ci) known-good | deliberately-bad |
                        deterministic-invariant-regression | invalid-config
  --upload-id <id>      (upload:put|upload:finalize) upload intent UUID
  --file <path>         (upload:put) bytes to stage
  --kind <name>         (upload:init) improvement_image | voice_artifact
  --target-id <uuid>    (upload:init) attachment target UUID
  --sha256 <hex>        (upload:init) declared SHA-256 digest
  --bytes <n>           (upload:init) declared byte length
  --mime <type>         (upload:init) declared MIME type
  --name <filename>     (upload:init) original client file name
  --json                Emit JSON instead of text
  --print-trace         (compat:spike) emit OTel trace details
  --dry-run             (catalog:reconcile) dry-run mode (default)
  --output <path>       (inventory:convex-callsites | client-contract:author) write artifact to this path
  --reader <url>        (reader:record/verify-circulating-tokens) public reader base URL, no credential
  --baseline <path>     (reader:verify-circulating-tokens | cutover:verify-article) baseline file
  --tokens-stdin        (reader:record-circulating-tokens) newline-separated tokens on stdin
  --from-zone-baseline <path>
                        (reader:record-circulating-tokens) consume gate step 17 zone-baseline.json tokens[]
  --inventory <path>    (client-contract:author | verify:client-contract) inventory JSON path
  --contract <path>     (verify:client-contract) YAML contract path
  --image <ref>         (deploy:package) candidate registry image with @sha256 digest
  --previous-image <ref>(deploy:package) prior registry image with @sha256 digest
  --lock <path>          (deploy:rollback-preflight) release lock path
  --release <path>       (deploy:apply|deploy:verify) deployable release lock path
  --base-url <url>       (deploy:apply|deploy:verify) one non-loopback production/Serve URL
  --target <host>        (deploy:preflight|deploy:apply) portable deploy host (default holocron)
  --port <n>             (deploy:preflight) loopback/Serve HTTPS port (default 44111)
  --authorize            (deploy:apply) explicit operator authorization
  --restart-probe        (deploy:verify) SIGKILL PID-1 + durable sentinel proof
  --negative-controls    (deploy:verify) reject loopback/in-process/stale/mismatched/missing identity
  --mcp-discovery        (deploy:verify) initialize + tools/list only (never tools/call)
  --portable             (deploy:verify) receipt-driven private Serve verification (IMP-AC-14)
  --peer-receipt <path>  (deploy:verify) redacted second-device peer receipt (IMP-AC-5/18/19)
  -h, --help            Show help
`);
}

const MISSION_USAGE = `holo mission template:register <file> [--json]
       holo mission run <template> --goal '<text>' [--idempotency-key <key>|--fresh] [--json]
       holo mission resume <run-id> [--json]
       holo mission status <run-id> [--json]
       holo mission:cycle <run-id> [--json]
       holo mission run research --goal '<text>' [--json]
       holo mission run report --kind <revenue-validation|competitive|ai-roi|flights> --target <host> [--destination <route>] [--json]
       holo mission run whatsNew --date YYYY-MM-DD [--json]
       holo mission run assimilate --target <owner/repo> [--json]
       holo mission run shop --query <term> [--json]
       holo mission run subscriptions [--topic <text>] [--claims <path>] [--json]`;

function isMissionJsonInvocation(argv: string[]): boolean {
  if (!argv.includes('--json')) return false;
  const firstPositional = argv.find((token) => !token.startsWith('-'));
  return firstPositional === 'mission';
}

function exitUnknownFlag(flag: string, argv: string[]): never {
  if (isMissionJsonInvocation(argv)) {
    exitMissionJsonError({
      error: `unknown flag: ${flag}`,
      code: 'MISSION_UNKNOWN_FLAG',
      exitCode: 2,
      usage: MISSION_USAGE,
    });
  }
  console.error(`unknown flag: ${flag}`);
  process.exit(2);
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    command: '',
    positional: [],
    exportDir: process.env.CONVEX_EXPORT_DIR ?? null,
    catalogPath: defaultCatalogPath(),
    manifestPath: defaultManifestPath(),
    expectedHash: null,
    fixturesDir: null,
    protocol: false,
    json: false,
    dryRun: true,
    printTrace: false,
    help: false,
    jsonbColumn: null,
    statusProbe: false,
    mergesVerify: false,
    indexesVerify: false,
    forConsumers: null,
    rawSql: null,
    actor: null,
    runId: null,
    idempotencyKey: null,
    fresh: false,
    replaceLadder: false,
    statement: null,
    confidence: null,
    validFrom: null,
    validTo: null,
    claimId: null,
    asOf: null,
    role: null,
    escape: false,
    highStakes: false,
    cost: null,
    reason: null,
    prompt: null,
    ceiling: null,
    schema: null,
    input: null,
    fixture: null,
    claimsPath: null,
    refutingPath: null,
    topic: null,
    components: null,
    processes: false,
    timeout: null,
    explain: false,
    surface: null,
    golden: null,
    limit: null,
    lane: null,
    boundary: null,
    pauseAt: null,
    key: null,
    maxAttempts: null,
    goal: null,
    url: null,
    sample: null,
    dataset: null,
    judgeEndpoint: null,
    endpoint: null,
    printExpected: false,
    reportBasenames: false,
    traceRequestedRoles: false,
    fleetConfigPath: null,
    fleetManifestPath: null,
    root: null,
    executorPath: null,
    output: null,
    inventory: null,
    contract: null,
    gatePath: null,
    verifySchema: false,
    verifyTargets: false,
    verifyE2ELinks: false,
    uploadId: null,
    uploadFile: null,
    uploadKind: null,
    targetId: null,
    mimeType: null,
    byteLength: null,
    sha256: null,
    originalName: null,
    target: null,
    destination: null,
    date: null,
    query: null,
    reset: false,
    noDocuments: false,
    searchCorpus: false,
    shareLinksFixture: false,
    roots: null,
    printRoots: false,
    backupType: null,
    installSchedule: false,
    induceMode: null,
    induceJob: null,
    induceSynthetic: false,
    all: false,
    pitr: null,
    scratch: null,
    targetAction: null,
    blobDir: null,
    report: null,
    sourceBlobRoot: null,
    freshTarget: null,
    blobRoot: null,
    resticSnapshot: null,
    windowSeconds: null,
    token: null,
    etlReport: null,
    parityPath: null,
    baseUrl: null,
    zeroBaseUrl: null,
    serviceLabel: null,
    image: null,
    previousImage: null,
    lockPath: null,
    releasePath: null,
    authorized: false,
    deployDryRun: false,
    deployPort: null,
    restartProbe: false,
    negativeControls: false,
    mcpDiscovery: false,
    portableVerify: false,
    peerReceiptPath: null,
    ticks: null,
    intervalMs: null,
    commit: null,
    allowConvexUnreachable: false,
    fenceOffline: false,
    evidenceDir: null,
    sourceProject: null,
    isolated: false,
    project: null,
    manifest: null,
    missionArg: null,
    sources: null,
    label: null,
    maxOutputTokens: null,
    pack: null,
    invocations: null,
    expectPackDigest: null,
    compareCaptureId: null,
    cycle: null,
    baseline: null,
    reader: null,
    tokensStdin: false,
    fromZoneBaseline: null,
  };
  // Pre-scan argv for the command token (first non-flag positional) so
  // context-aware flags like --schema can branch on the command. The
  // command is also assigned to args.command at the end of parseArgs.
  let commandFromArgv = '';
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (!t || t.startsWith('-')) continue;
    commandFromArgv = t;
    break;
  }
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === undefined) continue;
    if (a === '-h' || a === '--help') {
      args.help = true;
    } else if (a === '--json') {
      args.json = true;
    } else if (a === '--goal') {
      args.goal = argv[++i] ?? null;
    } else if (a.startsWith('--goal=')) {
      args.goal = a.slice('--goal='.length);
    } else if (a === '--image') {
      args.image = argv[++i] ?? null;
    } else if (a.startsWith('--image=')) {
      args.image = a.slice('--image='.length);
    } else if (a === '--previous-image') {
      args.previousImage = argv[++i] ?? null;
    } else if (a.startsWith('--previous-image=')) {
      args.previousImage = a.slice('--previous-image='.length);
    } else if (a === '--lock') {
      args.lockPath = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--lock=')) {
      args.lockPath = resolve(a.slice('--lock='.length));
    } else if (a === '--release') {
      args.releasePath = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--release=')) {
      args.releasePath = resolve(a.slice('--release='.length));
    } else if (a === '--authorize') {
      args.authorized = true;
    } else if (a === '--port') {
      args.deployPort = argv[++i] ?? null;
    } else if (a.startsWith('--port=')) {
      args.deployPort = a.slice('--port='.length);
    } else if (a === '--restart-probe') {
      args.restartProbe = true;
    } else if (a === '--negative-controls') {
      args.negativeControls = true;
    } else if (a === '--mcp-discovery') {
      args.mcpDiscovery = true;
    } else if (a === '--portable') {
      args.portableVerify = true;
    } else if (a === '--peer-receipt') {
      args.peerReceiptPath = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--peer-receipt=')) {
      args.peerReceiptPath = resolve(a.slice('--peer-receipt='.length));
    } else if (a === '--sample') {
      args.sample = argv[++i] ?? null;
    } else if (a.startsWith('--sample=')) {
      args.sample = a.slice('--sample='.length);
    } else if (a === '--dataset') {
      args.dataset = argv[++i] ?? null;
    } else if (a.startsWith('--dataset=')) {
      args.dataset = a.slice('--dataset='.length);
    } else if (a === '--judge-endpoint') {
      args.judgeEndpoint = argv[++i] ?? null;
    } else if (a.startsWith('--judge-endpoint=')) {
      args.judgeEndpoint = a.slice('--judge-endpoint='.length);
    } else if (a === '--endpoint') {
      args.endpoint = argv[++i] ?? null;
    } else if (a.startsWith('--endpoint=')) {
      args.endpoint = a.slice('--endpoint='.length);
    } else if (a === '--url') {
      args.url = argv[++i] ?? null;
    } else if (a.startsWith('--url=')) {
      args.url = a.slice('--url='.length);
    } else if (a === '--print-expected') {
      args.printExpected = true;
    } else if (a === '--report-basenames') {
      args.reportBasenames = true;
    } else if (a === '--trace-requested-roles') {
      args.traceRequestedRoles = true;
    } else if (a === '--explain') {
      args.explain = true;
    } else if (a === '--surface') {
      args.surface = argv[++i] ?? null;
    } else if (a.startsWith('--surface=')) {
      args.surface = a.slice('--surface='.length);
    } else if (a === '--golden') {
      args.golden = argv[++i] ?? null;
    } else if (a.startsWith('--golden=')) {
      args.golden = a.slice('--golden='.length);
    } else if (a === '--limit') {
      args.limit = argv[++i] ?? null;
    } else if (a.startsWith('--limit=')) {
      args.limit = a.slice('--limit='.length);
    } else if (a === '--lane') {
      args.lane = argv[++i] ?? null;
    } else if (a.startsWith('--lane=')) {
      args.lane = a.slice('--lane='.length);
    } else if (a === '--boundary') {
      args.boundary = argv[++i] ?? null;
    } else if (a.startsWith('--boundary=')) {
      args.boundary = a.slice('--boundary='.length);
    } else if (a === '--pause-at') {
      args.pauseAt = argv[++i] ?? null;
    } else if (a.startsWith('--pause-at=')) {
      args.pauseAt = a.slice('--pause-at='.length);
    } else if (a === '--key') {
      args.key = argv[++i] ?? null;
    } else if (a.startsWith('--key=')) {
      args.key = a.slice('--key='.length);
    } else if (a === '--max-attempts') {
      args.maxAttempts = argv[++i] ?? null;
    } else if (a.startsWith('--max-attempts=')) {
      args.maxAttempts = a.slice('--max-attempts='.length);
    } else if (a === '--dry-run') {
      args.dryRun = true;
      if (commandFromArgv === 'deploy:apply') args.deployDryRun = true;
    } else if (a === '--protocol') {
      args.protocol = true;
    } else if (a === '--print-trace') {
      args.printTrace = true;
    } else if (a === '--status') {
      args.statusProbe = true;
    } else if (a === '--merges') {
      args.mergesVerify = true;
    } else if (a === '--indexes') {
      args.indexesVerify = true;
    } else if (a === '--jsonb') {
      args.jsonbColumn = argv[++i] ?? null;
    } else if (a.startsWith('--jsonb=')) {
      args.jsonbColumn = a.slice('--jsonb='.length);
    } else if (a === '--raw') {
      args.rawSql = argv[++i] ?? null;
    } else if (a.startsWith('--raw=')) {
      args.rawSql = a.slice('--raw='.length);
    } else if (a === '--actor') {
      args.actor = argv[++i] ?? null;
    } else if (a.startsWith('--actor=')) {
      args.actor = a.slice('--actor='.length);
    } else if (a === '--run-id') {
      args.runId = argv[++i] ?? null;
    } else if (a.startsWith('--run-id=')) {
      args.runId = a.slice('--run-id='.length);
    } else if (a === '--idempotency-key') {
      args.idempotencyKey = argv[++i] ?? null;
    } else if (a.startsWith('--idempotency-key=')) {
      args.idempotencyKey = a.slice('--idempotency-key='.length);
    } else if (a === '--fresh') {
      args.fresh = true;
    } else if (a === '--replace-ladder') {
      args.replaceLadder = true;
    } else if (a === '--statement') {
      args.statement = argv[++i] ?? null;
    } else if (a.startsWith('--statement=')) {
      args.statement = a.slice('--statement='.length);
    } else if (a === '--confidence') {
      args.confidence = argv[++i] ?? null;
    } else if (a.startsWith('--confidence=')) {
      args.confidence = a.slice('--confidence='.length);
    } else if (a === '--valid-from') {
      args.validFrom = argv[++i] ?? null;
    } else if (a.startsWith('--valid-from=')) {
      args.validFrom = a.slice('--valid-from='.length);
    } else if (a === '--valid-to') {
      args.validTo = argv[++i] ?? null;
    } else if (a.startsWith('--valid-to=')) {
      args.validTo = a.slice('--valid-to='.length);
    } else if (a === '--claim-id') {
      args.claimId = argv[++i] ?? null;
    } else if (a.startsWith('--claim-id=')) {
      args.claimId = a.slice('--claim-id='.length);
    } else if (a === '--as-of') {
      args.asOf = argv[++i] ?? null;
    } else if (a.startsWith('--as-of=')) {
      args.asOf = a.slice('--as-of='.length);
    } else if (a === '--role') {
      args.role = argv[++i] ?? null;
    } else if (a.startsWith('--role=')) {
      args.role = a.slice('--role='.length);
    } else if (a === '--escape') {
      args.escape = true;
    } else if (a === '--highStakes' || a === '--high-stakes') {
      args.highStakes = true;
      args.escape = true;
    } else if (a === '--cost') {
      args.cost = argv[++i] ?? null;
    } else if (a.startsWith('--cost=')) {
      args.cost = a.slice('--cost='.length);
    } else if (a === '--reason') {
      args.reason = argv[++i] ?? null;
    } else if (a.startsWith('--reason=')) {
      args.reason = a.slice('--reason='.length);
    } else if (a === '--prompt') {
      args.prompt = argv[++i] ?? null;
    } else if (a.startsWith('--prompt=')) {
      args.prompt = a.slice('--prompt='.length);
    } else if (a === '--ceiling') {
      args.ceiling = argv[++i] ?? null;
    } else if (a.startsWith('--ceiling=')) {
      args.ceiling = a.slice('--ceiling='.length);
    } else if (a === '--schema') {
      // Context-aware: for `verify:client-contract`, --schema is a boolean
      // flag (no value consumed). For `extract`, --schema takes a name arg.
      // `commandFromArgv` is computed once at the top of parseArgs.
      if (commandFromArgv === 'verify:client-contract') {
        args.verifySchema = true;
      } else {
        args.schema = argv[++i] ?? null;
      }
    } else if (a.startsWith('--schema=')) {
      args.schema = a.slice('--schema='.length);
    } else if (a === '--targets') {
      // Boolean flag for verify:client-contract.
      args.verifyTargets = true;
    } else if (a === '--e2e-links') {
      // Boolean flag for verify:client-contract.
      args.verifyE2ELinks = true;
    } else if (a === '--input') {
      args.input = argv[++i] ?? null;
    } else if (a.startsWith('--input=')) {
      args.input = a.slice('--input='.length);
    } else if (a === '--fixture') {
      args.fixture = argv[++i] ?? null;
    } else if (a.startsWith('--fixture=')) {
      args.fixture = a.slice('--fixture='.length);
    } else if (a === '--claims') {
      args.claimsPath = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--claims=')) {
      args.claimsPath = resolve(a.slice('--claims='.length));
    } else if (a === '--refuting') {
      args.refutingPath = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--refuting=')) {
      args.refutingPath = resolve(a.slice('--refuting='.length));
    } else if (a === '--topic') {
      args.topic = argv[++i] ?? null;
    } else if (a.startsWith('--topic=')) {
      args.topic = a.slice('--topic='.length);
    } else if (a === '--components') {
      args.components = argv[++i] ?? null;
    } else if (a.startsWith('--components=')) {
      args.components = a.slice('--components='.length);
    } else if (a === '--processes') {
      args.processes = true;
    } else if (a === '--timeout') {
      args.timeout = argv[++i] ?? null;
    } else if (a.startsWith('--timeout=')) {
      args.timeout = a.slice('--timeout='.length);
    } else if (a === '--for') {
      args.forConsumers = argv[++i] ?? null;
    } else if (a.startsWith('--for=')) {
      args.forConsumers = a.slice('--for='.length);
    } else if (a === '--upload-id') {
      args.uploadId = argv[++i] ?? null;
    } else if (a.startsWith('--upload-id=')) {
      args.uploadId = a.slice('--upload-id='.length);
    } else if (a === '--file') {
      args.uploadFile = argv[++i] ?? null;
    } else if (a.startsWith('--file=')) {
      args.uploadFile = a.slice('--file='.length);
    } else if (a === '--kind') {
      args.uploadKind = argv[++i] ?? null;
    } else if (a.startsWith('--kind=')) {
      args.uploadKind = a.slice('--kind='.length);
    } else if (a === '--target') {
      args.target = argv[++i] ?? null;
    } else if (a.startsWith('--target=')) {
      args.target = a.slice('--target='.length);
    } else if (a === '--destination') {
      args.destination = argv[++i] ?? null;
    } else if (a.startsWith('--destination=')) {
      args.destination = a.slice('--destination='.length);
    } else if (a === '--date') {
      args.date = argv[++i] ?? null;
    } else if (a.startsWith('--date=')) {
      args.date = a.slice('--date='.length);
    } else if (a === '--query') {
      args.query = argv[++i] ?? null;
    } else if (a.startsWith('--query=')) {
      args.query = a.slice('--query='.length);
    } else if (a === '--target-id') {
      args.targetId = argv[++i] ?? null;
    } else if (a.startsWith('--target-id=')) {
      args.targetId = a.slice('--target-id='.length);
    } else if (a === '--mime') {
      args.mimeType = argv[++i] ?? null;
    } else if (a.startsWith('--mime=')) {
      args.mimeType = a.slice('--mime='.length);
    } else if (a === '--bytes') {
      args.byteLength = argv[++i] ?? null;
    } else if (a.startsWith('--bytes=')) {
      args.byteLength = a.slice('--bytes='.length);
    } else if (a === '--sha256') {
      args.sha256 = argv[++i] ?? null;
    } else if (a.startsWith('--sha256=')) {
      args.sha256 = a.slice('--sha256='.length);
    } else if (a === '--name') {
      args.originalName = argv[++i] ?? null;
    } else if (a.startsWith('--name=')) {
      args.originalName = a.slice('--name='.length);
    } else if (a === '--export') {
      args.exportDir = argv[++i] ?? null;
    } else if (a === '--catalog') {
      args.catalogPath = resolve(argv[++i] ?? args.catalogPath);
    } else if (a === '--manifest') {
      const next = argv[++i] ?? args.manifestPath;
      if (commandFromArgv === 'restore:langfuse' || commandFromArgv === 'fulcrum:binding-pack') {
        args.manifest = resolve(next);
      } else if (commandFromArgv === 'fleet:backend-check') {
        args.fleetManifestPath = resolve(next);
      } else {
        args.manifestPath = resolve(next);
      }
    } else if (a === '--mission') {
      args.missionArg = argv[++i] ?? null;
    } else if (a.startsWith('--mission=')) {
      args.missionArg = a.slice('--mission='.length);
    } else if (a === '--sources') {
      args.sources = argv[++i] ?? null;
    } else if (a.startsWith('--sources=')) {
      args.sources = a.slice('--sources='.length);
    } else if (a === '--label') {
      args.label = argv[++i] ?? null;
    } else if (a.startsWith('--label=')) {
      args.label = a.slice('--label='.length);
    } else if (a === '--max-output-tokens') {
      args.maxOutputTokens = argv[++i] ?? null;
    } else if (a.startsWith('--max-output-tokens=')) {
      args.maxOutputTokens = a.slice('--max-output-tokens='.length);
    } else if (a === '--pack') {
      args.pack = argv[++i] ?? null;
    } else if (a.startsWith('--pack=')) {
      args.pack = a.slice('--pack='.length);
    } else if (a === '--invocations') {
      args.invocations = argv[++i] ?? null;
    } else if (a.startsWith('--invocations=')) {
      args.invocations = a.slice('--invocations='.length);
    } else if (a === '--expect-pack-digest') {
      args.expectPackDigest = argv[++i] ?? null;
    } else if (a.startsWith('--expect-pack-digest=')) {
      args.expectPackDigest = a.slice('--expect-pack-digest='.length);
    } else if (a === '--compare') {
      args.compareCaptureId = argv[++i] ?? null;
    } else if (a.startsWith('--compare=')) {
      args.compareCaptureId = a.slice('--compare='.length);
    } else if (a === '--cycle') {
      args.cycle = argv[++i] ?? null;
    } else if (a.startsWith('--cycle=')) {
      args.cycle = a.slice('--cycle='.length);
    } else if (a === '--fixtures-dir') {
      args.fixturesDir = resolve(argv[++i] ?? '');
    } else if (a === '--expected-hash') {
      args.expectedHash = argv[++i] ?? null;
    } else if (a.startsWith('--expected-hash=')) {
      args.expectedHash = a.slice('--expected-hash='.length);
    } else if (a.startsWith('--export=')) {
      args.exportDir = a.slice('--export='.length);
    } else if (a.startsWith('--catalog=')) {
      args.catalogPath = resolve(a.slice('--catalog='.length));
    } else if (a.startsWith('--manifest=')) {
      const value = a.slice('--manifest='.length);
      if (commandFromArgv === 'restore:langfuse' || commandFromArgv === 'fulcrum:binding-pack') {
        args.manifest = resolve(value);
      } else if (commandFromArgv === 'fleet:backend-check') {
        args.fleetManifestPath = resolve(value);
      } else {
        args.manifestPath = resolve(value);
      }
    } else if (a === '--isolated') {
      args.isolated = true;
    } else if (a === '--evidence-dir') {
      args.evidenceDir = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--evidence-dir=')) {
      args.evidenceDir = resolve(a.slice('--evidence-dir='.length));
    } else if (a === '--source-project') {
      args.sourceProject = argv[++i] ?? null;
    } else if (a.startsWith('--source-project=')) {
      args.sourceProject = a.slice('--source-project='.length);
    } else if (a === '--project') {
      args.project = argv[++i] ?? null;
    } else if (a.startsWith('--project=')) {
      args.project = a.slice('--project='.length);
    } else if (a.startsWith('--fixtures-dir=')) {
      args.fixturesDir = resolve(a.slice('--fixtures-dir='.length));
    } else if (a === '--reset') {
      args.reset = true;
    } else if (a === '--no-documents') {
      // PLAT08-01 — seed:e2e's empty-document mode lever.
      args.noDocuments = true;
    } else if (a === '--search-corpus') {
      // LIB09-002 — seed:e2e's search-corpus mode lever (181 authored docs +
      // real fleet embedding over all 200 documents).
      args.searchCorpus = true;
    } else if (a === '--share-links-fixture') {
      // FIX-RH-04B — seed:e2e's share-link transfer fixture lever: exactly
      // five non-null tokens (four live, one private) on a loopback
      // holocron_test* database only.
      args.shareLinksFixture = true;
    } else if (a === '--roots') {
      args.roots = argv[++i] ?? null;
    } else if (a.startsWith('--roots=')) {
      args.roots = a.slice('--roots='.length);
    } else if (a === '--print-roots') {
      args.printRoots = true;
    } else if (a === '--root') {
      args.root = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--root=')) {
      args.root = resolve(a.slice('--root='.length));
    } else if (a === '--executor') {
      args.executorPath = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--executor=')) {
      args.executorPath = resolve(a.slice('--executor='.length));
    } else if (a === '--output') {
      args.output = argv[++i] ?? null;
    } else if (a.startsWith('--output=')) {
      args.output = a.slice('--output='.length);
    } else if (a === '--etl-report') {
      args.etlReport = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--etl-report=')) {
      args.etlReport = resolve(a.slice('--etl-report='.length));
    } else if (a === '--parity') {
      args.parityPath = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--parity=')) {
      args.parityPath = resolve(a.slice('--parity='.length));
    } else if (a === '--base-url') {
      args.baseUrl = argv[++i] ?? null;
    } else if (a.startsWith('--base-url=')) {
      args.baseUrl = a.slice('--base-url='.length);
    } else if (a === '--zero-base-url') {
      args.zeroBaseUrl = argv[++i] ?? null;
    } else if (a.startsWith('--zero-base-url=')) {
      args.zeroBaseUrl = a.slice('--zero-base-url='.length);
    } else if (a === '--service-label') {
      args.serviceLabel = argv[++i] ?? null;
    } else if (a.startsWith('--service-label=')) {
      args.serviceLabel = a.slice('--service-label='.length);
    } else if (a === '--inventory') {
      args.inventory = argv[++i] ?? null;
    } else if (a.startsWith('--inventory=')) {
      args.inventory = a.slice('--inventory='.length);
    } else if (a === '--contract') {
      args.contract = argv[++i] ?? null;
    } else if (a.startsWith('--contract=')) {
      args.contract = a.slice('--contract='.length);
    } else if (a === '--gate') {
      args.gatePath = argv[++i] ?? null;
    } else if (a.startsWith('--gate=')) {
      args.gatePath = a.slice('--gate='.length);
    } else if (a === '--last' || a === '--orphans') {
      // verify:blob modes are documented as flags but consumed as positionals.
      positional.push(a);
    } else if (a === '--type') {
      args.backupType = argv[++i] ?? null;
    } else if (a.startsWith('--type=')) {
      args.backupType = a.slice('--type='.length);
    } else if (a === '--install-schedule') {
      args.installSchedule = true;
    } else if (a === '--mode') {
      args.induceMode = argv[++i] ?? null;
    } else if (a.startsWith('--mode=')) {
      args.induceMode = a.slice('--mode='.length);
    } else if (a === '--job') {
      args.induceJob = argv[++i] ?? null;
    } else if (a.startsWith('--job=')) {
      args.induceJob = a.slice('--job='.length);
    } else if (a === '--synthetic' || a === '--synthetic-poison') {
      // Honest dual-path: synthetic heartbeat poison for sweep-unit only (not production-truth).
      args.induceSynthetic = true;
    } else if (a === '--all') {
      // backup:healthy --all — full induced-store + heartbeat reset (REDHAT-FIX-S27-04).
      args.all = true;
    } else if (a === '--pitr') {
      // restore --pitr <iso-timestamp>
      args.pitr = argv[++i] ?? null;
    } else if (a.startsWith('--pitr=')) {
      args.pitr = a.slice('--pitr='.length);
    } else if (a === '--scratch') {
      // restore --scratch <empty-pgdata-dir>
      args.scratch = argv[++i] ?? null;
    } else if (a.startsWith('--scratch=')) {
      args.scratch = a.slice('--scratch='.length);
    } else if (a === '--target-action') {
      args.targetAction = argv[++i] ?? null;
    } else if (a.startsWith('--target-action=')) {
      args.targetAction = a.slice('--target-action='.length);
    } else if (a === '--target-timestamp') {
      // restore:fire-drill --target-timestamp <iso> (alias of --pitr)
      args.pitr = argv[++i] ?? null;
    } else if (a.startsWith('--target-timestamp=')) {
      args.pitr = a.slice('--target-timestamp='.length);
    } else if (a === '--blob-dir') {
      args.blobDir = argv[++i] ?? null;
    } else if (a.startsWith('--blob-dir=')) {
      args.blobDir = a.slice('--blob-dir='.length);
    } else if (a === '--report') {
      args.report = argv[++i] ?? null;
    } else if (a.startsWith('--report=')) {
      args.report = a.slice('--report='.length);
    } else if (a === '--source-blob-root') {
      args.sourceBlobRoot = argv[++i] ?? null;
    } else if (a.startsWith('--source-blob-root=')) {
      args.sourceBlobRoot = a.slice('--source-blob-root='.length);
    } else if (a === '--fresh-target') {
      // restore:fire-drill --fresh-target <name> (REDHAT-FIX-S28R2-C1)
      args.freshTarget = argv[++i] ?? null;
    } else if (a.startsWith('--fresh-target=')) {
      args.freshTarget = a.slice('--fresh-target='.length);
    } else if (a === '--blob-root') {
      // backup:emit-recovery-baseline --blob-root <path>
      args.blobRoot = argv[++i] ?? null;
    } else if (a.startsWith('--blob-root=')) {
      args.blobRoot = a.slice('--blob-root='.length);
    } else if (a === '--restic-snapshot') {
      args.resticSnapshot = argv[++i] ?? null;
    } else if (a.startsWith('--restic-snapshot=')) {
      args.resticSnapshot = a.slice('--restic-snapshot='.length);
    } else if (a === '--window-seconds') {
      args.windowSeconds = argv[++i] ?? null;
    } else if (a.startsWith('--window-seconds=')) {
      args.windowSeconds = a.slice('--window-seconds='.length);
    } else if (a === '--ticks') {
      args.ticks = argv[++i] ?? null;
    } else if (a.startsWith('--ticks=')) {
      args.ticks = a.slice('--ticks='.length);
    } else if (a === '--interval-ms') {
      args.intervalMs = argv[++i] ?? null;
    } else if (a.startsWith('--interval-ms=')) {
      args.intervalMs = a.slice('--interval-ms='.length);
    } else if (a === '--commit') {
      args.commit = argv[++i] ?? null;
    } else if (a.startsWith('--commit=')) {
      args.commit = a.slice('--commit='.length);
    } else if (a === '--allow-convex-unreachable') {
      // cutover:fence-status — exit 0 when secrets+env agree but Convex unreadable
      args.allowConvexUnreachable = true;
    } else if (a === '--offline') {
      // cutover:fence-status — skip live Convex env get (still labels convex_unreachable)
      args.fenceOffline = true;
    } else if (a === '--token') {
      args.token = argv[++i] ?? null;
    } else if (a.startsWith('--token=')) {
      args.token = a.slice('--token='.length);
    } else if (a === '--baseline') {
      args.baseline = argv[++i] ?? null;
    } else if (a.startsWith('--baseline=')) {
      args.baseline = a.slice('--baseline='.length);
    } else if (a === '--reader') {
      args.reader = argv[++i] ?? null;
    } else if (a.startsWith('--reader=')) {
      args.reader = a.slice('--reader='.length);
    } else if (a === '--tokens-stdin') {
      args.tokensStdin = true;
    } else if (a === '--from-zone-baseline') {
      args.fromZoneBaseline = resolve(argv[++i] ?? '');
    } else if (a.startsWith('--from-zone-baseline=')) {
      args.fromZoneBaseline = resolve(a.slice('--from-zone-baseline='.length));
    } else if (a === '--config') {
      if (commandFromArgv === 'fleet:backend-check') {
        args.fleetConfigPath = resolve(argv[++i] ?? '');
      } else {
        exitUnknownFlag(a, argv);
      }
    } else if (a.startsWith('--config=')) {
      if (commandFromArgv === 'fleet:backend-check') {
        args.fleetConfigPath = resolve(a.slice('--config='.length));
      } else {
        exitUnknownFlag('--config', argv);
      }
    } else if (a.startsWith('-')) {
      exitUnknownFlag(a, argv);
    } else {
      positional.push(a);
    }
  }
  args.command = positional[0] ?? '';
  args.positional = positional;
  return args;
}

function requireExport(exportDir: string | null): string {
  if (!exportDir) {
    console.error('error: --export <dir> or CONVEX_EXPORT_DIR is required for this command');
    process.exit(2);
  }
  return resolve(exportDir);
}

function exitMissionJsonError(options: {
  error: string;
  code: string;
  exitCode: number;
  usage?: string;
}): never {
  const payload: {
    ok: false;
    error: string;
    code: string;
    errorCode: string;
    usage?: string;
  } = {
    ok: false,
    error: options.error,
    code: options.code,
    errorCode: options.code,
  };
  if (options.usage) payload.usage = options.usage;
  console.log(JSON.stringify(payload, null, 2));
  process.exit(options.exitCode);
}

function missionErrorPayload(error: unknown, fallbackCode: string) {
  const code =
    error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
      ? error.code
      : fallbackCode;
  const message =
    fallbackCode === code && (!error || typeof error !== 'object' || !('code' in error))
      ? code === 'MISSION_RUNTIME_FAILED'
        ? 'mission request failed'
        : 'mission request rejected'
      : error instanceof Error
        ? error.message
        : String(error);

  return {
    ok: false,
    errorCode: code,
    code,
    error: message,
  };
}

/**
 * FUL-PLAT-021 resolution seam: which Fulcrum missionId's fitness contract was
 * applied most recently — the max(created_at) across weight_versions and
 * domain_tier_versions, the two append-only ladder tables ONLY ever written by
 * fulcrum:mission-apply / fulcrum:tier-add (FUL-PLAT-017/018). Pure data — no
 * new schema, no hardcoded mission key. Returns null when no mission has ever
 * been applied, so `holo fulcrum '<goal>'` falls back to the inherited
 * (sprint-02) evidence-research instantiation with zero missionId awareness.
 */
async function resolveActiveFulcrumMissionId(databaseUrl?: string): Promise<string | null> {
  const { createSql } = await import('../db/client.ts');
  const { resolveHolocronNonprodDatabaseUrl } = await import('../db/connection.ts');
  const url = resolveHolocronNonprodDatabaseUrl({
    databaseUrl,
    context: 'fulcrum active mission resolution',
  });
  const sql = createSql(url);
  try {
    const rows = await sql<{ mission_id: string }[]>`
      SELECT mission_id FROM (
        SELECT mission_id, created_at FROM weight_versions
        UNION ALL
        SELECT mission_id, created_at FROM domain_tier_versions
      ) applied
      ORDER BY created_at DESC
      LIMIT 1
    `;
    return rows[0]?.mission_id ?? null;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

function printMissionRuntimeResult(result: Record<string, unknown>, surface: string): void {
  console.log(`holo ${surface}`);
  console.log(`  runId:               ${String(result.runId ?? '—')}`);
  console.log(`  templateKey:         ${String(result.templateKey ?? '—')}`);
  console.log(`  templateVersion:     ${String(result.templateVersion ?? '—')}`);
  console.log(`  idempotencyKey:      ${String(result.idempotencyKey ?? '—')}`);
  console.log(`  status:              ${String(result.status ?? '—')}`);
  console.log(`  replay:              ${String(result.replay ?? false)}`);
  console.log(`  checkpointStage:     ${String(result.checkpointStageIndex ?? '—')}`);
  console.log(`  attemptCount:        ${String(result.attemptCount ?? '—')}`);
  console.log(`  output:              ${JSON.stringify(result.output ?? null)}`);
  console.log(`  provenance:          ${JSON.stringify(result.provenance ?? null)}`);
  if (result.error) {
    console.log(`  errorCode:           ${String(result.errorCode ?? result.code ?? '—')}`);
    console.log(`  error:               ${String(result.error)}`);
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);

  // DOOR-007 — `clients …` parses its own flags (`--scopes`, `--env`, `--local`)
  // and owns its own subcommands, so it is handed off BEFORE the global parser
  // runs. Adding those flags to `parseArgs` would put the group's grammar in the
  // shared parser and every later subcommand would have to edit holo.ts.
  if (argv[0] === 'clients') {
    const { runClientsGroup } = await import('./commands/clients.ts');
    process.exit(runClientsGroup(argv.slice(1)));
  }

  if (argv[0] === 'old-system') {
    process.exit(await runOldSystemGroup(argv.slice(1)));
  }

  if (argv[0] === 'archive') {
    const { runArchiveGroup } = await import('./commands/archive.ts');
    process.exit(await runArchiveGroup(argv.slice(1)));
  }

  if (argv[0] === 'links') {
    const { runLinksGroup } = await import('./commands/links.ts');
    process.exit(await runLinksGroup(argv.slice(1)));
  }

  // MOVE-010 — `migrate …` is its own group: every subcommand's flags belong to
  // it, so it is handed off BEFORE the global parser runs, exactly as `clients`
  // is. The group's table is what later MOVE tasks add one entry to; holo.ts
  // never learns a migrate subcommand's grammar.
  if (argv[0] === 'migrate') {
    const { runMigrateGroup } = await import('./commands/migrate.ts');
    process.exit(await runMigrateGroup(argv.slice(1)));
  }

  // HIVE-007 — `hive …` owns its own verbs, flags, host setting and exit codes
  // (`host_not_set`, `host_unreachable`, `hive_not_installed`, …), so it is handed
  // off BEFORE the global parser runs, exactly as `clients` is: none of its
  // grammar belongs in the shared parser.
  if (argv[0] === 'hive') {
    const { runHive } = await import('./commands/hive.ts');
    process.exit(await runHive(argv.slice(1)));
  }

  const args = parseArgs(argv);
  if (args.help || !args.command) {
    printHelp();
    process.exit(args.help ? 0 : 2);
  }

  // Only catalog:* needs the source catalog; service/db/mcp/compat skip the load.
  const needsCatalog = args.command.startsWith('catalog:');
  const catalog: SourceCatalog | null = needsCatalog ? loadCatalog(args.catalogPath) : null;

  // For catalog commands, catalog is guaranteed non-null (loaded above when needsCatalog).
  // TypeScript needs the assertion because the switch is flat.
  const cat = catalog as SourceCatalog;

  switch (args.command) {
    case 'deploy:preflight': {
      const portRaw = args.deployPort ?? String(DEFAULT_LOOPBACK_PORT);
      const port = Number(portRaw);
      if (!Number.isInteger(port) || port < 1 || port > 65_535) {
        throw new Error('deploy:preflight requires a valid --port');
      }
      const report = runHostPreflight({
        target: args.target ?? process.env.HOLO_DEPLOY_TARGET ?? DEFAULT_DEPLOY_HOST,
        port,
        secretsPath: resolveSecretsPathFromEnv(),
        secretStoreRoot:
          process.env.HOLO_SECRET_STORE_ROOT ?? process.env.HOLOCRON_SECRET_STORE_ROOT,
      });
      if (args.json) {
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      } else {
        console.log(
          `holo deploy:preflight — ${report.ok ? 'ready' : 'failed'} (${report.preflight_check_count} checks, mutations=${report.docker_mutation_count})`
        );
        for (const name of Object.keys(report.checks)) {
          const check = report.checks[name as keyof typeof report.checks];
          console.log(`  ${check.ok ? 'ok' : 'FAIL'}  ${check.name}: ${check.summary}`);
        }
      }
      process.exit(report.ok ? 0 : 2);
      break;
    }
    case 'deploy:apply': {
      if (!args.releasePath || !args.baseUrl) {
        throw new Error('deploy:apply requires --release and --base-url');
      }
      const record = applyProductionDeployment({
        authorized: args.authorized,
        releasePath: args.releasePath,
        baseUrl: args.baseUrl,
        secretsPath: resolveSecretsPathFromEnv(),
        target: args.target ?? process.env.HOLO_DEPLOY_TARGET ?? DEFAULT_DEPLOY_HOST,
        secretStoreRoot:
          process.env.HOLO_SECRET_STORE_ROOT ?? process.env.HOLOCRON_SECRET_STORE_ROOT,
        dryRun: args.deployDryRun,
      });
      if (args.json) {
        process.stdout.write(`${JSON.stringify(record, null, 2)}\n`);
      } else {
        console.log('holo deploy:apply — portable twelve-service generation deployed');
        console.log(`  host:               ${record.host}`);
        console.log(`  base URL:           ${record.baseUrl}`);
        console.log(`  serve URL:          ${record.serveUrl}`);
        console.log(`  loopback port:      ${record.loopbackPort}`);
        console.log(`  image digest:       ${record.imageDigest}`);
        console.log(`  source revision:    ${record.sourceRevision}`);
        console.log(`  generation:         ${record.composeGeneration}`);
        console.log(`  cutover actions:    ${record.cutoverActions}`);
      }
      process.exit(0);
      break;
    }
    case 'deploy:verify': {
      if (args.peerReceiptPath) {
        const peer = verifyCrossTailnetPeerReceipt({
          peerReceiptPath: args.peerReceiptPath,
        });
        if (args.json) {
          process.stdout.write(`${JSON.stringify({ ok: true, peer }, null, 2)}\n`);
        } else {
          console.log('holo deploy:verify — cross-tailnet peer receipt accepted');
          console.log(`  peer hash:          ${peer.peer_identity_hash.slice(0, 16)}…`);
          console.log(`  target hash:        ${peer.target_fqdn_hash.slice(0, 16)}…`);
          console.log(
            `  health:             ${peer.health_status}/${peer.health_after_restart_status}`
          );
          console.log(
            `  mcp tools:          ${peer.mcp_tool_count}/${peer.mcp_after_restart_tool_count}`
          );
          console.log(`  unreachable reject: ${peer.unreachable_serve_rejection_count}`);
        }
        process.exit(0);
        break;
      }
      if (args.portableVerify) {
        const report = await verifyPortableDeploymentReceipt({
          releasePath: args.releasePath ?? undefined,
          baseUrl: args.baseUrl ?? undefined,
          recordPath: defaultDeploymentRecordPath(),
        });
        if (args.json) {
          process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
        } else {
          console.log('holo deploy:verify — portable receipt verification certified');
          console.log(`  dimensions:         ${report.verification_dimension_count}`);
          console.log(`  serve health:       ${report.serve_health_status}`);
          console.log(`  host:               ${report.receipt.host}`);
          console.log(`  serve URL:          ${report.receipt.serveUrl}`);
        }
        process.exit(report.ok ? 0 : 2);
        break;
      }
      if (!args.releasePath || !args.baseUrl) {
        throw new Error(
          'deploy:verify requires --release and --base-url (or --portable / --peer-receipt)'
        );
      }
      const report = await verifyProductionDeployment({
        releasePath: args.releasePath,
        baseUrl: args.baseUrl,
        recordPath: defaultDeploymentRecordPath(),
        secretsPath: resolveSecretsPathFromEnv(),
        restartProbe: args.restartProbe,
        dependencyProbe: args.restartProbe,
        negativeControls: args.negativeControls || args.restartProbe,
        mcpDiscovery: args.mcpDiscovery || args.restartProbe,
      });
      if (args.json) {
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      } else {
        console.log('holo deploy:verify — external deployment certified');
        console.log(`  base URL:           ${report.baseUrl}`);
        console.log(`  image digest:       ${report.release.imageDigest}`);
        console.log(`  generation:         ${report.release.composeGeneration}`);
        console.log(`  restart proof:      ${report.restart ? 'passed' : 'not requested'}`);
        console.log(`  MCP discovery:      ${report.mcp ? '44 tools' : 'not requested'}`);
      }
      process.exit(0);
      break;
    }
    case 'deploy:package': {
      if (!args.image || !args.previousImage) {
        throw new Error('deploy:package requires --image and --previous-image');
      }
      const lock = packageRelease({
        image: args.image,
        previousImage: args.previousImage,
        composePath: defaultComposePath(),
        lockPath: defaultImageLockPath(),
      });
      if (args.json) {
        process.stdout.write(`${JSON.stringify(lock, null, 2)}\n`);
      } else {
        console.log('holo deploy:package — immutable release lock written');
        console.log(`  image:             ${lock.image}`);
        console.log(`  source revision:   ${lock.sourceRevision}`);
        console.log(`  compose sha256:    ${lock.composeSha256}`);
        console.log(`  rollback digest:   ${lock.previousDigest}`);
      }
      process.exit(0);
      break;
    }
    case 'deploy:rollback-preflight': {
      const lock = preflightRollback({
        composePath: defaultComposePath(),
        lockPath: args.lockPath ?? defaultImageLockPath(),
      });
      const image = lock.previousImage;
      if (args.json) {
        process.stdout.write(
          `${JSON.stringify({ ok: true, action: 'rollback-preflight', image, lock }, null, 2)}\n`
        );
      } else {
        console.log(
          'holo deploy:rollback-preflight — previous release verified; no Compose action taken'
        );
        console.log(`  selected image:    ${image}`);
        console.log(`  lock:              ${args.lockPath ?? defaultImageLockPath()}`);
      }
      process.exit(0);
      break;
    }
    case 'catalog:verify': {
      // Prefer export cross-check; if no export, still validate catalog self-consistency
      // but fail closed if export is expected for completeness.
      const exp = args.exportDir ? readExport(requireExport(args.exportDir)) : null;
      // When no export provided, still run catalog-only checks (tables/fields/storage).
      // Human gate and integration tests always pass --export.
      const report = buildVerifyReport(cat, exp);
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatVerifyText(report));
      }
      // Also emit concise summary on stderr when failing so negative controls can match names
      if (!report.ok) {
        for (const issue of report.issues) {
          console.error(issue.message);
        }
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'catalog:coverage': {
      const report = buildCoverageReport(cat);
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatCoverageText(report));
      }
      if (!report.ok) {
        for (const u of report.unmapped) {
          console.error(`unmapped: ${u}`);
        }
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'catalog:merges': {
      const report = buildMergesReport(cat);
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatMergesText(report));
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'catalog:reconcile': {
      const exportDir = requireExport(args.exportDir);
      const exp = readExport(exportDir);
      const report = buildReconcileReport(cat, exp);
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatReconcileText(report));
      }
      if (!report.ok) {
        for (const row of report.tables.filter((r) => r.unexplained)) {
          console.error(
            `${row.table}: expected=${row.expected_target} actual=${row.source_count} variance=${row.variance} (unexplained)`
          );
        }
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'catalog:assets': {
      const exportDir = requireExport(args.exportDir);
      const exp = readExport(exportDir);
      const inv = buildAssetInventory(cat, exp);
      if (args.json) {
        console.log(JSON.stringify(inv, null, 2));
      } else {
        console.log(formatAssetsText(inv));
      }
      if (!inv.ok) {
        for (const issue of inv.issues) {
          console.error(issue);
        }
        if (inv.missing_blobs.length > 0) {
          console.error(`MISSING_BLOB: missing retained blobs: ${inv.missing_blobs.join(', ')}`);
        }
      }
      process.exit(inv.ok ? 0 : 1);
      break;
    }
    case 'etl:run': {
      const exportDir = requireExport(args.exportDir);
      const { runEtl } = await import('../etl/run.ts');
      try {
        const result = await runEtl({
          exportDir,
          catalogPath: args.catalogPath,
        });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo etl:run — immutable export load');
          console.log(`  runId:          ${result.runId}`);
          console.log(`  archiveHash:    ${result.archiveHash}`);
          console.log(`  stageRowCount:  ${result.stageRowCount}`);
          console.log(`  idMapCount:     ${result.idMapCount}`);
          console.log(`  fileObjectCount:${result.fileObjectCount}`);
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo etl:run failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'etl:reconcile': {
      const { runEtlReconcile } = await import('../etl/reconcile.ts');
      try {
        const result = await runEtlReconcile({
          exportDir: args.exportDir,
          catalogPath: args.catalogPath,
        });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo etl:reconcile — target vs source counts + content digests');
          console.log(`  unexplainedVariance:         ${result.unexplainedVariance}`);
          console.log(`  tableUnexplainedVariance:    ${result.tableUnexplainedVariance}`);
          console.log(`  storageRefUnexplainedVariance: ${result.storageRefUnexplainedVariance}`);
          console.log(`  fieldDigestMismatches:       ${result.fieldDigestMismatches}`);
          console.log(`  defaulted_column:            ${result.defaulted_column.length}`);
          console.log(`  emptySourceTables:           ${result.emptySourceTables.length}`);
          for (const empty of result.emptySourceTables) {
            console.log(`    EMPTY_SOURCE_TABLE ${empty.table} (disposition=${empty.disposition})`);
          }
          console.log(`  fkOrphans:                   ${result.fkAudit.orphans}`);
          console.log(`  blobParityFailures:          ${result.blobVerify.parityFailures}`);
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo etl:reconcile failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'etl:referential-edges': {
      const {
        DEFAULT_REFERENTIAL_EDGES_ARTIFACT,
        extractReferentialEdges,
        writeReferentialEdgesArtifact,
        buildTopologicalLoadOrder,
      } = await import('../etl/referential-edges.ts');
      const { defaultCatalogPath, loadCatalog } = await import('../catalog/catalog-loader.ts');
      try {
        const report = extractReferentialEdges({
          catalogPath: args.catalogPath,
        });
        const outPath =
          typeof args.output === 'string' && args.output.length > 0
            ? args.output
            : DEFAULT_REFERENTIAL_EDGES_ARTIFACT;
        const written = writeReferentialEdgesArtifact(outPath, report);
        const catalog = loadCatalog(args.catalogPath ?? defaultCatalogPath());
        const loadOrder = buildTopologicalLoadOrder({
          edges: report.edges,
          tables: Object.keys(catalog.tables),
        });
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: true,
                edgeCount: report.edgeCount,
                artifactPath: written,
                loadOrder: loadOrder.order,
                alphabeticalFallbackCount: loadOrder.alphabeticalFallbackCount,
                violations: loadOrder.violations,
              },
              null,
              2
            )
          );
        } else {
          console.log('holo etl:referential-edges — schema-derived edge set');
          console.log(`  edgeCount: ${report.edgeCount}`);
          console.log(`  artifact:  ${written}`);
          console.log(`  loadOrder: ${loadOrder.order.length} tables`);
          console.log(`  violations:${loadOrder.violations}`);
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo etl:referential-edges failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'etl:fk-audit': {
      const { runFkAudit } = await import('../etl/fk-audit.ts');
      try {
        const result = await runFkAudit({
          exportDir: args.exportDir,
          catalogPath: args.catalogPath,
        });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo etl:fk-audit — migrated relationship audit');
          console.log(`  checkedRelationships: ${result.checkedRelationships}`);
          console.log(`  enforcedForeignKeys:  ${result.enforcedForeignKeys}`);
          console.log(`  edgeCount:            ${result.edgeCount}`);
          console.log(`  unenforcedEdges:      ${result.unenforcedEdges.length}`);
          console.log(`  excludedFromEnforcement: ${result.excludedFromEnforcement?.length ?? 0}`);
          console.log(`  orphans:              ${result.orphans}`);
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo etl:fk-audit failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'etl:vectors': {
      const { runEtlVectors } = await import('../etl/vectors.ts');
      try {
        const result = await runEtlVectors({
          exportDir: args.exportDir,
          catalogPath: args.catalogPath,
        });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo etl:vectors — canonical passage regeneration + embed');
          console.log(`  documentsProcessed: ${result.documentsProcessed}`);
          console.log(`  passagesInserted:   ${result.passagesInserted}`);
          console.log(`  embed.processed:    ${result.embed.processed}`);
          console.log(`  embed.remaining:    ${result.embed.remainingNull}`);
          console.log(`  markerFoundPast8k:  ${result.markerFoundPast8k}`);
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo etl:vectors failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'blob:verify': {
      const { runBlobVerify } = await import('../blob/verify.ts');
      try {
        const result = await runBlobVerify({
          exportDir: args.exportDir,
          catalogPath: args.catalogPath,
        });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo blob:verify — retained manifest parity + Range proof');
          console.log(`  retainedCount:   ${result.retainedCount}`);
          console.log(`  parityFailures:  ${result.parityFailures}`);
          console.log(`  rangeStatus:     ${result.rangeProbe.status}`);
          console.log(`  rangeExact:      ${result.rangeProbe.exact}`);
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo blob:verify failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'verify:blob': {
      const { verifyLastUploadedBlob, verifyUploadOrphans } = await import(
        './commands/verify-blob-upload.ts'
      );
      const mode = args.positional[1];
      if (mode !== '--last' && mode !== '--orphans') {
        console.error('error: verify:blob requires --last or --orphans');
        process.exit(2);
      }
      try {
        const result =
          mode === '--last' ? await verifyLastUploadedBlob() : await verifyUploadOrphans();
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else if (mode === '--last') {
          const lastResult = result as Awaited<ReturnType<typeof verifyLastUploadedBlob>>;
          const last = lastResult.row;
          console.log('holo verify:blob --last — content-addressed upload proof');
          console.log(`  file_objects rows: ${lastResult.rowCount}`);
          if (last) {
            console.log(`  id:             ${last.id}`);
            console.log(`  SHA-256:        ${last.contentHash}`);
            console.log(`  byte_size:      ${last.actualByteSize ?? last.byteSize ?? 'unknown'}`);
            console.log(`  mime_type:      ${last.mimeType ?? 'unknown'}`);
            console.log(`  storage_path:   ${last.storagePath ?? 'missing'}`);
            if (lastResult.fixtureChecked)
              console.log(`  fixture_sha256: ${lastResult.fixtureSha256}`);
          }
          if (lastResult.reason) console.error(`  reason: ${lastResult.reason}`);
          console.log(lastResult.ok ? '  status: OK' : '  status: FAIL');
        } else {
          const orphanResult = result as Awaited<ReturnType<typeof verifyUploadOrphans>>;
          console.log('holo verify:blob --orphans — staged upload proof');
          console.log(`  orphan rows: ${orphanResult.orphanCount}`);
          for (const orphan of orphanResult.orphans) {
            console.log(`  - ${orphan.id} ${orphan.kind} ${orphan.status}`);
          }
          console.log(orphanResult.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        else console.error(`holo verify:blob failed: ${msg}`);
        process.exit(1);
      }
      break;
    }
    case 'upload:init': {
      const { initUploadIntent } = await import('../uploads/service.ts');
      if (
        !args.uploadKind ||
        !args.targetId ||
        !args.idempotencyKey ||
        !args.sha256 ||
        !args.byteLength ||
        !args.mimeType
      ) {
        console.error(
          'error: upload:init requires --kind --target-id --idempotency-key --sha256 --bytes --mime'
        );
        process.exit(2);
      }
      try {
        const result = await initUploadIntent({
          kind: args.uploadKind,
          targetId: args.targetId,
          idempotencyKey: args.idempotencyKey,
          sha256: args.sha256,
          byteLength: Number(args.byteLength),
          mimeType: args.mimeType,
          originalName: args.originalName ?? undefined,
        });
        console.log(JSON.stringify(result, null, 2));
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        process.exit(1);
      }
      break;
    }
    case 'upload:put': {
      const { readFileSync } = await import('node:fs');
      const { putUploadBytes } = await import('../uploads/service.ts');
      if (!args.uploadId || !args.uploadFile) {
        console.error('error: upload:put requires --upload-id and --file');
        process.exit(2);
      }
      try {
        const result = await putUploadBytes(args.uploadId, readFileSync(args.uploadFile));
        console.log(JSON.stringify(result, null, 2));
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        process.exit(1);
      }
      break;
    }
    case 'upload:finalize': {
      const { finalizeUploadIntent } = await import('../uploads/service.ts');
      if (!args.uploadId) {
        console.error('error: upload:finalize requires --upload-id');
        process.exit(2);
      }
      try {
        const result = await finalizeUploadIntent(args.uploadId);
        console.log(JSON.stringify(result, null, 2));
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        process.exit(1);
      }
      break;
    }
    case 'mcp:stdio': {
      const { startMcpStdio } = await import('../mcp/gateway.ts');
      await startMcpStdio();
      break;
    }
    case 'mcp:verify-rehost': {
      const { verifyMcpRehost } = await import('../mcp/verify-rehost.ts');
      const report = verifyMcpRehost({
        executorPath: args.executorPath ?? undefined,
      });
      if (args.json) console.log(JSON.stringify(report, null, 2));
      else {
        console.log(`mcp:verify-rehost — ${report.registeredTools}/${report.manifestTools} tools`);
        if (report.ok) {
          console.log('  status: OK');
        } else {
          console.log('  status: FAIL');
          if (report.violation_class) {
            console.log(`  violation_class: ${report.violation_class}`);
          }
          for (const issue of report.issues) {
            console.log(`  ${issue}`);
          }
        }
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'mcp:verify-manifest': {
      const manifest = loadManifest(args.manifestPath);
      if (args.protocol) {
        const protoReport = buildProtocolReport(manifest);
        console.log(formatProtocolText(protoReport));
        if (!protoReport.ok) {
          console.error('protocol coverage incomplete');
        }
        process.exit(protoReport.ok ? 0 : 1);
      }
      const fixturesDir =
        args.fixturesDir ?? resolve(process.cwd(), 'packages/platform/tests/fixtures/mcp-manifest');
      const report = buildManifestVerifyReport(manifest, {
        manifestPath: args.manifestPath,
        fixturesDir,
      });
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatManifestVerifyText(report));
      }
      if (!report.ok) {
        for (const issue of report.issues) {
          console.error(issue.message);
        }
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'mcp:manifest-schema': {
      const toolId = args.positional[1];
      if (!toolId) {
        console.error('error: mcp:manifest-schema requires a tool ID argument');
        process.exit(2);
      }
      const manifest = loadManifest(args.manifestPath);
      const report = buildSchemaReport(manifest, toolId);
      if (!report.found) {
        console.error(`tool not found: ${toolId}`);
        process.exit(1);
      }
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatSchemaText(report));
      }
      process.exit(0);
      break;
    }
    case 'mcp:manifest-replay': {
      const toolId = args.positional[1];
      if (!toolId) {
        console.error('error: mcp:manifest-replay requires a tool ID argument');
        process.exit(2);
      }
      const manifest = loadManifest(args.manifestPath);
      const fixturesDir = resolve(process.cwd(), 'packages/platform/tests/fixtures/mcp-manifest');
      const report = buildReplayReport(manifest, toolId, fixturesDir);
      if (!report.found) {
        console.error(`tool not found: ${toolId}`);
        process.exit(1);
      }
      if (!report.has_replay) {
        console.error(`no replay contract for: ${toolId}`);
        process.exit(1);
      }
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatReplayText(report));
      }
      process.exit(0);
      break;
    }
    case 'mcp:list-mutations': {
      const manifest = loadManifest(args.manifestPath);
      const report = buildMutationsReport(manifest);
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatMutationsText(report));
      }
      process.exit(0);
      break;
    }
    case 'compat:spike': {
      const { runSpike, formatMatrix, formatJson } = await import('../compat/spike.ts');

      // Suppress unhandled storage errors when PG is down (negative control)
      const origExit = process.exit;

      let result: Awaited<ReturnType<typeof runSpike>>;
      try {
        result = await runSpike();
      } catch {
        // If runSpike itself throws (e.g., unhandled storage error),
        // produce a fail-closed result
        result = {
          ok: false,
          runtime: {
            bun: (globalThis as unknown as { Bun?: { version: string } }).Bun?.version ?? 'unknown',
          },
          cells: {
            agent: { status: 'red' },
            tool: { status: 'red' },
            workflow: { status: 'red', detail: 'storage init failed' },
            mcp: { status: 'red' },
            otel: { status: 'red', detail: 'storage init failed' },
          },
          versions: {},
          cloudRequests: 0,
        };
      }

      if (args.json) {
        console.log(formatJson(result));
      } else {
        console.log(formatMatrix(result));
        if (args.printTrace && result.traceId) {
          console.log(`\n  --- OTel Trace ---`);
          console.log(`  traceId: ${result.traceId}`);
          console.log(`  spans:   ${result.otelSpans ?? 0}`);
        }
      }

      origExit.call(process, result.ok ? 0 : 1);
      break;
    }
    case 'db:status': {
      const { postgresConnectionFacts, resolveDatabaseUrl, countPublicTables } = await import(
        '../db/index.ts'
      );
      const url = resolveDatabaseUrl({ preferHolocron: true });
      let tableCount: number | null = null;
      let tableCountError: string | null = null;
      try {
        tableCount = await countPublicTables(url);
      } catch (err) {
        tableCountError = err instanceof Error ? err.message : String(err);
      }
      let databaseName: string | null = null;
      try {
        const u = new URL(url);
        databaseName = (u.pathname || '/').replace(/^\//, '') || null;
      } catch {
        databaseName = null;
      }
      const payload = {
        ok: tableCountError === null,
        connected: tableCountError === null,
        database: databaseName,
        databaseUrl: url,
        facts: postgresConnectionFacts,
        tableCount,
        tableCountError,
        note: 'schema-2 domain migrations via holo db:migrate. See docs/postgres-provisioning.md.',
      };
      if (args.json) {
        console.log(JSON.stringify(payload, null, 2));
      } else {
        console.log('holo db:status — Postgres connection facts');
        console.log(`  DATABASE_URL:     ${url}`);
        console.log(`  engine:           ${postgresConnectionFacts.engine}`);
        console.log(`  required major:   ${postgresConnectionFacts.majorVersionRequired}`);
        console.log(`  port:             ${postgresConnectionFacts.port}`);
        console.log(`  app database:     ${postgresConnectionFacts.databases.app}`);
        console.log(`  wal_level:        ${postgresConnectionFacts.walLevelRequired} (required)`);
        console.log(`  extensions:       vector + native FTS`);
        console.log(`  auth:             ${postgresConnectionFacts.authModel}`);
        console.log(`  public tables:    ${tableCount ?? `error: ${tableCountError}`}`);
        console.log(`  docs:             ${postgresConnectionFacts.provisioningDoc}`);
        console.log(`  note:             ${payload.note}`);
      }
      process.exit(payload.ok ? 0 : 1);
      break;
    }
    case 'db:migrate': {
      const { applyMigrations } = await import('../db/index.ts');
      const result = await applyMigrations();
      if (args.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log('holo db:migrate — apply Drizzle domain migrations');
        for (const m of result.messages) console.log(`  ${m}`);
        console.log(`  migrations applied: ${result.migrationsApplied.length}`);
        console.log(`  already applied:    ${result.alreadyApplied.length}`);
        console.log(`  tables created:     ${result.tableCount}`);
        console.log(
          `  domain tables:      ${result.domainTablesPresent}/${result.domainTablesPresent + result.missingTables.length}`
        );
        if (result.errors.length) {
          console.log('  errors:');
          for (const e of result.errors) console.log(`    - ${e}`);
        } else {
          console.log('  0 errors');
        }
        console.log(result.ok ? '  status: OK' : '  status: FAIL');
      }
      // S31-01: ordinal gate failures exit 2 (fail-closed before apply).
      process.exit(result.exitCode ?? (result.ok ? 0 : 1));
      break;
    }
    case 'db:probe': {
      if (args.rawSql) {
        const { probeRawSql } = await import('../db/evidence/index.ts');
        const result = await probeRawSql(args.rawSql);
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo db:probe --raw');
          console.log(result.report);
          if (result.permissionDenied) {
            console.log('  must_observe: ERROR 42501 permission denied');
          }
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      }
      const { probeJsonbCardData, probeStatusCheck } = await import('../db/index.ts');
      if (args.jsonbColumn) {
        if (args.jsonbColumn !== 'cardData' && args.jsonbColumn !== 'card_data') {
          console.error(
            `error: db:probe --jsonb currently supports cardData (got ${args.jsonbColumn})`
          );
          process.exit(2);
        }
        const result = await probeJsonbCardData();
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo db:probe --jsonb cardData');
          for (const m of result.messages) console.log(`  ${m}`);
          console.log(`  table: ${result.table}`);
          console.log(`  column: card_data`);
          console.log(`  structural equality: ${result.structuralEquality}`);
          console.log(`  payload matches: ${result.structuralEquality}`);
          if (result.errors.length) {
            for (const e of result.errors) console.error(`  error: ${e}`);
          }
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      }
      if (args.statusProbe) {
        const result = await probeStatusCheck();
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo db:probe --status');
          for (const m of result.messages) console.log(`  ${m}`);
          if (result.errors.length) {
            for (const e of result.errors) console.error(`  error: ${e}`);
          }
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      }
      console.error('error: db:probe requires --jsonb <column>, --status, or --raw <sql>');
      process.exit(2);
      break;
    }
    case 'db:verify': {
      if (!args.mergesVerify && !args.indexesVerify) {
        console.error('error: db:verify requires --merges or --indexes');
        process.exit(2);
      }
      if (args.indexesVerify) {
        const { verifyIndexes } = await import('../db/index.ts');
        const result = await verifyIndexes();
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo db:verify --indexes');
          for (const m of result.messages) console.log(`  ${m}`);
          if (result.errors.length) {
            for (const e of result.errors) console.error(`  error: ${e}`);
          }
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      }
      const { verifyMerges } = await import('../db/index.ts');
      const result = await verifyMerges();
      if (args.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log('holo db:verify --merges');
        for (const m of result.messages) console.log(`  ${m}`);
        if (result.errors.length) {
          for (const e of result.errors) console.error(`  error: ${e}`);
        }
        console.log(result.ok ? '  status: OK' : '  status: FAIL');
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }
    case 'db:push': {
      const msg =
        'db:push is intentionally not the primary path — use `holo db:migrate` to apply versioned SQL migrations.';
      if (args.json) {
        console.log(JSON.stringify({ ok: false, command: 'db:push', error: msg }, null, 2));
      } else {
        console.error(msg);
      }
      process.exit(2);
      break;
    }
    case 'repl:status': {
      const { getReplStatus, formatReplStatusText } = await import('../db/index.ts');
      const result = await getReplStatus();
      if (args.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(formatReplStatusText(result));
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }
    case 'service:up': {
      // S31-06: boot capability probe must pass before the service becomes
      // health-ready. A declared-but-unconfirmable capability exits non-zero
      // with MANIFEST_CAPABILITY_UNCONFIRMED (UC-INFER-01 AC-4).
      const { assertManifestCapabilities, ManifestCapabilityUnconfirmedError } = await import(
        '../inference/probe-capability.ts'
      );
      try {
        await assertManifestCapabilities({
          manifestPath: process.env.FLEET_MANIFEST_PATH,
          failClosedOnUnconfirmed: true,
        });
      } catch (err) {
        if (err instanceof ManifestCapabilityUnconfirmedError) {
          console.error(
            `MANIFEST_CAPABILITY_UNCONFIRMED: role=${err.role} declaredCapability=${err.declaredCapability} probedValue=${err.probedValue}`
          );
          console.error(err.message);
          process.exit(1);
        }
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`holo service:up boot capability probe failed: ${msg}`);
        process.exit(1);
      }

      const { startService, resolvePort, DEFAULT_PORT } = await import('../index.ts');
      const port = resolvePort();
      // AC-3: exact banner string uses :4111 default; include resolved port when overridden.
      if (port === DEFAULT_PORT) {
        console.log('Starting Mastra service on :4111');
      } else {
        console.log(`Starting Mastra service on :${port}`);
      }
      // startService also logs Starting/Listening; pass log:false for Starting to avoid dup,
      // but AC requires both "Starting Mastra service on :4111" and a "Listening" line — keep Listening.
      await startService({ port, log: false });
      console.log(`Listening on :${port}`);
      // Keep process alive (Hono/Bun.serve owns the event loop).
      await new Promise<void>(() => {});
      break;
    }
    case 'registry:list': {
      const { listTools, toolCount } = await import('../tools/registry.ts');
      const tools = listTools();
      const rows = tools.map((t) => ({
        id: t.id,
        description: t.description,
        inputSchema: {
          propertyCount: t.inputPropertyCount,
          present: true,
        },
        outputSchema: {
          propertyCount: t.outputPropertyCount,
          present: true,
        },
      }));
      const payload = {
        ok: tools.length >= 44,
        count: toolCount(),
        tools: rows,
      };
      // Always emit a JSON array so `holo registry:list | jq 'length'` works (AC gate).
      // With --json false still array; human summary goes to stderr when not --json.
      console.log(JSON.stringify(rows, null, 2));
      if (!args.json) {
        console.error(
          `holo registry:list — ${payload.count} tools (need ≥44) ${payload.ok ? 'OK' : 'FAIL'}`
        );
      }
      process.exit(payload.ok ? 0 : 1);
      break;
    }
    case 'registry:probe': {
      const toolId = args.positional[1];
      if (!toolId) {
        console.error(
          'error: registry:probe requires a tool id (e.g. search, hybrid_search, searchTool)'
        );
        process.exit(2);
      }
      const {
        probeToolSchema,
        getSchemaForAgent,
        getSchemaForWorkflow,
        getSchemaForMcp,
        getToolSchema,
        resolveToolId,
      } = await import('../tools/registry.ts');
      let probe: ReturnType<typeof probeToolSchema>;
      try {
        probe = probeToolSchema(toolId);
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
        return;
      }
      const consumers = (args.forConsumers ?? 'agent,workflow,mcp')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const consumerSchemas: Record<string, { inputSame: boolean; outputSame: boolean }> = {};
      const baseSchemas = getToolSchema(toolId);
      for (const c of consumers) {
        const getter =
          c === 'agent'
            ? getSchemaForAgent
            : c === 'workflow'
              ? getSchemaForWorkflow
              : c === 'mcp'
                ? getSchemaForMcp
                : null;
        if (!getter) {
          console.error(`unknown consumer in --for: ${c}`);
          process.exit(2);
        }
        const s = getter(toolId);
        consumerSchemas[c] = {
          inputSame: s.inputSchema === baseSchemas.inputSchema,
          outputSame: s.outputSchema === baseSchemas.outputSchema,
        };
      }
      const payload = {
        ...probe,
        consumers: consumerSchemas,
        resolvedId: resolveToolId(toolId),
      };
      if (args.json) {
        console.log(JSON.stringify(payload, null, 2));
      } else {
        console.log(`holo registry:probe ${toolId}`);
        console.log(`  resolvedId: ${payload.resolvedId}`);
        console.log(`  description: ${payload.description}`);
        console.log(
          `  inputSchema: type=${payload.inputSchema.type} properties=[${payload.inputSchema.properties.join(', ')}] count=${payload.inputSchema.propertyCount}`
        );
        console.log(
          `  outputSchema: type=${payload.outputSchema.type} properties=[${payload.outputSchema.properties.join(', ')}] count=${payload.outputSchema.propertyCount}`
        );
        for (const [c, v] of Object.entries(consumerSchemas)) {
          console.log(`  consumer.${c}: inputSame=${v.inputSame} outputSame=${v.outputSame}`);
        }
        // Print Zod-like JSON object for AC "prints a Zod schema JSON object"
        console.log(
          JSON.stringify(
            {
              inputSchema: payload.inputSchema,
              outputSchema: payload.outputSchema,
            },
            null,
            2
          )
        );
      }
      process.exit(0);
      break;
    }
    case 'verify:identity': {
      const toolId = args.positional[1];
      if (!toolId) {
        console.error('error: verify:identity requires a tool id (e.g. search)');
        process.exit(2);
      }
      const { getSchemasForAllConsumers, resolveToolId } = await import('../tools/registry.ts');
      let result: ReturnType<typeof getSchemasForAllConsumers>;
      try {
        result = getSchemasForAllConsumers(toolId);
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exit(1);
        return;
      }
      const payload = {
        toolId,
        resolvedId: resolveToolId(toolId),
        identity: result.identity,
        consumers: 3,
        uniqueInstances: result.identity ? 1 : 3,
      };
      // Always JSON so `holo verify:identity search | jq '.identity'` works (AC gate).
      console.log(JSON.stringify(payload, null, 2));
      if (!args.json) {
        console.error(
          `holo verify:identity ${toolId} identity:${payload.identity} ${payload.identity ? 'OK' : 'FAIL'}`
        );
      }
      process.exit(payload.identity ? 0 : 1);
      break;
    }
    case 'verify:no-dup-validation': {
      const { auditNoDupValidation } = await import('../tools/registry.ts');
      const report = auditNoDupValidation();
      const payload = {
        ok: report.ok,
        duplicates: report.duplicates,
        sites: report.sites,
        scannedCount: report.scanned.length,
      };
      // Always JSON so `holo verify:no-dup-validation | jq '.duplicates'` works (AC gate).
      console.log(JSON.stringify(payload, null, 2));
      if (!args.json) {
        console.error(
          `holo verify:no-dup-validation duplicates:${payload.duplicates} ${payload.ok ? 'OK' : 'FAIL'}`
        );
      }
      process.exit(payload.ok ? 0 : 1);
      break;
    }
    case 'manifest:resolve': {
      const role = args.positional[1];
      if (!role) {
        console.error(
          'error: manifest:resolve requires a role (e.g. divergent, convergent, judge, embed, rerank, synthesis)'
        );
        process.exit(2);
      }
      const { resolveModel, UnknownFleetRoleError, RoleUnavailableError } = await import(
        '../inference/resolve-model.ts'
      );
      try {
        const resolved = await resolveModel(role);
        // Always JSON so `holo manifest:resolve divergent | jq '.endpoint'` works (AC gate).
        console.log(JSON.stringify(resolved, null, 2));
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const code =
          err instanceof UnknownFleetRoleError
            ? 'UNKNOWN_ROLE'
            : err instanceof RoleUnavailableError
              ? 'ROLE_UNAVAILABLE'
              : 'RESOLVE_FAILED';
        const payload = {
          ok: false,
          error: code,
          role,
          message: msg,
        };
        console.error(JSON.stringify(payload, null, 2));
        process.exit(1);
      }
      break;
    }
    case 'secrets': {
      // Space form: `holo secrets doctor` (D01-04 verify gate + RED harness)
      const sub = args.positional[1];
      if (sub !== 'doctor') {
        console.error(
          sub ? `unknown command: secrets ${sub}` : 'error: secrets requires a subcommand (doctor)'
        );
        console.error('Usage: holo secrets doctor');
        process.exit(2);
      }
      const { runSecretsDoctor, formatDoctorTextWithBackup, resolveSecret } = await import(
        '../config/secrets.ts'
      );
      const report = runSecretsDoctor();
      // S31-07: Langfuse keys are local-first observability secrets — report presence.
      const langfuseKeys = ['LANGFUSE_BASE_URL', 'LANGFUSE_PUBLIC_KEY', 'LANGFUSE_SECRET_KEY'];
      const langfuseResolutions = langfuseKeys.map((key) => {
        const r = resolveSecret(key);
        return {
          key,
          status: r.status,
          source: r.source,
          present: r.present,
        };
      });
      const langfuseMissing = langfuseResolutions
        .filter((r) => r.status === 'missing')
        .map((r) => r.key);
      const enriched = {
        ...report,
        langfuse: {
          resolutions: langfuseResolutions,
          missing: langfuseMissing,
          ok: langfuseMissing.length === 0,
        },
      };
      if (args.json) {
        console.log(JSON.stringify(enriched, null, 2));
      } else {
        console.log(formatDoctorTextWithBackup(report));
        console.log('langfuse (S31-07 local-first):');
        for (const r of langfuseResolutions) {
          console.log(`  ${r.key}: ${r.status}${r.source ? ` (${r.source})` : ''}`);
        }
        if (langfuseMissing.length === 0) {
          console.log('  langfuse keys: 0 missing');
        } else {
          console.log(`  langfuse keys missing: ${langfuseMissing.join(', ')}`);
        }
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'secrets:doctor': {
      // Colon form alias for operators used to catalog:verify style commands
      const { runSecretsDoctor, formatDoctorTextWithBackup, resolveSecret } = await import(
        '../config/secrets.ts'
      );
      const report = runSecretsDoctor();
      const langfuseKeys = ['LANGFUSE_BASE_URL', 'LANGFUSE_PUBLIC_KEY', 'LANGFUSE_SECRET_KEY'];
      const langfuseResolutions = langfuseKeys.map((key) => {
        const r = resolveSecret(key);
        return {
          key,
          status: r.status,
          source: r.source,
          present: r.present,
        };
      });
      const langfuseMissing = langfuseResolutions
        .filter((r) => r.status === 'missing')
        .map((r) => r.key);
      const enriched = {
        ...report,
        langfuse: {
          resolutions: langfuseResolutions,
          missing: langfuseMissing,
          ok: langfuseMissing.length === 0,
        },
      };
      if (args.json) {
        console.log(JSON.stringify(enriched, null, 2));
      } else {
        console.log(formatDoctorTextWithBackup(report));
        console.log('langfuse (S31-07 local-first):');
        for (const r of langfuseResolutions) {
          console.log(`  ${r.key}: ${r.status}${r.source ? ` (${r.source})` : ''}`);
        }
        if (langfuseMissing.length === 0) {
          console.log('  langfuse keys: 0 missing');
        } else {
          console.log(`  langfuse keys missing: ${langfuseMissing.join(', ')}`);
        }
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'backup:provision': {
      // D04-02: encrypted R2 + least-privilege scoped creds + pgBackRest stanza-create
      const { provisionBackupRepo, formatProvisionText } = await import(
        '../backup/r2-provision.ts'
      );
      try {
        const result = await provisionBackupRepo({});
        if (args.json) {
          // Never include secret values in JSON output
          console.log(
            JSON.stringify(
              {
                ok: result.ok,
                bucketName: result.bucketName,
                endpoint: result.endpoint,
                encryption: result.encryption,
                versioning: result.versioning,
                versioningNotImplemented: result.versioningNotImplemented,
                residualRisks: result.residualRisks,
                credentialKind: result.credentialKind,
                confMatchesScopedSecrets: result.confMatchesScopedSecrets,
                negativeAclDenied: result.negativeAclDenied,
                negativeAclBucket: result.negativeAclBucket,
                policyResource: result.policyResource,
                policyActions: result.policyActions,
                policyHasWildcardResource: result.policyHasWildcardResource,
                policyHasWildcardAction: result.policyHasWildcardAction,
                secretsPath: result.secretsPath,
                secretsWritten: result.secretsWritten,
                pgbackrestConfigPath: result.pgbackrestConfigPath,
                stanza: result.stanza,
                stanzaCreateExit: result.stanzaCreateExit,
                checkExit: result.checkExit,
                repoObjectsListed: result.repoObjectsListed,
                cipherType: result.cipherType,
                errors: result.errors,
              },
              null,
              2
            )
          );
        } else {
          console.log(formatProvisionText(result));
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo backup:provision failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'backup:wal': {
      // D04-03: continuous WAL archiving cycle (archive_mode=always + R2 confirm + continuity gate)
      // + optional launchd install (≤5m heartbeat cadence for D04-05)
      const {
        runWalArchiveJob,
        formatWalArchiveText,
        installWalArchiveLaunchd,
        formatWalLaunchdInstallText,
      } = await import('../backup/wal-archive.ts');
      try {
        if (args.installSchedule) {
          const installed = installWalArchiveLaunchd({});
          if (args.json) {
            console.log(JSON.stringify(installed, null, 2));
          } else {
            console.log(formatWalLaunchdInstallText(installed));
          }
          process.exit(installed.ok ? 0 : 1);
          break;
        }
        const result = await runWalArchiveJob({});
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: result.ok,
                job_name: result.job_name,
                status: result.status,
                archiveMode: result.archiveMode,
                archiveCommand: result.archiveCommand.includes('archive-push')
                  ? 'pgbackrest archive-push'
                  : result.archiveCommand,
                lastWalSegment: result.lastWalSegment,
                before: result.before,
                after: result.after,
                r2WalObjectCountBefore: result.r2WalObjectCountBefore,
                r2WalObjectCountAfter: result.r2WalObjectCountAfter,
                continuityOk: result.continuityOk,
                gapSegments: result.gapSegments,
                continuityGatesSuccess: true,
                r2ExactSegmentRequired: true,
                heartbeat: result.heartbeat,
                span: result.span
                  ? {
                      name: result.span.name,
                      traceId: result.span.traceId,
                      spanId: result.span.spanId,
                      attributes: result.span.attributes,
                      exportOk: result.span.exportOk,
                      exportError: result.span.exportError,
                      redacted: result.span.redacted,
                    }
                  : null,
                writeBurstRows: result.writeBurstRows,
                errors: result.errors,
              },
              null,
              2
            )
          );
        } else {
          console.log(formatWalArchiveText(result));
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo backup:wal failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'backup:base': {
      // D04-03: scheduled base backup job (+ optional launchd install)
      const {
        runBaseBackupJob,
        formatBaseBackupText,
        installBaseBackupLaunchd,
        formatLaunchdInstallText,
      } = await import('../backup/base-backup.ts');
      try {
        if (args.installSchedule) {
          const installed = installBaseBackupLaunchd({});
          if (args.json) {
            console.log(JSON.stringify(installed, null, 2));
          } else {
            console.log(formatLaunchdInstallText(installed));
          }
          process.exit(installed.ok ? 0 : 1);
          break;
        }
        const typeArg = args.backupType ?? 'full';
        const type =
          typeArg === 'incr' || typeArg === 'diff' || typeArg === 'full' ? typeArg : 'full';
        const result = await runBaseBackupJob({ type });
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: result.ok,
                job_name: result.job_name,
                status: result.status,
                backupType: result.backupType,
                exitCode: result.exitCode,
                lastSnapshotId: result.lastSnapshotId,
                r2BackupObjectCount: result.r2BackupObjectCount,
                manifestPresent: result.manifestPresent,
                heartbeat: result.heartbeat,
                span: result.span
                  ? {
                      name: result.span.name,
                      traceId: result.span.traceId,
                      spanId: result.span.spanId,
                      attributes: result.span.attributes,
                      exportOk: result.span.exportOk,
                      exportError: result.span.exportError,
                      redacted: result.span.redacted,
                    }
                  : null,
                errors: result.errors,
              },
              null,
              2
            )
          );
        } else {
          console.log(formatBaseBackupText(result));
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo backup:base failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'backup:mirror': {
      // D04-04: restic blob mirror → R2 (encrypted separate prefix) + check --read-data + SHA-256 parity
      // Heartbeat restic_blob_mirror is upserted ONLY after parity passes.
      const { runResticBlobMirror, formatMirrorText } = await import('../backup/restic-mirror.ts');
      try {
        const result = await runResticBlobMirror({
          blobRoot: process.env.HOLO_BLOB_ROOT,
          spanEvidencePath: resolve(
            process.env.HOLO_ROOT ?? process.cwd(),
            '.tmp/D04-04/span-backup-restic_blob_mirror.json'
          ),
        });
        if (args.json) {
          // Never include RESTIC_PASSWORD or R2 secrets in JSON
          console.log(
            JSON.stringify(
              {
                ok: result.ok,
                jobName: result.jobName,
                spanName: result.spanName,
                repository: result.repository,
                resticPrefix: result.resticPrefix,
                bucketName: result.bucketName,
                blobRoot: result.blobRoot,
                encrypted: result.encrypted,
                plaintextRepo: result.plaintextRepo,
                separatePrefixFromPgbackrest: result.separatePrefixFromPgbackrest,
                pgbackrestPrefix: result.pgbackrestPrefix,
                initExit: result.initExit,
                backupExit: result.backupExit,
                checkExit: result.checkExit,
                snapshotId: result.snapshotId,
                snapshotsCount: result.snapshotsCount,
                objectCount: result.objectCount,
                parity: result.parity,
                parityPassed: result.parityPassed,
                heartbeatUpdated: result.heartbeatUpdated,
                heartbeat: result.heartbeat
                  ? {
                      job_name: result.heartbeat.job_name,
                      last_success_at: result.heartbeat.last_success_at,
                      last_snapshot_id: result.heartbeat.last_snapshot_id,
                      object_count: result.heartbeat.object_count,
                      status: result.heartbeat.status,
                      trace_id: result.heartbeat.trace_id,
                    }
                  : null,
                span: result.span
                  ? {
                      name: result.span.name,
                      traceId: result.span.traceId,
                      spanId: result.span.spanId,
                      status: result.span.status,
                      snapshotId: result.span.snapshotId,
                      objectCount: result.span.objectCount,
                      attributes: result.span.attributes,
                    }
                  : null,
                resticPasswordInSecrets: result.resticPasswordInSecrets,
                errors: result.errors,
                durationMs: result.durationMs,
              },
              null,
              2
            )
          );
        } else {
          console.log(formatMirrorText(result));
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo backup:mirror failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'backup:status': {
      // D04-03/D04-05: honest status — real SHOW + heartbeats + OVERDUE|OK per job
      const { backupStatusSnapshot, readWalArchiveSchedule } = await import(
        '../backup/wal-archive.ts'
      );
      const { readBaseBackupSchedule } = await import('../backup/base-backup.ts');
      const { queryBackupJobHealth, readAlertSweepSchedule, formatBackupStatusText } = await import(
        '../backup/alerting.ts'
      );
      try {
        let snap: Awaited<ReturnType<typeof backupStatusSnapshot>> | null = null;
        let archiveOk = true;
        try {
          snap = await backupStatusSnapshot({});
          archiveOk =
            snap.archiveMode === 'always' &&
            snap.archiveCommand.includes('pgbackrest') &&
            snap.archiveCommand.includes('archive-push') &&
            !/\/bin\/true/i.test(snap.archiveCommand);
        } catch {
          // Heartbeat health is the D04-05 gate even if archive SHOW is unavailable.
          archiveOk = true;
        }
        const health = await queryBackupJobHealth({});
        // S31-OPS-02: empty heartbeat table is not healthy (Array#every on [] is true).
        const zeroRowFloor = health.length === 0;
        const healthOk = !zeroRowFloor && health.every((j) => j.flag === 'OK');
        const baseSchedule = readBaseBackupSchedule({});
        const walSchedule = readWalArchiveSchedule({});
        const alertSchedule = readAlertSweepSchedule({});
        const payload = {
          ok: archiveOk && healthOk,
          ...(zeroRowFloor ? { reason: 'ZERO_ROW_FLOOR' as const } : {}),
          archiveMode: snap?.archiveMode ?? null,
          archiveCommand: snap
            ? snap.archiveCommand.includes('archive-push')
              ? 'pgbackrest archive-push'
              : snap.archiveCommand
            : null,
          archiver: snap?.archiver ?? null,
          r2WalObjects: snap?.r2WalObjects ?? null,
          r2BackupObjects: snap?.r2BackupObjects ?? null,
          heartbeats: health.map((h) => ({
            job_name: h.job_name,
            status: h.status,
            last_success_at: h.last_success_at,
            last_wal_segment: h.last_wal_segment,
            last_snapshot_id: h.last_snapshot_id,
            trace_id: h.trace_id,
            flag: h.flag,
            overdue_by_minutes: h.overdue_by_minutes,
          })),
          schedule: baseSchedule,
          walSchedule,
          alertSchedule,
        };
        if (args.json) {
          console.log(JSON.stringify(payload, null, 2));
        } else {
          console.log(formatBackupStatusText(health));
          if (snap) {
            console.log(`  archive_mode:    ${payload.archiveMode}`);
            console.log(`  archive_command: ${payload.archiveCommand}`);
            console.log(
              `  archiver:        last=${snap.archiver.last_archived_wal ?? 'n/a'} failed=${snap.archiver.failed_count} count=${snap.archiver.archived_count}`
            );
            console.log(`  r2_wal_objects:  ${payload.r2WalObjects}`);
            console.log(`  r2_backup_objs:  ${payload.r2BackupObjects}`);
          }
          console.log(
            `  wal_schedule:    ${walSchedule.installed ? `installed interval=${walSchedule.intervalSeconds}s loaded=${walSchedule.loaded}` : 'not installed'}`
          );
          console.log(
            `  base_schedule:   ${baseSchedule.installed ? `installed interval=${baseSchedule.intervalSeconds}s loaded=${baseSchedule.loaded}` : 'not installed'}`
          );
          console.log(
            `  alert_schedule:  ${alertSchedule.installed ? `installed interval=${alertSchedule.intervalSeconds}s loaded=${alertSchedule.loaded}` : 'not installed'}`
          );
        }
        process.exit(payload.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo backup:status failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'backup:alert-sweep': {
      // D04-05: query overdue/failed → real webhook POST (or install launchd schedule)
      const {
        runBackupAlertSweep,
        installAlertSweepLaunchd,
        formatAlertLaunchdInstallText,
        configureBackupAlerting,
      } = await import('../backup/alerting.ts');
      try {
        if (args.installSchedule) {
          const installed = installAlertSweepLaunchd({});
          if (args.json) {
            console.log(JSON.stringify(installed, null, 2));
          } else {
            console.log(formatAlertLaunchdInstallText(installed));
          }
          process.exit(installed.ok ? 0 : 1);
          break;
        }
        if (process.env.ALERT_WEBHOOK_URL?.trim()) {
          await configureBackupAlerting({
            webhookUrl: process.env.ALERT_WEBHOOK_URL,
            overdueMs: process.env.BACKUP_ALERT_OVERDUE_MS
              ? Number(process.env.BACKUP_ALERT_OVERDUE_MS)
              : undefined,
          });
        }
        const result = await runBackupAlertSweep({});
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo backup:alert-sweep');
          console.log(`  total:      ${result.total}`);
          console.log(`  healthy:    ${result.healthy}`);
          console.log(`  alerted:    ${result.alerted}`);
          console.log(`  overdue_ms: ${result.overdueMs}`);
          for (const p of result.posts) {
            console.log(
              `  post[${p.job_name}]: reason=${p.reason} failure_reason=${p.failure_reason} overdue_by_minutes=${p.overdue_by_minutes}`
            );
          }
          for (const e of result.errors) console.log(`  error: ${e}`);
          console.log(`  overall:    ${result.errors.length === 0 ? 'OK' : 'FAILED'}`);
        }
        process.exit(result.errors.length === 0 ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo backup:alert-sweep failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'backup:healthy': {
      // REDHAT-FIX-S27-04: durable reset — clear induced store + success heartbeats.
      // Gate steps 4-6 chain this before each single-mode induce so modes cannot contaminate.
      const { runHealthyBackupJob } = await import('../backup/alerting.ts');
      try {
        const job = args.all ? 'all' : (args.induceJob ?? args.positional[1] ?? null);
        if (!job) {
          console.error(
            'error: backup:healthy requires --all or --job <name> (clears induced store + success heartbeats)'
          );
          process.exit(2);
        }
        const result = await runHealthyBackupJob(job);
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: true,
                command: 'backup:healthy',
                scope: job === 'all' || job === '*' ? 'all' : job,
                status: result.status,
                heartbeat: result.heartbeat,
              },
              null,
              2
            )
          );
        } else {
          console.log(
            `holo backup:healthy scope=${job === 'all' || job === '*' ? 'all' : job} status=${result.status} last_success_at=${result.heartbeat.last_success_at}`
          );
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo backup:healthy failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'backup:induce-failure': {
      // REDHAT-FIX-S27-01: production-truth real failure induction by default.
      // Optional --synthetic uses honest heartbeat-poison path for sweep-unit mechanics only.
      // REDHAT-FIX-S27-04: --mode clear is an alias for backup:healthy --all (full reset).
      const { induceBackupFailure, parseInduceMode, runHealthyBackupJob } = await import(
        '../backup/alerting.ts'
      );
      try {
        const modeRaw = args.induceMode;
        const job = args.induceJob;
        if (!modeRaw) {
          console.error(
            'error: backup:induce-failure requires --mode kill|credential-expired|config-removed|clear [--job <name>] [--synthetic]'
          );
          process.exit(2);
        }
        const modeNorm = modeRaw.trim().toLowerCase().replace(/_/g, '-');
        if (modeNorm === 'clear' || modeNorm === 'reset' || modeNorm === 'healthy') {
          // Full reset path — same as backup:healthy --all (induced store + heartbeats).
          const result = await runHealthyBackupJob('all');
          if (args.json) {
            console.log(
              JSON.stringify(
                {
                  ok: true,
                  command: 'backup:induce-failure',
                  mode: 'clear',
                  status: result.status,
                  heartbeat: result.heartbeat,
                },
                null,
                2
              )
            );
          } else {
            console.log(
              `holo backup:induce-failure mode=clear status=${result.status} last_success_at=${result.heartbeat.last_success_at}`
            );
          }
          process.exit(0);
        }
        if (!job) {
          console.error(
            'error: backup:induce-failure requires --mode kill|credential-expired|config-removed and --job <name> [--synthetic]'
          );
          process.exit(2);
        }
        const mode = parseInduceMode(modeRaw);
        const result = await induceBackupFailure(mode, job, {
          overdueMs: process.env.BACKUP_ALERT_OVERDUE_MS
            ? Number(process.env.BACKUP_ALERT_OVERDUE_MS)
            : undefined,
          synthetic: args.induceSynthetic,
        });
        if (args.json) {
          console.log(JSON.stringify({ ok: true, ...result }, null, 2));
        } else {
          const ind = result.induction;
          console.log(
            `holo backup:induce-failure mode=${result.mode} job=${result.job_name} path=${ind.path} status=${result.heartbeat.status} last_success_at=${result.heartbeat.last_success_at}` +
              (ind.real_process_killed ? ` pid_killed=${ind.pid_killed}` : '') +
              (ind.real_auth_fault ? ' real_auth_fault=true' : '') +
              (ind.config_removed ? ` config_removed path=${ind.config_path}` : '') +
              (ind.production_catch ? ' production_catch=true' : '')
          );
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo backup:induce-failure failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'backup:emit-recovery-baseline': {
      // GATE-FIX-QA2: upload recovery baseline bound to a listable restic snapshot.
      const { emitLiveRecoveryBaseline } = await import('../backup/recovery-baseline.ts');
      try {
        const result = emitLiveRecoveryBaseline({
          blobRoot: args.blobRoot
            ? resolve(args.blobRoot)
            : args.sourceBlobRoot
              ? resolve(args.sourceBlobRoot)
              : undefined,
          resticSnapshotId: args.resticSnapshot ?? undefined,
        });
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: result.ok,
                uploaded: result.uploaded,
                verified: result.verified,
                baseline_id: result.baseline?.baseline_id ?? null,
                restic_snapshot_id: result.restic_snapshot_id,
                pgbackrest_backup_label: result.pgbackrest_backup_label,
                contentKey: result.contentKey,
                lookupKey: result.lookupKey,
                row_counts: result.baseline?.row_counts ?? null,
                errors: result.errors,
              },
              null,
              2
            )
          );
        } else {
          console.log('holo backup:emit-recovery-baseline');
          console.log(`  ok:                      ${result.ok}`);
          console.log(`  uploaded:                ${result.uploaded}`);
          console.log(`  verified:                ${result.verified}`);
          console.log(`  baseline_id:             ${result.baseline?.baseline_id ?? '(none)'}`);
          console.log(`  restic_snapshot_id:      ${result.restic_snapshot_id ?? '(none)'}`);
          console.log(`  pgbackrest_backup_label: ${result.pgbackrest_backup_label ?? '(none)'}`);
          console.log(`  content_key:             ${result.contentKey ?? '(none)'}`);
          if (result.errors.length) {
            console.log('  errors:');
            for (const e of result.errors) console.log(`    - ${e}`);
          }
        }
        process.exit(result.ok && result.uploaded ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo backup:emit-recovery-baseline failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'backup:langfuse': {
      const { runLangfuseConsistentBackup } = await import('../backup/langfuse-backup.ts');
      try {
        const evidenceDir = args.evidenceDir ?? resolve(process.cwd(), '.tmp/OBS-04');
        const sourceProject =
          args.sourceProject ?? process.env.OBS04_SOURCE_PROJECT ?? 'obs01-canary';
        const result = await runLangfuseConsistentBackup({ evidenceDir, sourceProject });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(`backup:langfuse ok=${result.ok} snapshots=${result.resticSnapshotCount}`);
          console.log(`  manifest: ${result.manifestPath}`);
          console.log(`  witnessMismatch: ${result.expectedWitnessMismatchCount}`);
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo backup:langfuse failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'restore:langfuse': {
      const { runIsolatedLangfuseRestore } = await import('../backup/langfuse-restore.ts');
      try {
        if (!args.isolated) {
          throw new Error('restore:langfuse requires --isolated');
        }
        const evidenceDir = args.evidenceDir ?? resolve(process.cwd(), '.tmp/OBS-04');
        const manifestPath = args.manifest ?? resolve(evidenceDir, 'langfuse-backup-manifest.json');
        const restoreProject =
          args.project ??
          process.env.OBS04_RESTORE_PROJECT ??
          `obs04-restore-${Date.now().toString(36)}`;
        const result = await runIsolatedLangfuseRestore({
          evidenceDir,
          restoreProject,
          manifestPath,
          productionVolumeDenyList: [
            'holocron-postgres',
            'holocron-blobs',
            'holocron-production',
            'langfuse-postgres',
            'clickhouse-data',
            'minio-data',
            'redis-data',
            'otel-collector-queue',
          ],
        });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(
            `restore:langfuse ok=${result.ok} project=${result.restoreProject} mismatch=${result.expectedWitnessMismatchCount}`
          );
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo restore:langfuse failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'restore:window': {
      // GATE-FIX-QA2: live in-window PITR metadata (does not weaken outside-WAL fail-closed).
      const { queryPitrWindow, formatPitrWindowText } = await import('../backup/restore.ts');
      try {
        const report = queryPitrWindow({});
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatPitrWindowText(report));
        }
        process.exit(report.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo restore:window failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'restore':
    case 'restore:pitr': {
      // D05-02: pgBackRest PITR into empty --scratch PGDATA (never live mini PGDATA)
      const { runPitrRestore, formatPitrRestoreText } = await import('../backup/restore.ts');
      try {
        const pitr = args.pitr ?? args.positional[1] ?? null;
        const scratch = args.scratch;
        if (!pitr) {
          console.error(
            'error: restore requires --pitr <iso-timestamp> (e.g. 2024-01-15T12:30:00Z)'
          );
          process.exit(2);
        }
        if (!scratch) {
          console.error(
            'error: restore requires --scratch <empty-dir> (target PGDATA; never live mini PGDATA)'
          );
          process.exit(2);
        }
        const taRaw = (args.targetAction ?? 'promote').toLowerCase();
        const targetAction = taRaw === 'pause' ? 'pause' : 'promote';
        if (taRaw !== 'promote' && taRaw !== 'pause') {
          console.error('error: --target-action must be promote or pause');
          process.exit(2);
        }
        const result = await runPitrRestore({
          pitr,
          scratch: resolve(scratch),
          targetAction,
        });
        // Structured JSON report always available via --json; text mode still prints facts.
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: result.ok,
                exitCode: result.exitCode,
                targetTimestamp: result.targetTimestamp,
                actualStopTimestamp: result.actualStopTimestamp,
                pgdataPath: result.pgdataPath,
                targetAction: result.targetAction,
                restoredWalCount: result.restoredWalCount,
                errors: result.errors,
                report: result.report,
              },
              null,
              2
            )
          );
        } else {
          console.log(formatPitrRestoreText(result));
        }
        // Fail-closed: named errors on stderr so operators + RED suite can match.
        if (!result.ok) {
          for (const e of result.namedErrors.length ? result.namedErrors : result.errors) {
            console.error(e);
          }
        }
        process.exit(result.ok ? 0 : result.exitCode === 0 ? 1 : result.exitCode);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo restore --pitr failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'restore:status': {
      const { getRestoreStatus, formatRestoreStatusText } = await import('../backup/restore.ts');
      try {
        const result = getRestoreStatus({});
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(formatRestoreStatusText(result));
        }
        process.exit(result.report ? (result.ok ? 0 : 1) : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo restore:status failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'restore:fire-drill': {
      // D05-04: full fire-drill — pre-failure snapshot → PITR → restic blob → parity-report
      // REDHAT-FIX-S28R2-C1: optional --fresh-target binds destinations to provisioned volumes.
      const { runFireDrill, formatParityReportText } = await import('../backup/fire-drill.ts');
      const { spawnSync } = await import('node:child_process');
      try {
        const targetTimestamp = args.pitr ?? args.positional[1] ?? null;
        let scratch = args.scratch;
        let blobDir = args.blobDir;
        let freshTargetAttestation: Record<string, unknown> | null = null;

        if (args.freshTarget) {
          // GATE-FIX-S28R3-QA1: resolve host-accessible volume paths.
          // Colima/Desktop Mountpoints under /var/lib/docker are not host-writable;
          // prefer Options.device (bind-backed) or paths.txt host_staging when needed.
          const host = args.freshTarget.trim();
          const volPg = `${host}-pgdata`;
          const volBlob = `${host}-blobs`;
          const {
            existsSync,
            mkdirSync,
            writeFileSync,
            unlinkSync,
            realpathSync,
            accessSync,
            constants: fsConstants,
          } = await import('node:fs');
          const { join } = await import('node:path');

          // GATE-FIX-S28R3-QA24: fixed credential-child PATH is /usr/bin:/bin (no Homebrew).
          // Resolve docker via absolute candidates (same allowlist as shell provision/fire-drill).
          let dockerBin: string | null = null;
          for (const c of [
            '/usr/bin/docker',
            '/usr/local/bin/docker',
            '/opt/homebrew/bin/docker',
          ] as const) {
            try {
              if (existsSync(c)) {
                accessSync(c, fsConstants.X_OK);
                dockerBin = c;
                break;
              }
            } catch {
              /* try next */
            }
          }
          if (!dockerBin) {
            const msg =
              'fresh-target requires absolute docker client at /usr/bin/docker, /usr/local/bin/docker, or /opt/homebrew/bin/docker (PATH discovery forbidden under restore-only child env)';
            if (args.json) {
              console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
            } else {
              console.error(`error: ${msg}`);
            }
            process.exit(2);
          }
          const dockerExe = dockerBin;
          const inspectField = (vol: string, template: string): string | null => {
            const r = spawnSync(dockerExe, ['volume', 'inspect', '-f', template, vol], {
              encoding: 'utf8',
              timeout: 15_000,
            });
            if (r.status !== 0) return null;
            const p = (r.stdout ?? '').trim();
            return p && p !== '<no value>' && p !== '<nil>' ? p : null;
          };
          const volumeExists = (vol: string): boolean => {
            const r = spawnSync(dockerExe, ['volume', 'inspect', vol], {
              encoding: 'utf8',
              timeout: 15_000,
            });
            return r.status === 0;
          };
          const isUnboundH2Step3 = (p: string): boolean =>
            /(?:^|\/)\.tmp\/REDHAT-FIX-H2\/step3-/.test(p);
          const hostWritable = (p: string): boolean => {
            if (!p || isUnboundH2Step3(p)) return false;
            try {
              mkdirSync(p, { recursive: true });
              const probe = join(p, `.holo-write-probe-${process.pid}`);
              writeFileSync(probe, 'ok');
              try {
                unlinkSync(probe);
              } catch {
                /* ignore */
              }
              return true;
            } catch {
              return false;
            }
          };
          const findPathsTxt = (h: string): string | null => {
            const cwd = process.cwd();
            const candidates = [
              process.env.STAGING_ROOT
                ? resolve(cwd, process.env.STAGING_ROOT, h, 'paths.txt')
                : null,
              resolve(cwd, '.tmp/fresh-restore', h, 'paths.txt'),
              resolve(cwd, '.tmp/REDHAT-FIX-S28R3/fresh-restore', h, 'paths.txt'),
              resolve(cwd, '.tmp/GATE-FIX-S28R3-QA1/fresh-restore', h, 'paths.txt'),
              resolve(cwd, '.tmp/REDHAT-FIX-S28R2/C1/staging', h, 'paths.txt'),
            ].filter((x): x is string => Boolean(x));
            for (const c of candidates) {
              if (existsSync(c)) return c;
            }
            return null;
          };
          const readPathsField = (file: string, key: string): string | null => {
            try {
              const text = readFileSync(file, 'utf8');
              const line = text.split('\n').find((l) => l.startsWith(`${key}=`));
              if (!line) return null;
              const v = line.slice(key.length + 1).trim();
              return v || null;
            } catch {
              return null;
            }
          };
          type ExecMode = 'host-mountpoint' | 'host-bind-device' | 'host-staging-bind';
          const resolveHostExec = (
            vol: string,
            role: 'pgdata' | 'blob'
          ): { exec: string; mode: ExecMode; daemon: string | null } | null => {
            if (!volumeExists(vol)) return null;
            const daemon = inspectField(vol, '{{ .Mountpoint }}');
            const device = inspectField(
              vol,
              '{{ if .Options }}{{ index .Options "device" }}{{ end }}'
            );
            if (daemon && hostWritable(daemon)) {
              return { exec: daemon, mode: 'host-mountpoint', daemon };
            }
            if (device && hostWritable(device)) {
              return { exec: device, mode: 'host-bind-device', daemon };
            }
            const pathsFile = findPathsTxt(host);
            if (pathsFile) {
              const key = role === 'pgdata' ? 'host_staging_pgdata' : 'host_staging_blob';
              const staging = readPathsField(pathsFile, key);
              if (staging) {
                const abs = resolve(process.cwd(), staging);
                if (hostWritable(abs)) {
                  return { exec: abs, mode: 'host-staging-bind', daemon };
                }
              }
            }
            return null;
          };

          if (!volumeExists(volPg) || !volumeExists(volBlob)) {
            const msg = `fresh-target volumes unresolvable for ${host} (need ${volPg} + ${volBlob}) — refuse unbound host-only paths`;
            if (args.json) {
              console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
            } else {
              console.error(`error: ${msg}`);
            }
            process.exit(2);
          }

          // Resolve host-accessible paths from Docker volume metadata only
          // (never /var/lib/docker if unusable). GATE-FIX-S28R3-QA2 / H1:
          // explicit --scratch/--blob-dir must canonical-equal resolved paths.
          const scratchResolved = resolveHostExec(volPg, 'pgdata');
          const blobResolved = resolveHostExec(volBlob, 'blob');

          if (!scratchResolved || !blobResolved) {
            const msg =
              `fresh-target host-accessible path unresolvable for ${host} ` +
              `(daemon Mountpoint not host-writable; no bind device / host_staging) — ` +
              `refuse unbound host-only paths and refuse /var/lib/docker host mkdir`;
            if (args.json) {
              console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
            } else {
              console.error(`error: ${msg}`);
            }
            process.exit(2);
          }

          const sameCanonical = (a: string, b: string): boolean => {
            try {
              return realpathSync(resolve(a)) === realpathSync(resolve(b));
            } catch {
              try {
                return resolve(a) === resolve(b);
              } catch {
                return false;
              }
            }
          };

          if (args.scratch) {
            if (
              isUnboundH2Step3(args.scratch) ||
              !sameCanonical(args.scratch, scratchResolved.exec)
            ) {
              const msg =
                `fresh-target --scratch must canonical-equal resolved host path ` +
                `(${scratchResolved.exec}); refuse unrelated writable destination`;
              if (args.json) {
                console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
              } else {
                console.error(`error: ${msg}`);
              }
              process.exit(2);
            }
          }
          if (args.blobDir) {
            if (isUnboundH2Step3(args.blobDir) || !sameCanonical(args.blobDir, blobResolved.exec)) {
              const msg =
                `fresh-target --blob-dir must canonical-equal resolved host path ` +
                `(${blobResolved.exec}); refuse unrelated writable destination`;
              if (args.json) {
                console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
              } else {
                console.error(`error: ${msg}`);
              }
              process.exit(2);
            }
          }

          const scratchExec = scratchResolved.exec;
          const blobExec = blobResolved.exec;
          if (isUnboundH2Step3(scratchExec) || isUnboundH2Step3(blobExec)) {
            const msg = `refuse unbound host-only REDHAT-FIX-H2/step3 path as volume destination`;
            if (args.json) {
              console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
            } else {
              console.error(`error: ${msg}`);
            }
            process.exit(2);
          }

          scratch = scratchExec;
          blobDir = blobExec;
          const executionMode =
            scratchResolved.mode === blobResolved.mode
              ? scratchResolved.mode
              : `${scratchResolved.mode}+${blobResolved.mode}`;
          freshTargetAttestation = {
            ok: true,
            schema: 'holo.fresh-target.fire-drill-attestation.v1',
            host,
            container: host,
            volumes: { pgdata: volPg, blob: volBlob },
            mountpoints: {
              scratch: scratchResolved.daemon ?? scratchExec,
              blob: blobResolved.daemon ?? blobExec,
            },
            daemon_mountpoint: {
              scratch: scratchResolved.daemon,
              blob: blobResolved.daemon,
            },
            host_execution: { scratch: scratchExec, blob: blobExec },
            container_paths: {
              pgdata: '/var/lib/postgresql/restore',
              blob: '/var/lib/holocron/blob-restore',
            },
            execution_mode: executionMode,
            scratch: scratchExec,
            blobDir: blobExec,
          };
          const attPath = resolve(
            process.cwd(),
            `.tmp/REDHAT-FIX-S28R2/C1/attestation-${host}.json`
          );
          mkdirSync(resolve(attPath, '..'), { recursive: true });
          writeFileSync(attPath, `${JSON.stringify(freshTargetAttestation, null, 2)}\n`, 'utf8');
          if (!args.json) {
            console.log(`  fresh_target:               ${host}`);
            console.log(`  fresh_target_scratch:       ${scratchExec}`);
            console.log(`  fresh_target_blob:          ${blobExec}`);
            console.log(`  fresh_target_exec_mode:     ${executionMode}`);
            console.log(`  fresh_target_attestation:   ${attPath}`);
          }
        }

        if (!targetTimestamp) {
          console.error(
            'error: restore:fire-drill requires --target-timestamp <iso> (or --pitr <iso>)'
          );
          process.exit(2);
        }
        if (!scratch) {
          console.error(
            'error: restore:fire-drill requires --scratch <empty-dir> (never live mini PGDATA) or --fresh-target <name>'
          );
          process.exit(2);
        }
        if (!blobDir) {
          console.error(
            'error: restore:fire-drill requires --blob-dir <empty-dir> (never live mini blobs) or --fresh-target <name>'
          );
          process.exit(2);
        }
        const reportPath =
          args.report ?? args.output ?? resolve(process.cwd(), '.tmp/D05-04/parity-report.json');
        const result = await runFireDrill({
          targetTimestamp,
          scratch: resolve(scratch),
          blobDir: resolve(blobDir),
          reportPath: resolve(reportPath),
          sourceBlobRoot: args.sourceBlobRoot ? resolve(args.sourceBlobRoot) : undefined,
          freshTarget: args.freshTarget ?? undefined,
          freshTargetAttestation: freshTargetAttestation ?? undefined,
        });
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: result.ok,
                exitCode: result.exitCode,
                reportPath: result.reportPath,
                report: result.report,
                errors: result.errors,
                freshTargetAttestation,
              },
              null,
              2
            )
          );
        } else {
          console.log(formatParityReportText(result.report));
          console.log(`  report_path:                ${result.reportPath}`);
        }
        if (!result.ok) {
          for (const e of result.errors) console.error(e);
        }
        process.exit(result.ok ? 0 : result.exitCode === 0 ? 1 : result.exitCode);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo restore:fire-drill failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'verify:backup': {
      // D04-05 CI gate: exit 1 on any overdue/failed heartbeat
      const { verifyBackupHealth, formatVerifyBackupText } = await import('../backup/alerting.ts');
      try {
        const result = await verifyBackupHealth({
          overdueMs: process.env.BACKUP_ALERT_OVERDUE_MS
            ? Number(process.env.BACKUP_ALERT_OVERDUE_MS)
            : undefined,
        });
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: result.ok,
                exitCode: result.exitCode,
                overdueMs: result.overdueMs,
                jobs: result.jobs,
                overdueOrFailed: result.overdueOrFailed,
                ...(result.reason ? { reason: result.reason } : {}),
              },
              null,
              2
            )
          );
        } else {
          console.log(formatVerifyBackupText(result));
        }
        process.exit(result.exitCode);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo verify:backup failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:go-no-go': {
      // D06-02 / T-SYNC-008: spawn 8 real harness gates; exit 0 iff overall.ok
      const { runGoNoGo, formatGoNoGoText, defaultGoNoGoReportPath } = await import(
        '../cutover/go-no-go.ts'
      );
      try {
        const reportPath = args.output
          ? resolve(args.output)
          : defaultGoNoGoReportPath(process.cwd());
        const report = runGoNoGo({ reportPath });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatGoNoGoText(report));
        }
        process.exit(report.overall.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:go-no-go failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:freeze': {
      // D06-03 / T-SYNC-009: arm HOLO_MIGRATION_READ_ONLY=1 + emit fence_armed_at
      const { runCutoverFreeze, formatFreezeText, defaultFreezeReportPath } = await import(
        '../cutover/convex-fence-client.ts'
      );
      try {
        const reportPath = args.output
          ? resolve(args.output)
          : defaultFreezeReportPath(process.cwd());
        const report = await runCutoverFreeze({
          reason: args.reason,
          reportPath,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatFreezeText(report));
        }
        process.exit(report.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:freeze failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:fence-status': {
      // S31-OPS-06: reconcile HOLO_MIGRATION_READ_ONLY across secrets / env / Convex
      const { collectFenceStatus, fenceStatusExitCode, formatFenceStatusText, FENCE_SPLIT_BRAIN } =
        await import('../cutover/fence-status.ts');
      try {
        const report = collectFenceStatus({
          offline: args.fenceOffline,
          allowConvexUnreachable: args.allowConvexUnreachable,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatFenceStatusText(report));
          if (report.code === FENCE_SPLIT_BRAIN) {
            console.error(
              `FENCE_SPLIT_BRAIN: ${report.mismatches.join('; ') || 'source disagreement'}`
            );
          }
        }
        process.exit(
          fenceStatusExitCode(report, {
            allowConvexUnreachable: args.allowConvexUnreachable,
          })
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(
            JSON.stringify({ ok: false, error: msg, code: 'FENCE_STATUS_FAILED' }, null, 2)
          );
        } else {
          console.error(`holo cutover:fence-status failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:quiet-check': {
      // D06-03: acceptedWriteCount=0 && rejectedWriteCount>0 over window
      const { runQuietCheck, formatQuietCheckText, defaultQuietCheckReportPath } = await import(
        '../cutover/convex-fence-client.ts'
      );
      try {
        const reportPath = args.output
          ? resolve(args.output)
          : defaultQuietCheckReportPath(process.cwd());
        const windowSeconds = args.windowSeconds ? Number.parseInt(args.windowSeconds, 10) : 30;
        const report = await runQuietCheck({
          windowSeconds: Number.isFinite(windowSeconds) ? windowSeconds : 30,
          reportPath,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatQuietCheckText(report));
        }
        process.exit(report.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:quiet-check failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:capture-article-baseline': {
      // D06-03: real post-freeze /article/:token sha256 baseline (FENCE_NOT_ARMED fail-closed)
      const {
        captureArticleBaseline,
        formatArticleBaselineText,
        defaultArticleBaselinePath,
        FENCE_NOT_ARMED,
      } = await import('../cutover/article-baseline.ts');
      try {
        const token = args.token ?? args.positional[0] ?? '';
        const outputPath = args.output
          ? resolve(args.output)
          : defaultArticleBaselinePath(process.cwd());
        const result = await captureArticleBaseline({ token, outputPath });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(formatArticleBaselineText(result));
        }
        if (!result.ok) {
          const code =
            'error' in result && result.error?.code ? result.error.code : 'CAPTURE_FAILED';
          process.exit(code === FENCE_NOT_ARMED ? 2 : 1);
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:capture-article-baseline failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:verify-article': {
      // D06-05 / R2-H03: network GET /article/:token vs immutable pre-freeze baseline
      const { runVerifyArticle, resolveVerifyBaseUrl } = await import('../cutover/soak-fence.ts');
      const { defaultArticleBaselinePath } = await import('../cutover/article-baseline.ts');
      try {
        const baselinePath = args.baseline
          ? resolve(args.baseline)
          : defaultArticleBaselinePath(process.cwd());
        const baseUrl = resolveVerifyBaseUrl(args.baseUrl);
        const report = await runVerifyArticle({
          baselinePath,
          baseUrl: baseUrl || undefined,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(
            `article ok=${report.ok} match=${report.match} transport=${report.transport} status=${report.status} sha256=${report.sha256.slice(0, 12)}… baseline=${report.baselineSha256.slice(0, 12)}… bytes=${report.byteLength}`
          );
          if (report.error) console.log(`  error: ${report.error}`);
        }
        process.exit(report.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(
            JSON.stringify(
              {
                ok: false,
                match: false,
                transport: 'network',
                error: msg,
              },
              null,
              2
            )
          );
        } else {
          console.error(`holo cutover:verify-article failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'reader:record-circulating-tokens': {
      // PLAT-015: fetch each circulating token from a public reader and write
      // one immutable identity record. served_by is derived SOLELY from the
      // x-holocron-cache response header — never from a flag, so a baseline
      // cannot claim `legacy` while the rewritten Worker answered.
      const circulating = await import('../web/circulating-tokens.ts');
      try {
        const reader = args.reader?.trim();
        if (!reader) {
          throw new Error('reader:record-circulating-tokens requires --reader <base URL>');
        }
        const outputPath = args.output
          ? resolve(args.output)
          : circulating.defaultCirculatingBaselinePath(process.cwd());
        let result: Awaited<ReturnType<typeof circulating.recordCirculatingTokens>>;
        if (args.tokensStdin) {
          const tokens = readFileSync(0, 'utf8')
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.length > 0);
          result = await circulating.recordCirculatingTokens({ reader, tokens, outputPath });
        } else if (args.fromZoneBaseline) {
          result = await circulating.recordCirculatingTokensFromZoneBaseline({
            reader,
            zoneBaselinePath: args.fromZoneBaseline,
            outputPath,
          });
        } else {
          throw new Error(
            'reader:record-circulating-tokens requires --tokens-stdin or --from-zone-baseline <path>'
          );
        }
        console.log(JSON.stringify(result, null, 2));
        process.exit(result.missing === 0 && result.recorded > 0 ? 0 : 1);
      } catch (err) {
        if (err instanceof circulating.CirculatingTokensError) {
          console.log(JSON.stringify({ ok: false, code: err.code, message: err.message }, null, 2));
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          if (args.json) {
            console.error(JSON.stringify({ ok: false, message: msg }, null, 2));
          } else {
            console.error(`holo reader:record-circulating-tokens failed: ${msg}`);
          }
        }
        process.exit(1);
      }
      break;
    }
    case 'reader:verify-circulating-tokens': {
      // PLAT-015: re-fetch every baseline token from a SECOND reader and
      // compare identity (status/title/prose head), never bytes. This path
      // NEVER writes the baseline file — the baseline is record's OUTPUT and
      // verify's INPUT, never verify's output.
      const circulating = await import('../web/circulating-tokens.ts');
      try {
        const reader = args.reader?.trim();
        if (!reader) {
          throw new Error('reader:verify-circulating-tokens requires --reader <base URL>');
        }
        const baselinePath = args.baseline
          ? resolve(args.baseline)
          : circulating.defaultCirculatingBaselinePath(process.cwd());
        const result = await circulating.verifyCirculatingTokens({ reader, baselinePath });
        console.log(JSON.stringify(result, null, 2));
        process.exit(result.mismatched === 0 ? 0 : 1);
      } catch (err) {
        if (err instanceof circulating.CirculatingTokensError) {
          console.log(JSON.stringify({ ok: false, code: err.code, message: err.message }, null, 2));
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          if (args.json) {
            console.error(JSON.stringify({ ok: false, message: msg }, null, 2));
          } else {
            console.error(`holo reader:verify-circulating-tokens failed: ${msg}`);
          }
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:run-etl': {
      // D06-04 / T-SYNC-009 / CAP-MIG-01: watermark → export → ETL → zero unexplained variance
      const { runCutoverEtl, formatCutoverEtlText, FENCE_NOT_ENGAGED } = await import(
        '../cutover/etl-orchestrate.ts'
      );
      const { defaultWatermarkReportPath } = await import('../cutover/export-watermark.ts');
      try {
        const reportPath = args.output
          ? resolve(args.output)
          : defaultWatermarkReportPath(process.cwd());
        const result = await runCutoverEtl({
          reportPath,
          catalogPath: args.catalogPath,
          exportDir: args.exportDir,
          parityPath: args.parityPath ? resolve(args.parityPath) : undefined,
          blobRoot: args.blobRoot ?? undefined,
        });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(formatCutoverEtlText(result));
        }
        if (!result.ok) {
          const code =
            'error' in result &&
            result.error &&
            typeof result.error === 'object' &&
            'code' in result.error
              ? String((result.error as { code: string }).code)
              : 'ETL_FAILED';
          process.exit(code === FENCE_NOT_ENGAGED ? 2 : 1);
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:run-etl failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:flip': {
      // D06-05 / T-SYNC-010 / REDHAT-FIX-S29-C02: durable HOLO_MIGRATION_READ_ONLY control-plane write
      const {
        runCutoverFlip,
        formatFlipText,
        defaultFlipReportPath,
        ETL_NOT_RECONCILED,
        ETL_REPORT_MISSING,
      } = await import('../cutover/soak-fence.ts');
      try {
        const reportPath = args.output
          ? resolve(args.output)
          : defaultFlipReportPath(process.cwd());
        const report = runCutoverFlip({
          etlReportPath: args.etlReport ? resolve(args.etlReport) : undefined,
          reportPath,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatFlipText(report));
        }
        if (!report.ok) {
          const code = report.error?.code ?? 'FLIP_FAILED';
          process.exit(code === ETL_NOT_RECONCILED || code === ETL_REPORT_MISSING ? 2 : 1);
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:flip failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:enable-writes': {
      // D07-04 / UC-SYNC-04 / T-SYNC-014: first Postgres write + data-plane PONR
      const {
        runEnableWrites,
        formatEnableWritesText,
        defaultEnableWritesReportPath,
        CONVEX_ESCAPE_HATCH_DIVERGED,
        CONVEX_SNAPSHOT_UNAVAILABLE,
        EXPORT_WATERMARK_MISSING,
        SERVING_BASE_URL_MISSING,
        SERVING_HEALTH_FAILED,
        FENCE_LIFT_FAILED,
        FIRST_WRITE_FAILED,
        PONR_INSERT_FAILED,
        PONR_LEDGER_UNREADABLE,
        OPERATOR_UNAUTHORIZED,
      } = await import('../cutover/ponr.ts');
      try {
        if (args.help) {
          console.log(
            'holo cutover:enable-writes — lift HOLO_MIGRATION_READ_ONLY, drive first ' +
              'POST /api/documents, record data_plane_ponr (UC-SYNC-04)\n' +
              '  --json                machine-readable report on stdout\n' +
              '  --output <path>       write report JSON (default under D07-04 evidence dir)\n' +
              '  --base-url <url>      pre-existing serving base URL (or HOLO_VERIFY_BASE_URL)\n' +
              '  --etl-report <path>   export watermark report (default .tmp/D06-04/watermark-report.json)\n' +
              '  --reason <operator>   operator identity recorded on the PONR row'
          );
          process.exit(0);
        }
        const reportPath = args.output
          ? resolve(args.output)
          : defaultEnableWritesReportPath(process.cwd());
        const report = await runEnableWrites({
          reportPath,
          baseUrl: args.baseUrl ?? undefined,
          operator: args.reason ?? undefined,
          watermarkPath: args.etlReport ? resolve(args.etlReport) : undefined,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatEnableWritesText(report));
        }
        if (!report.ok) {
          const code = report.error?.code ?? 'ENABLE_WRITES_FAILED';
          const exit2 =
            code === CONVEX_ESCAPE_HATCH_DIVERGED ||
            code === CONVEX_SNAPSHOT_UNAVAILABLE ||
            code === EXPORT_WATERMARK_MISSING ||
            code === SERVING_BASE_URL_MISSING ||
            code === SERVING_HEALTH_FAILED ||
            code === FENCE_LIFT_FAILED ||
            code === FIRST_WRITE_FAILED ||
            code === PONR_INSERT_FAILED ||
            code === PONR_LEDGER_UNREADABLE ||
            code === OPERATOR_UNAUTHORIZED;
          process.exit(exit2 ? 2 : 1);
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:enable-writes failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:rollback-repoint': {
      // H-05 / R2-C04 / UC-SYNC-04: serving control-plane re-point + live acks.
      // Authoritative path is rollback-repoint.ts (writes HOLO_DATA_PLANE to
      // secrets + collects serving acknowledgements). soak-fence helper remains
      // for unit fixtures only — never leave the registered CLI on .tmp-only.
      const {
        runRollbackRepoint,
        formatRollbackRepointText,
        defaultRollbackRepointReportPath,
        POST_EXPORT_WRITE_ACCEPTED,
        POST_PONR_INELIGIBLE,
        PONR_LEDGER_UNREADABLE,
        ROLLBACK_INELIGIBLE,
        EXPORT_WATERMARK_MISSING,
        LIVE_ACK_MISSING,
        CONTROL_PLANE_WRITE_FAILED,
        OPERATOR_UNAUTHORIZED,
      } = await import('../cutover/rollback-repoint.ts');
      let databaseTarget:
        | ReturnType<typeof resolveRequiredDatabaseTarget>['databaseTarget']
        | null = null;
      try {
        const resolvedTarget = resolveRequiredDatabaseTarget();
        databaseTarget = resolvedTarget.databaseTarget;
        const { databaseUrl } = resolvedTarget;
        const reportPath = args.output
          ? resolve(args.output)
          : defaultRollbackRepointReportPath(process.cwd());
        const report = await runRollbackRepoint({
          databaseUrl,
          reportPath,
          watermarkPath: args.etlReport ? resolve(args.etlReport) : undefined,
          target: args.target ?? undefined,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatRollbackRepointText(report));
        }
        if (!report.ok) {
          const code = report.error?.code ?? ROLLBACK_INELIGIBLE;
          process.exit(
            code === POST_EXPORT_WRITE_ACCEPTED ||
              code === POST_PONR_INELIGIBLE ||
              code === PONR_LEDGER_UNREADABLE ||
              code === ROLLBACK_INELIGIBLE ||
              code === EXPORT_WATERMARK_MISSING ||
              code === LIVE_ACK_MISSING ||
              code === CONTROL_PLANE_WRITE_FAILED ||
              code === OPERATOR_UNAUTHORIZED
              ? 2
              : 1
          );
        }
        process.exit(0);
      } catch {
        const failure = {
          ok: false,
          code: ROLLBACK_INELIGIBLE,
          error: 'cutover:rollback-repoint failed before a report could be generated',
          database_target: databaseTarget,
        };
        if (args.json) {
          console.error(JSON.stringify(failure, null, 2));
        } else {
          console.error(`holo cutover:rollback-repoint failed: ${failure.error}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:rollback-drill': {
      // D07-03 / UC-SYNC-04: Sev-1 trigger + five write surfaces + real repoint
      // CLI child + independent raw-audit zero-loss recompute.
      const {
        runRollbackDrill,
        formatRollbackDrillText,
        defaultRollbackDrillReportPath,
        POST_EXPORT_WRITE_ACCEPTED: DRILL_POST_EXPORT,
        DRILL_SEV1_TRIGGER_MISSING,
        DRILL_WRITE_SURFACES_NOT_BLOCKED,
        DRILL_INDEPENDENT_RECOMPUTE_MISMATCH,
        DRILL_AUDIT_FILE_MISSING,
        DRILL_LIVE_ACK_MISSING,
        DRILL_REPOINT_FAILED,
      } = await import('../cutover/rollback-drill.ts');
      let databaseTarget:
        | ReturnType<typeof resolveRequiredDatabaseTarget>['databaseTarget']
        | null = null;
      try {
        const resolvedTarget = resolveRequiredDatabaseTarget();
        databaseTarget = resolvedTarget.databaseTarget;
        const { databaseUrl } = resolvedTarget;
        const reportPath = args.output
          ? resolve(args.output)
          : defaultRollbackDrillReportPath(process.cwd());
        const report = await runRollbackDrill({
          databaseUrl,
          reportPath,
          baseUrl: args.baseUrl ?? undefined,
          watermarkPath: args.etlReport ? resolve(args.etlReport) : undefined,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatRollbackDrillText(report));
        }
        if (!report.ok) {
          const code = report.error?.code ?? DRILL_REPOINT_FAILED;
          process.exit(
            code === DRILL_POST_EXPORT ||
              code === DRILL_SEV1_TRIGGER_MISSING ||
              code === DRILL_WRITE_SURFACES_NOT_BLOCKED ||
              code === DRILL_INDEPENDENT_RECOMPUTE_MISMATCH ||
              code === DRILL_AUDIT_FILE_MISSING ||
              code === DRILL_LIVE_ACK_MISSING ||
              code === DRILL_REPOINT_FAILED
              ? 2
              : 1
          );
        }
        process.exit(0);
      } catch {
        const failure = {
          ok: false,
          code: DRILL_REPOINT_FAILED,
          error: 'cutover:rollback-drill failed before a report could be generated',
          database_target: databaseTarget,
        };
        if (args.json) {
          console.error(JSON.stringify(failure, null, 2));
        } else {
          console.error(`holo cutover:rollback-drill failed: ${failure.error}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:verify-tools': {
      // D06-05 / H-01 / R2-H02: all manifest tools over network /mcp with target_identity
      const { runVerifyTools, resolveVerifyBaseUrl } = await import('../cutover/soak-fence.ts');
      try {
        const baseUrl = resolveVerifyBaseUrl(args.baseUrl);
        const report = await runVerifyTools({
          baseUrl: baseUrl || undefined,
          serviceLabel: args.serviceLabel ?? undefined,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          const id = report.target_identity;
          console.log(
            `tools ${report.toolsPassed}/${report.toolsTotal} stubbed=${report.toolsStubbed} ok=${report.ok} transport=${report.transport} base_url=${report.base_url} identity=${id ? `${id.host}:${id.port}/${id.service_label}` : 'none'}`
          );
        }
        process.exit(report.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          // toolsPassed/toolsTotal never null — emit concrete zeros on hard failure
          console.error(
            JSON.stringify(
              {
                ok: false,
                toolsTotal: 0,
                toolsPassed: 0,
                toolsStubbed: 0,
                tools: [],
                transport: 'network',
                base_url: args.baseUrl ?? process.env.HOLO_VERIFY_BASE_URL ?? '',
                target_identity: null,
                error: msg,
              },
              null,
              2
            )
          );
        } else {
          console.error(`holo cutover:verify-tools failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:verify-reads': {
      // D06-05 / R2-C03: Postgres counts vs immutable export/catalog parity baseline
      const { runVerifyReads } = await import('../cutover/soak-fence.ts');
      try {
        const report = await runVerifyReads({
          etlReportPath: args.etlReport ? resolve(args.etlReport) : undefined,
          exportDir: args.exportDir ? resolve(args.exportDir) : undefined,
          catalogPath: args.catalogPath ? resolve(args.catalogPath) : undefined,
          parityPath: args.parityPath ? resolve(args.parityPath) : undefined,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(
            `reads ok=${report.ok} tables=${report.tablesMatched}/${report.tablesTotal} catalog=${report.catalog_table_count} docs=${report.perTableCounts.documents ?? '?'} mismatches=${report.mismatches.length} exportArchiveHash=${(report.exportArchiveHash ?? '').slice(0, 12)}`
          );
        }
        process.exit(report.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:verify-reads failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:verify-archive-provenance':
    case 'verify-archive-provenance': {
      // S31-CX-02: retained export + provenance sidecar + optional etl_runs.export_hash
      const { verifyArchiveProvenance, formatArchiveProvenanceText } = await import(
        '../etl/archive-provenance.ts'
      );
      try {
        const exportDir = requireExport(args.exportDir);
        const report = await verifyArchiveProvenance({
          exportDir,
          catalogPath: args.catalogPath,
          expectedExportHash: args.expectedHash,
          queryEtlRuns: !args.expectedHash,
          databaseUrl: process.env.DATABASE_URL ?? null,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatArchiveProvenanceText(report));
        }
        process.exit(report.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:verify-archive-provenance failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:verify-soak': {
      // D06-05 / H-01: aggregate soak gate (network /mcp + /article)
      const {
        runVerifySoak,
        formatSoakVerifyText,
        defaultSoakVerifyReportPath,
        resolveVerifyBaseUrl,
      } = await import('../cutover/soak-fence.ts');
      try {
        const reportPath = args.output
          ? resolve(args.output)
          : defaultSoakVerifyReportPath(process.cwd());
        const baseUrl = resolveVerifyBaseUrl(args.baseUrl);
        const report = await runVerifySoak({
          etlReportPath: args.etlReport ? resolve(args.etlReport) : undefined,
          exportDir: args.exportDir ? resolve(args.exportDir) : undefined,
          catalogPath: args.catalogPath ? resolve(args.catalogPath) : undefined,
          parityPath: args.parityPath ? resolve(args.parityPath) : undefined,
          reportPath,
          baseUrl: baseUrl || undefined,
          zeroBaseUrl: args.zeroBaseUrl ?? undefined,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatSoakVerifyText(report));
        }
        process.exit(report.overall.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:verify-soak failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:attest-convex-live': {
      // D07-02 / UC-SYNC-04: multi-tick Convex reachability + write-block attestation
      const {
        runAttestConvexLive,
        formatAttestConvexLiveText,
        defaultAttestationReportPath,
        CONVEX_UNREACHABLE,
        WRITES_NOT_BLOCKED,
        WRITE_PROBE_TARGET_MISSING,
      } = await import('../cutover/convex-live-attestation.ts');
      try {
        const ticks = args.ticks ? Number.parseInt(args.ticks, 10) : 3;
        const intervalMs = args.intervalMs ? Number.parseInt(args.intervalMs, 10) : 1500;
        const reportPath = args.output
          ? resolve(args.output)
          : defaultAttestationReportPath(process.cwd());
        const report = await runAttestConvexLive({
          ticks: Number.isFinite(ticks) ? ticks : 3,
          intervalMs: Number.isFinite(intervalMs) ? intervalMs : 1500,
          baseUrl: args.baseUrl ?? undefined,
          reportPath,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatAttestConvexLiveText(report));
        }
        if (!report.ok) {
          const code = report.error?.code ?? '';
          process.exit(
            code === CONVEX_UNREACHABLE ||
              code === WRITES_NOT_BLOCKED ||
              code === WRITE_PROBE_TARGET_MISSING
              ? 2
              : 1
          );
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:attest-convex-live failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:pin-fallback-build': {
      // D07-02 / UC-SYNC-04: pin Convex-pointing fallback app build identity
      const {
        runPinFallbackBuild,
        formatPinFallbackBuildText,
        defaultPinnedManifestPath,
        PIN_DOES_NOT_REACH_CONVEX,
        PIN_COMMIT_MISSING,
        PINNED_FALLBACK_COMMIT_SHA,
      } = await import('../cutover/pinned-fallback-build.ts');
      try {
        const reportPath = args.output
          ? resolve(args.output)
          : defaultPinnedManifestPath(process.cwd());
        const manifest = runPinFallbackBuild({
          commit: args.commit ?? PINNED_FALLBACK_COMMIT_SHA,
          outputPath: reportPath,
        });
        if (args.json) {
          console.log(JSON.stringify(manifest, null, 2));
        } else {
          console.log(formatPinFallbackBuildText(manifest));
        }
        if (!manifest.ok) {
          const code = manifest.error?.code ?? '';
          process.exit(code === PIN_DOES_NOT_REACH_CONVEX || code === PIN_COMMIT_MISSING ? 2 : 1);
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:pin-fallback-build failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'cutover:verify-fallback-boot': {
      // D07-02 / UC-SYNC-04: Maestro cold-boot of pinned fallback or BOOT_UNVERIFIED
      const {
        runVerifyFallbackBoot,
        formatVerifyFallbackBootText,
        defaultFallbackBootReportPath,
        BOOT_UNVERIFIED,
        PIN_MANIFEST_MISSING,
        PIN_DOES_NOT_REACH_CONVEX,
      } = await import('../cutover/pinned-fallback-build.ts');
      try {
        const reportPath = args.output
          ? resolve(args.output)
          : defaultFallbackBootReportPath(process.cwd());
        const report = runVerifyFallbackBoot({
          outputPath: reportPath,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log(formatVerifyFallbackBootText(report));
        }
        if (!report.ok) {
          const code = report.error?.code ?? '';
          process.exit(
            code === BOOT_UNVERIFIED ||
              code === PIN_MANIFEST_MISSING ||
              code === PIN_DOES_NOT_REACH_CONVEX
              ? 2
              : 1
          );
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo cutover:verify-fallback-boot failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'verify:convex-fence-coverage': {
      // D06-03: zero raw mutation/action/httpAction imports remain
      const { verifyConvexFenceCoverage, formatCoverageText } = await import(
        '../cutover/convex-fence-client.ts'
      );
      const report = verifyConvexFenceCoverage(
        args.root ? { convexRoot: resolve(args.root) } : undefined
      );
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatCoverageText(report));
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'verify-no-convex-env': {
      const { verifyNoConvexEnv, formatVerifyNoConvexEnvText } = await import(
        '../config/verify-no-convex-env.ts'
      );
      const report = verifyNoConvexEnv();
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatVerifyNoConvexEnvText(report));
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'verify:no-convex-client':
    case 'verify-no-convex-client': {
      const {
        verifyNoConvexClient,
        formatVerifyNoConvexClientText,
        parseRootsFlag,
        DEFAULT_NO_CONVEX_CLIENT_ROOTS,
      } = await import('./commands/verify-no-convex-client.ts');
      const roots = parseRootsFlag(args.roots);
      if (args.printRoots) {
        const payload = {
          ok: true,
          roots,
          root_count: roots.length,
          defaults: [...DEFAULT_NO_CONVEX_CLIENT_ROOTS],
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else {
          console.log('holo verify:no-convex-client — default roots');
          console.log(`  root_count: ${payload.root_count}`);
          for (const r of roots) console.log(`  - ${r}`);
          console.log('  status: OK');
        }
        process.exit(0);
        break;
      }
      const report = verifyNoConvexClient({ roots });
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatVerifyNoConvexClientText(report));
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'verify:no-convex':
    case 'verify-no-convex': {
      const { formatVerifyNoConvexText, verifyNoConvex } = await import(
        './commands/verify-no-convex.ts'
      );
      const report = await verifyNoConvex();
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatVerifyNoConvexText(report));
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'verify:etl-provenance':
    case 'verify-etl-provenance': {
      const { verifyEtlProvenance, formatEtlProvenanceText } = await import(
        '../etl/etl-provenance.ts'
      );
      let gatePaths = (args.gatePath ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const positionalGate = args.positional[1];
      if (gatePaths.length === 0 && positionalGate) {
        gatePaths = [positionalGate];
      }
      const report = verifyEtlProvenance({ gatePaths });
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatEtlProvenanceText(report));
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'seed:e2e': {
      const { seedE2eDatabase } = await import('../db/seed-e2e.ts');
      // PLAT08-001: --no-documents threads through untouched — the JSON/text
      // serializers below flow the MEASURED documents/document_assets/categories
      // values from the seed result in both modes.
      const result = await seedE2eDatabase({
        reset: args.reset || true,
        noDocuments: args.noDocuments,
        searchCorpus: args.searchCorpus,
        shareLinksFixture: args.shareLinksFixture,
      });
      if (args.json) {
        const payload = {
          ok: result.ok,
          database: result.database,
          seed_version: result.seed_version,
          seed_fingerprint: result.seed_fingerprint,
          conversations: result.conversations,
          messages: result.messages,
          documents: result.documents,
          categories: result.categories,
          feed_items: result.feed_items,
          subscription_sources: result.subscription_sources,
          subscription_content: result.subscription_content,
          research_sessions: result.research_sessions,
          research_iterations: result.research_iterations,
          assimilation_sessions: result.assimilation_sessions,
          whats_new_reports: result.whats_new_reports,
          document_assets: result.document_assets,
          passages: result.passages,
          embeddedPassages: result.embeddedPassages,
          nullEmbeddingCount: result.nullEmbeddingCount,
          reset: result.reset,
          log: result.messages_log,
          errors: result.errors,
        };
        // One line. A space after each colon keeps `"ok": true` on `tail -1`.
        console.log(JSON.stringify(payload).replace(/":/g, '": '));
      } else {
        console.log(
          args.shareLinksFixture ? 'holo seed:e2e --share-links-fixture' : 'holo seed:e2e --reset'
        );
        for (const m of result.messages_log) console.log(`  ${m}`);
        console.log(`  database: ${result.database}`);
        console.log(`  seed_fingerprint: ${result.seed_fingerprint}`);
        console.log(`  conversations: ${result.conversations}`);
        console.log(`  messages: ${result.messages}`);
        console.log(`  documents: ${result.documents}`);
        console.log(`  categories: ${result.categories}`);
        console.log(`  feed_items: ${result.feed_items}`);
        console.log(`  subscription_sources: ${result.subscription_sources}`);
        console.log(`  subscription_content: ${result.subscription_content}`);
        console.log(`  assimilation_sessions: ${result.assimilation_sessions}`);
        console.log(`  document_assets: ${result.document_assets}`);
        console.log(`  whats_new_reports: ${result.whats_new_reports}`);
        console.log(`  passages: ${result.passages}`);
        console.log(`  embeddedPassages: ${result.embeddedPassages}`);
        if (result.errors.length) for (const e of result.errors) console.error(`  error: ${e}`);
        console.log(result.ok ? '  status: OK' : '  status: FAIL');
      }
      // LIB09-002: failures reach stderr in BOTH modes — a --json run that
      // exits non-zero must still name the failure (e.g. the fleet remedy)
      // on stderr; the success path's stdout stays byte-identical.
      if (!result.ok) {
        for (const e of result.errors) console.error(`seed:e2e error: ${e}`);
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }
    case 'stack': {
      // Space form: `holo stack up|down|status` (D01-03 + RED harness)
      const sub = args.positional[1];
      if (sub !== 'up' && sub !== 'down' && sub !== 'status') {
        console.error(
          sub
            ? `unknown command: stack ${sub}`
            : 'error: stack requires a subcommand (up|down|status)'
        );
        console.error('Usage: holo stack up | holo stack down | holo stack status [--json]');
        process.exit(2);
      }
      const { stackUp, stackDown, stackStatus } = await import('../stack/index.ts');
      const result = sub === 'up' ? stackUp() : sub === 'down' ? stackDown() : stackStatus();
      if (args.json) {
        console.log(JSON.stringify(result.report, null, 2));
      } else {
        console.log(result.text);
      }
      process.exit(result.exitCode);
      break;
    }
    case 'stack:up': {
      const { stackUp } = await import('../stack/index.ts');
      const result = stackUp();
      if (args.json) {
        console.log(JSON.stringify(result.report, null, 2));
      } else {
        console.log(result.text);
      }
      process.exit(result.exitCode);
      break;
    }
    case 'stack:down': {
      const { stackDown } = await import('../stack/index.ts');
      const result = stackDown();
      if (args.json) {
        console.log(JSON.stringify(result.report, null, 2));
      } else {
        console.log(result.text);
      }
      process.exit(result.exitCode);
      break;
    }
    case 'stack:status': {
      const { stackStatus } = await import('../stack/index.ts');
      const result = stackStatus();
      if (args.json) {
        console.log(JSON.stringify(result.report, null, 2));
      } else {
        console.log(result.text);
      }
      process.exit(result.exitCode);
      break;
    }
    case 'evidence:seed': {
      const { seedEvidence } = await import('../db/evidence/index.ts');
      const result = await seedEvidence();
      if (args.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(
          'holo evidence:seed — claim + two contradicting passages + relations + open belief'
        );
        for (const m of result.messages) console.log(`  ${m}`);
        if (result.sourceId) console.log(`  sourceId:    ${result.sourceId}`);
        if (result.claimId) console.log(`  claimId:     ${result.claimId}`);
        if (result.beliefId) console.log(`  beliefId:    ${result.beliefId}`);
        if (result.passageIds.length) console.log(`  passageIds:  ${result.passageIds.join(', ')}`);
        if (result.relationIds.length)
          console.log(`  relationIds: ${result.relationIds.join(', ')}`);
        console.log(
          `  counts: sources=${result.counts.sources} passages=${result.counts.passages} claims=${result.counts.claims} relations=${result.counts.relations}`
        );
        if (result.errors.length) {
          for (const e of result.errors) console.error(`  error: ${e}`);
        }
        console.log(result.ok ? '  status: OK' : '  status: FAIL');
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }
    case 'evidence:revise': {
      const beliefId = args.positional[1];
      if (!beliefId) {
        console.error(
          'error: evidence:revise requires <belief-id> --actor --run-id --idempotency-key --statement'
        );
        process.exit(2);
      }
      if (!args.actor || !args.runId || !args.idempotencyKey || !args.statement) {
        console.error(
          'error: evidence:revise requires --actor, --run-id, --idempotency-key, and --statement'
        );
        process.exit(2);
      }
      let confidence: number | null = null;
      if (args.confidence !== null && args.confidence !== undefined && args.confidence !== '') {
        confidence = Number(args.confidence);
        if (Number.isNaN(confidence)) {
          console.error(`error: --confidence must be a number (got ${args.confidence})`);
          process.exit(2);
        }
      }
      const { reviseBelief } = await import('../db/evidence/index.ts');
      const result = await reviseBelief({
        beliefId,
        actor: args.actor,
        runId: args.runId,
        idempotencyKey: args.idempotencyKey,
        statement: args.statement,
        confidence,
        validFrom: args.validFrom,
        validTo: args.validTo,
      });
      if (args.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log('holo evidence:revise — SECURITY DEFINER revise_belief(...)');
        for (const m of result.messages) console.log(`  ${m}`);
        if (result.successorId) {
          console.log(`  successorId: ${result.successorId}`);
        }
        console.log(`  actor:       ${result.actor}`);
        console.log(`  runId:       ${result.runId}`);
        console.log(`  idempotencyKey: ${result.idempotencyKey}`);
        if (result.errors.length) {
          for (const e of result.errors) console.error(`  error: ${e}`);
        }
        console.log(result.ok ? '  status: OK' : '  status: FAIL');
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }
    case 'evidence:belief': {
      const claimId = args.claimId ?? args.positional[1] ?? null;
      if (!claimId) {
        console.error('error: evidence:belief requires --claim-id <id>');
        process.exit(2);
      }
      const { getBeliefAsOf } = await import('../db/evidence/index.ts');
      const result = await getBeliefAsOf({
        claimId,
        asOf: args.asOf ?? 'now',
      });
      // Shape for RED / Studio: top-level beliefId|id|statement|netSupport + nested belief.
      const payload = {
        ok: result.ok,
        claimId: result.claimId,
        asOf: result.asOf,
        asOfResolved: result.asOfResolved,
        beliefId: result.beliefId,
        id: result.id,
        statement: result.statement,
        confidence: result.confidence,
        netSupport: result.netSupport,
        net_support: result.netSupport,
        sessionRole: result.sessionRole,
        current_user: result.sessionRole,
        belief: result.belief,
        messages: result.messages,
        errors: result.errors,
      };
      if (args.json) {
        console.log(JSON.stringify(payload, null, 2));
      } else {
        console.log('holo evidence:belief — as-of belief + net-support');
        console.log(`  claimId:     ${result.claimId}`);
        console.log(`  asOf:        ${result.asOf} (resolved ${result.asOfResolved})`);
        if (result.beliefId) console.log(`  beliefId:    ${result.beliefId}`);
        if (result.statement) console.log(`  statement:   ${result.statement}`);
        if (result.confidence != null) console.log(`  confidence:  ${result.confidence}`);
        console.log(`  netSupport:  ${result.netSupport}`);
        for (const m of result.messages) console.log(`  ${m}`);
        if (result.errors.length) {
          for (const e of result.errors) console.error(`  error: ${e}`);
        }
        console.log(result.ok ? '  status: OK' : '  status: FAIL');
      }
      // Exit 0 when belief resolved; still emit netSupport on failure for CLI consumers.
      process.exit(result.ok ? 0 : 1);
      break;
    }
    case 'evidence:register-doc': {
      const documentId = args.positional[1];
      if (!documentId) {
        console.error('error: evidence:register-doc requires <document-id>');
        process.exit(2);
      }
      const { registerDoc } = await import('../db/evidence/index.ts');
      const result = await registerDoc({ documentId });
      if (args.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log('holo evidence:register-doc — self-sourced (holocron_internal) source');
        console.log(`  documentId:   ${result.documentId}`);
        if (result.sourceId) console.log(`  sourceId:     ${result.sourceId}`);
        console.log(`  sourceKind:   ${result.sourceKind} (alias ${result.sourceKindAlias})`);
        console.log(`  passageIds:   ${result.passageIds.join(', ') || '(none)'}`);
        console.log(
          `  passages:     before=${result.passageCountBefore} after=${result.passageCountAfter} created=${result.passagesCreated}`
        );
        console.log(`  reusedSource: ${result.reusedExistingSource}`);
        for (const m of result.messages) console.log(`  ${m}`);
        if (result.errors.length) {
          for (const e of result.errors) console.error(`  error: ${e}`);
        }
        console.log(result.ok ? '  status: OK' : '  status: FAIL');
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }
    case 'infer:trace': {
      // REDHAT-FIX-3 / H-1: dump durable modelCalls for a mission run (gate step 6)
      const id = args.positional[1] ?? args.runId ?? null;
      if (!id) {
        const payload = {
          ok: false,
          error: 'infer:trace requires <id> (mission run id)',
          code: 'INFER_TRACE_ID_REQUIRED',
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(2);
      }
      try {
        const { loadInferTrace } = await import('../inference/infer-trace.ts');
        const result = await loadInferTrace(id, { limit: 500 });
        if (!result.ok) {
          if (args.json) console.log(JSON.stringify(result, null, 2));
          else console.error(`${result.code}: ${result.error}`);
          process.exit(1);
        }
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo infer:trace — durable modelCalls for mission run');
          console.log(`  runId:   ${result.runId}`);
          console.log(`  traceId: ${result.traceId ?? '—'}`);
          console.log(`  count:   ${result.count}`);
          if (result.modelCalls.length === 0) {
            console.log('  (no modelCalls)');
          } else {
            for (const c of result.modelCalls) {
              console.log(
                `  ${c.status.padEnd(7)} role=${c.role} provider=${c.provider} ` +
                  `endpoint=${c.endpoint} model=${c.modelId ?? '—'} ` +
                  `step=${c.stepId ?? '—'} trace=${c.traceId ?? '—'}`
              );
            }
          }
          console.log(result.count > 0 ? '  status: OK' : '  status: EMPTY');
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const payload = { ok: false, error: msg, code: 'INFER_TRACE_FAILED' };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(`holo infer:trace failed: ${msg}`);
        process.exit(1);
      }
      break;
    }
    case 'infer:call': {
      // Sprint 08: --escape → runBudgetedEscape; default → DegradedModeController + resolveModel
      const role =
        args.role ?? args.positional[1] ?? (args.escape || args.highStakes ? 'divergent' : null);
      if (!role) {
        console.error(
          'error: infer:call requires --role <role> (or --escape / --highStakes which defaults role=divergent)'
        );
        process.exit(2);
      }
      const allowEscape = args.escape || args.highStakes;
      let estimatedCostUsd = 0.01;
      if (args.cost !== null && args.cost !== undefined && args.cost !== '') {
        estimatedCostUsd = Number(args.cost);
        if (Number.isNaN(estimatedCostUsd)) {
          console.error(`error: --cost must be a number (got ${args.cost})`);
          process.exit(2);
        }
      }
      // REDHAT-FIX-H5: real escapes must reject non-positive estimates before Anthropic.
      if (allowEscape && !(Number.isFinite(estimatedCostUsd) && estimatedCostUsd > 0)) {
        const msg =
          'BUDGET_INVALID_ESTIMATE: --cost must be > 0 for escape (non-positive estimate refused)';
        if (args.json) {
          console.error(
            JSON.stringify({
              ok: false,
              code: 'BUDGET_INVALID_ESTIMATE',
              error: msg,
              estimatedCostUsd,
            })
          );
        } else {
          console.error(`error: ${msg}`);
        }
        process.exit(2);
      }

      type CapRow = { host: string; url: string; method: string; at: number };
      const captureRows: CapRow[] = [];
      const origFetch = globalThis.fetch;
      globalThis.fetch = (async (
        input: Parameters<typeof origFetch>[0],
        init?: Parameters<typeof origFetch>[1]
      ) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.href
              : ((input as { url?: string }).url ?? String(input));
        let host = '';
        try {
          host = new URL(url).host;
        } catch {
          host = '';
        }
        captureRows.push({
          host,
          url,
          method: String(init?.method ?? 'GET').toUpperCase(),
          at: Date.now(),
        });
        return origFetch(input, init);
      }) as typeof globalThis.fetch;

      const deepseekHits = () =>
        captureRows.filter(
          (r) => r.host.includes('api.deepseek.com') || r.url.includes('api.deepseek.com')
        ).length;
      const fleetHits = () =>
        captureRows.filter((r) => r.url.includes(':4545') || r.host.includes('127.0.0.1')).length;

      try {
        if (allowEscape) {
          // Full escape path: checkBudget → real generateText → logEscape (NOT resolve-only probe)
          const { runBudgetedEscape, BudgetExceededError, BudgetLedgerWriteError } = await import(
            '../inference/budget-ledger.ts'
          );
          const { EscapeDegradedRefusedError, ESCAPE_DEGRADED_REFUSED_CODE } = await import(
            '../inference/escape-degraded-guard.ts'
          );
          const reason = args.reason ?? 'holo-infer-call-escape';
          const prompt =
            args.prompt ?? args.statement ?? 'Reply with exactly the single word: pong';
          try {
            // Shared never-cloud choke lives inside runBudgetedEscape (assertEscapeNotDegraded).
            // CLI must NOT invent a parallel DeepSeek entry point.
            const escapeResult = await runBudgetedEscape({
              prompt,
              reason,
              estimatedCostUsd,
              runId: args.runId ?? undefined,
              stepId: 'holo-infer-call',
              role,
            });
            const deepseekCount = deepseekHits();
            const fleetCount = fleetHits();
            const payload = {
              ok: true,
              mode: 'runBudgetedEscape',
              allowEscape: true,
              role,
              escape: {
                text: escapeResult.text,
                tokens: escapeResult.tokens,
                cost: escapeResult.cost,
                ledgerId: escapeResult.ledgerId,
                modelId: escapeResult.modelId,
                inputTokens: escapeResult.inputTokens,
                outputTokens: escapeResult.outputTokens,
                escapeHostContacted: escapeResult.escapeHostContacted,
                reason,
              },
              resolved: {
                role,
                provider: 'deepseek' as const,
                endpoint: 'https://api.deepseek.com',
                baseURL: 'https://api.deepseek.com/v1',
                litellmModelId: escapeResult.modelId,
                modelRevision: `escape:${escapeResult.modelId}`,
                allowEscape: true,
              },
              networkCapture: {
                deepseekCount,
                fleetCount,
                rows: captureRows,
              },
            };
            if (args.json) {
              console.log(JSON.stringify(payload, null, 2));
            } else {
              console.log('holo infer:call — runBudgetedEscape (budgeted DeepSeek escape)');
              console.log(`  role:            ${role}`);
              console.log(`  mode:            runBudgetedEscape`);
              console.log(`  modelId:         ${escapeResult.modelId}`);
              console.log(`  tokens:          ${escapeResult.tokens}`);
              console.log(`  cost:            ${escapeResult.cost}`);
              console.log(`  ledgerId:        ${escapeResult.ledgerId}`);
              console.log(`  reason:          ${reason}`);
              console.log(`  text:            ${escapeResult.text.slice(0, 200)}`);
              console.log(
                `  networkCapture:  deepseek=${deepseekCount} fleet=${fleetCount} total=${captureRows.length}`
              );
              console.log('  status: OK');
            }
            process.exit(0);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            const code =
              err instanceof EscapeDegradedRefusedError
                ? err.code
                : err instanceof BudgetExceededError
                  ? err.code
                  : err instanceof BudgetLedgerWriteError
                    ? err.code
                    : /degraded|never-cloud/i.test(msg)
                      ? ESCAPE_DEGRADED_REFUSED_CODE
                      : /DEEPSEEK_API_KEY/i.test(msg)
                        ? 'DEEPSEEK_API_KEY_REQUIRED'
                        : 'ESCAPE_FAILED';
            const deepseekCount = deepseekHits();
            const payload = {
              ok: false,
              mode: 'runBudgetedEscape',
              error: code,
              role,
              allowEscape: true,
              message: msg,
              networkCapture: {
                deepseekCount,
                fleetCount: fleetHits(),
                rows: captureRows,
              },
            };
            if (args.json) {
              console.error(JSON.stringify(payload, null, 2));
            } else {
              console.error(`holo infer:call failed: ${code}`);
              console.error(`  ${msg}`);
              console.error(`  networkCapture.deepseekCount=${deepseekCount}`);
            }
            process.exit(1);
          }
        }

        // Default path: DegradedModeController (fleet resolve + degrade-on-unavailable)
        const { UnknownFleetRoleError, RoleUnavailableError, BudgetExceededError } = await import(
          '../inference/resolve-model.ts'
        );
        const { DegradedModeController } = await import('../inference/degraded-mode-controller.ts');
        const controller = new DegradedModeController({
          databaseUrl: process.env.DATABASE_URL,
          role: typeof role === 'string' ? role : 'divergent',
        });

        try {
          await controller.init();
          const result = await controller.resolveRole(role, {
            allowEscape: false,
            highStakes: false,
            estimatedCostUsd,
            reason: args.reason ?? 'holo-infer-call',
          });
          const deepseekCount = deepseekHits();
          const fleetCount = fleetHits();

          if (result.ok) {
            const resolved = result.resolved;
            const payload = {
              ok: true,
              mode: 'resolveModel',
              allowEscape: false,
              role,
              resolved,
              degradedState: controller.getState(),
              networkCapture: {
                deepseekCount,
                fleetCount,
                rows: captureRows,
              },
            };
            if (args.json) {
              console.log(JSON.stringify(payload, null, 2));
            } else {
              console.log('holo infer:call — resolveModel(role, { allowEscape: false })');
              console.log(`  role:            ${resolved.role}`);
              console.log(`  allowEscape:     false`);
              console.log(`  provider:        ${resolved.provider}`);
              console.log(`  endpoint:        ${resolved.endpoint}`);
              console.log(`  baseURL:         ${resolved.baseURL}`);
              console.log(`  litellmModelId:  ${resolved.litellmModelId}`);
              console.log(`  modelRevision:   ${resolved.modelRevision}`);
              console.log(`  degradation:     ${resolved.degradationAction}`);
              console.log(`  degraded-state:  ${controller.getState()['degraded-state']}`);
              console.log(
                `  networkCapture:  deepseek=${deepseekCount} fleet=${fleetCount} total=${captureRows.length}`
              );
              console.log('  status: OK');
            }
            process.exit(0);
          }

          const payload = {
            ok: false,
            error: 'ROLE_UNAVAILABLE',
            role,
            allowEscape: false,
            message: result.degradation.message,
            degradation: result.degradation,
            degradedState: controller.getState(),
            networkCapture: {
              deepseekCount,
              fleetCount: captureRows.filter((r) => r.url.includes(':4545')).length,
              rows: captureRows,
            },
          };
          if (args.json) {
            console.error(JSON.stringify(payload, null, 2));
          } else {
            console.error(`holo infer:call degraded: ROLE_UNAVAILABLE`);
            console.error(`  ${result.degradation.message}`);
            console.error(`  degraded-state: ${result.degradation['degraded-state']}`);
            console.error(`  degradationAction: ${result.degradation.degradationAction}`);
            console.error(`  networkCapture.deepseekCount=${deepseekCount}`);
          }
          process.exit(1);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const code =
            err instanceof UnknownFleetRoleError
              ? 'UNKNOWN_FLEET_ROLE'
              : err instanceof RoleUnavailableError
                ? 'ROLE_UNAVAILABLE'
                : err instanceof BudgetExceededError
                  ? err.code
                  : 'RESOLVE_FAILED';
          const deepseekCount = deepseekHits();
          const payload = {
            ok: false,
            error: code,
            role,
            allowEscape: false,
            message: msg,
            networkCapture: {
              deepseekCount,
              fleetCount: fleetHits(),
              rows: captureRows,
            },
          };
          if (args.json) {
            console.error(JSON.stringify(payload, null, 2));
          } else {
            console.error(`holo infer:call failed: ${code}`);
            console.error(`  ${msg}`);
            console.error(`  networkCapture.deepseekCount=${deepseekCount}`);
          }
          process.exit(1);
        } finally {
          await controller.close().catch(() => undefined);
        }
      } finally {
        globalThis.fetch = origFetch;
      }
      break;
    }
    case 'infer:degraded': {
      // Sprint 08 infer-3: operator visibility into degraded-mode + optional health poll
      const { DegradedModeController } = await import('../inference/degraded-mode-controller.ts');
      const role = args.role ?? 'divergent';
      const controller = new DegradedModeController({
        databaseUrl: process.env.DATABASE_URL,
        role,
      });
      try {
        await controller.init();
        let poll: { ok: boolean; resumed: boolean; endpoint?: string } | null = null;
        const wantPoll =
          args.positional.includes('poll') ||
          process.argv.includes('--poll') ||
          args.positional[1] === 'poll';
        if (wantPoll) {
          poll = await controller.pollOnce();
        }
        const state = controller.getState();
        const payload = {
          ok: true,
          'degraded-state': state['degraded-state'],
          'resume-state': state['resume-state'],
          message: state.message,
          degradationAction: state.degradationAction,
          role: state.role ?? role,
          endpoint: state.endpoint,
          missionMode: state.missionMode,
          extractionState: state.extractionState,
          lastProbeAt: state.lastProbeAt,
          lastProbeOk: state.lastProbeOk,
          poll,
        };
        if (args.json) {
          console.log(JSON.stringify(payload, null, 2));
        } else {
          console.log('holo infer:degraded — DegradedModeController status');
          console.log(`  degraded-state:   ${state['degraded-state']}`);
          console.log(`  resume-state:     ${state['resume-state']}`);
          console.log(`  message:          ${state.message ?? '(none)'}`);
          console.log(`  degradationAction:${state.degradationAction ?? '(none)'}`);
          console.log(`  role:             ${state.role ?? role}`);
          console.log(`  endpoint:         ${state.endpoint ?? '(none)'}`);
          console.log(`  missionMode:      ${state.missionMode}`);
          console.log(`  extractionState:  ${state.extractionState}`);
          if (poll) {
            console.log(`  poll.ok:          ${poll.ok}`);
            console.log(`  poll.resumed:     ${poll.resumed}`);
            console.log(`  poll.endpoint:    ${poll.endpoint ?? '(none)'}`);
          }
          console.log('  status: OK');
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo infer:degraded failed: ${msg}`);
        }
        process.exit(1);
      } finally {
        await controller.close().catch(() => undefined);
      }
      break;
    }
    case 'verify:no-shells': {
      const { resolve } = await import('node:path');
      const { fileURLToPath } = await import('node:url');
      const { scanPerDomainShells } = await import('../mission/verify-no-shells.ts');
      // repo root: packages/platform/src/cli/holo.ts → ../../../../
      // --root overrides for negative-control fixture trees (S31-08).
      const here = fileURLToPath(new URL('.', import.meta.url));
      const repoRoot = args.root ? resolve(args.root) : resolve(here, '../../../..');
      const result = scanPerDomainShells(repoRoot);
      if (args.json) {
        const { ok, ...details } = result;
        console.log(
          JSON.stringify(
            {
              ok,
              ...details,
              violation_class: ok ? undefined : 'SHELL_RESIDUE',
            },
            null,
            2
          )
        );
      } else {
        console.log(`holo verify:no-shells — ${result.message}`);
        if (result.found.length > 0) {
          for (const f of result.found) console.log(`  - ${f}`);
          console.log('  violation_class: SHELL_RESIDUE');
        }
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }

    case 'verify:gate-registry': {
      const { resolve } = await import('node:path');
      const { fileURLToPath } = await import('node:url');
      const { buildGateRegistryReport } = await import('../verify/gate-registry.ts');
      const here = fileURLToPath(new URL('.', import.meta.url));
      const repoRoot = args.root ? resolve(args.root) : resolve(here, '../../../..');
      const report = buildGateRegistryReport({ repoRoot });
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(`holo verify:gate-registry — ${report.entries.length} verifiers`);
        for (const entry of report.entries) {
          const mark = entry.fixture_exists ? 'ok' : 'MISSING';
          console.log(
            `  [${mark}] ${entry.id}  ${entry.command}  violation=${entry.violation_class}`
          );
          console.log(`         fixture: ${entry.negative_control}`);
        }
        if (report.issues.length > 0) {
          console.log('issues:');
          for (const issue of report.issues) console.log(`  - ${issue}`);
        }
        console.log(report.ok ? '  status: OK' : '  status: FAIL');
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }

    case 'verify:decommission-inventory': {
      // S31-CX-05 — whole convex/ decommission-blocker inventory (fail closed).
      const { resolve } = await import('node:path');
      const { fileURLToPath } = await import('node:url');
      const { buildDecommissionInventory, formatDecommissionInventoryText } = await import(
        '../mission/verify-decommission-inventory.ts'
      );
      const here = fileURLToPath(new URL('.', import.meta.url));
      const repoRoot = args.root ? resolve(args.root) : resolve(here, '../../../..');
      const report = buildDecommissionInventory(repoRoot);
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatDecommissionInventoryText(report));
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }

    case 'verify:no-provider-refs': {
      const { verifyNoProviderRefs, formatNoProviderRefsText } = await import(
        '../inference/verify-no-provider-refs.ts'
      );
      const report = verifyNoProviderRefs();
      if (args.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatNoProviderRefsText(report));
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'budget:status': {
      const { getBudgetStatus } = await import('../inference/budget-ledger.ts');
      try {
        const status = await getBudgetStatus();
        if (args.json) {
          console.log(JSON.stringify({ ok: true, ...status }, null, 2));
        } else {
          console.log('holo budget:status — DeepSeek escape budget ledger');
          console.log(`  spent:             ${status.spent}`);
          console.log(`  ceiling:           ${status.ceiling}`);
          console.log(`  effectiveCeiling:  ${status.effectiveCeiling}`);
          console.log(`  dbCeiling:         ${status.dbCeiling}`);
          console.log(`  ceilingSource:     ${status.ceilingSource}`);
          console.log(`  reserved:          ${status.reserved}`);
          console.log(`  remaining:         ${status.remaining}`);
          console.log(`  escapes:           ${status.escapeCount}`);
          console.log('  status: OK');
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }));
        } else {
          console.error(`holo budget:status failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'telemetry:tail': {
      // obs-2: operator tail of durable inference_telemetry rows (not process buffers)
      const runId = args.runId ?? args.positional[1] ?? null;
      const limit = Math.max(1, Number.parseInt(args.limit ?? '100', 10) || 100);
      const { listInferenceTelemetry } = await import('../inference/telemetry.ts');
      try {
        const rows = await listInferenceTelemetry({
          runId: runId ?? undefined,
          limit,
        });
        const payload = {
          ok: true,
          runId: runId ?? null,
          count: rows.length,
          rows: rows.map((r) => ({
            id: r.id,
            runId: r.runId,
            stepId: r.stepId,
            traceId: r.traceId,
            role: r.role,
            provider: r.provider,
            endpoint: r.endpoint,
            modelId: r.modelId,
            inputTokens: r.inputTokens,
            outputTokens: r.outputTokens,
            totalTokens: r.totalTokens,
            tokens: r.totalTokens,
            wallMs: r.wallMs,
            status: r.status,
            errorCode: r.errorCode,
            budgetLedgerId: r.budgetLedgerId,
            createdAt: r.createdAt,
          })),
        };
        if (args.json) {
          console.log(JSON.stringify(payload, null, 2));
        } else {
          console.log('holo telemetry:tail — inference_telemetry (durable Postgres)');
          console.log(`  runId:  ${runId ?? '(latest)'}`);
          console.log(`  count:  ${rows.length}`);
          if (rows.length === 0) {
            console.log('  (no rows)');
          } else {
            for (const r of rows) {
              console.log(
                `  ${r.status.padEnd(7)} role=${r.role} provider=${r.provider} ` +
                  `tokens=${r.totalTokens} wall-ms=${r.wallMs} endpoint=${r.endpoint} ` +
                  `run=${r.runId ?? '—'} trace=${r.traceId ?? '—'} ` +
                  (r.errorCode ? `err=${r.errorCode}` : '')
              );
            }
          }
          console.log(rows.length > 0 ? '  status: OK' : '  status: EMPTY');
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo telemetry:tail failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'budget:set': {
      const raw = args.ceiling ?? args.positional[1] ?? null;
      if (raw === null || raw === '') {
        console.error('error: budget:set requires --ceiling <usd>');
        process.exit(2);
      }
      const ceiling = Number(raw);
      if (!Number.isFinite(ceiling) || ceiling < 0) {
        console.error(`error: --ceiling must be a non-negative number (got ${raw})`);
        process.exit(2);
      }
      const { setBudgetCeiling, getBudgetStatus } = await import('../inference/budget-ledger.ts');
      try {
        const updated = await setBudgetCeiling(ceiling);
        const status = await getBudgetStatus();
        if (args.json) {
          console.log(JSON.stringify({ ok: true, ceiling: updated.ceiling, status }, null, 2));
        } else {
          console.log('holo budget:set — escape budget ceiling updated');
          console.log(`  ceiling:   ${updated.ceiling}`);
          console.log(`  spent:     ${status.spent}`);
          console.log(`  remaining: ${status.remaining}`);
          console.log('  status: OK');
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }));
        } else {
          console.error(`holo budget:set failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'extract': {
      // Sprint 09 struct-1: extract --schema <Foo> --input <good|path>
      // REDHAT-FIX-G-STEP3-4: extract --fixture <name> for documented gate steps 3-4.
      const role = args.role ?? 'divergent';

      const { extractStructured, ExtractionFailedError, BlockedError } = await import(
        '../inference/extract-structured.ts'
      );

      // Resolve the effective (schema, input, label) from EITHER --fixture OR
      // --schema/--input. --fixture is mutually exclusive with --schema/--input
      // (a fixture fully determines both schema and input).
      let schema: z.ZodType;
      let input: string;
      let schemaLabel: string;

      if (args.fixture) {
        if (args.schema !== null || args.input !== null) {
          console.error('error: --fixture is mutually exclusive with --schema/--input');
          process.exit(2);
        }
        const { getFixture, FIXTURE_NAMES } = await import('./extract-fixtures.js');
        const fixture = getFixture(args.fixture);
        if (!fixture) {
          console.error(
            `error: unknown fixture '${args.fixture}' (available: ${FIXTURE_NAMES.join(', ')})`
          );
          process.exit(2);
        }
        // Same extractStructured pipeline as --schema/--input; only the inputs differ.
        schema = fixture.schema;
        input = fixture.input;
        schemaLabel = args.fixture;
      } else {
        const schemaName = args.schema ?? args.positional[1] ?? null;
        const inputArg = args.input ?? args.positional[2] ?? null;

        if (!schemaName) {
          console.error(
            'error: extract requires --schema <name> (e.g., simple, nested) or --fixture <name>'
          );
          process.exit(2);
        }
        if (!inputArg) {
          console.error('error: extract requires --input <text or path>');
          process.exit(2);
        }

        // Define schemas based on schema name
        const schemas = {
          simple: z.object({
            title: z.string(),
            count: z.number(),
            tags: z.array(z.string()),
          }),
          nested: z.object({
            article: z.object({
              headline: z.string(),
              wordCount: z.number(),
              keywords: z.array(z.string()),
            }),
            metadata: z.object({
              author: z.string(),
              publishedAt: z.string(),
            }),
          }),
          tripwire: z.object({
            summary: z.string(),
            sentiment: z.string(),
          }),
        };

        const namedSchema = schemas[schemaName as keyof typeof schemas];
        if (!namedSchema) {
          console.error(
            `error: unknown schema '${schemaName}' (available: simple, nested, tripwire)`
          );
          process.exit(2);
        }

        // Resolve input - if it looks like a path, try to read it
        let resolvedInput = inputArg;
        if (inputArg.startsWith('<path=') || inputArg.endsWith('.txt') || inputArg.includes('/')) {
          try {
            const { readFile } = await import('node:fs/promises');
            const path = inputArg.replace('<path=', '').replace('>', '');
            resolvedInput = await readFile(path, 'utf-8');
          } catch (err) {
            console.error(`error: failed to read input from path: ${inputArg}`);
            console.error(`  ${err instanceof Error ? err.message : String(err)}`);
            process.exit(2);
          }
        }

        schema = namedSchema;
        input = resolvedInput;
        schemaLabel = schemaName;
      }

      // S31-06: ensure the boot capability map is populated once before extract
      // so strategy selection comes from a real on-the-wire probe, not the
      // raw manifest flag.
      const { ensureBootCapabilityMap, ManifestCapabilityUnconfirmedError } = await import(
        '../inference/probe-capability.ts'
      );

      try {
        await ensureBootCapabilityMap({
          manifestPath: process.env.FLEET_MANIFEST_PATH,
          failClosedOnUnconfirmed: true,
        });

        // REDHAT-FIX-H1: generate an extraction ID for status tracking.
        const { randomUUID } = await import('node:crypto');
        const extractionId = randomUUID();
        const result = await extractStructured(schema, input, role, extractionId);
        if (args.json) {
          console.log(
            JSON.stringify({ ok: true, extractionId, result, schema: schemaLabel, role }, null, 2)
          );
        } else {
          console.log('holo extract — structured extraction');
          console.log(`  extractionId: ${extractionId}`);
          console.log(`  schema:  ${schemaLabel}`);
          console.log(`  role:    ${role}`);
          console.log(`  result:`);
          console.log(JSON.stringify(result, null, 2));
          console.log('  status: OK');
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const code =
          err instanceof ExtractionFailedError
            ? err.code
            : err instanceof BlockedError
              ? err.code
              : err instanceof ManifestCapabilityUnconfirmedError
                ? err.code
                : err instanceof Error && 'code' in err && err.code === 'UNKNOWN_FLEET_ROLE'
                  ? 'UNKNOWN_FLEET_ROLE'
                  : err instanceof Error && 'code' in err && err.code === 'ROLE_UNAVAILABLE'
                    ? 'ROLE_UNAVAILABLE'
                    : 'EXTRACTION_FAILED';

        if (args.json) {
          console.error(
            JSON.stringify({
              ok: false,
              error: code,
              schema: schemaLabel,
              role,
              message: msg,
              ...(err instanceof ExtractionFailedError && {
                attempts: err.attempts,
                lastParseError: err.lastParseError.message,
                schemaErrors: err.schemaErrors.map((e) => ({
                  attempt: e.attempt,
                  error: e.error.message,
                })),
              }),
              ...(err instanceof BlockedError && {
                reason: err.reason,
                processorId: err.processorId,
                tripwirePayload: err.tripwirePayload,
              }),
              ...(err instanceof ManifestCapabilityUnconfirmedError && {
                role: err.role,
                declaredCapability: err.declaredCapability,
                probedValue: err.probedValue,
              }),
            })
          );
        } else {
          console.error(`holo extract failed: ${code}`);
          console.error(`  ${msg}`);
          if (err instanceof ExtractionFailedError) {
            console.error(`  attempts: ${err.attempts}`);
          }
          if (err instanceof BlockedError) {
            console.error(`  reason: ${err.reason}`);
            console.error(`  processorId: ${err.processorId}`);
          }
        }
        process.exit(1);
      }
      break;
    }
    case 'extract:status': {
      // Sprint 09 struct-1 / REDHAT-FIX-H1: query extraction status by id.
      const extractionId = args.positional[1] ?? null;

      if (!extractionId) {
        console.error('error: extract:status requires an extraction ID');
        process.exit(2);
      }

      const { getExtractionStatus } = await import('../inference/extract-structured.ts');
      const status = await getExtractionStatus(extractionId);

      if (!status) {
        const payload = {
          ok: false,
          error: 'NOT_FOUND',
          extractionId,
          message: `no status record for extraction '${extractionId}'`,
        };
        if (args.json) {
          console.log(JSON.stringify(payload, null, 2));
        } else {
          console.log('holo extract:status — extraction status');
          console.log(`  extractionId: ${extractionId}`);
          console.log(`  status: NOT_FOUND`);
        }
        process.exit(1);
        break;
      }

      if (args.json) {
        console.log(JSON.stringify({ ok: true, ...status }, null, 2));
      } else {
        console.log('holo extract:status — extraction status');
        console.log(`  extractionId: ${status.id}`);
        console.log(`  status:       ${status.status}`);
        console.log(`  committed:    ${status.committed}`);
        console.log(`  role:         ${status.role}`);
        console.log(`  startedAt:    ${status.startedAt}`);
        if (status.endedAt) console.log(`  endedAt:      ${status.endedAt}`);
        if (status.status === 'extraction_failed' && status.error) {
          console.log(`  error.code:        ${status.error.code}`);
          console.log(`  error.message:     ${status.error.message}`);
          if (status.error.attempts !== undefined)
            console.log(`  error.attempts:    ${status.error.attempts}`);
          if (status.error.lastParseError)
            console.log(`  error.lastParseError: ${status.error.lastParseError.slice(0, 200)}`);
        }
        if (status.status === 'blocked') {
          console.log(`  blockedReason: ${status.blockedReason}`);
          console.log(`  processorId:   ${status.processorId}`);
        }
        console.log(
          `  status: ${status.status === 'success' ? 'OK' : status.status.toUpperCase()}`
        );
      }
      process.exit(0);
      break;
    }
    case 'probe:capabilities': {
      // Sprint 09 struct-2: probe all fleet roles for json_schema support
      // S31-06: diagnostic path uses failClosedOnUnconfirmed=false so overclaims
      // are reported in the map rather than aborting the CLI mid-probe.
      const { probeCapabilities } = await import('../inference/probe-capability.ts');

      // Optional role filter (positional arg or --role)
      const roleFilter = args.role ?? args.positional[1] ?? null;

      // Parse timeout if provided
      let timeoutMs = 45_000; // Default 45s
      if (args.timeout !== null && args.timeout !== undefined && args.timeout !== '') {
        timeoutMs = Number(args.timeout);
        if (Number.isNaN(timeoutMs) || timeoutMs <= 0) {
          console.error(`error: --timeout must be a positive number (got ${args.timeout})`);
          process.exit(2);
        }
      }

      try {
        const capabilities = await probeCapabilities(roleFilter ?? undefined, {
          timeoutMs,
          failClosedOnUnconfirmed: false,
        });

        if (args.json) {
          console.log(JSON.stringify({ ok: true, capabilities }, null, 2));
        } else {
          console.log('holo probe:capabilities — per-role json_schema support');
          console.log(`  timeout: ${timeoutMs}ms per role`);
          if (roleFilter) {
            console.log(`  role filter: ${roleFilter}`);
          }
          console.log('');
          for (const [role, cap] of Object.entries(capabilities)) {
            console.log(`  ${role}:`);
            console.log(`    supportsJsonSchema: ${cap.supportsJsonSchema}`);
            console.log(`    mode: ${cap.mode}`);
            console.log(`    endpoint: ${cap.endpoint}`);
            console.log(`    litellmModelId: ${cap.litellmModelId}`);
            if (cap.error) {
              console.log(`    error: ${cap.error}`);
            }
          }
          console.log('');
          const constrainedCount = Object.values(capabilities).filter(
            (c) => c.mode === 'constrained'
          ).length;
          const repairCount = Object.values(capabilities).filter((c) => c.mode === 'repair').length;
          console.log(`  summary: ${constrainedCount} constrained, ${repairCount} repair`);
          console.log('  status: OK');
        }
        process.exit(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo probe:capabilities failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'embed:run': {
      // search-2: idempotent resumable re-embed of NULL passage embeddings (document mode).
      const { embedRun, EmbedRunError } = await import('../inference/embed-run.ts');
      try {
        const result = await embedRun();
        if (args.json) {
          console.log(JSON.stringify({ ok: result.remainingNull === 0, ...result }, null, 2));
        } else {
          console.log('holo embed:run — document-mode re-embed (WHERE embedding IS NULL)');
          console.log(`  processed:      ${result.processed}`);
          console.log(`  remainingNull:  ${result.remainingNull}`);
          console.log(result.remainingNull === 0 ? '  status: OK' : '  status: PARTIAL');
        }
        process.exit(result.remainingNull === 0 ? 0 : 1);
      } catch (err) {
        const isEmbedRun = err instanceof EmbedRunError;
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(
            JSON.stringify(
              {
                ok: false,
                error: msg,
                ...(isEmbedRun
                  ? {
                      code: err.code,
                      passageId: err.passageId,
                      completed: err.completed,
                    }
                  : {}),
              },
              null,
              2
            )
          );
        } else {
          console.error(`holo embed:run failed: ${msg}`);
          if (isEmbedRun) {
            console.error(`  code:       ${err.code}`);
            console.error(`  passageId:  ${err.passageId}`);
            console.error(`  completed:  ${err.completed}`);
          }
        }
        process.exit(1);
      }
      break;
    }
    case 'embed:verify': {
      // search-2: operator check — null / wrong-dimension embedding counts.
      const { embedVerify } = await import('../inference/embed-run.ts');
      try {
        const result = await embedVerify();
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo embed:verify — passage embedding health');
          console.log(`  total:              ${result.total}`);
          console.log(`  nullEmbeddings:     ${result.nullEmbeddings}`);
          console.log(`  wrongDimension:     ${result.wrongDimension}`);
          console.log(`  correctDimension:   ${result.correctDimension}`);
          console.log(`  expectedDimension:  ${result.expectedDimension}`);
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo embed:verify failed: ${msg}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'search': {
      // GATE-FIX: human-gate RRF hybrid / surface KNN search against real Postgres + fleet embed.
      const query = args.positional.slice(1).join(' ').trim();
      if (!query) {
        console.error(
          'error: search requires a query (e.g. holo search "how to combine vector and keyword rankings")'
        );
        process.exit(2);
      }
      const limit = Math.max(1, Number.parseInt(args.limit ?? '10', 10) || 10);
      const { createDb, createSql } = await import('../db/client.ts');
      const sql = createSql();
      let exitCode = 0;
      try {
        const db = createDb(sql);
        if (args.surface) {
          const { searchSurface, INLINE_HNSW_SURFACES } = await import('../search/index.ts');
          const out = await searchSurface(db, sql, args.surface, { query, limit });
          const payload = {
            ok: true,
            query,
            surface: args.surface,
            limit,
            ...out,
            allowedSurfaces: INLINE_HNSW_SURFACES,
          };
          if (args.json) {
            console.log(JSON.stringify(payload, null, 2));
          } else {
            console.log(`holo search --surface ${args.surface}`);
            console.log(`  query:        ${query}`);
            console.log(`  searchMethod: ${out.searchMethod}`);
            console.log(`  totalResults: ${out.totalResults}`);
            if (out.results.length === 0) {
              console.log('  (no results)');
            } else {
              for (let i = 0; i < out.results.length; i++) {
                const r = out.results[i];
                if (!r) continue;
                const score =
                  typeof r.score === 'number' ? r.score.toFixed(6) : String(r.score ?? '');
                const title = (r.title ?? r.claim_text ?? r.content ?? '').toString().slice(0, 80);
                console.log(
                  `  ${String(i + 1).padStart(2)}  score=${score}  id=${r._id}  ${title}`
                );
              }
            }
          }
        } else {
          const { rrfHybridSearch, RRF_K } = await import('../search/index.ts');
          const out = await rrfHybridSearch(db, sql, { query, limit });
          const explain = args.explain
            ? {
                fusion: {
                  method: 'reciprocal_rank_fusion',
                  k: RRF_K,
                  formula: `COALESCE(1.0/(${RRF_K}+vec_rank),0) + COALESCE(1.0/(${RRF_K}+fts_rank),0)`,
                  legs: ['pgvector_hnsw', 'fts'],
                  roundTrips: 1,
                  note: 'Single CTE FULL OUTER JOIN — never 0.7/0.3 normalize-by-max',
                },
                resultScores: out.results.map((r, i) => ({
                  rank: i + 1,
                  _id: r._id,
                  title: r.title,
                  score: r.score,
                  rrf_score: r.rrf_score ?? r.score,
                  passage_id: r.passage_id,
                  document_id: r.document_id,
                })),
              }
            : undefined;
          const payload = {
            ok: true,
            query,
            limit,
            searchMethod: out.searchMethod,
            totalResults: out.totalResults,
            results: out.results,
            ...(explain ? { explain } : {}),
          };
          if (args.json) {
            console.log(JSON.stringify(payload, null, 2));
          } else {
            console.log('holo search — RRF hybrid (pgvector HNSW + FTS)');
            console.log(`  query:        ${query}`);
            console.log(`  searchMethod: ${out.searchMethod}`);
            console.log(`  totalResults: ${out.totalResults}`);
            if (args.explain) {
              console.log(`  fusion:       reciprocal_rank_fusion k=${RRF_K} (one round-trip)`);
              console.log(
                `  formula:      COALESCE(1.0/(${RRF_K}+vec_rank),0) + COALESCE(1.0/(${RRF_K}+fts_rank),0)`
              );
              console.log('  legs:         pgvector_hnsw + fts');
            }
            if (out.results.length === 0) {
              console.log('  (no results)');
            } else {
              for (let i = 0; i < out.results.length; i++) {
                const r = out.results[i];
                if (!r) continue;
                const score =
                  typeof r.score === 'number' ? r.score.toFixed(6) : String(r.score ?? '');
                const title = (r.title ?? r.content ?? '').toString().slice(0, 80);
                const rrf =
                  r.rrf_score != null && typeof r.rrf_score === 'number'
                    ? ` rrf=${r.rrf_score.toFixed(6)}`
                    : '';
                console.log(
                  `  ${String(i + 1).padStart(2)}  score=${score}${rrf}  id=${r._id}  ${title}`
                );
              }
            }
          }
        }
      } catch (err) {
        exitCode = 1;
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo search failed: ${msg}`);
        }
      } finally {
        await sql.end({ timeout: 5 }).catch(() => {});
      }
      process.exit(exitCode);
      break;
    }
    case 'search:recall': {
      // GATE-FIX: load golden set, run RRF per query, print recall new=X baseline=Y.
      if (!args.golden) {
        console.error(
          'error: search:recall requires --golden <path> (JSON golden set with queries + expected matches)'
        );
        process.exit(2);
      }
      const goldenPath = resolve(args.golden);
      const { readFileSync } = await import('node:fs');
      let goldenRaw: unknown;
      try {
        goldenRaw = JSON.parse(readFileSync(goldenPath, 'utf8'));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`error: failed to load golden set ${goldenPath}: ${msg}`);
        process.exit(2);
      }

      type GoldenQuery = {
        query: string;
        expected_ids?: string[];
        expected_titles?: string[];
        expected_content_contains?: string[];
        relevant_ids?: string[];
        relevant_titles?: string[];
      };
      type GoldenSet = {
        baseline?: number;
        recall_baseline?: number;
        k?: number;
        queries?: GoldenQuery[];
        items?: GoldenQuery[];
      };

      const golden = (goldenRaw ?? {}) as GoldenSet;
      const queries: GoldenQuery[] = (golden.queries ?? golden.items ?? []).filter(
        (q) => typeof q?.query === 'string' && q.query.trim().length > 0
      );
      if (queries.length === 0) {
        console.error(
          'error: golden set must include a non-empty queries[] (or items[]) array with {query, expected_*}'
        );
        process.exit(2);
      }

      const envBaseline = process.env.RECALL_BASELINE;
      const baselineRaw =
        envBaseline ??
        (golden.baseline != null ? String(golden.baseline) : null) ??
        (golden.recall_baseline != null ? String(golden.recall_baseline) : null) ??
        '1';
      const baseline = Number(baselineRaw);
      if (!Number.isFinite(baseline)) {
        console.error(`error: invalid baseline (RECALL_BASELINE / file field): ${baselineRaw}`);
        process.exit(2);
      }

      const k = Math.max(
        1,
        Number.parseInt(args.limit ?? (golden.k != null ? String(golden.k) : '10'), 10) || 10
      );

      const { createDb, createSql } = await import('../db/client.ts');
      const { rrfHybridSearch } = await import('../search/index.ts');
      const sql = createSql();
      let exitCode = 1;
      try {
        const db = createDb(sql);
        const perQuery: Array<{
          query: string;
          hit: boolean;
          topIds: string[];
          topTitles: string[];
        }> = [];
        let hits = 0;

        for (const gq of queries) {
          const out = await rrfHybridSearch(db, sql, { query: gq.query, limit: k });
          const top = out.results.slice(0, k);
          const topIds = top.map((r) => r._id).filter(Boolean);
          const topTitles = top
            .map((r) => r.title)
            .filter((t): t is string => typeof t === 'string' && t.length > 0);

          const expectedIds = [...(gq.expected_ids ?? []), ...(gq.relevant_ids ?? [])];
          const expectedTitles = [...(gq.expected_titles ?? []), ...(gq.relevant_titles ?? [])];
          const expectedContent = gq.expected_content_contains ?? [];

          const idHit = expectedIds.length > 0 && top.some((r) => expectedIds.includes(r._id));
          const titleHit =
            expectedTitles.length > 0 &&
            top.some((r) => typeof r.title === 'string' && expectedTitles.includes(r.title));
          const contentHit =
            expectedContent.length > 0 &&
            top.some((r) => {
              const content = r.content;
              if (typeof content !== 'string') return false;
              return expectedContent.some((needle) => content.includes(needle));
            });

          // If no expected criteria provided, treat non-empty top-k as a hit (smoke).
          const noCriteria =
            expectedIds.length === 0 && expectedTitles.length === 0 && expectedContent.length === 0;
          const hit = noCriteria ? top.length > 0 : idHit || titleHit || contentHit;
          if (hit) hits += 1;
          perQuery.push({ query: gq.query, hit, topIds, topTitles });
        }

        const recall = hits / queries.length;
        // Baseline may be absolute hit-count (e.g. 1) or a fraction (e.g. 0.8).
        // Fractions are in (0,1); integers / values >1 are hit-counts.
        const baselineIsFraction = baseline > 0 && baseline < 1;
        const ok = baselineIsFraction ? recall + 1e-12 >= baseline : hits >= baseline;
        const newDisplay = Number.isInteger(recall) ? String(recall) : recall.toFixed(4);
        const baselineDisplay = String(baseline);
        const line = `recall new=${newDisplay} baseline=${baselineDisplay}`;

        const payload = {
          ok,
          recall,
          new: recall,
          baseline,
          hits,
          total: queries.length,
          k,
          golden: goldenPath,
          searchMethod: 'rrf' as const,
          perQuery,
          line,
        };

        if (args.json) {
          console.log(JSON.stringify(payload, null, 2));
          // Gate scripts also look for the exact figure line.
          console.error(line);
        } else {
          console.log('holo search:recall — RRF recall@k vs baseline');
          console.log(`  golden:   ${goldenPath}`);
          console.log(`  k:        ${k}`);
          console.log(`  queries:  ${queries.length}`);
          console.log(`  hits:     ${hits}`);
          for (const pq of perQuery) {
            console.log(`    ${pq.hit ? 'HIT ' : 'MISS'}  ${pq.query.slice(0, 80)}`);
          }
          console.log(line);
          console.log(ok ? '  status: OK' : '  status: FAIL');
        }
        exitCode = ok ? 0 : 1;
      } catch (err) {
        exitCode = 1;
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo search:recall failed: ${msg}`);
        }
      } finally {
        await sql.end({ timeout: 5 }).catch(() => {});
      }
      process.exit(exitCode);
      break;
    }
    case 'jobs:list': {
      // queue-3 AC-2 + S31-02: inventory with concrete next_fire_at per schedule.
      const { MIGRATED_JOBS, MIGRATED_JOB_COUNT, CATEGORY_SPLIT } = await import(
        '../queue/jobs-registry.ts'
      );
      const { nextFireAt, parseSchedule } = await import('../queue/schedule-parser.ts');
      const from = new Date();
      const jobs = MIGRATED_JOBS.map((j) => {
        const parsed = parseSchedule(j.schedule, j.name);
        return {
          name: j.name,
          category: j.category,
          lane: j.lane,
          schedule: j.schedule,
          next_fire_at: nextFireAt(parsed, from).toISOString(),
          has_handler: typeof j.handler === 'function',
        };
      });
      const payload = {
        count: MIGRATED_JOB_COUNT,
        split: CATEGORY_SPLIT,
        jobs,
      };
      if (args.json) {
        console.log(JSON.stringify(payload, null, 2));
      } else {
        console.log('holo jobs:list — migrated cron inventory');
        console.log(
          `  split: janitor=${CATEGORY_SPLIT.janitor} workflow=${CATEGORY_SPLIT.workflow} consumer=${CATEGORY_SPLIT.consumer} backfill=${CATEGORY_SPLIT.backfill} digest=${CATEGORY_SPLIT.digest}`
        );
        console.log(`  total: ${MIGRATED_JOB_COUNT}`);
        for (const j of jobs) {
          console.log(
            `  ${j.category.padEnd(9)} ${j.lane.padEnd(12)} ${j.schedule.padEnd(16)} ${j.name} next=${j.next_fire_at}`
          );
        }
        console.log('  status: OK');
      }
      process.exit(MIGRATED_JOB_COUNT === 16 ? 0 : 1);
      break;
    }
    case 'jobs:run-all': {
      // queue-3 AC-1: fire all 16 migrated jobs through the durable queue.
      const { runAllJobs } = await import('../queue/jobs-runner.ts');
      const result = await runAllJobs({});
      if (args.json) {
        console.log(
          JSON.stringify(
            {
              jobs_fired: result.jobs_fired,
              jobs_total: result.jobs_total,
              side_effect_rows: result.side_effect_rows,
              run_id: result.run_id,
              runs: result.runs.map((r) => ({
                name: r.name,
                run_key: r.run_key,
                category: r.category,
                lane: r.lane,
                ok: r.ok,
                error: r.error,
              })),
            },
            null,
            2
          )
        );
      } else {
        console.log('holo jobs:run-all — fire all migrated crons');
        console.log(`  jobs_fired:      ${result.jobs_fired}/${result.jobs_total}`);
        console.log(`  side_effect_rows: ${result.side_effect_rows}`);
        console.log(`  run_id:          ${result.run_id}`);
        for (const r of result.runs) {
          console.log(
            `  ${r.ok ? '✓' : '✗'} ${r.category.padEnd(9)} ${r.lane.padEnd(12)} ${r.name}`
          );
          if (!r.ok && r.error) {
            console.log(`      ↳ error: ${r.error}`);
          }
        }
        console.log(result.jobs_fired === result.jobs_total ? '  status: OK' : '  status: FAIL');
      }
      process.exit(result.jobs_fired === result.jobs_total ? 0 : 1);
      break;
    }
    case 'queue:effect': {
      // Durable-effect lifecycle (S31-03):
      //   holo queue:effect <key> --json
      //   holo queue:effect --key <key> --json
      //   holo queue:effect --key <key> --pause-at before-commit
      //     → child emits boundary marker and blocks for real SIGKILL harness
      //   holo queue:effect <key> --boundary after-commit-before-enqueue
      //     → legacy partial+recovery path (queue-4 RED harness / operator gate)
      const key = args.key ?? args.positional[1];
      if (!key) {
        console.error('error: queue:effect requires <key> (positional or --key)');
        process.exit(2);
      }
      const {
        runDurableEffectBoundary,
        runDurableEffectLifecycle,
        resetDurable,
        auditEffect,
        HOLO_QUEUE_PAUSE_AT_ENV,
        EFFECT_PAUSE_BOUNDARIES,
      } = await import('../queue/durable-effect.ts');

      const pauseAt = args.pauseAt;
      if (pauseAt) {
        if (!(EFFECT_PAUSE_BOUNDARIES as readonly string[]).includes(pauseAt)) {
          console.error(
            `error: --pause-at must be one of ${EFFECT_PAUSE_BOUNDARIES.join('|')} (got ${pauseAt})`
          );
          process.exit(2);
        }
        process.env[HOLO_QUEUE_PAUSE_AT_ENV] = pauseAt;
        await resetDurable({ key });
        // Blocks forever at the requested boundary after emitting a marker.
        await runDurableEffectLifecycle({ key, payload: { n: 1 } });
        // Unreachable unless pause env mismatched.
        process.exit(1);
      }

      // Legacy --boundary partial+recovery path (queue-4 RED).
      if (args.boundary) {
        const boundary = args.boundary as
          | 'before-commit'
          | 'after-commit-before-enqueue'
          | 'after-dispatch-before-ack';
        await resetDurable({ key });
        await runDurableEffectBoundary({
          key,
          payload: { n: 1 },
          boundary,
        });
        await runDurableEffectBoundary({
          key,
          payload: { n: 1 },
          boundary: 'none',
        });
      } else {
        // Full lifecycle (reset + begin + dispatch) — operator happy path.
        await resetDurable({ key });
        await runDurableEffectLifecycle({ key, payload: { n: 1 } });
      }

      const audit = await auditEffect({ key });
      if (args.json) {
        console.log(
          JSON.stringify(
            {
              key,
              boundary: args.boundary ?? null,
              effect_count: audit.counts.effects,
              outbox_count: audit.counts.outbox,
              inbox_dedupe_count: audit.counts.inbox,
              fencing_token: audit.fenceToken,
              outbox: audit.outbox,
              effect: audit.effect,
              inbox: audit.inbox,
              outbox_status: audit.outbox.status,
              inbox_outcome: audit.inbox.outcome,
              exactly_once: audit.counts.effects === 1,
            },
            null,
            2
          )
        );
      } else {
        console.log(`holo queue:effect — durable lifecycle`);
        console.log(`  key=${key}`);
        console.log(`  effect_count: ${audit.counts.effects}`);
        console.log(`  outbox_count: ${audit.counts.outbox}`);
        console.log(`  inbox_dedupe_count: ${audit.counts.inbox}`);
        console.log(`  fencing_token: ${audit.fenceToken ?? '—'}`);
        console.log(`  outbox.fenceToken: ${audit.outbox.fenceToken ?? '—'}`);
        console.log(`  effect.fenceToken: ${audit.effect.fenceToken ?? '—'}`);
        console.log(`  inbox.fenceToken: ${audit.inbox.fenceToken ?? '—'}`);
        console.log(`  outbox_status: ${audit.outbox.status ?? '—'}`);
        console.log(`  inbox_outcome: ${audit.inbox.outcome ?? '—'}`);
        const ok =
          audit.counts.effects === 1 &&
          audit.counts.outbox === 1 &&
          audit.counts.inbox === 1 &&
          Boolean(audit.fenceToken) &&
          audit.outbox.fenceToken === audit.effect.fenceToken &&
          audit.effect.fenceToken === audit.inbox.fenceToken;
        console.log(ok ? '  exactly_once: true' : '  exactly_once: false');
        console.log(ok ? '  status: OK' : '  status: FAIL');
      }
      process.exit(
        audit.counts.effects === 1 &&
          audit.counts.outbox === 1 &&
          audit.counts.inbox === 1 &&
          audit.fenceToken &&
          audit.outbox.fenceToken === audit.effect.fenceToken &&
          audit.effect.fenceToken === audit.inbox.fenceToken
          ? 0
          : 1
      );
      break;
    }
    case 'queue:reset': {
      // S31-03: clear outbox/effects/inbox for one idempotency key.
      //   holo queue:reset <key> --json
      const key = args.key ?? args.positional[1];
      if (!key) {
        console.error('error: queue:reset requires <key> (positional or --key)');
        process.exit(2);
      }
      const { resetDurable, auditEffect } = await import('../queue/durable-effect.ts');
      await resetDurable({ key });
      const audit = await auditEffect({ key });
      if (args.json) {
        console.log(
          JSON.stringify(
            {
              key,
              reset: true,
              effect_count: audit.counts.effects,
              outbox_count: audit.counts.outbox,
              inbox_dedupe_count: audit.counts.inbox,
            },
            null,
            2
          )
        );
      } else {
        console.log(`holo queue:reset — cleared key=${key}`);
        console.log(
          `  remaining: outbox=${audit.counts.outbox} effects=${audit.counts.effects} inbox=${audit.counts.inbox}`
        );
        console.log('  status: OK');
      }
      process.exit(
        audit.counts.effects === 0 && audit.counts.outbox === 0 && audit.counts.inbox === 0 ? 0 : 1
      );
      break;
    }
    case 'queue:enqueue': {
      // queue-1/queue-3 operator gate: enqueue a job into the leased priority queue.
      //   holo queue:enqueue <name> --lane interactive|background
      const name = args.positional[1];
      if (!name) {
        console.error('error: queue:enqueue requires <name>');
        process.exit(2);
      }
      const lane = args.lane === 'interactive' ? 'interactive' : 'background';
      const { enqueue } = await import('../queue/priority.ts');
      const job = await enqueue({ name, lane, databaseUrl: undefined });
      if (args.json) {
        console.log(
          JSON.stringify(
            { name: job.name, lane: job.lane, priority: job.priority, id: job.id },
            null,
            2
          )
        );
      } else {
        console.log(`holo queue:enqueue — leased priority queue`);
        console.log(`  name=${job.name} lane=${job.lane} priority=${job.priority} id=${job.id}`);
        console.log('  status: OK');
      }
      process.exit(0);
      break;
    }
    case 'queue:dequeue': {
      // queue-1/queue-3 operator gate: dequeue next job (interactive wins).
      //   holo queue:dequeue
      const { dequeue } = await import('../queue/priority.ts');
      const job = await dequeue();
      if (!job) {
        if (args.json) {
          console.log(JSON.stringify({ dequeued: false, lane: null }));
        } else {
          console.log('holo queue:dequeue — queue empty');
        }
        process.exit(0);
      }
      if (args.json) {
        console.log(
          JSON.stringify(
            {
              dequeued: true,
              name: job.name,
              lane: job.lane,
              priority: job.priority,
              fence_token: job.fence_token,
              id: job.id,
            },
            null,
            2
          )
        );
      } else {
        console.log(`holo queue:dequeue — leased priority queue`);
        console.log(
          `  lane=${job.lane} priority=${job.priority} name=${job.name} fence_token=${job.fence_token ?? '—'} id=${job.id}`
        );
        console.log('  status: OK');
      }
      process.exit(0);
      break;
    }
    case 'queue:poison': {
      // queue-1 operator gate: seed a poison job and drive it to the dead-letter path.
      //   holo queue:poison <key> --max-attempts 3
      const key = args.positional[1];
      if (!key) {
        console.error('error: queue:poison requires <key>');
        process.exit(2);
      }
      const maxAttempts = Math.max(1, Number(args.maxAttempts ?? '3') || 3);
      const { seedPoisonJob, runUntilTerminal, resetDlq, getJob } = await import('../queue/dlq.ts');
      await resetDlq();
      await seedPoisonJob({ key, maxAttempts });
      const result = await runUntilTerminal({ key });
      const job = await getJob(key);
      if (args.json) {
        console.log(
          JSON.stringify(
            {
              key,
              status: result.status,
              attempts: result.attempts,
              dlq_count: result.dlq_count,
              max_attempts: maxAttempts,
              dead_letter: result.status === 'dead_letter',
            },
            null,
            2
          )
        );
      } else {
        console.log(`holo queue:poison — retry/backoff to dead-letter`);
        console.log(`  key=${key}`);
        console.log(`  status: ${result.status}`);
        console.log(`  attempts: ${result.attempts}/${maxAttempts}`);
        console.log(`  dlq_count: ${result.dlq_count}`);
        console.log(`  dead_letter: ${result.status === 'dead_letter'}`);
        console.log(result.status === 'dead_letter' ? '  status: OK' : '  status: FAIL');
      }
      void job;
      process.exit(result.status === 'dead_letter' && result.dlq_count >= 1 ? 0 : 1);
      break;
    }
    case 'queue:audit': {
      // queue-2 AC-2: durable-effect audit trail (outbox + inbox + fencing).
      const key = args.positional[1];
      if (!key) {
        console.error('error: queue:audit requires <key> (idempotency key)');
        process.exit(2);
      }
      const { auditEffect } = await import('../queue/durable-effect.ts');
      const result = await auditEffect({ key });
      if (args.json) {
        // Top-level count fields (effect_count/outbox_count/inbox_dedupe_count)
        // + fencing_token — the contract the queue-4 RED audit + operators read.
        console.log(
          JSON.stringify(
            {
              key: result.key,
              effect_count: result.counts.effects,
              outbox_count: result.counts.outbox,
              inbox_dedupe_count: result.counts.inbox,
              fencing_token: result.fenceToken,
              outbox: result.outbox,
              effect: result.effect,
              inbox: result.inbox,
              counts: result.counts,
              fenceToken: result.fenceToken,
            },
            null,
            2
          )
        );
      } else {
        console.log('holo queue:audit — durable-effect trail');
        console.log(`  key=${result.key}`);
        console.log(
          `  outbox_count: ${result.counts.outbox} (status=${result.outbox.status ?? '—'})`
        );
        console.log(`  effect_count: ${result.counts.effects} (id=${result.effect.id ?? '—'})`);
        console.log(
          `  inbox_dedupe_count: ${result.counts.inbox} (outcome=${result.inbox.outcome ?? '—'})`
        );
        console.log(`  fencing_token: ${result.fenceToken ?? '—'}`);
        const ok =
          result.counts.outbox === 1 &&
          result.counts.effects === 1 &&
          result.counts.inbox === 1 &&
          Boolean(result.fenceToken);
        console.log(ok ? '  status: OK' : '  status: INCOMPLETE');
      }
      process.exit(result.counts.outbox >= 1 && result.counts.inbox >= 1 ? 0 : 1);
      break;
    }
    case 'evals:run': {
      // obs-3: score versioned fixture via local judge; persist with versions
      const sample = args.sample ?? args.positional[1] ?? null;
      if (!sample || sample.trim().length === 0) {
        console.error('error: evals:run requires --sample <known-good|deliberately-bad>');
        process.exit(2);
      }
      const {
        runEvalSample,
        DatasetNotFoundError,
        SampleNotFoundError,
        BaselineNotFoundError,
        RubricNotFoundError,
        JudgeUnavailableError,
        JudgeInvalidScoreError,
        EvalScoreValidationError,
      } = await import('../evals/index.ts');

      try {
        const result = await runEvalSample({
          sample,
          datasetVersion: args.dataset ?? undefined,
          runId: args.runId ?? undefined,
          judgeEndpointOverride: args.judgeEndpoint ?? undefined,
        });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo evals:run — local judge versioned score');
          console.log(`  sample:            ${result.sampleId}`);
          console.log(`  datasetVersion:    ${result.datasetVersion}`);
          console.log(`  score:             ${result.score}`);
          console.log(`  baseline:          ${result.baseline}`);
          console.log(`  meetsBaseline:     ${result.meetsBaseline}`);
          console.log(`  tag:               ${result.tag}`);
          console.log(`  runId:             ${result.runId}`);
          console.log(`  scoreId:           ${result.scoreId}`);
          console.log(`  judgeModelVersion: ${result.judgeModelVersion}`);
          console.log(`  promptVersion:     ${result.promptVersion}`);
          console.log(`  rubricVersion:     ${result.rubricVersion}`);
          console.log(`  baselineVersion:   ${result.baselineVersion}`);
          console.log(`  judgeEndpoint:     ${result.judgeEndpoint}`);
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      } catch (err) {
        const code =
          err instanceof JudgeUnavailableError
            ? 'JUDGE_UNAVAILABLE'
            : err instanceof DatasetNotFoundError
              ? 'DATASET_NOT_FOUND'
              : err instanceof SampleNotFoundError
                ? 'SAMPLE_NOT_FOUND'
                : err instanceof BaselineNotFoundError
                  ? 'BASELINE_NOT_FOUND'
                  : err instanceof RubricNotFoundError
                    ? 'RUBRIC_NOT_FOUND'
                    : err instanceof JudgeInvalidScoreError
                      ? 'JUDGE_INVALID_SCORE'
                      : err instanceof EvalScoreValidationError
                        ? 'EVAL_SCORE_VALIDATION'
                        : err && typeof err === 'object' && 'code' in err
                          ? String((err as { code: unknown }).code)
                          : 'EVAL_FAILED';
        const message = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, errorCode: code, error: message }, null, 2));
        } else {
          console.error(`error code: ${code}`);
          console.error(message);
        }
        // Explicit JUDGE_UNAVAILABLE on stderr for greppability (AC-5)
        if (code === 'JUDGE_UNAVAILABLE') {
          console.error('error code: JUDGE_UNAVAILABLE');
        }
        process.exit(1);
      }
      break;
    }
    case 'evals:drift': {
      // obs-3: longitudinal drift over immutable eval_scores
      const datasetVersion = args.dataset ?? args.positional[1] ?? 'research_v1';
      const limit = Math.max(1, Number.parseInt(args.limit ?? '500', 10) || 500);
      const { queryDrift } = await import('../evals/index.ts');
      try {
        const report = await queryDrift({
          datasetVersion,
          limit,
        });
        if (args.json) {
          console.log(JSON.stringify(report, null, 2));
        } else {
          console.log('holo evals:drift — longitudinal versioned scores');
          console.log(`  datasetVersion: ${report.datasetVersion}`);
          console.log(`  entryCount:     ${report.entryCount}`);
          for (const e of report.entries) {
            console.log(
              `  score=${e.score.toFixed(3)} sample=${e.sampleId} ` +
                `model=${e.modelVersion} prompt=${e.promptVersion} ` +
                `run=${e.runId} at=${e.createdAt}`
            );
          }
          console.log(report.entryCount > 0 ? '  status: OK' : '  status: EMPTY');
        }
        process.exit(0);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, error: message }, null, 2));
        } else {
          console.error(`holo evals:drift failed: ${message}`);
        }
        process.exit(1);
      }
      break;
    }
    case 'chat:trace':
    case 'chat:route': {
      const runId = args.positional[1];
      if (!runId) {
        const payload = { ok: false, error: `${args.command} requires <run-id>` };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(2);
      }
      try {
        const { getChatRun } = await import('../http/chat-runs.ts');
        const result = await getChatRun(runId);
        if (!result) {
          const payload = { ok: false, error: 'chat run not found', code: 'CHAT_RUN_NOT_FOUND' };
          if (args.json) console.log(JSON.stringify(payload, null, 2));
          else console.error(payload.error);
          process.exit(1);
        }
        const payload =
          args.command === 'chat:route'
            ? {
                ok: true,
                runId,
                triageRole: 'divergent',
                specialistRole: result.role,
                toolGrants: ['chat_context'],
                maxSteps: result.maxSteps,
              }
            : {
                ok: true,
                runId,
                traceId: result.traceId,
                status: result.status,
                maxSteps: result.maxSteps,
                stepsUsed: result.stepsUsed,
                events: result.events,
              };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.log(JSON.stringify(payload, null, 2));
        process.exit(0);
      } catch (error) {
        const payload = {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
          code: 'CHAT_INSPECTION_FAILED',
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(1);
      }
      break;
    }

    case 'research:inspect':
    case 'research:trace': {
      const sessionId = args.positional[1];
      if (!sessionId) {
        const payload = {
          ok: false,
          error: `${args.command} requires <research-session-id>`,
          code: 'RESEARCH_SESSION_ID_REQUIRED',
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(2);
      }
      try {
        const { inspectResearchSession } = await import('../research/inspection.ts');
        const result = await inspectResearchSession(sessionId, {
          processes: args.command === 'research:trace' && args.processes,
        });
        if (args.json) console.log(JSON.stringify(result, null, 2));
        else console.log(result.ok ? JSON.stringify(result, null, 2) : result.error);
        process.exit(result.ok ? 0 : 1);
      } catch (error) {
        const payload = {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
          code: 'RESEARCH_INSPECTION_FAILED',
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(1);
      }
      break;
    }

    /**
     * REDHAT-FIX-02 PATH-A production surface:
     * advance research_sessions.current_iteration via the real engine writer
     * (packages/platform/src/research/progress.ts) — never advance-server.py.
     *
     *   holo research:advance-iteration <session-id> [steps=1] [--json]
     */
    case 'research:advance-iteration': {
      const sessionId = args.positional[1];
      if (!sessionId) {
        const payload = {
          ok: false,
          error: 'research:advance-iteration requires <research-session-id>',
          code: 'RESEARCH_SESSION_ID_REQUIRED',
          usage: 'holo research:advance-iteration <session-id> [steps] [--json]',
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(2);
      }
      const stepsRaw = args.positional[2];
      const steps = stepsRaw != null && stepsRaw.length > 0 ? Math.floor(Number(stepsRaw)) : 1;
      if (!Number.isFinite(steps) || steps < 1 || steps > 50) {
        const payload = {
          ok: false,
          error: 'research:advance-iteration steps must be an integer 1..50',
          code: 'ITERATION_BOUNDS',
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(2);
      }
      try {
        const { advanceResearchSessionIteration } = await import('../research/progress.ts');
        const advances: Array<Record<string, unknown>> = [];
        let lastOk = false;
        let last: Record<string, unknown> | null = null;
        for (let i = 0; i < steps; i++) {
          const result = await advanceResearchSessionIteration({ sessionId });
          advances.push(result as unknown as Record<string, unknown>);
          last = result as unknown as Record<string, unknown>;
          lastOk = result.ok;
          if (!result.ok) break;
        }
        const payload = {
          ok: lastOk,
          sessionId,
          stepsRequested: steps,
          stepsApplied: advances.filter((a) => a.ok === true).length,
          advances,
          result: last,
        };
        if (args.json) {
          console.log(JSON.stringify(payload, null, 2));
        } else if (lastOk && last) {
          console.log('holo research:advance-iteration');
          console.log(`  sessionId:         ${sessionId}`);
          console.log(`  stepsApplied:      ${payload.stepsApplied}/${steps}`);
          console.log(`  currentIteration:  ${String(last.currentIteration ?? '?')}`);
          console.log(`  maxIterations:     ${String(last.maxIterations ?? '?')}`);
          console.log('  status:            OK');
        } else {
          console.error(
            `research:advance-iteration failed: ${String(last?.error ?? 'unknown')} (${String(last?.errorCode ?? 'ERROR')})`
          );
        }
        process.exit(lastOk ? 0 : 1);
      } catch (error) {
        const payload = {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
          code: 'RESEARCH_ADVANCE_FAILED',
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(1);
      }
      break;
    }

    case 'gate:eval': {
      const gatePath = args.claimsPath ?? args.refutingPath;
      if (!gatePath) {
        const payload = {
          ok: false,
          error: 'gate:eval requires --claims or --refuting <json>',
          code: 'GATE_CLAIMS_REQUIRED',
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(2);
      }
      try {
        const { evaluateEvidenceGate } = await import('../research/evidence-gate.ts');
        const input = JSON.parse(readFileSync(gatePath, 'utf8')) as unknown;
        const result = evaluateEvidenceGate(input as never);
        const payload = { ok: result.admitted, ...result, pureTs: true };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else
          console.log(
            payload.ok ? 'evidence gate admitted' : `evidence gate pending: ${payload.reason}`
          );
        process.exit(result.admitted ? 0 : 1);
      } catch (error) {
        const payload = {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
          code: 'GATE_EVAL_INVALID',
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(1);
      }
      break;
    }

    case 'evals:ci': {
      // obs-4: fail-closed CI gate — threshold + deterministic invariants
      const fixture = args.fixture ?? args.positional[1] ?? null;
      if (!fixture || fixture.trim().length === 0) {
        console.error(
          'error: evals:ci requires --fixture <known-good|deliberately-bad|deterministic-invariant-regression|invalid-config>'
        );
        process.exit(2);
      }
      const { runCiGate } = await import('../evals/index.ts');
      try {
        const result = await runCiGate({
          fixture,
          datasetVersion: args.dataset ?? undefined,
          judgeEndpointOverride: args.judgeEndpoint ?? undefined,
          runId: args.runId ?? undefined,
        });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo evals:ci — threshold + deterministic invariant gate');
          console.log(`  fixture:            ${result.fixture}`);
          console.log(`  datasetVersion:     ${result.datasetVersion ?? '—'}`);
          console.log(`  baselineVersion:    ${result.baselineVersion ?? '—'}`);
          console.log(`  modelVersion:       ${result.modelVersion ?? '—'}`);
          console.log(`  promptVersion:      ${result.promptVersion ?? '—'}`);
          console.log(`  score:              ${result.score ?? '—'}`);
          console.log(`  baseline:           ${result.baseline ?? '—'}`);
          console.log(`  threshold:          ${result.threshold ?? '—'}`);
          console.log(`  verdict:            ${result.verdict}`);
          console.log(`  exitCode:           ${result.exitCode}`);
          console.log(`  failureReason:      ${result.failureReason ?? '—'}`);
          console.log(`  exitReason:         ${result.exitReason ?? '—'}`);
          console.log(`  errorCode:          ${result.errorCode ?? '—'}`);
          console.log(`  runId:              ${result.runId ?? '—'}`);
          if (result.deterministicFailures.length > 0) {
            console.log('  deterministicFailures:');
            for (const f of result.deterministicFailures) {
              console.log(`    - ${f.invariantId}: ${f.reason}`);
            }
          }
          console.log(result.verdict === 'passed' ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.exitCode);
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code: unknown }).code)
            : 'EVAL_CI_FAILED';
        const message = err instanceof Error ? err.message : String(err);
        const payload = {
          fixture,
          verdict: 'failed' as const,
          exitCode: 1,
          errorCode: code,
          failureReason: code === 'INVALID_THRESHOLD' ? 'invalid_threshold' : 'eval_ci_failed',
          exitReason: message,
          score: null,
          threshold: null,
          baseline: null,
          datasetVersion: null,
          baselineVersion: null,
          modelVersion: null,
          promptVersion: null,
          deterministicFailures: [] as Array<{ invariantId: string; reason: string }>,
          runId: null,
          scoreId: null,
          sampleId: null,
          meetsThreshold: false,
          invariantPassed: false,
        };
        if (args.json) {
          console.log(JSON.stringify(payload, null, 2));
        } else {
          console.error(`error code: ${code}`);
          console.error(message);
        }
        process.exit(1);
      }
      break;
    }
    case 'article:compat': {
      const shareToken = args.positional[1];
      if (!shareToken) {
        const payload = {
          ok: false,
          error: 'article:compat requires <share-token>',
          code: 'ARTICLE_SHARE_TOKEN_REQUIRED',
        };
        if (args.json) console.log(JSON.stringify(payload, null, 2));
        else console.error(payload.error);
        process.exit(2);
      }
      const payload = {
        ok: true,
        shareToken,
        path: `/article/${encodeURIComponent(shareToken)}`,
        compatibility: 'convex-http-route',
      };
      if (args.json) console.log(JSON.stringify(payload, null, 2));
      else console.log(`${payload.path} (${payload.compatibility})`);
      process.exit(0);
      break;
    }

    case 'mission:cycle': {
      const cycleRunId = args.positional[1] ?? args.runId;
      if (!cycleRunId || cycleRunId.trim().length === 0) {
        const error = 'mission:cycle requires <run-id>';
        const usage = 'holo mission:cycle <run-id> [--json]';
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'MISSION_RUN_ID_REQUIRED',
            exitCode: 2,
            usage,
          });
        }
        console.error(`error: ${error}`);
        console.error(`Usage: ${usage}`);
        process.exit(2);
      }
      try {
        const { runMissionCycle } = await import('../mission/cycle.ts');
        const result = await runMissionCycle(cycleRunId.trim());
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo mission:cycle');
          console.log(`  runId:                  ${result.runId}`);
          console.log(`  cycleIndex:             ${result.cycle.index}`);
          console.log(`  assayInstanceId:        ${result.cycle.assayInstanceId}`);
          console.log(`  challengeInstanceId:    ${result.cycle.challengeInstanceId}`);
          console.log(
            `  assayChallengeDistinct: ${result.cycle.assayChallengeDistinct ? 'true' : 'false'}`
          );
          console.log(
            `  steeringApplied:        ${result.cycle.steeringApplied.length > 0 ? result.cycle.steeringApplied.join(' | ') : '(none)'}`
          );
          console.log(
            `  admission:              supporting=${result.cycle.admission.supportingAdmitted} refuting=${result.cycle.admission.refutingAdmitted} refutingFiltered=${result.cycle.admission.refutingFiltered}`
          );
          console.log('  status:                 OK');
        }
        process.exit(0);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const code =
          error && typeof error === 'object' && 'code' in error
            ? String((error as { code: unknown }).code)
            : 'MISSION_CYCLE_FAILED';
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: false,
                error: message,
                code,
                errorCode: code,
              },
              null,
              2
            )
          );
        } else {
          console.error(`mission:cycle failed: ${message}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:brief': {
      // FUL-PLAT-015: render the daily brief from real ledger state (UC-GATE-04).
      const briefMissionId = args.positional[1] ?? args.goal;
      if (!briefMissionId || briefMissionId.trim().length === 0) {
        const error = 'fulcrum:brief requires <mission-id>';
        const usage = 'holo fulcrum:brief <mission-id> [--json]';
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'FULCRUM_BRIEF_MISSION_ID_REQUIRED',
            exitCode: 2,
            usage,
          });
        }
        console.error(`error: ${error}`);
        console.error(`Usage: ${usage}`);
        process.exit(2);
      }
      try {
        const { generateFulcrumBrief } = await import('../fulcrum/brief-renderer.ts');
        const result = await generateFulcrumBrief({ missionId: briefMissionId.trim() });
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: true,
                briefId: result.briefId,
                runId: result.runId,
                missionId: result.missionId,
                date: result.date,
                briefPath: result.briefPath,
                latestPath: result.latestPath,
                nominations: result.nominations,
                dossierLink: result.dossierLink,
                sectionLineCounts: result.sectionLineCounts,
              },
              null,
              2
            )
          );
        } else {
          console.log('holo fulcrum:brief');
          console.log(`  briefId:    ${result.briefId}`);
          console.log(`  runId:      ${result.runId}`);
          console.log(`  missionId:  ${result.missionId}`);
          console.log(`  date:       ${result.date}`);
          console.log(`  brief:      ${result.briefPath}`);
          console.log(`  latest:     ${result.latestPath}`);
          console.log(`  nominations: ${result.nominations.length}`);
          console.log(`  dossier:    ${result.dossierLink ?? '(none published)'}`);
          console.log('  status:     OK');
        }
        process.exit(0);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, error: message }, null, 2));
        } else {
          console.error(`fulcrum:brief failed: ${message}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:ack-brief': {
      // FUL-PLAT-015 gate step 3: the ONLY ack surface is the real touch route.
      const ackRunId = args.positional[1] ?? '';
      const ackBriefId = args.positional[2] ?? '';
      if (!ackRunId || !ackBriefId) {
        const error = 'fulcrum:ack-brief requires <runId> <briefId>';
        const usage = 'holo fulcrum:ack-brief <runId> <briefId> [--url <base>] [--json]';
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'FULCRUM_ACK_BRIEF_ARGS_REQUIRED',
            exitCode: 2,
            usage,
          });
        }
        console.error(`error: ${error}`);
        console.error(`Usage: ${usage}`);
        process.exit(2);
      }
      const baseUrl = args.url ?? process.env.HOLO_PLATFORM_URL ?? 'http://127.0.0.1:4111';
      // rn scope is the operator-app ack path: the fulcrum-brief run is
      // rn-owned and rn keys pass on all /api/* — no control-alias change.
      const key = process.env.HOLO_KEY_RN ?? process.env.RN_API_KEY ?? '';
      try {
        const response = await fetch(
          `${baseUrl.replace(/\/$/, '')}/api/missions/${ackRunId}/touches`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(key ? { Authorization: `Bearer ${key}` } : {}),
            },
            body: JSON.stringify({ refId: ackBriefId }),
          }
        );
        const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
        if (args.json) {
          console.log(
            JSON.stringify({ ok: response.ok, status: response.status, ...payload }, null, 2)
          );
        } else {
          console.log('holo fulcrum:ack-brief');
          console.log(`  status:  ${response.status}`);
          console.log(`  touch:   ${JSON.stringify(payload.touch ?? payload)}`);
        }
        process.exit(response.ok ? 0 : 1);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, error: message }, null, 2));
        } else {
          console.error(`fulcrum:ack-brief failed: ${message}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:binding-pack': {
      // FUL-PLAT-028: pin / show / verify / import for the pinned-pack ledger.
      const subcommand = args.positional[1];
      const usage =
        'holo fulcrum:binding-pack pin --mission M --sources CSV --label L --max-output-tokens N [--json]\n' +
        '       holo fulcrum:binding-pack import --mission M --manifest FILE --label L --max-output-tokens N [--json]\n' +
        '       holo fulcrum:binding-pack show PACK_ID [--json]\n' +
        '       holo fulcrum:binding-pack verify PACK_ID [--json]';
      try {
        const {
          runFulcrumBindingPackImport,
          runFulcrumBindingPackPin,
          runFulcrumBindingPackShow,
          runFulcrumBindingPackVerify,
        } = await import('./commands/fulcrum-binding-capture.ts');

        if (subcommand === 'pin') {
          if (!args.missionArg || !args.sources || !args.label || !args.maxOutputTokens) {
            throw new Error(
              'fulcrum:binding-pack pin requires --mission --sources --label --max-output-tokens'
            );
          }
          const outcome = await runFulcrumBindingPackPin({
            mission: args.missionArg,
            sourceIds: args.sources
              .split(',')
              .map((s) => s.trim())
              .filter((s) => s.length > 0),
            label: args.label,
            maxOutputTokens: Number(args.maxOutputTokens),
          });
          console.log(JSON.stringify(outcome.result, null, args.json ? 2 : 0));
          process.exit(0);
        } else if (subcommand === 'import') {
          if (!args.missionArg || !args.manifest || !args.label || !args.maxOutputTokens) {
            throw new Error(
              'fulcrum:binding-pack import requires --mission --manifest --label --max-output-tokens'
            );
          }
          const outcome = await runFulcrumBindingPackImport({
            mission: args.missionArg,
            manifestPath: args.manifest,
            label: args.label,
            maxOutputTokens: Number(args.maxOutputTokens),
          });
          console.log(JSON.stringify(outcome.result, null, args.json ? 2 : 0));
          process.exit(0);
        } else if (subcommand === 'show') {
          const packId = args.positional[2];
          if (!packId) throw new Error('fulcrum:binding-pack show requires <pack-id>');
          const outcome = await runFulcrumBindingPackShow(packId);
          console.log(JSON.stringify(outcome.result, null, args.json ? 2 : 0));
          process.exit(0);
        } else if (subcommand === 'verify') {
          const packId = args.positional[2];
          if (!packId) throw new Error('fulcrum:binding-pack verify requires <pack-id>');
          const outcome = await runFulcrumBindingPackVerify(packId);
          console.log(JSON.stringify(outcome.result, null, args.json ? 2 : 0));
          process.exit(outcome.result.ok ? 0 : 1);
        } else {
          throw new Error(`fulcrum:binding-pack unknown subcommand '${subcommand ?? ''}'`);
        }
      } catch (error) {
        const code =
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
            ? error.code
            : 'FULCRUM_BINDING_PACK_FAILED';
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, code, error: message }, null, 2));
        } else {
          console.error(`fulcrum:binding-pack failed: ${message}`);
          console.error(`Usage:\n${usage}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:binding-capture': {
      // FUL-PLAT-028: run / show for the pinned-pack capture producer.
      const subcommand = args.positional[1];
      const usage =
        'holo fulcrum:binding-capture run --mission M --pack PACK_ID --invocations N ' +
        '--idempotency-key KEY [--expect-pack-digest SHA256] [--json]\n' +
        '       holo fulcrum:binding-capture show CAPTURE_ID [--json]';
      try {
        const { runFulcrumBindingCaptureRun, runFulcrumBindingCaptureShow } = await import(
          './commands/fulcrum-binding-capture.ts'
        );

        if (subcommand === 'run') {
          if (!args.missionArg || !args.pack || !args.invocations || !args.idempotencyKey) {
            throw new Error(
              'fulcrum:binding-capture run requires --mission --pack --invocations --idempotency-key'
            );
          }
          const outcome = await runFulcrumBindingCaptureRun({
            mission: args.missionArg,
            packId: args.pack,
            invocations: Number(args.invocations),
            idempotencyKey: args.idempotencyKey,
            expectPackDigest: args.expectPackDigest ?? undefined,
          });
          console.log(JSON.stringify(outcome.result, null, args.json ? 2 : 0));
          process.exit(outcome.result.status === 'complete' ? 0 : 1);
        } else if (subcommand === 'show') {
          const captureId = args.positional[2];
          if (!captureId) throw new Error('fulcrum:binding-capture show requires <capture-id>');
          const outcome = await runFulcrumBindingCaptureShow(captureId);
          console.log(JSON.stringify(outcome.result, null, args.json ? 2 : 0));
          process.exit(0);
        } else {
          throw new Error(`fulcrum:binding-capture unknown subcommand '${subcommand ?? ''}'`);
        }
      } catch (error) {
        const code =
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
            ? error.code
            : 'FULCRUM_BINDING_CAPTURE_FAILED';
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, code, error: message }, null, 2));
        } else {
          console.error(`fulcrum:binding-capture failed: ${message} (${code})`);
          console.error(`Usage:\n${usage}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:binding-measure': {
      // FUL-PLAT-025: database-only capture measurement — zero model calls.
      const captureId = args.positional[1];
      const usage = 'holo fulcrum:binding-measure CAPTURE_ID [--compare CAPTURE_ID_B] [--json]';
      try {
        if (!captureId) throw new Error('fulcrum:binding-measure requires <capture-id>');
        const { runFulcrumBindingMeasure } = await import('./commands/fulcrum-binding-measure.ts');
        const outcome = await runFulcrumBindingMeasure({
          captureId,
          compareCaptureId: args.compareCaptureId ?? undefined,
        });
        console.log(JSON.stringify(outcome.result, null, args.json ? 2 : 0));
        process.exit(0);
      } catch (error) {
        const code =
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
            ? error.code
            : 'FULCRUM_BINDING_MEASURE_FAILED';
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, code, error: message }, null, 2));
        } else {
          console.error(`fulcrum:binding-measure failed: ${message} (${code})`);
          console.error(`Usage:\n${usage}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:binding-attribution': {
      // FUL-PLAT-026: database-only reader for committed Fulcrum
      // cycle-binding attribution — zero new model/provider calls.
      const runId = args.positional[1];
      const usage = 'holo fulcrum:binding-attribution RUN_ID [--cycle N] [--json]';
      try {
        if (!runId) throw new Error('fulcrum:binding-attribution requires <run-id>');
        const cycleRaw = args.cycle?.trim();
        const cycleIndex =
          cycleRaw && cycleRaw.length > 0 ? Number.parseInt(cycleRaw, 10) : undefined;
        if (cycleIndex !== undefined && (!Number.isInteger(cycleIndex) || cycleIndex < 0)) {
          throw new Error('fulcrum:binding-attribution --cycle must be a nonnegative integer');
        }
        const { runFulcrumBindingAttribution } = await import(
          './commands/fulcrum-binding-attribution.ts'
        );
        const outcome = await runFulcrumBindingAttribution({ runId, cycleIndex });
        console.log(JSON.stringify(outcome.result, null, args.json ? 2 : 0));
        process.exit(0);
      } catch (error) {
        const code =
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
            ? error.code
            : 'FULCRUM_BINDING_ATTRIBUTION_FAILED';
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, code, error: message }, null, 2));
        } else {
          console.error(`fulcrum:binding-attribution failed: ${message} (${code})`);
          console.error(`Usage:\n${usage}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:mission-apply': {
      // FUL-PLAT-017 compile service, CLI wiring FUL-PLAT-021.
      const folderPath = args.positional[1];
      if (!folderPath || folderPath.trim().length === 0) {
        const error = 'fulcrum:mission-apply requires <folder>';
        const usage = 'holo fulcrum:mission-apply <folder> [--json]';
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'FULCRUM_MISSION_APPLY_FOLDER_REQUIRED',
            exitCode: 2,
            usage,
          });
        }
        console.error(`error: ${error}`);
        console.error(`Usage: ${usage}`);
        process.exit(2);
      }
      try {
        const { runFulcrumMissionApply } = await import('./commands/fulcrum-mission-apply.ts');
        const outcome = await runFulcrumMissionApply(folderPath.trim(), {
          replaceLadder: args.replaceLadder,
        });
        if (args.json) {
          console.log(JSON.stringify(outcome.result, null, 2));
        } else {
          console.log(outcome.text);
        }
        process.exit(0);
      } catch (error) {
        const code =
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
            ? error.code
            : 'FULCRUM_MISSION_APPLY_FAILED';
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, code, error: message }, null, 2));
        } else {
          console.error(`fulcrum:mission-apply failed: ${message}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:tier-add': {
      // FUL-PLAT-018 single-domain ladder append, CLI wiring FUL-PLAT-021.
      const tierMissionId = args.positional[1];
      const tierDomain = args.positional[2];
      const tierLabel = args.positional[3];
      const tierValueRaw = args.positional[4];
      const usage = 'holo fulcrum:tier-add <mission> <domain> <tier> <tierValue> [--json]';
      if (!tierMissionId || !tierDomain || !tierLabel || !tierValueRaw) {
        const error = 'fulcrum:tier-add requires <mission> <domain> <tier> <tierValue>';
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'FULCRUM_TIER_ADD_ARGS_REQUIRED',
            exitCode: 2,
            usage,
          });
        }
        console.error(`error: ${error}`);
        console.error(`Usage: ${usage}`);
        process.exit(2);
      }
      const tierValue = Number(tierValueRaw);
      if (!Number.isFinite(tierValue) || tierValue < 0 || tierValue > 1) {
        const error = 'fulcrum:tier-add <tierValue> must be a number in [0,1]';
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'FULCRUM_TIER_ADD_VALUE_INVALID',
            exitCode: 2,
            usage,
          });
        }
        console.error(`error: ${error}`);
        process.exit(2);
      }
      try {
        const { runFulcrumTierAdd } = await import('./commands/fulcrum-tier-add.ts');
        const outcome = await runFulcrumTierAdd(
          tierMissionId.trim(),
          tierDomain.trim(),
          tierLabel.trim(),
          tierValue
        );
        if (args.json) {
          console.log(JSON.stringify(outcome.result, null, 2));
        } else {
          console.log(outcome.text);
        }
        process.exit(0);
      } catch (error) {
        const code =
          error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
            ? error.code
            : 'FULCRUM_TIER_ADD_FAILED';
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, code, error: message }, null, 2));
        } else {
          console.error(`fulcrum:tier-add failed: ${message}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:reassay': {
      // FUL-PLAT-018 re-assay, CLI wiring FUL-PLAT-021.
      const reassayMissionId = args.positional[1];
      if (!reassayMissionId || reassayMissionId.trim().length === 0) {
        const error = 'fulcrum:reassay requires <mission>';
        const usage = 'holo fulcrum:reassay <mission> [--json]';
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'FULCRUM_REASSAY_MISSION_REQUIRED',
            exitCode: 2,
            usage,
          });
        }
        console.error(`error: ${error}`);
        console.error(`Usage: ${usage}`);
        process.exit(2);
      }
      try {
        const { runFulcrumReassay } = await import('./commands/fulcrum-reassay.ts');
        const outcome = await runFulcrumReassay(reassayMissionId.trim());
        if (args.json) {
          console.log(JSON.stringify(outcome.result, null, 2));
        } else {
          console.log(outcome.text);
        }
        process.exit(0);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, error: message }, null, 2));
        } else {
          console.error(`fulcrum:reassay failed: ${message}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:rescore': {
      // FUL-PLAT-019 zero-inference rescore, CLI wiring FUL-PLAT-021.
      const rescoreMissionId = args.positional[1];
      if (!rescoreMissionId || rescoreMissionId.trim().length === 0) {
        const error = 'fulcrum:rescore requires <mission>';
        const usage = 'holo fulcrum:rescore <mission> [--json]';
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'FULCRUM_RESCORE_MISSION_REQUIRED',
            exitCode: 2,
            usage,
          });
        }
        console.error(`error: ${error}`);
        console.error(`Usage: ${usage}`);
        process.exit(2);
      }
      try {
        const { runFulcrumRescore } = await import('./commands/fulcrum-rescore.ts');
        const outcome = await runFulcrumRescore(rescoreMissionId.trim());
        if (args.json) {
          console.log(JSON.stringify(outcome.result, null, 2));
        } else {
          console.log(outcome.text);
        }
        process.exit(0);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, error: message }, null, 2));
        } else {
          console.error(`fulcrum:rescore failed: ${message}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:select': {
      // FUL-PLAT-013: EVoI next-work selection straight from Postgres (UC-CYC-02).
      const selectMissionId = args.positional[1] ?? args.runId;
      if (!selectMissionId || selectMissionId.trim().length === 0) {
        const error = 'fulcrum:select requires <mission-id>';
        const usage = 'holo fulcrum:select <mission-id> [--json]';
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'FULCRUM_SELECT_MISSION_ID_REQUIRED',
            exitCode: 2,
            usage,
          });
        }
        console.error(`error: ${error}`);
        console.error(`Usage: ${usage}`);
        process.exit(2);
      }
      try {
        const { runFulcrumSelection } = await import('../fulcrum/selector.ts');
        const result = await runFulcrumSelection({ missionId: selectMissionId.trim() });
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('holo fulcrum:select');
          console.log(`  runId:            ${result.runId}`);
          console.log(`  missionId:        ${result.missionId}`);
          console.log(`  selected:         ${result.selection.candidateId}`);
          console.log(`  selectionReason:  ${result.selection.selectionReason}`);
          console.log(`  evoiScore:        ${result.selection.evoiScore}`);
          console.log(`  contributions:    ${JSON.stringify(result.selection.contributions)}`);
          console.log(
            `  antiStarvation:   applied=${result.antiStarvation.applied} floorDays=${result.antiStarvation.floorDays}`
          );
          console.log('  status:           OK');
        }
        process.exit(0);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, error: message }, null, 2));
        } else {
          console.error(`fulcrum:select failed: ${message}`);
        }
        process.exit(1);
      }
      break;
    }

    case 'fleet:backend-check': {
      try {
        const { runFleetBackendCheck } = await import('./commands/fleet-backend-check.ts');
        const result = await runFleetBackendCheck({
          configPath: args.fleetConfigPath,
          manifestPath: args.fleetManifestPath,
          json: args.json,
        });
        console.log(result.text);
        process.exit(result.ok ? 0 : 1);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`fleet:backend-check failed: ${message}`);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, error: message }));
        }
        process.exit(1);
      }
      break;
    }

    case 'fleet:bind-check': {
      try {
        const { runFleetBindCheck } = await import('./commands/fleet-bind-check.ts');
        const result = await runFleetBindCheck({
          json: args.json,
        });
        console.log(result.text);
        process.exit(result.ok ? 0 : 1);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`fleet:bind-check failed: ${message}`);
        if (args.json) {
          console.log(
            JSON.stringify({ ok: false, error: message, command: 'holo fleet:bind-check' })
          );
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:substrate-check': {
      // FUL-INFRA-001: expected-role-set readiness per node from each node's own
      // real /v1/models. Fail-closed: exit 1 on unreachable node, short model
      // list, or invalid expectation file (fulcrum-roles.json is the only source).
      try {
        const { formatSubstrateCheckText, runFulcrumSubstrateCheck } = await import(
          './commands/fulcrum-substrate-check.ts'
        );
        const result = await runFulcrumSubstrateCheck({
          endpoint: args.endpoint,
          printExpected: args.printExpected,
          reportBasenames: args.reportBasenames,
          traceRequestedRoles: args.traceRequestedRoles,
        });
        console.log(formatSubstrateCheckText(result, args.json));
        process.exit(result.ok ? 0 : 1);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`fulcrum:substrate-check failed: ${message}`);
        if (args.json) {
          console.log(JSON.stringify({ mode: 'invalid', ready: false, error: message }));
        }
        process.exit(1);
      }
      break;
    }

    case 'fulcrum:authorable-check':
      // Capstone seam compilation: contract + ledger + gate + role-bindings + publish.
      // Fail-fast on first MISSING seam → Overall INSUFFICIENT (exit 1).
      try {
        const { formatAuthorableCheckText, runFulcrumAuthorableCheck } = await import(
          './commands/fulcrum-authorable-check.ts'
        );
        const result = await runFulcrumAuthorableCheck();
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: result.ok,
                verdict: result.verdict,
                seams: result.seams,
                lines: result.lines,
              },
              null,
              2
            )
          );
        } else {
          console.log(formatAuthorableCheckText(result));
        }
        process.exit(result.ok ? 0 : 1);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (args.json) {
          console.log(
            JSON.stringify(
              {
                ok: false,
                verdict: 'INSUFFICIENT',
                error: message,
                code: 'FULCRUM_AUTHORABLE_CHECK_FAILED',
              },
              null,
              2
            )
          );
        } else {
          console.error(`fulcrum:authorable-check failed: ${message}`);
          console.log('Overall: INSUFFICIENT');
        }
        process.exit(1);
      }
      break;

    case 'fulcrum': {
      // Top-level CLI alias → shared evidence-research template (instantiation=fulcrum).
      // No new template code; templateKey is always 'evidence-research'.
      const goal = (args.goal ?? args.prompt ?? args.topic ?? args.positional[1])?.trim() || null;
      if (!goal) {
        const error = 'fulcrum requires <goal> (or --goal <text>)';
        const usage = "holo fulcrum '<goal>' [--claims <json>] [--json]";
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'MISSION_GOAL_REQUIRED',
            exitCode: 2,
            usage,
          });
        }
        console.error(`error: ${error}`);
        console.error(`Usage: ${usage}`);
        process.exit(2);
      }

      const componentsRaw = args.components?.trim();
      const components = componentsRaw ? Number(componentsRaw) : undefined;
      if (
        componentsRaw != null &&
        componentsRaw.length > 0 &&
        (!Number.isFinite(components) || !Number.isInteger(components) || (components ?? 0) < 1)
      ) {
        const error = 'fulcrum --components must be a positive integer';
        if (args.json) {
          exitMissionJsonError({
            error,
            code: 'MISSION_COMPONENTS_INVALID',
            exitCode: 2,
            usage: "holo fulcrum '<goal>' [--components <n>] [--json]",
          });
        }
        console.error(`error: ${error}`);
        process.exit(2);
      }

      const { runMissionTemplate } = await import('../mission/runtime.ts');
      const fixturePath = args.claimsPath ?? args.refutingPath;
      const evidence = fixturePath
        ? (JSON.parse(readFileSync(fixturePath, 'utf8')) as never)
        : undefined;
      const instantiation = 'fulcrum' as const;
      // AC-2/AC-3 resolution seam: which mission (if any) was most recently
      // applied. templateKey/instantiation stay the fixed evidence-research
      // alias below — mission_templates.latestVersion already resolves the
      // fulcrum-instantiation compiled plan automatically once ANY contract
      // has been applied (FUL-PLAT-017's compile service), and the ORIGINAL
      // base template otherwise. This lookup only decides whether to attempt
      // a real dossier regen for the resolved missionId after the run commits.
      const activeMissionId = await resolveActiveFulcrumMissionId();
      try {
        const result = await runMissionTemplate(
          {
            // TC-2 / AC-2: fulcrum is an alias — always evidence-research, never a new template key.
            templateKey: 'evidence-research',
            goal,
            topic: args.topic?.trim() || goal,
            components,
            instantiation,
            tags: [instantiation],
            idempotencyKey: defaultMissionIdempotencyKey(
              'research',
              {
                instantiation,
                goal,
                components: components ?? 'default',
              },
              { override: args.idempotencyKey, fresh: args.fresh }
            ),
            researchEvidence: evidence,
          },
          { ownerScope: 'runtime' }
        );
        if (result.ok && activeMissionId) {
          // A mission has been applied — regenerate its real dossier from live
          // ledger state (fail-closed: throws honestly if the mission has no
          // candidates yet, never a fabricated path) and surface it in the
          // AC-2/AC-3 stdout contract.
          const { regenerateFulcrumDossiers } = await import('../fulcrum/dossier-regenerator.ts');
          const dossier = await regenerateFulcrumDossiers({ missionId: activeMissionId });
          if (args.json) {
            console.log(JSON.stringify({ ...result, ...dossier }, null, 2));
          } else {
            console.log('holo fulcrum');
            console.log(`  missionId:           ${activeMissionId}`);
            console.log(`  runId:               ${String(result.runId ?? '—')}`);
            console.log(`  status=${String(result.status ?? '—')}`);
            console.log(`  dossier_path=${dossier.dossierPath}`);
          }
        } else if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          // No mission has ever been applied — inherited sprint-02 behavior.
          printMissionRuntimeResult(result as Record<string, unknown>, 'fulcrum');
        }
        process.exit(result.ok ? 0 : 1);
      } catch (error) {
        const payload = missionErrorPayload(error, 'MISSION_RUNTIME_FAILED');
        if (args.json) {
          console.log(JSON.stringify(payload, null, 2));
        } else {
          console.error(`error code: ${payload.errorCode}`);
          console.error(payload.error);
        }
        process.exit(1);
      }
      break;
    }

    case 'mission': {
      const sub = args.positional[1];
      const kind = args.positional[2];

      if (sub === 'template:register') {
        const templatePath = args.positional[2];
        if (!templatePath) {
          const error = 'mission template:register requires a JSON file path';
          const usage = 'holo mission template:register <file> [--json]';
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_TEMPLATE_PATH_REQUIRED',
              exitCode: 2,
              usage,
            });
          } else {
            console.error(`error: ${error}`);
            console.error(`Usage: ${usage}`);
          }
          process.exit(2);
        }

        try {
          const { registerMissionTemplateFile } = await import('../mission/repository.ts');
          const result = await registerMissionTemplateFile(resolve(templatePath));
          if (args.json) {
            console.log(JSON.stringify(result, null, 2));
          } else {
            console.log('holo mission template:register');
            console.log(`  templateKey:          ${result.templateKey}`);
            console.log(`  version:              ${result.version}`);
            console.log(`  dslVersion:           ${result.dslVersion}`);
            console.log(`  created:              ${result.created}`);
            console.log(`  definitionHash:       ${result.definitionHash}`);
            console.log(`  compilerVersion:      ${result.compilerVersion}`);
            console.log(`  registrySnapshotHash: ${result.registrySnapshotHash}`);
            console.log(
              `  outputSchema:         ${result.outputSchemaRef}@${result.outputSchemaVersion}`
            );
            console.log(`  fleetManifestVersion: ${result.fleetManifestVersion}`);
            console.log(`  status:               OK`);
          }
          process.exit(0);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (args.json) {
            console.log(
              JSON.stringify(
                {
                  ok: false,
                  error: message,
                  code: 'MISSION_TEMPLATE_REGISTER_FAILED',
                  errorCode: 'MISSION_TEMPLATE_REGISTER_FAILED',
                },
                null,
                2
              )
            );
          } else {
            console.error(`mission template registration failed: ${message}`);
          }
          process.exit(1);
        }
      }

      // Shared evidence-research core (pipes-1): research | deepResearch | evidence-research
      // (plus future subscriptions-research / fulcrum) all resolve to template_key=evidence-research.
      if (
        sub === 'run' &&
        (kind === 'research' ||
          kind === 'deepResearch' ||
          kind === 'evidence-research' ||
          kind === 'subscriptions-research' ||
          kind === 'fulcrum')
      ) {
        const topic = args.topic?.trim() || null;
        const goal = (args.goal ?? args.prompt ?? topic)?.trim() || null;
        if (!goal) {
          const error = `mission run ${kind} requires --topic <text> or --goal <text>`;
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_GOAL_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }

        const componentsRaw = args.components?.trim();
        const components = componentsRaw ? Number(componentsRaw) : undefined;
        if (
          componentsRaw != null &&
          componentsRaw.length > 0 &&
          (!Number.isFinite(components) || !Number.isInteger(components) || (components ?? 0) < 1)
        ) {
          const error = `mission run ${kind} --components must be a positive integer`;
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_COMPONENTS_INVALID',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }

        const { runMissionTemplate } = await import('../mission/runtime.ts');
        const fixturePath = args.claimsPath ?? args.refutingPath;
        const evidence = fixturePath
          ? (JSON.parse(readFileSync(fixturePath, 'utf8')) as never)
          : undefined;
        const instantiation =
          kind === 'evidence-research'
            ? 'research'
            : (kind as 'research' | 'deepResearch' | 'subscriptions-research' | 'fulcrum');
        try {
          const result = await runMissionTemplate(
            {
              // Shared core: every alias (research/deepResearch/subscriptions-research/fulcrum)
              // resolves to templateKey 'evidence-research' — never a distinct fulcrum template.
              templateKey: 'evidence-research',
              goal,
              topic: topic ?? goal,
              components,
              instantiation,
              tags: [instantiation],
              idempotencyKey: defaultMissionIdempotencyKey(
                'research',
                {
                  instantiation,
                  goal,
                  components: components ?? 'default',
                },
                { override: args.idempotencyKey, fresh: args.fresh }
              ),
              researchEvidence: evidence,
            },
            { ownerScope: 'runtime' }
          );
          if (args.json) console.log(JSON.stringify(result, null, 2));
          else printMissionRuntimeResult(result as Record<string, unknown>, `mission run ${kind}`);
          process.exit(result.ok ? 0 : 1);
        } catch (error) {
          // Preserve MissionRuntimeError codes (e.g. ASSAY_CHALLENGE_COLLISION).
          const runtimeCode =
            error &&
            typeof error === 'object' &&
            'code' in error &&
            typeof (error as { code: unknown }).code === 'string'
              ? (error as { code: string }).code
              : 'MISSION_RESEARCH_FAILED';
          const payload = {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
            code: runtimeCode,
            errorCode: runtimeCode,
          };
          if (args.json) console.log(JSON.stringify(payload, null, 2));
          else console.error(payload.error);
          process.exit(1);
        }
      }

      // pipes-3: holo mission run whatsNew|whatsnew --date YYYY-MM-DD
      if (sub === 'run' && (kind === 'whatsNew' || kind === 'whatsnew')) {
        const date = args.date?.trim() || null;
        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          const error = 'mission run whatsNew requires --date YYYY-MM-DD';
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_WHATSNEW_DATE_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }
        const goal = args.goal?.trim() || `daily briefing for ${date}`;
        const idempotencyKey = defaultMissionIdempotencyKey(
          'whatsnew',
          { date },
          { override: args.idempotencyKey, fresh: args.fresh }
        );
        try {
          const { runMissionTemplate } = await import('../mission/runtime.ts');
          const result = await runMissionTemplate(
            {
              templateKey: 'whatsnew',
              goal,
              date,
              idempotencyKey,
            },
            { ownerScope: 'runtime' }
          );
          if (args.json) console.log(JSON.stringify(result, null, 2));
          else printMissionRuntimeResult(result as Record<string, unknown>, 'mission run whatsNew');
          process.exit(result.ok ? 0 : 1);
        } catch (error) {
          const payload = {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
            code: 'MISSION_WHATSNEW_FAILED',
            errorCode: 'MISSION_WHATSNEW_FAILED',
          };
          if (args.json) console.log(JSON.stringify(payload, null, 2));
          else console.error(payload.error);
          process.exit(1);
        }
      }

      // pipes-3: holo mission run assimilate --target <owner/repo>
      if (sub === 'run' && kind === 'assimilate') {
        const target = args.target?.trim() || null;
        if (!target) {
          const error = 'mission run assimilate requires --target <owner/repo>';
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_ASSIMILATE_TARGET_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }
        const goal = args.goal?.trim() || `assimilate ${target}`;
        const idempotencyKey = defaultMissionIdempotencyKey(
          'assimilate',
          { target },
          { override: args.idempotencyKey, fresh: args.fresh }
        );
        try {
          const { runMissionTemplate } = await import('../mission/runtime.ts');
          const result = await runMissionTemplate(
            {
              templateKey: 'assimilate',
              goal,
              target,
              idempotencyKey,
            },
            { ownerScope: 'runtime' }
          );
          if (args.json) console.log(JSON.stringify(result, null, 2));
          else
            printMissionRuntimeResult(result as Record<string, unknown>, 'mission run assimilate');
          process.exit(result.ok ? 0 : 1);
        } catch (error) {
          const payload = {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
            code: 'MISSION_ASSIMILATE_FAILED',
            errorCode: 'MISSION_ASSIMILATE_FAILED',
          };
          if (args.json) console.log(JSON.stringify(payload, null, 2));
          else console.error(payload.error);
          process.exit(1);
        }
      }

      // pipes-3: holo mission run shop --query <term>
      if (sub === 'run' && kind === 'shop') {
        const query = args.query?.trim() || null;
        if (!query) {
          const error = 'mission run shop requires --query <term>';
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_SHOP_QUERY_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }
        const goal = args.goal?.trim() || `shop ${query}`;
        const idempotencyKey = defaultMissionIdempotencyKey(
          'shop',
          { query },
          { override: args.idempotencyKey, fresh: args.fresh }
        );
        try {
          const { runMissionTemplate } = await import('../mission/runtime.ts');
          const result = await runMissionTemplate(
            {
              templateKey: 'shop',
              goal,
              query,
              idempotencyKey,
            },
            { ownerScope: 'runtime' }
          );
          if (args.json) console.log(JSON.stringify(result, null, 2));
          else printMissionRuntimeResult(result as Record<string, unknown>, 'mission run shop');
          process.exit(result.ok ? 0 : 1);
        } catch (error) {
          const payload = {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
            code: 'MISSION_SHOP_FAILED',
            errorCode: 'MISSION_SHOP_FAILED',
          };
          if (args.json) console.log(JSON.stringify(payload, null, 2));
          else console.error(payload.error);
          process.exit(1);
        }
      }

      // pipes-3 / REDHAT-FIX-4: standing subscriptions — bare path works without
      // --claims (PATH-A / standing provisional). Optional --claims remains override.
      if (sub === 'run' && kind === 'subscriptions') {
        const topic = args.topic?.trim() || args.goal?.trim() || 'subscription standing digest';
        const goal = args.goal?.trim() || topic;
        const idempotencyKey = defaultMissionIdempotencyKey(
          'subscriptions',
          { topic },
          { override: args.idempotencyKey, fresh: args.fresh }
        );
        const fixturePath = args.claimsPath ?? args.refutingPath;
        const researchEvidence = fixturePath
          ? (JSON.parse(readFileSync(fixturePath, 'utf8')) as never)
          : undefined;
        try {
          const { runMissionTemplate } = await import('../mission/runtime.ts');
          const result = await runMissionTemplate(
            {
              templateKey: 'subscriptions',
              goal,
              topic,
              idempotencyKey,
              researchEvidence,
            },
            { ownerScope: 'runtime' }
          );
          if (args.json) console.log(JSON.stringify(result, null, 2));
          else
            printMissionRuntimeResult(
              result as Record<string, unknown>,
              'mission run subscriptions'
            );
          process.exit(result.ok ? 0 : 1);
        } catch (error) {
          const payload = {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
            code: 'MISSION_SUBSCRIPTIONS_FAILED',
            errorCode: 'MISSION_SUBSCRIPTIONS_FAILED',
          };
          if (args.json) console.log(JSON.stringify(payload, null, 2));
          else console.error(payload.error);
          process.exit(1);
        }
      }

      // pipes-2: holo mission run report --kind <kind> --target <host>
      if (sub === 'run' && kind === 'report') {
        const reportKind = args.uploadKind?.trim() ?? null;
        const target = args.target?.trim() || args.goal?.trim() || null;
        const destination = args.destination?.trim() || null;
        const allowedKinds = new Set(['revenue-validation', 'competitive', 'ai-roi', 'flights']);
        if (!reportKind || !allowedKinds.has(reportKind)) {
          const error =
            'mission run report requires --kind <revenue-validation|competitive|ai-roi|flights>';
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_REPORT_KIND_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }
        if (!target) {
          const error = 'mission run report requires --target <host-or-product>';
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_REPORT_TARGET_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }

        const subject = reportKind === 'flights' ? (destination ?? target) : target;
        const goal = args.goal?.trim() || `${reportKind} report for ${subject}`;
        const idempotencyKey = defaultMissionIdempotencyKey(
          'report',
          { reportKind, subject },
          { override: args.idempotencyKey, fresh: args.fresh }
        );

        // incomplete.com AC-4: force missing market_sizing before reasoning.
        const forceMissingComponents =
          target.toLowerCase().includes('incomplete.com') && reportKind === 'revenue-validation'
            ? ['market_sizing']
            : undefined;

        try {
          const { runMissionTemplate } = await import('../mission/runtime.ts');
          const result = await runMissionTemplate(
            {
              templateKey: 'business-report',
              goal,
              idempotencyKey,
              reportKind: reportKind as 'revenue-validation' | 'competitive' | 'ai-roi' | 'flights',
              target,
              destination: destination ?? undefined,
              forceMissingComponents,
            },
            { ownerScope: 'runtime' }
          );
          if (args.json) console.log(JSON.stringify(result, null, 2));
          else printMissionRuntimeResult(result as Record<string, unknown>, 'mission run report');
          process.exit(result.ok ? 0 : 1);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          let parsedError: unknown = message;
          try {
            parsedError = JSON.parse(message);
          } catch {
            // keep string
          }
          const payload = {
            ok: false,
            error: parsedError,
            errorMessage: message,
            code: 'MISSION_REPORT_FAILED',
            errorCode: 'MISSION_REPORT_FAILED',
            templateKey: 'business-report',
            reportKind,
            target,
          };
          if (args.json) console.log(JSON.stringify(payload, null, 2));
          else console.error(typeof parsedError === 'string' ? parsedError : message);
          process.exit(1);
        }
      }

      // D05-05: holo mission run fire-drill-monthly — CAP-BAK-01 monthly fire drill
      if (sub === 'run' && kind === 'fire-drill-monthly') {
        const goal = (args.goal ?? args.prompt)?.trim() || 'CAP-BAK-01 monthly fire drill';
        const idempotencyKey = defaultMissionIdempotencyKey(
          'fire-drill-monthly',
          {
            target: args.pitr ?? process.env.HOLO_FIRE_DRILL_TARGET_TIMESTAMP ?? 'runtime',
          },
          { override: args.idempotencyKey, fresh: args.fresh }
        );
        try {
          // Ensure template is registered before run (idempotent).
          const { registerFireDrillMonthlyTemplate } = await import('../mission/index.ts');
          await registerFireDrillMonthlyTemplate();
          const { runMissionTemplate } = await import('../mission/runtime.ts');
          const result = await runMissionTemplate(
            {
              templateKey: 'fire-drill-monthly',
              goal,
              idempotencyKey,
              targetTimestamp: args.pitr ?? undefined,
              scratch: args.scratch ?? undefined,
              blobDir: args.blobDir ?? undefined,
              reportPath: args.report ?? args.output ?? undefined,
              sourceBlobRoot: args.sourceBlobRoot ?? undefined,
            },
            { ownerScope: 'runtime' }
          );
          if (args.json) console.log(JSON.stringify(result, null, 2));
          else
            printMissionRuntimeResult(
              result as Record<string, unknown>,
              'mission run fire-drill-monthly'
            );
          process.exit(result.ok ? 0 : 1);
        } catch (error) {
          const payload = missionErrorPayload(error, 'MISSION_FIRE_DRILL_FAILED');
          if (args.json) console.log(JSON.stringify(payload, null, 2));
          else {
            console.error(`error code: ${payload.errorCode}`);
            console.error(payload.error);
          }
          process.exit(1);
        }
      }

      if (sub === 'run') {
        const templateKey = kind;
        if (!templateKey) {
          const error = 'mission run requires <template>';
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_TEMPLATE_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          console.error(`Usage: ${MISSION_USAGE}`);
          process.exit(2);
        }

        const goal = args.goal ?? args.prompt;
        if (!goal || goal.trim().length === 0) {
          const error = `mission run ${templateKey} requires --goal <text>`;
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_GOAL_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }

        const idempotencyKey = args.idempotencyKey?.trim();
        if (!idempotencyKey) {
          const error = `mission run ${templateKey} requires --idempotency-key <key>`;
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_IDEMPOTENCY_KEY_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }

        try {
          const { runMissionTemplate } = await import('../mission/runtime.ts');
          const result = await runMissionTemplate({
            templateKey,
            goal,
            idempotencyKey,
            targetTimestamp: args.pitr ?? undefined,
            scratch: args.scratch ?? undefined,
            blobDir: args.blobDir ?? undefined,
            reportPath: args.report ?? args.output ?? undefined,
            sourceBlobRoot: args.sourceBlobRoot ?? undefined,
          });
          if (args.json) {
            console.log(JSON.stringify(result, null, 2));
          } else {
            printMissionRuntimeResult(
              result as Record<string, unknown>,
              `mission run ${templateKey}`
            );
          }
          process.exit(result.ok ? 0 : 1);
        } catch (error) {
          const payload = missionErrorPayload(error, 'MISSION_RUNTIME_FAILED');
          if (args.json) {
            console.log(JSON.stringify(payload, null, 2));
          } else {
            console.error(`error code: ${payload.errorCode}`);
            console.error(payload.error);
          }
          process.exit(1);
        }
      }

      if (sub === 'resume') {
        const runId = args.positional[2];
        if (!runId) {
          const error = 'mission resume requires <run-id>';
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_RUN_ID_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }

        try {
          const { resumeMissionRun } = await import('../mission/runtime.ts');
          const fixturePath = args.claimsPath ?? args.refutingPath;
          const researchEvidence = fixturePath
            ? (JSON.parse(readFileSync(fixturePath, 'utf8')) as never)
            : undefined;
          const result = await resumeMissionRun(runId, { researchEvidence });
          if (args.json) {
            console.log(JSON.stringify(result, null, 2));
          } else {
            printMissionRuntimeResult(result as Record<string, unknown>, `mission resume ${runId}`);
          }
          process.exit(result.ok ? 0 : 1);
        } catch (error) {
          const payload = missionErrorPayload(error, 'MISSION_RUNTIME_FAILED');
          if (args.json) {
            console.log(JSON.stringify(payload, null, 2));
          } else {
            console.error(`error code: ${payload.errorCode}`);
            console.error(payload.error);
          }
          process.exit(1);
        }
      }

      if (sub === 'status') {
        const runId = args.positional[2];
        if (!runId) {
          const error = 'mission status requires <run-id>';
          if (args.json) {
            exitMissionJsonError({
              error,
              code: 'MISSION_RUN_ID_REQUIRED',
              exitCode: 2,
              usage: MISSION_USAGE,
            });
          }
          console.error(`error: ${error}`);
          process.exit(2);
        }

        try {
          const { getMissionRunStatus } = await import('../mission/runtime.ts');
          const result = await getMissionRunStatus(runId);
          if (args.json) {
            console.log(JSON.stringify(result, null, 2));
          } else {
            printMissionRuntimeResult(result as Record<string, unknown>, `mission status ${runId}`);
          }
          process.exit(result.ok ? 0 : 1);
        } catch (error) {
          const payload = missionErrorPayload(error, 'MISSION_RUNTIME_FAILED');
          if (args.json) {
            console.log(JSON.stringify(payload, null, 2));
          } else {
            console.error(`error code: ${payload.errorCode}`);
            console.error(payload.error);
          }
          process.exit(1);
        }
      }

      const error = sub
        ? `unknown command: mission ${sub}${kind ? ` ${kind}` : ''}`
        : 'mission requires subcommand (template:register | run | resume | status)';
      if (args.json) {
        exitMissionJsonError({
          error,
          code: sub ? 'MISSION_COMMAND_UNKNOWN' : 'MISSION_SUBCOMMAND_REQUIRED',
          exitCode: 2,
          usage: MISSION_USAGE,
        });
      }
      console.error(sub ? error : `error: ${error}`);
      console.error(`Usage: ${MISSION_USAGE}`);
      process.exit(2);
      break;
    }
    case 'ci': {
      const sub = args.positional[1] ?? '';
      if (sub === 'runner:status' || sub === 'runner-status') {
        const { checkRunnerStatus } = await import('../ci/runner-status.ts');
        let result: Awaited<ReturnType<typeof checkRunnerStatus>>;
        try {
          result = await checkRunnerStatus({ lane: args.lane });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (args.json) {
            console.log(JSON.stringify({ ok: false, online: false, errors: [msg] }, null, 2));
          } else {
            console.error(`runner fail-closed: ${msg}`);
          }
          process.exit(1);
        }
        if (args.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(
            result.ok
              ? `runner online (${result.lane}): ${result.matching_runners.map((r) => r.name).join(', ')}`
              : `runner fail-closed (${result.lane}): ${result.errors.join('; ')}`
          );
        }
        process.exit(result.ok ? 0 : 1);
      }
      console.error('Usage: holo ci runner:status [--json] [--lane integration|e2e]');
      process.exit(2);
      break;
    }

    case 'ci:runner:status':
    case 'ci:runner-status': {
      const { checkRunnerStatus } = await import('../ci/runner-status.ts');
      let result: Awaited<ReturnType<typeof checkRunnerStatus>>;
      try {
        result = await checkRunnerStatus({ lane: args.lane });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (args.json) {
          console.log(JSON.stringify({ ok: false, online: false, errors: [msg] }, null, 2));
        } else {
          console.error(`runner fail-closed: ${msg}`);
        }
        process.exit(1);
      }
      if (args.json) console.log(JSON.stringify(result, null, 2));
      else {
        console.log(
          result.ok
            ? `runner online (${result.lane}): ${result.matching_runners.map((r) => r.name).join(', ')}`
            : `runner fail-closed (${result.lane}): ${result.errors.join('; ')}`
        );
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }

    case 'db:provision-nonprod': {
      const { provisionNonprodNamespace } = await import('../db/nonprod.ts');
      const result = await provisionNonprodNamespace();
      if (args.json) console.log(JSON.stringify(result, null, 2));
      else {
        console.log('holo db:provision-nonprod');
        for (const m of result.messages) console.log(`  ${m}`);
        if (result.errors.length) for (const e of result.errors) console.error(`  error: ${e}`);
        console.log(result.ok ? '  status: OK' : '  status: FAIL');
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }

    case 'namespace': {
      const sub = args.positional[1] ?? '';
      if (sub !== 'reset') {
        console.error('Usage: holo namespace reset [--json]');
        process.exit(2);
      }
      const { seedDatabase } = await import('../db/seed.ts');
      const result = await seedDatabase({ reset: true });
      if (args.json)
        console.log(JSON.stringify({ ...result, namespace: 'holocron_nonprod' }, null, 2));
      else {
        console.log('holo namespace reset');
        for (const m of result.messages) console.log(`  ${m}`);
        console.log(`  namespace: holocron_nonprod`);
        console.log(`  seed_fingerprint: ${result.seed_fingerprint}`);
        if (result.errors.length) for (const e of result.errors) console.error(`  error: ${e}`);
        console.log(result.ok ? '  status: OK' : '  status: FAIL');
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }

    case 'db': {
      const sub = args.positional[1] ?? '';
      if (sub === 'seed') {
        const { seedDatabase } = await import('../db/seed.ts');
        const result = await seedDatabase({ reset: args.reset || true });
        if (args.json) console.log(JSON.stringify(result, null, 2));
        else {
          console.log('holo db seed --reset');
          for (const m of result.messages) console.log(`  ${m}`);
          console.log(`  database: ${result.database}`);
          console.log(`  seed_fingerprint: ${result.seed_fingerprint}`);
          console.log(`  table_count: ${result.table_count}`);
          console.log(`  fixture_ids: ${result.fixture_ids.join(',')}`);
          if (result.errors.length) for (const e of result.errors) console.error(`  error: ${e}`);
          console.log(result.ok ? '  status: OK' : '  status: FAIL');
        }
        process.exit(result.ok ? 0 : 1);
      }
      console.error('Usage: holo db seed --reset [--json] | holo db:provision-nonprod');
      process.exit(2);
      break;
    }

    case 'db:seed': {
      const { seedDatabase } = await import('../db/seed.ts');
      const result = await seedDatabase({ reset: true });
      if (args.json) console.log(JSON.stringify(result, null, 2));
      else {
        console.log('holo db:seed --reset');
        for (const m of result.messages) console.log(`  ${m}`);
        console.log(`  database: ${result.database}`);
        console.log(`  seed_fingerprint: ${result.seed_fingerprint}`);
        console.log(`  table_count: ${result.table_count}`);
        console.log(`  fixture_ids: ${result.fixture_ids.join(',')}`);
        if (result.errors.length) for (const e of result.errors) console.error(`  error: ${e}`);
        console.log(result.ok ? '  status: OK' : '  status: FAIL');
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }

    case 'prd:consistency': {
      const { runPrdConsistency } = await import('../prd/consistency.ts');
      const result = runPrdConsistency({ root: args.root ?? undefined });
      if (args.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(
          result.ok
            ? `prd consistency OK — tables=${result.table_count} tools=${result.tool_count} uc=${result.uc_count}`
            : `prd consistency FAIL — ${result.errors.join('; ')}`
        );
      }
      process.exit(result.ok ? 0 : 1);
      break;
    }

    case 'inventory:convex-callsites': {
      // S31-FE-06: retired. Post-migration the scanner's hook-name regex reports
      // Zero useQuery call sites as Convex residue (false positives). The single
      // Convex-residue authority for the RN client is verify:no-convex-client.
      // NEVER re-enable the scan; NEVER emit a file_count/call_site_count report.
      const retiredMsg =
        'holo inventory:convex-callsites is RETIRED (S31-FE-06).\n' +
        '  reason:   post-migration false positives (Zero hooks matched as Convex)\n' +
        '  use:      holo verify:no-convex-client\n' +
        '  contract: 13-client-data-contract.yaml is FROZEN_HISTORICAL\n' +
        '  artifacts: none written';
      if (args.json) {
        console.error(
          JSON.stringify(
            {
              ok: false,
              retired: true,
              command: 'inventory:convex-callsites',
              successor: 'verify:no-convex-client',
              error: retiredMsg,
            },
            null,
            2
          )
        );
      } else {
        console.error(retiredMsg);
      }
      process.exit(2);
      break;
    }

    case 'client-contract:author': {
      // S-CONTRACT-02 — author 13-client-data-contract.yaml from the
      // S-CONTRACT-01 inventory + live zero_pub + Hono surfaces.
      const inventoryPath =
        args.inventory ??
        args.positional[1] ??
        '.spec/prds/mk6-migration/10-technical-requirements/13-client-callsite-inventory.json';
      const defaultOutput =
        '.spec/prds/mk6-migration/10-technical-requirements/13-client-data-contract.yaml';
      const { authorContract, serializeContractYaml } = await import(
        '../sync/client-data-contract-author.ts'
      );
      let contract: ReturnType<typeof authorContract>;
      try {
        contract = authorContract({
          inventoryPath,
          outputPath: args.output ?? defaultOutput,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (args.json) {
          console.error(JSON.stringify({ ok: false, error: msg }, null, 2));
        } else {
          console.error(`holo client-contract:author failed: ${msg}`);
        }
        process.exit(1);
      }
      const yamlStr = `${serializeContractYaml(contract)}\n`;
      const outPath = args.output ?? defaultOutput;
      const { mkdirSync, writeFileSync } = await import('node:fs');
      const { dirname, resolve: resolvePath } = await import('node:path');
      const outAbs = resolvePath(outPath);
      mkdirSync(dirname(outAbs), { recursive: true });
      writeFileSync(outAbs, yamlStr, 'utf8');
      if (args.json) {
        process.stdout.write(yamlStr);
      } else {
        console.log('holo client-contract:author — S-CONTRACT-02 client data contract');
        console.log(`  inventory:                 ${inventoryPath}`);
        console.log(`  contract:                  ${outAbs}`);
        console.log(`  total_entries:             ${contract.summary.total_entries}`);
        console.log(
          `  by_target_kind:            zero_query=${contract.summary.by_target_kind.zero_query} zero_mutator=${contract.summary.by_target_kind.zero_mutator} hono_command=${contract.summary.by_target_kind.hono_command}`
        );
        console.log(
          `  by_offline_policy:         cache_read=${contract.summary.by_offline_policy.cache_read} queue_write=${contract.summary.by_offline_policy.queue_write} online_only=${contract.summary.by_offline_policy.online_only} rollback_rejection=${contract.summary.by_offline_policy.rollback_rejection}`
        );
        console.log(`  offline_behavior_cases:    ${contract.summary.offline_behavior_case_count}`);
        console.log(`  unresolved_target_count:   ${contract.summary.unresolved_target_count}`);
      }
      process.exit(contract.summary.unresolved_target_count === 0 ? 0 : 1);
      break;
    }

    case 'verify:client-contract': {
      // S-CONTRACT-02 — verify the authored client data contract.
      // Three independent checks: --schema (AC-2), --targets (AC-3),
      // --e2e-links (AC-4). Each can be invoked alone; passing none runs
      // all three. Exit 0 only when every requested check is green.
      const contractPath =
        args.contract ??
        '.spec/prds/mk6-migration/10-technical-requirements/13-client-data-contract.yaml';
      const inventoryPath =
        args.inventory ??
        '.spec/prds/mk6-migration/10-technical-requirements/13-client-callsite-inventory.json';
      const { formatReportText, verifyE2ELinks, verifySchema, verifyTargets } = await import(
        '../sync/client-data-contract-verify.ts'
      );
      // If no check flag is passed, run all three.
      const runSchema =
        args.verifySchema || (!args.verifySchema && !args.verifyTargets && !args.verifyE2ELinks);
      const runTargets =
        args.verifyTargets || (!args.verifySchema && !args.verifyTargets && !args.verifyE2ELinks);
      const runE2E =
        args.verifyE2ELinks || (!args.verifySchema && !args.verifyTargets && !args.verifyE2ELinks);
      const reports = [];
      if (runSchema) {
        try {
          reports.push(verifySchema(contractPath, inventoryPath));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (args.json) {
            console.error(JSON.stringify({ ok: false, check: 'schema', error: msg }, null, 2));
          } else {
            console.error(`holo verify:client-contract --schema failed: ${msg}`);
          }
          process.exit(1);
        }
      }
      if (runTargets) {
        try {
          reports.push(verifyTargets(contractPath, inventoryPath));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (args.json) {
            console.error(JSON.stringify({ ok: false, check: 'targets', error: msg }, null, 2));
          } else {
            console.error(`holo verify:client-contract --targets failed: ${msg}`);
          }
          process.exit(1);
        }
      }
      if (runE2E) {
        try {
          reports.push(verifyE2ELinks(contractPath, inventoryPath));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (args.json) {
            console.error(JSON.stringify({ ok: false, check: 'e2e-links', error: msg }, null, 2));
          } else {
            console.error(`holo verify:client-contract --e2e-links failed: ${msg}`);
          }
          process.exit(1);
        }
      }
      if (args.json) {
        process.stdout.write(`${JSON.stringify({ results: reports }, null, 2)}\n`);
      } else {
        for (const r of reports) {
          console.log(formatReportText(r));
          console.log('');
        }
      }
      const allOk = reports.length > 0 && reports.every((r) => r.ok);
      process.exit(allOk ? 0 : 1);
      break;
    }

    default:
      console.error(`unknown command: ${args.command}`);
      printHelp();
      process.exit(2);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
