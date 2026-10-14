---
stability: CONSTITUTION
last_validated: 2026-10-12
prd_version: 1.0.0
---

# Architecture Posture

Ten stances that everything else follows from. Owner decisions are marked DECIDED.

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
the four env-var keys. Fulcrum gets `archive:read` + `research:operate` only. Every write stamps the
writer; revocation is immediate on next request.

### 5. Research is requested at the archive's door; Fulcrum collects (DECIDED)

`deep_research` / `quick_research` keep their names and enqueue a `research_requests` row; Fulcrum
claims (with lease), reports, and delivers via `research_deliver`. Offline hive = immediate named
"queued, hive not connected since <time>" — never a hang. The archive holds pending requests
indefinitely; asker and hive never need to be connected simultaneously.

### 6. The stream of truth: Fulcrum delivers finished documents only (DECIDED)

One all-or-nothing delivery: document + sources + figures, `deliveryId` idempotency (unique index;
retry returns the stored confirmation; payload mismatch = `DELIVERY_ID_CONFLICT`). Figures land in
R2 keyed by deliveryId; D1 rows commit in one transaction; readers see nothing before commit. The
research trail stays local to Fulcrum.

### 7. Vectors are re-created, never migrated (DECIDED)

No embedding crosses the migration. All 11,522 passages re-embed through the remote provider
(Workers AI `bge-large-en-v1.5` 1024-d primary; OpenAI `text-embedding-3-small` 1536-d scripted
fallback) into a Vectorize index whose dimensions are fixed at creation — the provider is pinned
before the index exists, and a parity gate (~25 known queries, ≥80% top-document agreement, no
empty-that-wasn't) gates the cutover.

### 8. The cutover pauses writes, never reads (DECIDED)

During the minutes-long switch: reads and share links keep serving; saves, shares, and withdrawals
are refused at every door (old and new) with a plain "the archive is moving" message. One side is
the single truth for share changes at every moment. Rollback is readable before the switch; the old
device system stays read-only for a 30-day window, then is decommissioned and shrunk to Fulcrum's
ledger.

### 9. The six-day-outage class is removed structurally

Deploys are `wrangler deploy` versioned artifacts with one-command rollback and a CI promotion gate
(the hand-run release-tree procedure retires). `holocron-monitor` is a separate cron Worker probing
the public page and the agent door every 5 minutes, alerting on two consecutive failures, with a
daily heartbeat so a dead monitor is also detectable. Wrong-content-while-200 is probed explicitly.

### 10. The UI delta is states, not screens

The web client's design system, tokens, and routes are untouched. Device-asleep states are deleted,
not redesigned around; one plain archive-failure state replaces them; Fulcrum's status is always
"last heard from", never a live-truth claim. No new route exists in this PRD (see 10-routing.md).
