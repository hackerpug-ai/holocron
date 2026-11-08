@@RUN-FLOW flow=FLOW-HIVE01-offline-run sprint=sprint-03-fulcrum-runs-on-its-own expect=red cmd_sha=e7b612516e24e8bb7f0bf957f0415e0665f1414b389bb320f4a7da3bfd40bdeb head=feed7c19da3d855443238c10daeb0450aa21da0c+dirty at=2026-11-06T04:48:44Z timeout=900s(default)@@
+ PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t "FLOW-HIVE01-offline-run"
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - `__dirname` (vitest.config.ts:35:49). Use `import.meta.dirname` instead
  - import "./vitest.workspace" without a file extension (vitest.config.ts:5:26). Add the file extension
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - `__dirname` (vitest.config.ts:35:49). Use `import.meta.dirname` instead
  - import "./vitest.workspace" without a file extension (vitest.config.ts:5:26). Add the file extension
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - `__dirname` (vitest.config.ts:35:49). Use `import.meta.dirname` instead
  - import "./vitest.workspace" without a file extension (vitest.config.ts:5:26). Add the file extension
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - `__dirname` (vitest.config.ts:35:49). Use `import.meta.dirname` instead
  - import "./vitest.workspace" without a file extension (vitest.config.ts:5:26). Add the file extension
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-03-fulcrum-runs-on-its-own/HIVE-006[39m

 [31m❯[39m [30m[45m integration [49m[39m packages/platform/tests/integration/hive/offline-run.test.ts [2m([22m[2m2 tests[22m[2m | [22m[31m1 failed[39m[2m | [22m[33m1 skipped[39m[2m)[22m[33m 224753[2mms[22m[39m
[31m     [31m×[31m FLOW-HIVE01-offline-run — one research run finishes with the archive dead, commits locally, and its delivery waits across a crash[39m[33m 215868[2mms[22m[39m

[31m⎯⎯⎯⎯⎯⎯⎯[39m[1m[41m Failed Tests 1 [49m[22m[31m⎯⎯⎯⎯⎯⎯⎯[39m

[41m[1m FAIL [22m[49m [30m[45m integration [49m[39m packages/platform/tests/integration/hive/offline-run.test.ts[2m > [22mHIVE-006 / UC-HIVE-01 — one hive, one offline research run, no listener[2m > [22mFLOW-HIVE01-offline-run — one research run finishes with the archive dead, commits locally, and its delivery waits across a crash
[31m[1mAssertionError[22m[39m: holo hive start said: holo — holocron operator CLI

Usage:
  bun packages/platform/src/cli/holo.ts <command> [options]

  Commands:
  clients issue <name> --scopes <list>  DOOR-007: issue a named client key, secret shown once
  clients list          DOOR-007: the door line, then the NAME and KEY (masked hint) columns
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
  seed:e2e --reset [--no-documents]
                            Sprint 24 e2e seed: conversations, docs, feed, subscriptions
                            (refuse prod); --no-documents (PLAT08-001) seeds the
                            zero-document world: docs/assets/citations skipped, all
                            other fixtures per v19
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

unknown command: hive
: expected 2 to be +0 // Object.is equality

[32m- Expected[39m
[31m+ Received[39m

[32m- 0[39m
[31m+ 2[39m

[36m [2m❯[22m packages/platform/tests/integration/hive/offline-run.test.ts:[2m330:90[22m[39m
    [90m328|[39m
    [90m329|[39m       const started = holoHive(['start'], { home: world.home, timeoutM…
    [90m330|[39m       expect(started.status, `holo hive start said: ${started.stdout}$…
    [90m   |[39m                                                                                          [31m^[39m
    [90m331|[39m       [35mconst[39m pidBefore [33m=[39m [34mhivePid[39m(world)[33m;[39m
    [90m332|[39m       [34mexpect[39m(pidBefore)[33m.[39m[34mtoMatch[39m([36m/^[1-9][0-9]*$/[39m)[33m;[39m

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯[22m[39m


[2m Test Files [22m [1m[31m1 failed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[31m1 failed[39m[22m[2m | [22m[33m1 skipped[39m[90m (2)[39m
[2m   Start at [22m 21:48:45
[2m   Duration [22m 225.06s[2m (transform 106ms, setup 186ms, import 28ms, tests 224.75s, environment 0ms)[22m

@@GATE-EXIT=1@@
