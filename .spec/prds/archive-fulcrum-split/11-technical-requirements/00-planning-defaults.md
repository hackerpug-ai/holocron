---
stability: CONSTITUTION
last_validated: 2026-10-12
prd_version: 1.0.1
---

# Planning defaults (v1.0.1)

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
`holo hive status --json`, and `holo hive deliveries --json`.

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
outbox entry. Delivery adds the archive identity afterward. Final database
shrink is allowed only after that exact survivor configuration completes real
offline research and restart/recovery verification.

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

No independent review of this v1.0.1 text is claimed by the author of the
revision. The published v1.0.0 review and its evidence stay unchanged.
