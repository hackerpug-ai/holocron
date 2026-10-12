---
stability: CONSTITUTION
last_validated: 2026-10-12
prd_version: 1.0.0
---

# Capability Chains

Boundary triggers in this PRD: deliver, claim, migrate, cutover, revoke, deploy, withdraw, embed.
Each chain: promise → trigger → ordered hops → boundary contracts → failure modes → real-service
proof → owner. Owners resolve from the AGENTS.md specialist table.

## CAP-DELIV-01 — Fulcrum delivers finished research exactly once

- **Promise:** a finished run lands whole or not at all, exactly once, with a confirmation naming
  the archived document.
- **Trigger:** a research run finishes on the hive.
- **Hops:** run finishes → outbox row (deliveryId) → `research_deliver` over the door (fulcrum key)
  → figures→R2 keyed by deliveryId → document+sources+delivery record commit in ONE D1 batch →
  visible only after commit → `{deliveryId, documentId, deliveredAt}` returned → outbox row cleared.
- **Boundary contracts:** `research:operate` scope checked per call; deliveryId unique index; size
  limits stated at the door.
- **Failure modes:** archive unreachable → outbox retries with backoff, same deliveryId, run never
  fails · lost confirmation → retry returns the stored confirmation, never a second copy · same id
  different payload → `DELIVERY_ID_CONFLICT` · revoked key → `KEY_REVOKED` naming the date, other
  clients unaffected · lease-expiry double-run → second delivery refused "already delivered" ·
  orphaned R2 objects from a failed commit → invisible, swept by a janitor.
- **Proof:** the hive reference flow (real Bun process + real Postgres + real MCP door against
  `wrangler dev`, fixture fleet) — see 11-e2e-testing.md.
- **Owner:** mastra-implementer (hive side), mcp-implementer (door side); review mcp-reviewer.

## CAP-KEY-01 — a client key lives and dies alone

- **Promise:** issue, use, attribute, revoke — one client without touching any other; revocation
  immediate and checkable.
- **Trigger:** `holo clients issue|revoke`.
- **Hops:** issue (secret shown once, hash stored, no deploy) → every authenticated call resolves
  the client row + stamps `last_used_at` (the hive heartbeat) → every write stamps
  `writer_client_id` → revoke sets `revoked_at` → next request `401 KEY_REVOKED` with date + action.
- **Boundary contracts:** hashed keys only; capability scopes disjoint; stateless Worker reads the
  key row per call (no cache TTL to wait out).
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

- **Promise:** reading never pauses; no change lands in the transfer gap; rollback is one flip.
- **Trigger:** all CAP-MIGR-01 gates green on the snapshot rehearsal.
- **Hops:** write-block at the old origin (saves AND shares AND withdrawals, fail loud) → delta
  sync (minutes at ~2 docs/day) → re-embed delta → one deploy flips `holocron-web`'s origin to the
  archive service binding → verify (counts, sample links, door probe) → tunnel stays warm as
  fallback → 30-day read-only window → decommission + shrink the device db to Fulcrum's ledger.
- **Boundary contracts:** one side is the single truth for share changes at every moment;
  `ARCHIVE_READ_ONLY` refusals name the moving state at every door.
- **Failure modes:** bad flip → revert the deploy (the tunnel path still serves) · finish line not
  met → abandon with nothing lost.
- **Proof:** the pre-cutover lane's write-block drill + rollback drill.
- **Owner:** devops-engineer; review cloudflare-workers-reviewer.

## CAP-DEPL-01 — a deploy cannot take the public pages down for six days again

- **Promise:** atomic deploys, one-command rollback, promotion gated, detection in minutes.
- **Trigger:** `wrangler deploy` from CI (the hand-run release-tree procedure retires).
- **Hops:** per-PR gates → `wrangler versions upload` (preview URL) → door contract suite + monitor
  probe against the version URL → gradual promotion → any regression → `wrangler rollback`.
- **Boundary contracts:** schema changes forward-only (expand-then-contract) so code rollback never
  needs schema rollback; monitor is a separate Worker no archive deploy can kill.
- **Failure modes:** wrong content while answering 200 → monitor probes a content marker, not just
  status · dead monitor → daily heartbeat silence is itself an alert.
- **Proof:** monitor end-to-end in the nightly lane (probe fires, webhook received, heartbeat seen).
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

- **Promise:** every saved document gets remotely-created vectors; hybrid search works from the
  first minute after cutover.
- **Trigger:** `store_document` / `research_deliver` / backfill.
- **Hops:** write acks from the D1 batch → embedding call + Vectorize upsert via `ctx.waitUntil`
  (30 s post-response budget) → `embeddingStatus` surfaces in the tool result → dim guard rejects
  foreign-dim client vectors (`EMBEDDING_DIMENSION_MISMATCH`).
- **Boundary contracts:** provider pinned before the index exists (dims immutable); dim+metric from
  one shared constant next to the provider decision.
- **Failure modes:** provider degradation → engine lane unaffected (fixed vectors), parity lane
  threshold fails → scripted provider swap + rebuild.
- **Proof:** nightly parity lane (≥80% top-doc agreement on the ~25 saved queries).
- **Owner:** cloudflare-workers-implementer (archive side); review mastra-evals-implementer.
