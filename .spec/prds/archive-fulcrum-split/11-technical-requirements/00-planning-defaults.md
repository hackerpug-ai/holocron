---
stability: CONSTITUTION
last_validated: 2026-11-11
prd_version: 2.1.2
---

# Planning defaults (v2.1.0)

This file is the only definition of the timings, identities, and state names below.
Other sections name these rules; they do not restate a second number or a second
state. Runtime acceptance of this PRD is still pending. These sentences are
documentation corrections. They do not claim that a live service already behaves
this way.

Cloudflare hosting, local-only research, unchanged public URLs, and CLI-first
client management stay as decided.

## Hive control timing

- Active control/check-in interval: **5 seconds**.
- Idle heartbeat: **30 seconds**.
- Claim lease: **60 seconds**.
- Disconnected status after **120 seconds** without an archive receipt.

An active hive sends a client-initiated check-in on the active interval even when
it is at capacity. An idle hive sends the idle heartbeat. The archive persists
the receipt time of each accepted check-in. Cockpit counts always represent the
last report. Current disconnected counts come from the local CLI.

## Local first-contact commands

On the operator machine the commands are `holo hive start`, `holo hive stop`,
`holo hive status --json`, and `holo hive deliveries --json`. They act on the
hive's host, named in [Inference host](#inference-host). On the host itself the
same commands act locally.

## Inference host

Owner decision, 2026-11-02. The archive never calls the local fleet. A research
request reaches the fleet only when Fulcrum collects it.

- **Host:** Fulcrum's host is `inference1`. The hive process, its Postgres, and
  its model router run there together. `kamino` is not part of this project and is
  never a host (owner, 2026-11-11).
- **The hive's Postgres:** a separate native Postgres 18 cluster with pgvector on the
  host, with its own data directory and its own port, listening on loopback only and
  started at boot by its own launch job. It is never the leftover `holocron-postgres`
  cluster on that machine, and the host needs no container runtime (owner, 2026-11-11).
- **Router:** the router listens on loopback only, on the port the fleet document
  gives that machine, and requires its master key. The hive dials loopback. This
  is the rule in Fulcrum ADR-007. No router gets a network address for this work.
- **Pool:** the router's pool is `inference1` and `inference2`. The laptop and the
  holocron device are in no Fulcrum pool. The hive calls three roles only:
  `divergent`, `convergent`, and `embed` (Fulcrum ADR-008). A missing role fails
  loudly and no other role fills in. Failure wording names the role, never a router
  address.
- **Source of truth:** `~/models/fleet/fleet.json` alone decides which machine
  serves which role and which machines are in a pool. Holocron names roles, never
  machines or models.
- **Host setting:** `HOLO_HIVE_HOST` holds the host's SSH alias. It is the only
  Holocron setting that names a machine, and the operator's `holo hive` commands
  read it. It has no default. `local` means this machine, for the host itself and
  for test lanes. Unset, the commands answer `host_not_set`.
- **Machine names:** a machine name appears only in `holo hive` output (`host` and
  `served_by`). It never appears in the cockpit, the public reader, or the agent
  door, so the hive's check-in carries no host. On the host's own router, `127.0.0.1`
  in `x-litellm-model-api-base` means the host, and `served_by` translates it to that
  machine's name from the fleet document.
- **Supervision:** the router and the hive start at boot and restart after a crash
  on the host. A person never has to start them after a reboot. `holo hive stop`
  stops the launch job, and the hive stays stopped through a crash or reboot until
  `holo hive start`.
- **An unreachable host:** `holo hive` names the host, exits non-zero, and prints no
  counts, so a silent host never reads as `"waiting": 0`.
- **What the database holds:** report, dossier, brief, and figure bytes are stored
  in Postgres and committed with the outbox entry, so a waiting delivery stands
  alone. No delivery field holds a host path.

**Add a machine:** add one node entry to the fleet document, add the machine to
the pool's `node_set`, sync the document, and restart the router. Holocron does
not change.

**Move the host:** prepare the new machine once if it has never been a host
(a native Postgres cluster with pgvector, Bun, and a boot-time login). Stop the hive, copy its database
and its secrets to the new machine, change `HOLO_HIVE_HOST`, and start the hive
there. Waiting deliveries move with the database. The `fulcrum` key moves as a
secret, and no second key is issued, so the writer stays `fulcrum`. Only one hive
runs at a time. No code changes.

**Test lanes on the operator machine** reach the host's router through an SSH
tunnel and take its address from `FLEET_URL`. A lane never opens the router to the
network.

## Embedding readiness

- Semantic-search readiness: **5 minutes** with healthy dependencies.
- Retryable embedding failures remain pending, with backoff capped at **120 seconds**.
- Permanent rejection remains visibly failed.
- Orphan figure staging stays invisible throughout. Cleanup of orphan figure
  objects completes within **24 hours**.

## Five-minute receipt bound

The health watch probes every **minute** and alerts after **two consecutive
failures**. That includes wrong-content responses and MCP-only failures. The
operator receipt bound stays **five minutes**. The five-minute figure is the
receipt bound, not the probe cadence.

## Cutover write pause

The cutover write pause lasts at most **10 minutes**, from the first `ARCHIVE_READ_ONLY` refusal at any door to the moment the new archive is named the truth for sharing and accepts writes.

## Delivery and cancellation

Requested deliveries carry `requestId` and claim generation. Autonomous
deliveries carry a stable local run identity. The archive authenticates the
claimant. It rejects a stale generation. Document visibility, delivery
confirmation, and the request's terminal transition commit together. Same-ID
retries stay valid. A changed payload is rejected before committed figure bytes
are overwritten.

Queued cancellation becomes terminal immediately. Running cancellation remains
`cancel_requested` until the hive acknowledges stopping.

A check-in carries activity, capacity, waiting and failed delivery counts, and
active claims. Its response renews valid leases and returns pending controls,
including existing cancellation and steering actions from `deep_research_control`.

## Embedding identity

Durable embedding intent commits with content. A D1-backed retry worker owns
completion. `waitUntil` only accelerates that worker. Work is identified by
document revision and embedding-space revision, so a stale job cannot replace
current vectors. Provider fallback rebuilds the complete corpus into a new index
before promotion. `search_vector` keeps its name and requires a matching
`embeddingSpaceId`. Absent or foreign provenance receives a named refusal,
`EMBEDDING_SPACE_MISMATCH`. That refusal is an exception to address/key-only
migration: a caller that changes only the door address and key, and still sends
a raw vector with no space id, is refused by that name.

## Lossless rollback

Lossless return to the old system remains supported throughout the **30-day
rollback window**. The archive journals every acknowledged post-cutover content,
asset, share, client-key, request, delivery, and chat-state mutation. Fallback
schema and adapters are prepared before cutover. Rollback pauses writes at every door, reconciles the journal and file bytes, verifies current withdrawals, revocations, and terminal states, then changes serving authority. The current serving side stays until reconciliation succeeds. Local research completed during the window is preserved.

## Fulcrum survivor

The retained local evidence graph is sources, claims, passages, citations,
research artifacts and files, ledger, queue, and outbox. Reusable ingestion is
separate from retired migration ETL. Finished research commits locally with its
outbox entry. Delivery adds the archive identity afterward.

The survivor tables are copied once from the holocron device's database into a
fresh database on the hive's host. The queue bookkeeping is never copied. On
2026-11-02 the device's database was 112 GB, almost all of it queue bookkeeping,
and the host had 54 GB of disk free. The device's database stays whole through the rollback window and is
not shrunk in place. It is switched off at the finish line, and only after that
exact survivor configuration completes real offline research and restart/recovery
verification on the host. After the finish line the holocron device runs nothing
this initiative needs, and the owner can switch it off. Its data files stay on disk
unless the owner deletes them. The finish record states their path and size. Before
the switch-off, a backup of the hive's database must have restored, and any device
row newer than the copy's recorded watermark must be copied.

## Authority

The operator CLI manages client rows through Cloudflare account authorization
and D1. Ordinary archive clients have no management authority. Admission is
default-deny for method, path, and tool. Browser-session checks run before
private requests. Browser-session refusal offers sign-in. Archive credential or
binding refusal shows archive failure. Revocation applies on the next request.

Creation writer is assigned once from authenticated context. Updates, sharing,
withdrawal, and edits to pre-split rows preserve it. Caller-supplied creation
identity is ignored.

## Proof that does not close acceptance

Candidate-bound real provider and fleet acceptance is required before the
matching criteria close. Semantic retrieval must succeed for a query with zero
lexical matches. Exact indexed passage identities must match. A wrong-ID index
fails even when counts match. Chat preview is observed in a real chat app.
Desktop first contact starts signed out. The local commands above are the
first-contact steps. Partial R2 upload and failed D1 commit are real drills on
disposable storage, with continuous visibility checks and exactly one complete
result after retry.

Canned core-provider acceptance and skip-based completion do not close those
checks. A skipped fleet lane leaves acceptance pending.

The preview human gate is **iMessage**, using a fresh conversation and
pre-migration and post-migration card evidence. Archive-chat verification keeps
the **Anthropic** provider.

Mobile is **deprecated**. The in-app retirement-message expectation is removed.
Sync-service shutdown and named retired-key refusal remain. No app update is
required.

## Still open before implementation or cutover

These remain prerequisites. This revision does not close them:

- blob discovery (where the live file bytes actually are)
- scheduler identification (which process still fires retired jobs)
- deployed size limits (real Worker bundle and D1 row-size behavior)
- all real-service gates (R2, D1, fleet, provider, iMessage, and the restored-snapshot rollback rehearsal)
- inference host readiness: the leftover Holocron stack on `inference1` retired, every role the hive calls served by the pool, and the router and hive supervised (risks 24–29 and 32)

No independent review of the v1.0.1, v2.0.0, or v2.0.1 text is claimed by the
author of those revisions. The published v1.0.0 review and its evidence stay unchanged.
