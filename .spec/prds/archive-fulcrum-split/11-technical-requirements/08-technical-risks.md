---
stability: CONSTITUTION
last_validated: 2026-11-11
prd_version: 2.1.2
---

# Technical Risks

Consolidated from all four architecture lenses and the ui-infra feasibility lens (staged verbatim).
Severity as assessed by the owning lens.

## High

| # | Risk | Mitigation |
|---|------|------------|
| 1 | **The 480 MB of file bytes cannot be located on the device** (`HOLO_BLOB_ROOT` read as empty). Figures in shared documents are the casualty; the R2 half of the migration cannot be planned until found. | Blocking precondition task: locate the bytes, produce a checksummed inventory (1,155 objects, count + byte_size + sha256 each). Abort, never migrate around. |
| 2 | **Any regression on the 67 in-circulation share links** (wrong doc, revived withdrawal, missing figures). | Rehearsal opens every token on staging against the same documentId + withdrawn state + rendered figures; cutover only on 67/67. |
| 3 | **Vectorize caps vectors at 1536-d, dims immutable at creation.** A provider choice above the cap does not fit. | Provider pinned before index creation. Both chosen options fit. A fallback rebuilds the complete corpus into a new index before promotion. |
| 4 | **Mastra bundle vs the 10 MB compressed Worker cap.** | `wrangler deploy --dry-run --outdir` bundle check from week one; escape hatch = separate `holocron-mastra` Worker behind a service binding. |
| 24 | **The pool does not serve Fulcrum's roles.** Read 2026-11-02: surviving code calls six roles, and the pool serves only `embed`. `fleet.json` assigns `divergent`, `convergent`, and `research` to the laptop only. The minis hold those weights on disk but serve only `implementer`, `orchestrator`, and `qwen3-embedding`. `packages/platform/fleet/manifest.json` also maps `judge` to `reviewer` (laptop-only by hardware rule), `synthesis` to `research`, and `rerank` to `qwen3-reranker` (in no pool). | Blocking precondition: assign `divergent` and `convergent` to the pool, then reduce the hive to `divergent`, `convergent`, and `embed`. `synthesis` calls `divergent`, `judge` calls `convergent`, and the `rerank` call goes. This changes the entailment model, so its decoy check must show quality holds. A missing role fails loudly with `FULCRUM_MODEL_GROUP_MISSING`. No other role fills in. |
| 25 | **A leftover Holocron stack is live on `inference1`.** Read 2026-11-02: eight `holocron-*` launch jobs, including `holocron-mastra` serving `:4111` from an August clone (`1fdea17b`, 19 GB); a 50 GB Postgres 18 data directory with `archive_mode=always`, holding a 41 GB `holocron` database (19 documents, 2 mission runs), `holocron_nonprod`, and many leftover test databases. The disk has 54 GB free. Re-read 2026-11-11: still live — `holocron-mastra` on `:4111`, `holocron-postgres` on `:5432`, the scheduler and zero-cache jobs, and the backup and WAL jobs; 29 GB of disk is free. | Blocking precondition: inventory it, confirm with the owner that nothing there is needed, retire the jobs, then free the disk. Never reuse that database or clone for the hive. Keep `rogueone.local-loop-fleet-proxy`, which belongs to another system. Look before deleting. Back on the hive's path since 2026-11-11: a 2026-11-04 roadmap re-plan dropped this retirement because it put the hive on `kamino`, and the owner reversed that. |
| 26 | **The familiar router address on `inference1` is a different program.** `127.0.0.1:4545` is the default across Holocron's code and `fleet/manifest.json`. On `inference1` that port belongs to `rogueone.local-loop-fleet-proxy`, which lists similar model names and answers 200. The fleet router is on `:4546` and needs a key, and `probeRoleHealth` and `fetchModelInfoRows` send none, so today the real router looks down and the wrong program looks up. | The hive takes the port from the fleet document and has no default, and every probe sends the key. Every call is checked against `/model/info` and the `x-litellm-model-api-base` header, as Fulcrum ADR-007 requires. |
| 32 | **Holocron code names machines.** Read 2026-11-02: `inference/telemetry.ts` hard-codes `:4545` and `inference1` and `inference2`, `fleet/fulcrum-role-readiness.ts` requires exactly those two machines, `deploy/fleet/fulcrum-roles.json` lists them, and `fleet/manifest.json` names models. A third machine would need a Holocron change, so T-HIVE-020 fails today, and a call the host serves itself reads as unknown. | The router client becomes role-only in the first hive sprint, with a build check that fails on a machine name, model name, or router port in hive code. |
| 34 | **The hive runs on `kamino`, which is not part of this project.** Read 2026-11-11: a 2026-11-04 roadmap re-plan put the hive on `kamino`. Its own-product checks were built and gated there, a hive is running there now (idle, one gate-test delivery waiting since that gate, 144 attempts), and two integration tests hard-code `kamino` as the host. | Stop and disable the hive on `kamino` before one starts on `inference1`, so only one hive ever runs. Leave `kamino`'s data alone; removing it is the owner's, outside this project. The waiting test delivery is not carried over. Bring the hive up on `inference1` and prove its own-product checks again there. Tests read the host from `HOLO_HIVE_HOST`, and none names a machine. |

## Medium

| # | Risk | Mitigation |
|---|------|------------|
| 5 | **Remote embedding quality differs from qwen3-embedding** — meaning search feels worse after cutover. Same length does not mean the same space. | Parity gate (~25 owner-chosen queries, ≥80% top-document agreement, no empty-that-wasn't, exact passage ids) BEFORE the switch. Provider swap rebuilds a new index. `search_vector` refuses a foreign space by name. |
| 6 | **Mastra D1Store's workflows/schedules domain is undocumented**; observability explicitly unsupported on D1. | The archive uses no durable Mastra workflows (request-scoped handlers + D1 status rows); if ever needed, spike D1Store workflows or route the domain via composite storage to LibSQL/Turso. Observability = Workers logs/traces + the monitor. |
| 7 | **The web↔archive contract must keep origin-compatible shapes** or the reader breaks at cutover (the BFF's fail-closed mappers turn a renamed field into a broken screen). | Contract tests generated from current device responses BEFORE the archive Worker is written. The current serving side stays until rollback reconciliation succeeds. |
| 8 | **Edge-cached withdrawn pages/assets:** a purge missing `/d/<token>/assets/*` republishes figures of a withdrawn document. | Withdrawal purges by token prefix (page + assets) as one operation; monitor probe against a known-withdrawn token. |
| 9 | **Claim-lease expiry double-runs research** (hive dies, lease lapses, request re-queues, original finishes too). | Both attempts deliver under distinct deliveryIds; the archive accepts the first and answers the second with a named "already delivered". Cost is bounded local compute. |
| 10 | **The legacy shared MCP key never gets revoked** — a forever-key with no attribution. | Imported as the named client "agents (shared key)"; revocation on the cutover checklist with a checkable end state (replay → `KEY_REVOKED`). |
| 11 | **Agent skills poll `deep_research_result` forever** on a queued request (contract changed from "running" to "queued indefinitely"). | Status/note fields carry the state in words; one research-skill prompt update. Visible waiting, not a silent hang. |
| 12 | **Research status in Chats depends on chat wiring that does not exist** (actions/getConversation are TODO stubs). | `research.status` is a plain tRPC query shipping independently of chat transport; the chat-send dependency is named in phasing, not implicit. |
| 13 | **Oversize document/passage bodies vs D1's 1 MiB row cap** — import fails or truncates. | Max sizes checked in the snapshot step; oversized bodies → R2 with a D1 pointer. |
| 14 | **Observability quietly lost** (MastraStorageExporter can't persist to D1; Langfuse retires). | Archive observability = Workers logs/traces + monitor probes; do not assume Studio observability works on D1. |
| 15 | **Undiagnosed janitor storm** (3 jobs × ~8,400 fires/hour since 2026-10-11) corrupting the source mid-migration. | Those jobs are retired workloads; scheduler stopped and source frozen read-only during export; runner refuses to export against a live scheduler. |
| 16 | **Wide test/story surface encodes retiring states** (sprints 04-13 fixtures reference asleep/unauthorized). | One sweep task when the states retire; fixtures and stories are data. |
| 27 | **`inference1` is one machine carrying the hive, its database, its router, and model load.** If it is off, research stops. | The archive is unaffected and the cockpit says last heard from. Finished runs wait in the outbox. The router and hive restart at boot. The move to `inference2` is proven, so a dead host has a way out. The hive's database needs a backup, because it is the only copy of the research trail. |
| 28 | **Memory on a 64 GB mini.** `implementer` (35 GB), `divergent` (28 GB), and `convergent` (18 GB) total more than the machine holds, and other agent loops on `inference1` already use `implementer`. Postgres and the hive add to that. | oMLX evicts by last use, and the pool spreads load to `inference2`. Measure a full run under that load in the first hive sprint. A model server refusing for memory is a named failure, not a silent wait. |
| 29 | **Nothing restarts the router on `inference1` today.** Read 2026-11-02: oMLX has a launch job, and LiteLLM on `:4546` has none. `fleet start --only router` spawns a detached child and exits, so it cannot run under a launchd `KeepAlive` job as it stands. `inference2` has no auto-login, so its launch jobs would not start after a reboot. The harness landmine ledger already names unsupervised minis. | Both the router and the hive get a boot-time launch job, verified by a real reboot in the first hive sprint. The foreground launch form is `~/models` work, not Holocron work. |
| 33 | **The holocron device is filling up.** Read 2026-11-02: its database reached 112 GB, up from about 80 GB on 2026-10-13, or about 1.6 GB a day, with 156 GB free. That is roughly three months of room, and the janitor storm causes the growth. | If the switch is further away than that, stop the janitors before the switch. |
| 35 | **`inference1` has no container runtime, and the hive's setup scripts assume one.** Read 2026-11-11: no `docker` on its PATH; `scripts/hive-host-prepare.sh` and `scripts/hive-survivor-copy.sh` create and reach the hive's database through `docker`. | The hive's database is a native Postgres 18 + pgvector cluster ([Planning defaults](./00-planning-defaults.md) § Inference host); the scripts reach it with `psql` on its own port. No container runtime is installed for this. |

## Low

| # | Risk | Mitigation |
|---|------|------------|
| 17 | D1 single-writer (~10 writes/sec) vs delivery bursts. | Batch visibility, confirmation, and the request terminal transition into one transaction. Embedding completion is the D1 retry worker. `waitUntil` only accelerates it. |
| 18 | D1 import hits statement/param limits mid-way. | Chunked checkpointed importer (idempotent re-run by table), rehearsed twice against the preview DB. |
| 19 | Large figure sets exceed the Worker request limit (base64 +33%). | Per-figure/total limits stated in the contract; `PAYLOAD_TOO_LARGE` names them. |
| 20 | Monitor depends on one webhook channel. | Daily heartbeat makes channel death visible; the channel is one fetch call to swap. |
| 21 | FTS5 tokenizer ranks differently from Postgres english tsvector. | Covered by the same parity gate as embeddings. |
| 22 | Cutover-window writes lost, or post-cutover writes lost on the way back. | Hard write-block at every door during the pause. Post-cutover mutations are journaled and reconciled before serving authority changes. |
| 23 | Transport swap needs a synthetic URL for the service binding. | The custom `fetch` seam already exists in `server/device/mcp.ts`. |
| 30 | Test lanes hard-code the laptop's router. Read 2026-11-02: about 70 files name `127.0.0.1:4545`. | Only lanes this initiative runs must take `FLEET_URL`. The others are not rewritten and retire with the old system. |
| 31 | The router on the host uses a master key in `~/.config/fleet/router.env`, and the hive and test lanes need it. | The hive reads it through the existing secrets path. It is never written to the repository or printed. |

## Still open — not closed by v2.0.1

These are prerequisites for implementation and for cutover acceptance. This document does not mark them done.

- Inference host readiness: risks 24, 25, 26, 28, 29, and 32 must close before any hive acceptance criterion can.

- Blob discovery: the live file-byte location is still unknown (risk 1).
- Scheduler identification: which process fires the retired janitor jobs is still unnamed (risk 15). The monitor cron's deployed scheduler is likewise unnamed until the Worker exists.
- Deployed size limits: the Worker bundle cap and real D1 row-size behavior need a probe. Current official documentation disagrees with itself on the row cap.
- Real-service gates: R2, D1, the local fleet, the embedding provider, iMessage preview, and a restored-snapshot rollback rehearsal. Runtime acceptance is pending.
