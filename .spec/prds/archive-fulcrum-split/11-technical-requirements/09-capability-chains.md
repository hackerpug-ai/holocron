---
stability: CONSTITUTION
last_validated: 2026-11-02
prd_version: 2.0.1
---

# Capability Chains

Boundary triggers in this PRD: deliver, claim, migrate, cutover, revoke, deploy, withdraw, embed, provision.
Each chain: promise → trigger → ordered hops → boundary contracts → failure modes → real-service
proof → owner. Owners resolve from the AGENTS.md specialist table.

## CAP-DELIV-01 — Fulcrum delivers finished research exactly once

- **Promise:** a finished run lands whole or not at all, exactly once, with a confirmation naming
  the archived document.
- **Trigger:** a research run finishes on the hive.
- **Hops:** run finishes and commits locally with its outbox entry → `research_deliver` over the
  door (authenticated fulcrum key, `requestId` plus claim generation, or a stable `localRunId`) →
  figures stage in R2 invisibly → ONE D1 batch commits document visibility, delivery confirmation,
  and the request's terminal transition together → `{deliveryId, documentId, deliveredAt}` returned
  → outbox stores the archive identity.
- **Boundary contracts:** `research:operate` checked per call; deliveryId unique with payload
  digest; stale claim generation rejected; size limits stated at the door. Timings are in
  [Planning defaults](./00-planning-defaults.md).
- **Failure modes:** archive unreachable → outbox retries with backoff, same deliveryId, run never
  fails · lost confirmation → same-ID retry returns the stored confirmation, never a second copy ·
  same id different payload → `DELIVERY_ID_CONFLICT` before committed figure bytes change · revoked
  key → `KEY_REVOKED` naming the date, other clients unaffected · a later generation after a
  terminal request → "already delivered" · partial R2 upload or failed D1 batch → nothing visible;
  orphan figures stay invisible and are cleaned up within the orphan-cleanup bound · cancel racing
  delivery → exactly one terminal outcome.
- **Proof:** the hive reference flow against real D1/R2, including the partial-upload and failed-batch
  drills. Fixture replay does not close this chain. See 11-e2e-testing.md.
- **Owner:** mastra-implementer (hive side), mcp-implementer (door side); review mcp-reviewer.

## CAP-KEY-01 — a client key lives and dies alone

- **Promise:** issue, use, attribute, revoke — one client without touching any other; revocation
  immediate and checkable.
- **Trigger:** `holo clients issue|revoke`.
- **Hops:** operator CLI, under Cloudflare account authorization, issues the row (secret shown
  once, hash stored, no deploy) → every authenticated call resolves the client row → creation sets
  `writer_client_id` once → revoke sets `revoked_at` → the next request is `401 KEY_REVOKED` with
  date + action. A call that already authenticated may finish. Its replay does not.
- **Boundary contracts:** hashed keys only; capability scopes disjoint; stateless Worker reads the
  key row per call; ordinary archive clients cannot manage client rows; default-deny on method,
  path, and tool.
- **Failure modes:** replay of a revoked key → named refusal · retired key (`HOLO_KEY_RN`) →
  `KEY_UNKNOWN` naming the freeze date · shared legacy key left valid → named client with cutover-
  checklist revocation and a checkable end state.
- **Proof:** the CLI reference flow (issue → use → revoke → replay → list with last_used_at).
- **Owner:** mcp-implementer; review security-reviewer (trust boundary).

## CAP-MIGR-01 — the one-time move, with a finish line

- **Promise:** every document, file, and share link moves; counts match; nothing is silently best-effort.
- **Trigger:** owner runs the migration runner (rehearsal on fixture/snapshot datasets first).
- **Hops:** precondition gate (blob inventory: 1,155 objects, count+size+sha256, abort on any gap)
  → snapshot (per-table counts, 67 tokens with withdrawn state, max body sizes, ~25 parity queries)
  → export Postgres → dialect transform (strip vectors/tsvectors) → chunked checkpointed D1 import
  (≤100 params, 1-2 MB row guard) → FTS5 created AFTER load → R2 upload + sha256 verify (all, never
  a sample) → remote re-embed → Vectorize upsert (vector count == passage count) → verification
  report → read exercises (door + web reference flows against the rehearsed stack).
- **Boundary contracts:** production is never touched by rehearsal (preview stack only); the runner
  refuses to export against a live scheduler.
- **Failure modes:** interrupt mid-import → idempotent re-run converges (rehearsed with a forced
  kill) · oversize body → R2 + D1 pointer, named in the report · partial embed → completeness gate
  holds the move as not-done · parity failure → provider swap + scripted rebuild.
- **Proof:** nightly fixture rehearsal + pre-cutover snapshot rehearsal, twice green.
- **Owner:** mastra-implementer (runner), devops-engineer (preview stack); review mastra-reviewer.

## CAP-CUT-01 — the switch, and the way back

- **Promise:** reading never pauses; no change lands in the transfer gap; rollback is a lossless
  return through the 30-day window in [Planning defaults](./00-planning-defaults.md).
- **Trigger:** all CAP-MIGR-01 gates green on the snapshot rehearsal, and fallback schema and
  adapters are already prepared.
- **Hops:** write-block at the old origin (saves AND shares AND withdrawals, fail loud) → delta
  sync (minutes at ~2 docs/day) → re-embed delta → one deploy flips `holocron-web`'s origin to the
  archive service binding → verify (counts, sample links, door probe) → journal every acknowledged
  post-cutover mutation → on rollback, pause writes at every door, reconcile the journal and file
  bytes, verify current withdrawals, revocations, and terminal states, then change serving
  authority. The current serving side stays until reconciliation succeeds. Local research completed
  during the window is preserved. Switching off the old database waits for the survivor proof.
- **Boundary contracts:** one side is the single truth for share changes at every moment;
  `ARCHIVE_READ_ONLY` refusals name the moving or reconciling state at every door.
- **Failure modes:** reconciliation fails → authority does not change and the current side keeps
  serving · finish line not met → abandon with nothing lost.
- **Proof:** the pre-cutover lane's write-block drill + rollback drill.
- **Owner:** devops-engineer; review cloudflare-workers-reviewer.

## CAP-DEPL-01 — a deploy cannot take the public pages down for six days again

- **Promise:** atomic deploys, one-command rollback, promotion gated, detection in minutes.
- **Trigger:** `wrangler deploy` from CI (the hand-run release-tree procedure retires).
- **Hops:** per-PR gates → `wrangler versions upload` (preview URL) → door contract suite + monitor
  probe against the version URL → gradual promotion → any regression → `wrangler rollback`.
- **Boundary contracts:** schema changes forward-only (expand-then-contract) so code rollback never
  needs schema rollback; monitor is a separate Worker no archive deploy can kill.
- **Failure modes:** wrong content while answering 200, or an MCP-only failure while pages stay
  up → the monitor alerts after two consecutive failures inside the five-minute receipt bound ·
  dead monitor → daily heartbeat silence is itself an alert.
- **Proof:** monitor end-to-end (probe fires, webhook received, heartbeat seen). Probe cadence is
  the Planning defaults value, not a five-minute tick.
- **Owner:** devops-engineer / cloudflare-workers-implementer; review cloudflare-workers-reviewer.

## CAP-SHAR-01 — withdrawal is permanent, everywhere, after the move

- **Promise:** a withdrawn link stays withdrawn, including its figures, across the migration and
  after.
- **Trigger:** `unshare_document` / cockpit withdraw.
- **Hops:** token marked withdrawn in D1 → page cache entry + `/d/<token>/assets/*` prefix purged
  as ONE operation → subsequent opens get the withdrawn page (uncached) → monitor probes a known-
  withdrawn token.
- **Boundary contracts:** R2 objects stay private behind token-gated fetches; error shells never
  cache as documents (502 + no-store downgrade).
- **Failure modes:** purge misses the asset prefix → withdrawn figures republish (risk 8) → prefix
  purge + withdrawn-token monitor probe.
- **Proof:** migration gate (all 67 tokens, withdrawn stay withdrawn) + edge-cache lane.
- **Owner:** cloudflare-workers-implementer; review security-reviewer.

## CAP-EMBD-01 — a save becomes findable by meaning, without the fleet

- **Promise:** every saved document gets remotely-created vectors in the live embedding space.
  With healthy dependencies, semantic search is ready inside the readiness bound in
  [Planning defaults](./00-planning-defaults.md).
- **Trigger:** `store_document` / `research_deliver` / backfill.
- **Hops:** the content batch also inserts `embedding_jobs` (document revision + embedding-space
  revision `embeddingSpaceRevision`, status pending) → the D1-backed retry worker embeds and upserts → `ctx.waitUntil` may
  start that worker early and is not the owner of completion → a stale revision cannot replace
  current vectors → `embeddingStatus` is pending, failed, or complete.
- **Boundary contracts:** provider pinned before the index exists; promotion replaces the whole
  index; `search_vector` requires `embeddingSpaceId`.
- **Failure modes:** retryable provider errors stay pending, backoff capped at the Planning
  defaults value → permanent rejection stays visibly failed → parity failure rebuilds the complete
  corpus into a new index before promotion → foreign or missing space is
  `EMBEDDING_SPACE_MISMATCH`, including same-length vectors.
- **Proof:** commit a save during real provider failure, replace the Worker before recovery,
  restore the provider, and retrieve by meaning inside the readiness bound. A wrong-ID index with
  the same count fails.
- **Owner:** cloudflare-workers-implementer (archive side); review mastra-evals-implementer.

## CAP-CTRL-01 — the hive hears a cancel and answers that it stopped

- **Promise:** a cancel left at the original door reaches a hive that is at capacity, and the
  request stays `cancel_requested` until the hive acknowledges stopping.
- **Trigger:** `deep_research_control` on a queued or running request.
- **Hops:** queued → terminal `cancelled` in that write · running → `cancel_requested` → the next
  check-in, even at capacity, returns the pending cancel (and any existing steering action) → the
  hive persists the latch locally and stops new model work → the stopped acknowledgement moves the
  row to `cancelled`.
- **Boundary contracts:** check-in interval, lease, and disconnect threshold are Planning defaults.
  The archive receipt time is the cockpit's clock. Local CLI counts are current while disconnected.
- **Failure modes:** archive unreachable after the latch is set → the hive reports pending
  cancellation until contact returns, and does not claim `cancelled` · stale report → rejected.
- **Proof:** real standalone Fulcrum at full capacity, then the same cancel while the test archive
  endpoint is down.
- **Owner:** mastra-implementer (hive), mcp-implementer (door).

## CAP-HOST-01 — Fulcrum runs on one named host, and the host is configuration

- **Promise:** research needs only the host and the machines in its router's pool, and moving the
  host or adding a machine changes configuration, not code.
- **Trigger:** a boot of the host, `holo hive start`, or the operator changing the fleet document or
  `HOLO_HIVE_HOST`.
- **Hops:** `holo hive start` on the operator machine reads `HOLO_HIVE_HOST` → reaches the host by its
  SSH alias → the launch job starts the router, rendered from the fleet document with that machine's
  identity → the hive reads the router port from the fleet document and dials loopback with the key →
  the hive confirms each role it calls on `/model/info` → a research call goes to a model server in
  the pool → the serving machine is recorded from the response headers.
- **Boundary contracts:** the router listens on loopback only; Holocron names roles, never machines or
  models, except the one host setting; the fleet document is the only source for roles and pools; the
  survivor database and the hive's secrets move whole with the hive, under the same `fulcrum` key; no
  delivery field holds a host path; only one hive runs at a time. Rules are in
  [Planning defaults](./00-planning-defaults.md).
- **Failure modes:** router not running → the hive names it and refuses to run · a different program
  on the expected port → no research call reaches it, because the role check fails · a role missing
  from the pool → `FULCRUM_MODEL_GROUP_MISSING` naming the role, and no other role fills in · one
  mini down → the router cools it and uses the other · the host down → research stops, the archive is
  unaffected, finished runs wait in the outbox until the host returns, and `holo hive` names the
  unreachable host and prints no counts · a move interrupted before
  the new host starts → the old host's data is unchanged, so restarting there loses nothing.
- **Proof:** T-HIVE-018, T-HIVE-019, and T-HIVE-020 on the real minis, plus a real reboot of the host.
  A skipped fleet leaves them pending.
- **Owner:** mastra-implementer (hive), devops-engineer (host, launch jobs, fleet document); review
  mastra-reviewer.
