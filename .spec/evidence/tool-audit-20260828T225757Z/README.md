# Production Tool Audit — 2026-08-28

**Run:** `2026-08-28T22:57:57Z` (evidence dir: `.spec/evidence/tool-audit-20260828T225757Z/`)
**Method:** live SSH probes to production host `holocron` (`holocrons-MBP.lan`), Docker/psql oracles, the laptop Access MCP proxy (`127.0.0.1:44113`), and durable telemetry (Langfuse/OTel collector, `inference_telemetry`, `queue_jobs`, `service_events`-absence).
**Deployed revision under test:** `292c894142a0efaccb483f978c1ab54a3587a1e5` (deployed 2026-08-28T14:54:18Z). Local repo HEAD: `aad7b577` (ahead; observability/fulcrum migrations 0040/0041 and OBS-03 code NOT deployed).

---

## Verdict

**The MCP tool surface is healthy (50/50 live, major prior breakages fixed), but the two most important production subsystems are broken: the local inference fleet that powers every coder role (implementer/reviewer/research/reranker — 4 of 5 roles dead), and the entire background job pipeline (subscription ingest, auto-research, whats-new, embedding backfills all failing or no-op).** Telemetry (inference_telemetry + queue_jobs) exposes both crisply; the platform's own `/health` endpoint reports all-green (`unavailable_roles: []`) because its fleet probe only checks router liveness, not actual model availability — a false green.

Direct answer to the motivating question — **"are we actually checking subscribed channels regularly?"** — **No.** The scheduled `subscription-monitor` only advances `last_checked` (`UPDATE … WHERE true`, one timestamp for all 116 sources); the real RSS/Atom fetch lives only in the on-demand MCP `check_subscriptions` tool. `subscription-auto-research` fail-closes `RESEARCH_DEFERRED_NO_DOCUMENT` whenever queued content exists (290 rows stuck pending). Feed discovery only happens when an agent manually calls the MCP tool.

---

## Scorecard (by layer)

### 1. Infra / stack — 12/12 services up; fleet broken

| Check | Result | Evidence |
|---|---|---|
| 12 Compose services | ✅ all `Up 8 hours (healthy)` | `docker ps` |
| Tailscale Serve | ✅ HTTPS 44111 → loopback, **Funnel 0** | `tailscale serve status` |
| `/health` (platform) | ✅ 200, db/postgres/queue/zeroCache ready, `data_plane: postgres` | curl loopback |
| Deploy identity | ✅ image digest == repo HEAD `292c8941`, `composeGeneration` present | /health `deployment` block |
| Cloudflare docs worker | ✅ DNS → Cloudflare; unauthenticated share 404; `mcp.holocrnlib.com/mcp` → Access 302 | dig + curl |
| **Fleet `implementer`** | ❌ **404** `Model 'Qwen3.6-35B-A3B-MLX-8bit' not found` on inference1/2 (minis serve Muse-Glimmer-30B, Qwen3.8-27B-MLX-8bit, Qwen3.5-9B, Qwen3-Embedding — NOT the router-expected 35B-A3B) | router `/v1/chat/completions`; mini oMLX `/v1/models` + log |
| **Fleet `reviewer`** | ❌ **500** Connection error → upstream `laptop.tail011a51.ts.net:8004` dead (nothing listening) | router chat call |
| **Fleet `research`** | ❌ **500** same dead `laptop:8004` | router chat call |
| **Fleet `qwen3-reranker`** | ❌ **500** → `laptop.tail011a51.ts.net:8003` dead (oMLX not running on this laptop) | router rerank call |
| **Fleet `qwen3-embedding`** | ✅ 200 real vector (1024-dim), 0.5s | router embeddings call |
| Router model roster | ✅ 5 model ids registered (`reviewer, implementer, qwen3-embedding, research, qwen3-reranker`) | `/v1/models` |
| Fleet doc drift | ⚠️ DEVICES.md/RULES.md say minis serve 35B-A3B and laptop serves reviewer/verifier/research — live state differs; laptop oMLX (8003/8004) down since ~Aug 22 | DEVICES.md vs live |

### 2. Scheduled jobs (16) — scheduler runs; background effects broken

| Job | Cadence | Live effect | Verdict |
|---|---|---|---|
| `subscription-monitor` | 1h | Advances `last_checked` only (`WHERE true`); **no fetch**. 246 pending + 21 failed (`sorry, too many clients already`) | ❌ BROKEN (no ingest) |
| `subscription-auto-research` | 2h | **Fail-closes `RESEARCH_DEFERRED_NO_DOCUMENT`** whenever queued content exists; 119 pending + 10 failed; 290 content rows stuck | ❌ BROKEN |
| `feed-builder` | 2h | Inserts feed_items (73 in 7d) — works when content exists | ⚠️ PARTIAL (starved by monitor) |
| `whats-new-daily` | daily 13:00Z | Enqueues `mission:whatsNew` (12 pending, **never executed** — mission executor expects `payload.runId`; payload has `templateKey/date`). Report table stale since **2026-08-04** | ❌ BROKEN |
| `morning-digest` | daily 16:00Z | Creates notifications (7 in 7d) | ✅ OK |
| `task-timeout-worker` / `toolcall-timeout` / `voice-session-timeout` / `agent-plan-timeout` / `audio-stuck-segment-cleanup` / `audio-transcript-job-processor` | 1-2m–1h | Run continuously; millions of `job_runs`; 0 work most runs (idle sweepers) | ✅ OK (idle) |
| `document-embedding-backfill` | 1h | 311 pending + 21 failed (`too many clients`); would hit `EMBED_FLEET_FAILED` | ❌ BLOCKED |
| `research-embedding-backfill` / `improvements-embedding-backfill` | 2h | 96/118 pending + 10 failed each | ❌ BLOCKED |
| `cleanup-agent-telemetry` | daily 07:00Z | 33 completed | ✅ OK |
| **Scheduler postgres conns** | — | `max_connections=100`; spikes hit `sorry, too many clients already` (every handler opens its own `createSql` pool) | ⚠️ DESIGN RISK |

### 3. MCP tool surface (live via proxy) — 50 tools, healthy

| Area | Verdict | Notes |
|---|---|---|
| `tools/list` | ✅ 50 tools == deployed registry (50) == local HEAD minus `transcribe_video_url` (49) | `unshare_document` **back** (prior drift fixed) |
| `list_documents` / `list_subscriptions` / `get_whats_new_report` / `search_tools` / `get_research_session` | ✅ 200, real rows | |
| `hybrid_search` | ✅ **FIXED** (652ms real results) — prior audit: embed 404 | |
| `search_vector` (1024-dim) | ✅ real results, no NaN | prior NaN finding not reproducible |
| `remove_subscription` | ✅ **FIXED** — deletes content+filters before source (prior FK RESTRICT) | deployed code verified |
| `regenerate_transcript` | ✅ **FIXED** — validates content exists, throws NOT_FOUND (prior false-success) | deployed code verified |
| `check_subscriptions` | ✅ works (real Atom fetch, 10 rows) — **the only working ingest path** | prior audit |
| `GET /mcp` SSE | ❌ **STILL BROKEN** — 0 bytes/6s via proxy+Cloudflare | prior audit, unfixed |
| `transcribe_video_url` | ⚠️ advertised on deployed image; removed from local HEAD (49 vs 50) — check intent | |

### 4. Telemetry / observability — nearly dark

| Surface | State | Evidence |
|---|---|---|
| OTel collector → Langfuse | ⚠️ **8 spans total in 8h** since deploy (0 failed, queue 0) — pipeline alive but platform produces almost no trace traffic | collector `/metrics` (`otelcol_exporter_sent_spans` = 8) |
| Langfuse v4 | ⚠️ running `events_only` mode — `/api/public/traces` returns 404 (console API disabled); `/health` 200 v4.15.0 | curl |
| Observability console | ❌ `:44111/observability` → 404 — edge route **not deployed** (PRD still "ready for implementation") | curl |
| `service_events` table | ❌ **MISSING in production** — migration `0040` never applied (drizzle_migrations stops at `0039`; deployed image lacks 0040/0041). Newer code (OBS-03) writes to it and would fail. | to_regclass + drizzle_migrations |
| `inference_telemetry` | ✅ healthy, durable — 13,091 rows; this is the signal that exposed the fleet outage | psql |
| `agent_telemetry` | ⚠️ 0 rows in 7d (dormant) | psql |
| Backup heartbeat | ❌ `backup_heartbeat` empty; no backup agents loaded on production host (launchctl: only `com.holocron.cloudflared`); laptop alert-sweep broken (points at deleted sprint worktree `FUL-PLAT-002`, `ALERT_WEBHOOK_URL` missing, contradictory "10 healthy + 10 need alerting") | psql + launchctl + logs |

### 5. Usage / end-to-end reality (7-day window)

| Surface | 7d / total | Meaning |
|---|---|---|
| research_sessions | 17 / 156 | ACTIVE (via MCP/harnesses) |
| inference_telemetry calls | 2,151 / 13,091 | ACTIVE (research + embeds) |
| assimilation_sessions | 4 / 5 | ACTIVE |
| feed_items | 73 / 568 | ACTIVE |
| subscription_content discovered | 45 / 2,588 | only 45 in 7d — scheduler not fetching |
| chat_runs | 1 / 36 | DORMANT |
| tool_calls | 0 / 150 | DORMANT |
| whats_new_reports | 0 / 136 (last 08-04) | **STALE 24d** |
| voice_sessions / audio_segments | 0 / 211, 0 / 1056 | DORMANT |
| audio_transcripts | 0 / 0 | Deepgram never used in prod |
| transcript_jobs / video_transcripts | 0 / 103, 0 / 91 | DORMANT |
| improvement_requests | 0 / 34 | DORMANT |
| toolbelt_tools | 0 / 7 | DORMANT |
| shop_sessions | 0 / 57 | DORMANT |
| upload_intents | 0 / 0 | never used |

---

## Confirmed breakages (severity-ranked)

1. **P0 — Inference fleet broken for coder roles.** implementer (404, model not loaded on minis), reviewer/research/reranker (500, laptop oMLX 8003/8004 down since ~Aug 22). Last successes: implementer 08-27 20:11Z, reviewer 08-26 00:22Z, research 08-25 15:19Z, reranker 08-26 00:18Z. **`/health` reports all-green — false green.**
2. **P0 — Subscription ingest pipeline broken.** Scheduler monitor never fetches; auto-research fail-closes; 290 rows stuck `pending`; no documents produced from subscriptions.
3. **P0 — whats-new pipeline broken.** Daily job enqueues missions that are never executed (runId/templateKey mismatch); reports stale since 08-04 (24 days).
4. **P1 — Migration drift / deploy lag.** Production on `292c8941`; `0040_service_events` + `0041_fulcrum` + OBS-03 code not deployed. `service_events` table absent → newer subscription-monitor heartbeat would fail on deploy.
5. **P1 — Embedding backfills blocked** (fleet + pool exhaustion).
6. **P1 — Postgres connection pooling risk.** Every job handler opens a fresh pool; bursts hit `max_connections=100` ("too many clients already").
7. **P2 — `GET /mcp` SSE not streaming** through Cloudflare/proxy (still).
8. **P2 — Backup pipeline not running.** No backup agents on production host; heartbeat empty; alert-sweep broken on laptop.
9. **P2 — Langfuse/OTel nearly dark** (8 spans/8h); observability console not deployed; traces API disabled (events_only).
10. **P3 — Docs drift:** `holocron-mcp/MCP-SETUP.md` still points at `127.0.0.1:4111`; fleet docs (DEVICES.md) describe model set that isn't live.

## Prior-audit (2026-08-23) reconciliation

| Prior finding | Status |
|---|---|
| Embed fleet model missing (`hybrid_search` fail-closed) | ✅ **FIXED** (embed 200; hybrid_search live) |
| Deploy drift (`unshare_document` missing; `share_document` isPublic) | ✅ **FIXED** (50-tool live surface; deployed registry == live) |
| `remove_subscription` FK RESTRICT | ✅ **FIXED** (children deleted first) |
| `regenerate_transcript` false success | ✅ **FIXED** (validates existence) |
| `search_vector` NaN on zero vector | ✅ not reproducible with valid 1024-dim input |
| Scheduler subscription jobs pending/failed | ❌ **STILL BROKEN** (+ `too many clients` root cause found) |
| `GET /mcp` SSE no streaming | ❌ **STILL BROKEN** |
| Docs `MCP-SETUP.md` → `:4111` | ❌ **STILL BROKEN** |
| OpenCode literal bearer | ✅ **FIXED** (`{env:HOLO_KEY_MCP}`) |

## Follow-ups (fixes NOT executed in this audit)

1. Reload/rename the mini oMLX model set to match the router (serve `Qwen3.6-35B-A3B-MLX-8bit`, or repoint router/manifest at the loaded models) — and start laptop oMLX on :8003/:8004 (reviewer/research/reranker/verifier) or repoint those roles at minis.
2. Make `/health` fleet probe actually issue a tiny chat/embed call per role (kill the false green).
3. Wire real feed fetch into `subscription-monitor` (or route the hourly cadence through the proven `check_subscriptions` executor path) and make `subscription-auto-research` actually extract + create documents (it currently hard-fails by design).
4. Fix the `mission:*` executor to handle `templateKey/date` payloads (or have whats-new-daily enqueue with a runId) so `mission:whatsNew` executes; re-run the daily report.
5. Deploy `292c8941..HEAD` (migrations 0040/0041 + OBS-03 code) — but first confirm `service_events` creation is gated so the monitor doesn't flip to heartbeat-failure mode.
6. Bound Postgres connection usage per job handler (single shared pool / connection cap + retry).
7. Re-enable a scheduled backup path on the production host + fix the alert-sweep (path + webhook + state contradiction).
8. Decide `transcribe_video_url` intent (deployed vs local HEAD divergence).
9. Fix docs drift (MCP-SETUP.md, DEVICES.md).
