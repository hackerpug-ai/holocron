---
sequence: 8
timeline: Phase 2
status: accepted
planned_from_roadmap_sha: 96a7ccc6f494f87ec0c569805d36c74aa2e0c8781c293a33f9ffc03c8e2058c5
planned_from_source_sha: 7e4e653d3b3aa4d70d7b06e26ff11c8eab23c778
planned_at: 2026-09-15T17:33:35Z
---

# Sprint 08: An unreachable device is named, not rendered as an empty archive

**Status:** ✅ Accepted (2026-09-16 — gate verified 8/8)

**Proposed by:** `trpc-planner` (primary, CAP-BFF-05 owner) · `nextjs-planner` · `mastra-planner` · `frontend-designer` — promoted from provisional by `/kb-sprint-tasks-plan` (all four lenses DELIVERED; 12 raw tasks / 41 pts merged to 6 / 20; merge ledger at `.tmp/kb-sprint-tasks-plan/sprint-08-…/MERGE-ANALYSIS.md`), authored against the codebase as it is now.

## Human Testing Gate

**Gate:** With the device platform process stopped and its tunnel closed, an operator opening `/library` sees copy naming the device as not answering instead of the empty-archive copy.
**Entrypoint:** The operator web app at `/library`, signed in, with the device platform genuinely stopped (never by disconnecting the host from the network).
**Before (re-validated at promotion, observed 2026-09-15, all four lenses concur):** At HEAD, the /library failure path is ALREADY asleep-aware (SHELL07-010): packages/web/app/(app)/library/page.tsx:50-61 renders LibraryScreen deviceStatus="asleep" documents=[] when the server-caller prefetch of documents.list did not succeed; LibraryScreen.tsx:98-100 mounts DeviceUnreachableBanner (copy "your holocron is asleep", 25 chars) and lines 121-126 suppress both EmptyState variants while asleep. What is genuinely RED: (1) retryLibrary is a no-op stub (app/(app)/library/actions.ts:13-15, TODO(data-wiring)) — clicking Retry re-issues nothing, so AC-3's restart-then-retry cannot pass; (2) /chats stubs deviceStatus:"online" (app/(app)/chats/[[...conversationId]]/page.tsx:13-19) and retryDevice is a no-op (chats/actions.ts:31-33) — the chats banner never mounts; (3) server/device/mcp.ts:60-62 collapses EVERY device failure into one opaque TRPCError INTERNAL_SERVER_ERROR with no cause — TIMEOUT vs DEVICE_UNREACHABLE are indistinguishable (CAP-BFF-05 hop 3 fails), and the asleep render only appears after the full documents.list budget (DEVICE_TIMEOUT_MS=10_000, mcp.ts:33) because no short probe exists; (4) no device.status procedure exists — server/trpc/routers/_app.ts:10-12 mounts only the documents router; (5) a genuinely empty archive is UNRUNNABLE: the seed CLI has only --reset/--json (packages/platform/src/cli/holo.ts:4992) and the harness hard-gates documents=19, document_assets=6 (scripts/lib/e2e-web/harness.mjs:190 and :780, restore re-check :1671), so AC-4's empty-vs-unreachable two-run comparison cannot even boot; (6) .spec/e2e-policy/operator-shell-surface.json require_product_target_any names only sign-in-form and library-row test ids — no product target exists for the unreachable banner or the empty archive, so governed specs whose oracle IS those renders cannot satisfy the policy. Verified live today: the deployed tunnel origin answers unauthenticated GET https://origin-docs.holocrnlib.com/health with HTTP 403 text/html (Cloudflare Access error page) — the real auth_failed transport input. Precedents in repo: sprint-04's gated origin-outage lane (packages/web/e2e/sprint-04/origin-outage.spec.ts + playwright.config.ts testIgnore under E2E_OUTAGE_GATED) and sprint-01 gate step 34's dead-port external-mode run.
**Demonstrates:** UC-SHELL-02

## Human Test Deliverable

**Test Steps:** *(8 — each runnable by a stranger verbatim)*

<!-- TESTING-GATE-START -->
- [ ] 1. BFF taxonomy lane against real services (self-provisions a private Postgres 18 cluster, the real Hono origin, and the real mounted /api/trpc route over real HTTP, bff-003 pattern). Pre-step: export DATABASE_URL to a PRIVATE cluster (never shared holocron_nonprod — e2e seed-collision rule). Run: cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs. Expected: all cases pass, with the lane's stdout carrying: device.status against the live origin -> reachable:true state in {ok,degraded}; against a private port with nothing listening -> {"reachable":false,"state":"unreachable"}; against a private port whose TCP listener accepts and never answers (real black-hole socket, the local hanging-tunnel equivalent) -> state unreachable with probe latencyMs <= 3500 while concurrent documents.list rejects with tRPC code TIMEOUT at >= 9000ms elapsed; documents.list against the dead port rejects with tRPC code SERVICE_UNAVAILABLE (never INTERNAL_SERVER_ERROR, never a 200 empty array); and the auth_failed leg against the real deployed zone.   `exercises: SHELL08-001`
- [ ] 2. Real-zone auth_failed mapping input (the real tunnel, no mock): curl -sS -m 8 -o /dev/null -w '%{http_code} %{content_type}\n' https://origin-docs.holocrnlib.com/health. Expected exactly: '403 text/html' (Cloudflare Access error page) — the transport outcome device.status must classify as {reachable:false, state:'auth_failed'}; the bff-005 lane's auth_failed leg replays this against the real zone with ORIGIN_BASE_URL pointed at it and asserts the resolved state.   `exercises: SHELL08-001`
- [ ] 3. Empty-archive seed lever, direct product observation. Pre-step: DATABASE_URL exported to the private cluster. Run: cd /Users/justinrich/Projects/holocron && bun packages/platform/src/cli/holo.ts seed:e2e --reset --no-documents --json | grep -E '"(documents|document_assets|ok)"'. Expected lines include "ok": true, "documents": 0, "document_assets": 0 — a real reset through the real seed entrypoint that leaves zero document rows (and zero document-bound fixtures) with no spec-side INSERT.   `exercises: PLAT08-001`
- [ ] 4. Flow-2 leg A — genuinely empty archive, device UP, real browser. Terminal 1 (origin): cd /Users/justinrich/Projects/holocron && HOLO_KEY_WEB=e2e-web-bff-key HOLO_KEY_MCP=e2e-revoke-mcp-key PORT=14112 DATABASE_URL="$DATABASE_URL" nohup bun packages/platform/src/index.ts >/tmp/s08-origin.log 2>&1 & echo $! >/tmp/s08-origin.pid — then curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:14112/health expects 200. Terminal 2 (held stack, empty seed, no playwright pass): cd /Users/justinrich/Projects/holocron && E2E_SEED_MODE=empty E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold — expected stdout includes 'e2e-web: seed gate passed in' followed by '(documents=0 document_assets=0)' and '0:services ready — origin http://127.0.0.1:14112'. Terminal 3 (the flow leg): E2E_UNREACHABLE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --project=chromium --grep "UC-SHELL-02/empty-and-unreachable-are-different-renders run A" — expected '1 passed'; artifact .tmp/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/e2e-evidence/UC-SHELL-02-empty-and-unreachable-are-different-renders.run-a.json records copyA="The archive is empty" (length 20 > 15), retryControlCount=0, bannerAbsent=true. Then close terminal 2's stdin (clean hold release) and kill the origin pid.   `exercises: SHELL08-002, SHELL08-003, SHELL08-004, PLAT08-001, DESIGN08-001`
- [ ] 5. Flow-2 leg B — 19-document archive, device STOPPED mid-run, plus the differencing assertion. Boot the full-seed held stack exactly as step 4 but WITHOUT E2E_SEED_MODE (expected seed line '(documents=19 document_assets=6)'), origin up on 14112 with pidfile /tmp/s08-origin.pid. Then: E2E_UNREACHABLE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s08-origin.pid E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --project=chromium --grep "UC-SHELL-02/empty-and-unreachable-are-different-renders" — the spec SIGTERMs the origin process (process-level stop; never a network disconnect), reloads /library, and expects '1 passed'; the flow artifact .tmp/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/e2e-evidence/UC-SHELL-02-empty-and-unreachable-are-different-renders.json records copyB="your holocron is asleep" (length 23 > 20), copyB !== copyA (read from leg A's persisted artifact; the spec fail-closes with a named remedy if it is missing), retryControlCount=1, zero library-row elements, and emptyArchiveCopyAbsent=true. Fail-closed guard mirrors sprint-04: if the origin is healthy when the run-B body starts and no kill is possible, the spec throws naming the remedy rather than fabricating an outage.   `exercises: SHELL08-002, SHELL08-004, DESIGN08-001`
- [ ] 6. Flow-1 core — name on both destinations, retry in place after a real restart. Same full-seed external-mode held stack as step 5 (origin up, pidfile, 19 docs). Run: E2E_UNREACHABLE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s08-origin.pid E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --project=chromium --grep "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla" — expected '1 passed'. The spec: signs in through the real form (data-testid sign-in-form, operator@holocron.local/holocron-e2e-operator defaults), asserts the healthy baseline (19 library-row elements), SIGTERMs the origin, reloads /library and asserts the banner copy > 20 chars + a Retry control + zero rows + the empty-archive copy ABSENT, navigates to /chats and asserts the chats-variant banner + Retry, then RESPAWNS the real origin (same command, waits for GET /health 200), clicks Retry on /library and asserts 19 library-row elements return with the route still exactly /library (no navigation away), and clicks Retry on /chats and asserts the banner clears. Screenshot evidence captured per the scenario's required_capture.   `exercises: SHELL08-002, SHELL08-004, DESIGN08-001`
- [ ] 7. Governed surface policy over both flow specs after its sprint-08 amendment: python3 /Users/justinrich/Projects/brain/tools/e2e-surface/e2e_surface_check.py --governed --policy /Users/justinrich/Projects/holocron/.spec/e2e-policy/operator-shell-surface.json /Users/justinrich/Projects/holocron/packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts (and the same for empty-vs-unreachable.spec.ts). Expected: exit code 0 for both — the amended policy's require_product_target_any now names [data-testid="device-unreachable-banner"] and [data-testid="empty-archive"] alongside sign-in-form/library-row, and the specs carry real page.goto /library drivers. The exact checker argv must be reconciled with the validated invocation recorded in the policy file's own $comment (sprint-07's 2026-09-14 validation) during SHELL08-004; exit 0 is the expected value either way.   `exercises: SHELL08-004`
- [ ] 8. The gate sentence read by human eyes. With the step-5 full-seed held stack running (origin up on 14112, pidfile /tmp/s08-origin.pid) and a signed-in browser open on http://127.0.0.1:8788/library showing its 19 rows: run kill $(cat /tmp/s08-origin.pid) in a terminal (the process stops; nothing listens on the port — the local form of 'the device platform process stopped and its tunnel closed', never a network disconnect). Reload /library. EXPECT: a banner whose first line reads exactly `your holocron is asleep` with a muted supporting line and a button labelled exactly `Retry`; the string `The archive is empty` appearing nowhere on the page; zero `[data-testid="library-row"]` elements; the URL still http://127.0.0.1:8788/library. View-source must show `your holocron is asleep` present in the initial HTML and `The archive is empty` absent — the named state is the first paint, not reached after a flash. Then restart the origin (the step-4 terminal-1 command again; wait for curl http://127.0.0.1:14112/health to print a JSON body), press the banner's `Retry` WITHOUT navigating anywhere, and EXPECT the banner disappear and exactly 19 library rows return with the URL unchanged.   `exercises: DESIGN08-001, SHELL08-002`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Points | Wave | Status |
|----|-------|-------|--------|------|--------|
| PLAT08-001 | seed:e2e grows a real --no-documents mode: 0 documents, 0 document_assets, everything else per v19 | mastra-implementer | 2 | A | ✅ Completed |
| SHELL08-001 | device.status procedure with a 3s probe and a classified device-failure taxonomy | trpc-implementer | 3 | A | ✅ Completed |
| DESIGN08-001 | The device-state render contract: a two-state failure matrix (asleep / unauthorized), two-tier copy from one source, and the governed testid contract | frontend-designer | 5 | A | ✅ Completed |
| SHELL08-002 | Probe-first /library and honest /chats device status, real in-place retry, distinct auth_failed render | nextjs-implementer | 3 | B | ✅ Completed |
| SHELL08-003 | Harness modes for the two run-worlds: E2E_SEED_MODE=empty and --no-playwright hold | nextjs-implementer | 2 | B | ✅ Completed |
| SHELL08-004 | Sprint-08 gate lane: two browser flow specs, gated collection, surface-policy amendment, evidence + RED | nextjs-implementer | 5 | C | ✅ Completed |

**Waves:** A(3: DESIGN08-001 ∥ PLAT08-001 ∥ SHELL08-001) → B(2: SHELL08-002 ∥ SHELL08-003) → C(1: SHELL08-004) — 6 tasks · 20 points · 0 dark

## Source Coverage

`08-uc-shell` (UC-SHELL-02) · `10-technical-requirements/04-api-design` · `10-technical-requirements/09-capability-chains` (CAP-BFF-05) · `11-e2e-testing-criteria`

## Blocks

- Blocks: — · Dependent on: Sprint 07

## Deferred (declared deviations — never silent)

- **Archive count is 19, not the scenario's 200** — 19 is the hard-gated harness fixture; the differentiation oracle is which copy renders, not the row count (sprint-07's exact precedent).
- **Chats TURN observables defer to sprint 15** — "the Chats turn marked failed" and "1 completed Chats turn after retry" cannot exist before `chat.stream`; this sprint asserts the chats destination names the condition and offers retry. `journeys/j-device-asleep` carries UC-CHAT-01/03/05 forward.
- **"Tunnel closed" is proven locally as nothing listening** (process stopped) — closing the REAL deployed tunnel is the human gate's own sanctioned act; `T-SHELL-010` (real machine sleep) is a RELEASE gate per the roadmap.
- **DESIGN08-001's `unauthorized` render is dark within the task** — holdout-tier (no gated flow this sprint); Storybook-story verified; procedure-level auth_failed IS exercised by the bff-005 lane.
- **`lastSeen` stays an unfed prop** — nothing in the repo records a device last-seen time; the deck's "last seen 4 min ago" clause defers to the j-device-asleep journey.

## Promotion Notes (carried from the four-lens merge)

- **FINDING-08 resolved with no platform work**: `/health`'s body already distinguishes process-down (no HTTP answer) from process-up-fleet-not-started (200 + `degraded` + `failing_dependency:'fleet'`); the whole ok/degraded/unreachable/auth_failed mapping is BFF-side (SHELL08-001). Named ceiling: a HANGING dependency (not refusing) can exceed the 3s probe budget and reads as unreachable — a different scenario's sprint.
- **The unreachable mechanism is the genuine article**: the flow specs SIGTERM and respawn the real origin process through `/tmp/s08-origin.pid` (external-origin harness mode; sprint-04's gated-lane precedent; AGENTS.md's network-continuity rule honored — process stop only). The rejected alternatives (wire-capture toggle, never-boot mode) are recorded in the merge ledger.
- **Verified live at promotion**: the deployed tunnel answers unauthenticated `/health` with `403 text/html` Cloudflare Access — the real auth_failed transport input, replayed by the bff-005 lane against the real zone.
- **Zone scope**: automated deployed-zone proof is limited to that auth_failed input; the sprint's gate runs locally. `HOLO_KEY_WEB=e2e-web-bff-key` is pinned in every origin boot (the ambient-absent default) so the worker's run-scoped key matches; `DATABASE_URL` must be a PRIVATE cluster (the `--no-documents` reset wipes the same tables — never the shared nonprod DB).
- **Sketch drift**: ~4 items / 8–13 pts → 6 tasks / 20 pts (~1.5–2.5x). The undercounted three: the single-collapse error taxonomy, the unrunnable empty-archive world, and the ungoverned oracles.

## Task Detail Files

Generated by `/kb-sprint-tasks-plan` on 2026-09-15T18:43:04Z

- [TASK-DESIGN08-001.md](./TASK-DESIGN08-001.md)
- [TASK-PLAT08-001.md](./TASK-PLAT08-001.md)
- [TASK-SHELL08-001.md](./TASK-SHELL08-001.md)
- [TASK-SHELL08-002.md](./TASK-SHELL08-002.md)
- [TASK-SHELL08-003.md](./TASK-SHELL08-003.md)
- [TASK-SHELL08-004.md](./TASK-SHELL08-004.md)

## Automated Functional Coverage

| Flow ID | Kind | Gate step(s) | Owner task/AC | Test file/function | Replay |
|---|---|---|---|---|---|
| UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla | core | 1, 2, 6, 7, 8 | SHELL08-004/AC-1 | packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts :: UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla | task |
| UC-SHELL-02/empty-and-unreachable-are-different-renders | edge | 1, 3, 4, 5, 7, 8 | SHELL08-004/AC-2 | packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts :: UC-SHELL-02/empty-and-unreachable-are-different-renders | task |

*Projection only — `human-flows.json` plus the Requirement Contracts are authoritative; both were validated to match (flow closure ok, 2/2 owned, 0 findings).*
