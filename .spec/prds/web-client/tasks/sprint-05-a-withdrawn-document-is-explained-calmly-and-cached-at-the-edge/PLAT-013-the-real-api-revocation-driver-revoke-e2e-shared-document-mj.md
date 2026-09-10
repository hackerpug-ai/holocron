# TASK: PLAT-013 — The real-API revocation driver: revoke-e2e-shared-document.mjs speaking the platform's MCP wire, plus run-scoped HOLO_KEY_MCP plumbing

> **Sprint:** [sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge](./SPRINT.md)
> **Agent:** — · **Type:** INFRA · **Points:** 3 · **Wave:** B
> **Status:** ✅ Completed
> **Commit:** 03f35e2662721ab56ab981c79eef72f178681bdd (APPROVED cycle 1; merged db86d0a4). Reviewer proved the keyless die precedes all HTTP with the origin down, the fresh-boot 2-line baseline, idempotent replay growth (2→4→6), and one-resolution harness key pairing (harness.mjs:795 origin boot, :1151 Playwright env). Out-of-repo environment repair during this task: six fulcrum_* tables in holocron_nonprod were owned by the OS user; realigned to role mortal_context so gate step 1's seed works. The test pins HOLO_KEY_MCP=e2e-revoke-mcp-key for its spawned driver (ambient placeholder 401-dies honestly); ambient-wins precedence lives in the harness, which resolves one value into both children.
> **Priority:** P1 · **Assignee:** mcp-implementer · **Proposed by:** mcp-planner
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

Make 'revoked through the real platform API' one runnable, test-proven command: a standalone driver that locates the real origin, records the pre-revocation 200, revokes document 00000000-0000-4000-8000-b00000000013 via POST /mcp tools/call unshare_document under Bearer HOLO_KEY_MCP (both envelopes, isError dies), confirms the 404, prints the origin-log baseline, and runs idempotently; a bun-test integration file that spawns the real driver and alias as subprocesses (keyless always, lifecycle/replay under PLATFORM_IT=1 against the live stack); plus run-scoped HOLO_KEY_MCP harness plumbing and a revoke:e2e alias.

## Why

Success state: `PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` exits 0 against the seeded running origin (four records asserted, second-run idempotent line asserted, f|t row state); a bare keyless run still executes and passes AC-3/AC-4; the human gate's driver commands print the four records; pnpm e2e:web boots its origin with the run-scoped key and exports it to Playwright.

## How to verify

- **boot the stack (sprint gate step 1):** `pnpm seed:e2e --json` — exit 0, documents 19 / seed_version 18, then start the origin: HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts (leave running)
- **full integration test file (machine proof):** `PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` — exit 0 — AC-1..AC-4 all pass against the real stack
- **keyless subset runs with no stack:** `bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-4"` — exit 0 — the keyless fail-closed tests execute and pass without any origin
- **human-facing driver run (sprint gate step 3):** `HOLO_KEY_MCP=e2e-revoke-mcp-key VERIFY_ORIGIN_URL=http://127.0.0.1:4111 bun packages/web/scripts/revoke-e2e-shared-document.mjs` — exit 0; the four records in order, baseline '2 article line(s)'
- **idempotent rerun (sprint gate step 3b):** `HOLO_KEY_MCP=e2e-revoke-mcp-key VERIFY_ORIGIN_URL=http://127.0.0.1:4111 bun packages/web/scripts/revoke-e2e-shared-document.mjs` — exit 0 printing 'already unshared (idempotent)', never an error
- **row moved via the real API (sprint gate step 4):** `psql "$DATABASE_URL" -tAc "SELECT is_public, (share_token IS NULL) FROM documents WHERE id = '00000000-0000-4000-8000-b00000000013'"` — f|t

## Scope

**WRITE-ALLOWED:**

- `packages/web/scripts/revoke-e2e-shared-document.mjs` (NEW)
- `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` (NEW)
- `packages/web/package.json` (MODIFY — revoke:e2e alias)
- `scripts/lib/e2e-web/harness.mjs` (MODIFY — run-scoped key plumbing + EXPECTED_SEED.documents 19)

**WRITE-PROHIBITED:**

- packages/platform/** — the platform's MCP gateway/executor/auth are consumed, never modified
- packages/web/vitest.config.ts and vitest.workspace.ts — the test runs under bun test; no lane-config churn for one file
- packages/web/proxy.ts, packages/web/worker/**, packages/web/app/** — EDGE-004 contingency + DESIGN-009 write sets
- packages/web/e2e/sprint-05/withdrawn-page.spec.ts and withdrawn-edge-cache.spec.ts — READ05-001/EDGE-004's lanes
- any file not in write_allowed

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST drive the wire exactly as packages/mcp/src/platform/mcp-client.ts:81-98: POST {origin}/mcp, headers {authorization: 'Bearer <key>', content-type: 'application/json', accept: 'application/json, text/event-stream'}, body {jsonrpc:'2.0', id, method:'tools/call', params:{name:'unshare_document', arguments:{documentId:'00000000-0000-4000-8000-b00000000013'}}}
- MUST: MUST handle BOTH envelopes: text/event-stream (data: lines, last result/error payload) and application/json — die on isError:true (gateway wraps errors as {code,message} text), JSON-RPC error objects, and non-2xx
- MUST: MUST locate the origin honestly: VERIFY_ORIGIN_URL else http://127.0.0.1:4111, health via GET /article/share-e2e-figures -> 200 HTML; die naming the URL when disconnected/unhealthy
- MUST: MUST print the four records in order and count /article/share-e2e-revoked lines in packages/platform/.origin-request-log.jsonl (absent file = 0, stated as such)
- MUST: MUST ship packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs as a REAL integration test that spawns the actual driver script (spawnSync 'bun packages/web/scripts/revoke-e2e-shared-document.mjs') and the actual alias ('pnpm --filter @holocron/web run revoke:e2e') as subprocesses — asserting exit codes and the pinned stdout records; NO mocks, NO fakes: the keyless tests run against nothing (the die precedes HTTP), and the lifecycle/replay tests hit the real seeded origin
- MUST: MUST gate the test honestly: AC-3/AC-4 keyless tests run unconditionally; AC-1/AC-2 run under PLATFORM_IT=1 (the platform live-lane convention) and probe the origin first — unreachable under PLATFORM_IT=1 FAILS naming the remedy ('HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts'), never a silent skip; without PLATFORM_IT they collect-and-skip exactly like seed-e2e.test.ts's itLive
- MUST: MUST pin the run-scoped key in scripts/lib/e2e-web/harness.mjs (ambient wins else 'e2e-revoke-mcp-key') into the origin child env (Gate 5 boot, ~:780-789) AND the Playwright env (~:1129-1138), and bump EXPECTED_SEED.documents 18->19 (~:160) or pnpm e2e:web fails closed at Gate 3 after PLAT-012
- NEVER: NEVER revoke except through the real platform API: a bun script importing the platform service layer is NOT the real API and is forbidden; no DB write, no new HTTP unshare route
- NEVER: NEVER spawn or fake an origin in the driver — it only locates (unlike verify-share-token-boundary.mjs's owned-origin fallback); equally the TEST never boots a substitute origin
- NEVER: NEVER silently skip on a missing key: driver dies screaming naming both env vars before any HTTP; the keyless tests assert that exit-1 signature on every run
- NEVER: NEVER fabricate the log count: real file lines only; absent file = 0; never infer traffic from response bodies
- NEVER: NEVER print the key (fingerprint only, scoped-key.ts:43-47) and never soften a test to pass (no test.skip under PLATFORM_IT=1, no inverted assertions)
- STRICTLY: STRICTLY standalone .mjs pair with no new dependency — driver mirrors die()/fetchWithTimeout from verify-share-token-boundary.mjs:149-160; test at packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs imports from 'bun:test' and runs via `bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` (the repo's documented ad hoc integration convention; packages/web/vitest.config.ts collects only styles/worker/lib *.test.ts, so vitest would need config churn — rejected)
- STRICTLY: STRICTLY idempotent: on a 404 pre-GET still perform the tools/call (executor no-op branch), print 'already unshared (idempotent)', confirm post-GET 404, print baseline, exit 0
- STRICTLY: STRICTLY alias "revoke:e2e": "node scripts/revoke-e2e-shared-document.mjs" (the verify:* convention)

## SPECIFICATION

**Objective:** Make 'revoked through the real platform API' one runnable, test-proven command: a standalone driver that locates the real origin, records the pre-revocation 200, revokes document 00000000-0000-4000-8000-b00000000013 via POST /mcp tools/call unshare_document under Bearer HOLO_KEY_MCP (both envelopes, isError dies), confirms the 404, prints the origin-log baseline, and runs idempotently; a bun-test integration file that spawns the real driver and alias as subprocesses (keyless always, lifecycle/replay under PLATFORM_IT=1 against the live stack); plus run-scoped HOLO_KEY_MCP harness plumbing and a revoke:e2e alias.

**Success state:** `PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` exits 0 against the seeded running origin (four records asserted, second-run idempotent line asserted, f|t row state); a bare keyless run still executes and passes AC-3/AC-4; the human gate's driver commands print the four records; pnpm e2e:web boots its origin with the run-scoped key and exports it to Playwright.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1: Full revoke lifecycle through the real platform API, asserted by the integration test [PRIMARY]
  GIVEN: corpus seeded (PLAT-012, documents 19), the real origin running with HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key, the fixture row still public, and PLATFORM_IT=1 set
  WHEN:  PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-1" runs (the test spawns the actual driver subprocess with the key and VERIFY_ORIGIN_URL)
  THEN:  the test passes: the driver exited 0 printing the four records in order (pre-200 with body fragment, tools/call isPublic:false, post-404, 2-line origin-log baseline)

  FLOW_REF:              None
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  the real platform origin (Hono + seeded holocron_nonprod Postgres) and its real MCP gateway (POST /mcp tools/call unshare_document, Bearer auth) with the origin request-log channel, driven through the real driver subprocess under bun test
  SURFACE_POLICY:        None
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs
  TEST_FUNCTION:         PLAT-013 AC-1: driver revokes share-e2e-revoked through the real platform API printing the four records
  VERIFY:                `PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-1"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoking_origin
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if the driver writes the DB directly — the tools/call result line is absent, the SSE envelope is unhandled — the gateway answers text/event-stream for this Accept and no result prints, the seed inserted the row pre-revoked — the pre-GET 404 breaks the '-> 200' record, an isError:true result is swallowed instead of dying, the test asserts a canned string instead of the spawned subprocess's real stdout
    EVIDENCE:         stdout (required_capture=True)
    CASE:
      ACTION:       operator_cli: run PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-1"
      MUST_OBSERVE: test pass, and the captured subprocess stdout shows in order: 'pre-revocation GET /article/share-e2e-revoked -> 200' with a body fragment | 'tools/call unshare_document via POST /mcp -> {"documentId":"00000000-0000-4000-8000-b00000000013","isPublic":false}' | 'post-revocation GET /article/share-e2e-revoked -> 404' | 'origin-log baseline for share-e2e-revoked: 2 article line(s)'
      MUST_NOT_OBSERVE: "isError":true | "isPublic":true in the result | a non-zero driver exit | 'already unshared' on the fresh run

### AC-2: Idempotent second run prints 'already unshared (idempotent)', exit 0
  GIVEN: the AC-1 test just revoked the row (is_public false, token NULL) and the origin still runs with the same key under PLATFORM_IT=1
  WHEN:  the AC-2 test spawns the identical driver command a second time
  THEN:  the test passes: exit 0, stdout contains 'already unshared (idempotent)', the tools/call still performed (executor no-op branch), post-GET 404 confirmed, baseline printed — never an error

  FLOW_REF:              None
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  the real executor's idempotent unshare branch (executor.ts:1796-1798) reached through the real MCP gateway via the real driver subprocess
  SURFACE_POLICY:        None
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs
  TEST_FUNCTION:         PLAT-013 AC-2: second run prints already unshared (idempotent) exit 0
  VERIFY:                `PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-2"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        shared_revoked_doc
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if the repeat run treats the 404 pre-GET as fatal — gate step 3 demands exit 0, the driver skips the tools/call on repeat — the idempotent branch is never exercised, the driver mis-parses the {documentId, isPublic:false} no-op shape
    EVIDENCE:         stdout (required_capture=True)
    CASE:
      ACTION:       operator_cli: run PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-2"
      MUST_OBSERVE: driver exit 0 | stdout contains 'already unshared (idempotent)' | 'post-revocation GET /article/share-e2e-revoked -> 404' still prints | an 'origin-log baseline for share-e2e-revoked: N article line(s)' line (N grown by the repeat's two GETs)
      MUST_NOT_OBSERVE: a non-zero driver exit | a JSON-RPC or isError error | 'pre-revocation GET /article/share-e2e-revoked -> 200' on the repeat

### AC-3: revoke:e2e alias + run-scoped harness plumbing wired
  GIVEN: packages/web/package.json carries "revoke:e2e": "node scripts/revoke-e2e-shared-document.mjs" and harness.mjs pins the run-scoped HOLO_KEY_MCP (ambient wins else 'e2e-revoke-mcp-key') into the origin child env and the Playwright env, with EXPECTED_SEED.documents = 19
  WHEN:  the AC-3 test spawns `pnpm --filter @holocron/web run revoke:e2e` with both key envs deleted (no origin required — the die precedes HTTP)
  THEN:  the test passes: exit 1 from the driver's die (not a pnpm usage error) with stderr naming HOLO_KEY_MCP and MCP_API_KEY — proving the alias wiring executes the real script end-to-end; the harness sites are pinned by the gate greps and proven integrated by the lane specs inside pnpm e2e:web

  FLOW_REF:              None
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  the real pnpm alias spawning the real driver script under node, executed by the bun test runner (runs unconditionally — keyless needs no stack)
  SURFACE_POLICY:        None
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs
  TEST_FUNCTION:         PLAT-013 AC-3: revoke:e2e alias executes the real driver and fails closed keyless
  VERIFY:                `bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-3"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoking_origin
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if the alias is absent/misspelled — pnpm fails with script-not-found, a different exit signature and message, the alias targets a different file — the fail-closed die signature differs, the harness omits the origin-env key — lane specs 401 inside pnpm e2e:web (pinned by the gate greps, proven by the sprint gate)
    EVIDENCE:         stdout (required_capture=True)
    CASE:
      ACTION:       operator_cli: run bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-3"
      MUST_OBSERVE: exit 1 from the driver's die (not a pnpm usage error) | stderr contains the literal 'HOLO_KEY_MCP' at least once and the literal 'MCP_API_KEY' at least once
      MUST_NOT_OBSERVE: exit 0 | 'already unshared' | 'pre-revocation GET' (dies before HTTP)

### AC-4: No-key direct run fails closed, screaming, before any HTTP
  GIVEN: HOLO_KEY_MCP and MCP_API_KEY both deleted from the spawned environment (no origin needed — the die precedes all HTTP)
  WHEN:  the AC-4 test spawns `bun packages/web/scripts/revoke-e2e-shared-document.mjs` directly, keyless
  THEN:  the test passes: exit 1 with a screaming message naming both env vars and the remedy, and zero HTTP request records in the captured stdout — never a silent skip, never exit 0, never a DB fallback

  FLOW_REF:              None
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  the real driver script spawned as a real subprocess under bun test (fail-closed gate precedes all network I/O; runs unconditionally)
  SURFACE_POLICY:        None
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs
  TEST_FUNCTION:         PLAT-013 AC-4: no-key direct run dies screaming before any HTTP
  VERIFY:                `bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-4"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoking_origin
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if the driver silently skips the tools/call with no key and fabricates success, the driver falls back to a direct DB revoke — forbidden, the die happens after the pre-GET — key resolution must precede any HTTP
    EVIDENCE:         stdout (required_capture=True)
    CASE:
      ACTION:       operator_cli: run bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-4"
      MUST_OBSERVE: exit 1 | a FAIL: message naming HOLO_KEY_MCP and MCP_API_KEY with the export remedy
      MUST_NOT_OBSERVE: exit 0 | any 'GET /article/' request record | a bare stack trace instead of the named remedy

## TEST CRITERIA

| ID | Criterion (boolean) | Maps to | Verify |
|----|--------------------|---------|--------|
| TC-1 | The AC-1 integration test passes: spawned driver exits 0 with the four records in order against the real seeded origin. | AC-1 | `PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-1"` |
| TC-2 | The AC-2 integration test passes: second spawned run prints 'already unshared (idempotent)', exit 0, never an error. | AC-2 | `PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-2"` |
| TC-3 | The AC-3 integration test passes: the alias spawns the real driver and fails closed (exit 1, both env vars named) keyless. | AC-3 | `bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-3"` |
| TC-4 | The AC-4 integration test passes: the keyless direct run exits 1 screaming before any HTTP request. | AC-4 | `bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-4"` |

## READING LIST (max 5 — canonical pattern first)

1. `packages/platform/src/cli/__tests__/seed-e2e.test.ts:33,73-76,216-223 [PRIMARY PATTERN] — the subprocess-driven integration precedent: itLive = PLATFORM_IT ? it : it.skip gating, spawnSync of the REAL CLI (runHolo), stdout parsing, fail-closed posture — the shape the .test.mjs mirrors for spawning the driver and alias`
2. `packages/mcp/src/platform/mcp-client.ts:77-185 — the exact tools/call wire the driver must mirror: headers, body, SSE+JSON envelopes, isError semantics`
3. `packages/web/scripts/verify-share-token-boundary.mjs:149-172,350-450 — die/fetchWithTimeout + honest origin location/health conventions for the driver`
4. `packages/platform/src/mcp/executor.ts:1786-1804 (with gateway.ts:75-90) — unshare semantics (token NULLed, idempotent branch) and the stateless /mcp SSE/JSON switch on the Accept header`
5. `scripts/lib/e2e-web/harness.mjs:160,766-809,1096-1141 — EXPECTED_SEED pin, origin boot env, Playwright env: the three plumbing sites`

## DESIGN

**References:** `SPRINT.md`

**Enrichment references:** `.spec/prds/web-client/tasks/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/SPRINT.md`, `packages/platform/src/db/seed-e2e.ts`

**Interaction notes:**

- The fixture's ordinariness is a design oracle in the negative direction: seed share-e2e-revoked with the seed's existing generated-title code path (one exported path, seed-e2e.ts:161-163) and ordinary body — SPRINT gate step 6 greps that none of the document's prose appears on the withdrawn page, and a bespoke crafted fixture would hollow out that no-leak proof.
- PLAT-013's driver output ordering (pre-revocation 200 with body fragment → tools/call unshare_document → post-revocation 404 → origin-log baseline) is consumed by humans and gates verbatim — keep the printed literals stable; gate step 3 greps them exactly, and the idempotent 'already unshared' replay path is part of the calm-story contract (never an error-shaped failure).
- Re-seed restores is_public=true and the token (ON CONFLICT upsert): the withdrawn page a reader sees must be indistinguishable across re-seed cycles — no seed residue (stale tokens, extra rows) may leak into the designed state, or the byte-identity oracles in gate steps 7 and 9 stop meaning anything.
- HOLO_KEY_MCP plumbing stays run-scoped (inline in gate commands, plumbed into the e2e harness by PLAT-013) — never committed to root .env or secrets.yaml; a committed key changes what the public surface can be driven to do, a security-posture change this sprint does not charter.
- merge ruling (Promotion Notes): drive the EXISTING MCP gateway; a new HTTP unshare route belongs to sprint 12/14
- one-shot fixture handled honestly: re-seed restores the public row, the driver is idempotent, the test's AC-2 IS the already-revoked replay path — never test.skip under PLATFORM_IT=1
- HOLO_KEY_MCP is set nowhere locally (verified) — hence run-scoped plumbing so the lane runs green inside pnpm e2e:web
- harness EXPECTED_SEED.documents 18->19 rides this task's harness.mjs write or Gate 3 fails after PLAT-012
- runner ruling: packages/web/vitest.config.ts includes only styles/__tests__|worker|lib *.test.ts, so a scripts/ test under vitest needs config churn; bun test runs *.test.* natively and is the repo's documented ad hoc integration convention (tests/integration/db-migrate.test.ts header) — hence the self-contained .test.mjs importing from 'bun:test', placed in the sprint lane directory per the flow checker's new-test-file rule

**Pattern:** Subprocess-driven integration test spawning the REAL script (seed-e2e.test.ts's runHolo/itLive shape) over a fail-closed verifier driver: die(), fetchWithTimeout, honest origin location (never spawn/fake), calibrated real channels only — with the MCP wire lifted from the platform's own client
**Pattern source:** seed-e2e.test.ts:33,73-76,216-223 (PLATFORM_IT-gated subprocess integration) + WEB-002 verify-share-token-boundary.mjs:149-160,350-450 + packages/mcp/src/platform/mcp-client.ts:77-185
**Anti-pattern:** A bun script importing the platform service layer to write the DB (not the real API); spawning/faking an origin; silently skipping on a missing key; fabricating the log count; a test that asserts canned strings instead of the spawned subprocess's real stdout

## AGENT INSTRUCTIONS (TDD flow per AC)

For each acceptance criterion: RED (write one failing test exercising GIVEN-WHEN-THEN; run the AC's VERIFY; capture the failure output) → GREEN (minimal code to pass) → REFACTOR (keep green). The PRIMARY AC's RED must be a failing functional/e2e run at the human surface against real services — never a unit test, never a mock. Record TDD_STATE per AC.

## VERIFICATION GATES

- **boot the stack (sprint gate step 1):** `pnpm seed:e2e --json` — exit 0, documents 19 / seed_version 18, then start the origin: HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts (leave running)
- **full integration test file (machine proof):** `PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` — exit 0 — AC-1..AC-4 all pass against the real stack
- **keyless subset runs with no stack:** `bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t "PLAT-013 AC-4"` — exit 0 — the keyless fail-closed tests execute and pass without any origin
- **human-facing driver run (sprint gate step 3):** `HOLO_KEY_MCP=e2e-revoke-mcp-key VERIFY_ORIGIN_URL=http://127.0.0.1:4111 bun packages/web/scripts/revoke-e2e-shared-document.mjs` — exit 0; the four records in order, baseline '2 article line(s)'
- **idempotent rerun (sprint gate step 3b):** `HOLO_KEY_MCP=e2e-revoke-mcp-key VERIFY_ORIGIN_URL=http://127.0.0.1:4111 bun packages/web/scripts/revoke-e2e-shared-document.mjs` — exit 0 printing 'already unshared (idempotent)', never an error
- **row moved via the real API (sprint gate step 4):** `psql "$DATABASE_URL" -tAc "SELECT is_public, (share_token IS NULL) FROM documents WHERE id = '00000000-0000-4000-8000-b00000000013'"` — f|t
- **harness origin-env + playwright-env key pin:** `grep -n "HOLO_KEY_MCP" scripts/lib/e2e-web/harness.mjs` — matches at the origin boot env (~:780-789) AND the Playwright env (~:1129-1138); ambient-wins precedence
- **harness seed pin retired:** `grep -n "EXPECTED_SEED" scripts/lib/e2e-web/harness.mjs` — documents: 19 (document_assets: 3 unchanged)
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0
- **lint:** `pnpm --filter @holocron/web lint` — exit 0 (plus root pnpm lint for harness.mjs and the .mjs pair)
- **scope:** `git diff --name-only` — only write_allowed files

## REVIEW (for the mcp-implementer review pass)

- One test per AC; tests verify behavior not implementation
- RED evidence present in TDD_STATE history (where requires_red_evidence)
- Minimal implementation; no gold-plating; SCOPE respected (git diff --name-only ⊆ write_allowed)
- Scenarios' MUST_OBSERVE literals actually asserted (no weakened oracles)

## DEPENDENCIES

- Depends on: PLAT-012
- Blocks: READ05-001, EDGE-004

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-013",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "shared_revoked_doc": {
      "description": "PLAT-012's doc 19 pre-revocation: id 00000000-0000-4000-8000-b00000000013, is_public true, token 'share-e2e-revoked', published — GET /article/share-e2e-revoked answers 200.",
      "seed_method": "cli",
      "records": [
        "re-seed's ON CONFLICT upsert restores the public row, so driver and test re-run after every reset",
        "the driver revokes ONLY this id"
      ]
    },
    "revoking_origin": {
      "description": "Real locally-booted origin against seeded nonprod Postgres: HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts (default :4111), logging to packages/platform/.origin-request-log.jsonl; POST /mcp accepts exactly that bearer (mcp scope).",
      "seed_method": "public_api",
      "records": [
        "HOLO_KEY_MCP set nowhere locally (verified: absent from root .env and packages/platform/config/secrets.yaml)",
        "the log records 200 AND 404 article outcomes, so the fresh-run baseline is 2",
        "the test probes this origin under PLATFORM_IT=1 and fails closed with the boot remedy when unreachable"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "maps_to_ac": null,
      "description": "GIVEN corpus seeded (PLAT-012, documents 19), the real origin running with HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key, the fixture row still public, and PLATFORM_IT=1 set WHEN PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-1\" runs (the test spawns the actual driver subprocess with the key and VERIFY_ORIGIN_URL) THEN the test passes: the driver exited 0 printing the four records in order (pre-200 with body fragment, tools/call isPublic:false, post-404, 2-line origin-log baseline)",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs",
      "test_function": "PLAT-013 AC-1: driver revokes share-e2e-revoked through the real platform API printing the four records",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-1\"",
      "test_tier": "integration",
      "verification_service": "the real platform origin (Hono + seeded holocron_nonprod Postgres) and its real MCP gateway (POST /mcp tools/call unshare_document, Bearer auth) with the origin request-log channel, driven through the real driver subprocess under bun test",
      "surface_policy": null,
      "scenario": {
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real origin, real MCP gateway, real seeded row, real request-log channel, real driver subprocess",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the driver writes the DB directly — the tools/call result line is absent",
            "the SSE envelope is unhandled — the gateway answers text/event-stream for this Accept and no result prints",
            "the seed inserted the row pre-revoked — the pre-GET 404 breaks the '-> 200' record",
            "an isError:true result is swallowed instead of dying",
            "the test asserts a canned string instead of the spawned subprocess's real stdout"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoking_origin",
            "action": {
              "actor": "operator_cli",
              "steps": [
                "run PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-1\""
              ]
            },
            "end_state": {
              "must_observe": [
                "test pass, and the captured subprocess stdout shows in order: 'pre-revocation GET /article/share-e2e-revoked -> 200' with a body fragment",
                "'tools/call unshare_document via POST /mcp -> {\"documentId\":\"00000000-0000-4000-8000-b00000000013\",\"isPublic\":false}'",
                "'post-revocation GET /article/share-e2e-revoked -> 404'",
                "'origin-log baseline for share-e2e-revoked: 2 article line(s)'"
              ],
              "must_not_observe": [
                "\"isError\":true",
                "\"isPublic\":true in the result",
                "a non-zero driver exit",
                "'already unshared' on the fresh run"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "maps_to_ac": null,
      "description": "GIVEN the AC-1 test just revoked the row (is_public false, token NULL) and the origin still runs with the same key under PLATFORM_IT=1 WHEN the AC-2 test spawns the identical driver command a second time THEN the test passes: exit 0, stdout contains 'already unshared (idempotent)', the tools/call still performed (executor no-op branch), post-GET 404 confirmed, baseline printed — never an error",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs",
      "test_function": "PLAT-013 AC-2: second run prints already unshared (idempotent) exit 0",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-2\"",
      "test_tier": "integration",
      "verification_service": "the real executor's idempotent unshare branch (executor.ts:1796-1798) reached through the real MCP gateway via the real driver subprocess",
      "surface_policy": null,
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real origin and gateway on the already-revoked row, real driver subprocess",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the repeat run treats the 404 pre-GET as fatal — gate step 3 demands exit 0",
            "the driver skips the tools/call on repeat — the idempotent branch is never exercised",
            "the driver mis-parses the {documentId, isPublic:false} no-op shape"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "shared_revoked_doc",
            "action": {
              "actor": "operator_cli",
              "steps": [
                "run PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-2\""
              ]
            },
            "end_state": {
              "must_observe": [
                "driver exit 0",
                "stdout contains 'already unshared (idempotent)'",
                "'post-revocation GET /article/share-e2e-revoked -> 404' still prints",
                "an 'origin-log baseline for share-e2e-revoked: N article line(s)' line (N grown by the repeat's two GETs)"
              ],
              "must_not_observe": [
                "a non-zero driver exit",
                "a JSON-RPC or isError error",
                "'pre-revocation GET /article/share-e2e-revoked -> 200' on the repeat"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "maps_to_ac": null,
      "description": "GIVEN packages/web/package.json carries \"revoke:e2e\": \"node scripts/revoke-e2e-shared-document.mjs\" and harness.mjs pins the run-scoped HOLO_KEY_MCP (ambient wins else 'e2e-revoke-mcp-key') into the origin child env and the Playwright env, with EXPECTED_SEED.documents = 19 WHEN the AC-3 test spawns `pnpm --filter @holocron/web run revoke:e2e` with both key envs deleted (no origin required — the die precedes HTTP) THEN the test passes: exit 1 from the driver's die (not a pnpm usage error) with stderr naming HOLO_KEY_MCP and MCP_API_KEY — proving the alias wiring executes the real script end-to-end; the harness sites are pinned by the gate greps and proven integrated by the lane specs inside pnpm e2e:web",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs",
      "test_function": "PLAT-013 AC-3: revoke:e2e alias executes the real driver and fails closed keyless",
      "verify": "bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-3\"",
      "test_tier": "integration",
      "verification_service": "the real pnpm alias spawning the real driver script under node, executed by the bun test runner (runs unconditionally — keyless needs no stack)",
      "surface_policy": null,
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real alias -> driver execution through pnpm, real subprocess",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the alias is absent/misspelled — pnpm fails with script-not-found, a different exit signature and message",
            "the alias targets a different file — the fail-closed die signature differs",
            "the harness omits the origin-env key — lane specs 401 inside pnpm e2e:web (pinned by the gate greps, proven by the sprint gate)"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoking_origin",
            "action": {
              "actor": "operator_cli",
              "steps": [
                "run bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-3\""
              ]
            },
            "end_state": {
              "must_observe": [
                "exit 1 from the driver's die (not a pnpm usage error)",
                "stderr contains the literal 'HOLO_KEY_MCP' at least once and the literal 'MCP_API_KEY' at least once"
              ],
              "must_not_observe": [
                "exit 0",
                "'already unshared'",
                "'pre-revocation GET' (dies before HTTP)"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "maps_to_ac": null,
      "description": "GIVEN HOLO_KEY_MCP and MCP_API_KEY both deleted from the spawned environment (no origin needed — the die precedes all HTTP) WHEN the AC-4 test spawns `bun packages/web/scripts/revoke-e2e-shared-document.mjs` directly, keyless THEN the test passes: exit 1 with a screaming message naming both env vars and the remedy, and zero HTTP request records in the captured stdout — never a silent skip, never exit 0, never a DB fallback",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs",
      "test_function": "PLAT-013 AC-4: no-key direct run dies screaming before any HTTP",
      "verify": "bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-4\"",
      "test_tier": "integration",
      "verification_service": "the real driver script spawned as a real subprocess under bun test (fail-closed gate precedes all network I/O; runs unconditionally)",
      "surface_policy": null,
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real driver subprocess under bun test",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the driver silently skips the tools/call with no key and fabricates success",
            "the driver falls back to a direct DB revoke — forbidden",
            "the die happens after the pre-GET — key resolution must precede any HTTP"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoking_origin",
            "action": {
              "actor": "operator_cli",
              "steps": [
                "run bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-4\""
              ]
            },
            "end_state": {
              "must_observe": [
                "exit 1",
                "a FAIL: message naming HOLO_KEY_MCP and MCP_API_KEY with the export remedy"
              ],
              "must_not_observe": [
                "exit 0",
                "any 'GET /article/' request record",
                "a bare stack trace instead of the named remedy"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The AC-1 integration test passes: spawned driver exits 0 with the four records in order against the real seeded origin.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-1\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The AC-2 integration test passes: second spawned run prints 'already unshared (idempotent)', exit 0, never an error.",
      "maps_to_ac": "AC-2",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-2\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The AC-3 integration test passes: the alias spawns the real driver and fails closed (exit 1, both env vars named) keyless.",
      "maps_to_ac": "AC-3",
      "verify": "bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-3\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The AC-4 integration test passes: the keyless direct run exits 1 screaming before any HTTP request.",
      "maps_to_ac": "AC-4",
      "verify": "bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs -t \"PLAT-013 AC-4\""
    }
  ]
}
-->

</details>
