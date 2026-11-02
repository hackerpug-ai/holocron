---
stability: CONSTITUTION
last_validated: 2026-11-02
prd_version: 2.0.0
---

# Architecture Posture

Eleven stances that everything else follows from. Owner decisions are marked DECIDED.

### 1. Two products, one clean boundary (DECIDED)

Holocron is the archive and lives on Cloudflare. Fulcrum is the research hive and lives on the
owner's machines. The only connection: Fulcrum talks to the archive's client door as an authorized
client. **Every exchange is initiated by the client. The archive never reaches into the home
network** — no tunnel into home, no cloud runtime touching the fleet. This is the inversion of the
mk6-migration premise (the backend moved onto the device *because* a cloud runtime cannot reach
local models; the split accepts that and moves only the archive out).

### 2. Cloudflare Workers + D1 + R2, Mastra on Cloudflare (DECIDED)

The archive runs as Workers. D1 (FTS5 supported) holds content; R2 holds file bytes; Vectorize
holds passage vectors. Mastra is the agent/workflow logic layer via `@mastra/deployer-cloudflare`
with `@mastra/cloudflare-d1` D1Store for agent memory. All Mastra storage on Workers must be
external (ephemeral filesystem); durable Mastra workflows are NOT assumed on the archive — the
archive needs none (request-scoped handlers + D1 status rows). Fulcrum keeps full Mastra +
PostgresStore locally.

### 3. The public URL space never moves

`docs.holocrnlib.com` stays owned by the existing `holocron-web` Worker; every `/d/<token>` address
survives byte-identical. The web client's origin changes from the device tunnel to an in-account
service binding to the new archive Worker — a deploy-time change invisible to every reader.

### 4. One client door, named clients, disjoint scopes

The MCP gateway rehosts on Workers at `mcp.holocrnlib.com/mcp` (DECIDED): stateless Streamable
HTTP, same tool names and result shapes. Keys become rows in D1 (hashed) with capability scopes —
`archive:read`, `archive:write`, `share:manage`, `research:request`, `research:operate` — replacing
the four env-var keys. Fulcrum gets `archive:read` + `research:operate` only. Creation writer
is assigned once, as defined in [Planning defaults](./00-planning-defaults.md). Revocation applies
on the next request. Ordinary archive clients have no management authority. The operator CLI
manages client rows through Cloudflare account authorization.

### 5. Research is requested at the archive's door; Fulcrum collects (DECIDED)

`deep_research` / `quick_research` keep their names and enqueue a `research_requests` row; Fulcrum
claims (with lease), reports, and delivers via `research_deliver`. Offline hive = immediate named
"queued, hive not connected since <time>" — never a hang. The archive holds pending requests
indefinitely; asker and hive never need to be connected simultaneously.

### 6. The stream of truth: Fulcrum delivers finished documents only (DECIDED)

One all-or-nothing delivery: document + sources + figures. Requested deliveries carry `requestId`
and claim generation; autonomous deliveries carry a stable local run identity. Same-ID retries stay
valid. A changed payload is `DELIVERY_ID_CONFLICT` and is rejected before committed figure bytes
are overwritten. Document visibility, delivery confirmation, and the request's terminal transition
commit together. Figures stage in R2 invisibly until that commit. The research trail stays local
to Fulcrum. Identities and the claim lease are in [Planning defaults](./00-planning-defaults.md).

### 7. Vectors are re-created, never migrated (DECIDED)

No embedding crosses the migration. All 11,522 passages re-embed through the remote provider
(Workers AI `bge-large-en-v1.5` 1024-d primary; OpenAI `text-embedding-3-small` 1536-d only as a
scripted full-corpus rebuild). The provider is pinned before an index exists. A parity failure
does not write fallback vectors into the index created for the primary provider. It rebuilds the complete corpus into a
new index and promotes that index only after the parity gate passes (~25 known queries, ≥80%
top-document agreement, no empty-that-wasn't, and exact passage identities). `search_vector` keeps
its name and requires a matching `embeddingSpaceId`. Readiness and the named space refusal are in
[Planning defaults](./00-planning-defaults.md).

### 8. The cutover pauses writes, never reads (DECIDED)

During the minutes-long switch: reads and share links keep serving; saves, shares, and withdrawals
are refused at every door (old and new) with a plain "the archive is moving" message. One side is
the single truth for share changes at every moment. Fallback schema and adapters are prepared
before cutover. Lossless return stays supported through the 30-day rollback window defined in
[Planning defaults](./00-planning-defaults.md): pause writes at every door, reconcile the journal
and file bytes, verify withdrawals, revocations, and terminal states, then change serving
authority. The current serving side stays until reconciliation succeeds. Switching off the old
database waits for the survivor proof in that same file.

### 9. The six-day-outage class is removed structurally

Deploys are `wrangler deploy` versioned artifacts with one-command rollback and a CI promotion gate
(the hand-run release-tree procedure retires). `holocron-monitor` is a separate cron Worker. Probe
cadence, the two-failure alert, and the five-minute receipt bound are defined once in
[Planning defaults](./00-planning-defaults.md). The watch covers the public page, the agent door
(including an MCP-only failure), and wrong-content-while-200. A daily heartbeat makes a dead
monitor detectable.

### 10. The UI delta is states, not screens

The web client's design system, tokens, and routes are untouched. Device-asleep states are deleted,
not redesigned around; one plain archive-failure state replaces them; Fulcrum's status is always
"last heard from", never a live-truth claim. No new route exists in this PRD (see 10-routing.md).

### 11. Fulcrum lives on one named host, and the host is configuration (DECIDED)

The hive, its Postgres, and its router run together on `inference1`, so research needs that machine
and its pool, and nothing else at home. The router stays local to the host, as Fulcrum ADR-007
requires. The fleet document decides which machines serve which roles. One setting names the host.
Adding a machine or moving the host changes that configuration and no code. Host rules are in
[Planning defaults](./00-planning-defaults.md).
