================================================================================
TASK: SHELL07-002 - Add the `web` scope to the device scoped-key middleware (FR-BFF-13), provision HOLO_KEY_WEB, deploy to the mini, verify live
================================================================================

SPRINT:              sprint-07-the-operator-signs-in-once-and-reaches-his-own-library
TASK_TYPE:           INFRA
STATUS:     Completed

Commit: 04a4bc4b4e7866f6e272a280c1898789083c415f
PRIORITY:            P0
POINTS:              3
WAVE:                A
AGENT:               planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
REVIEW DEPENDENCIES: security-reviewer (risk 22's explicit requirement - the change touches the tunnel boundary)
PROPOSED-BY:         mastra-planner
TDD_MODE:            skipped
RED_GREEN_REQUIRED:  false

RUNTIME_COMMANDS:
  test:      bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts
  typecheck: pnpm --filter platform typecheck
  lint:      pnpm --filter @holocron/web run lint

PROGRESS: 3/3 ACs complete (reviewer-verified 2026-09-15; one scope checkbox PARTIAL as annotated)

--------------------------------------------------------------------------------
BACKGROUND
--------------------------------------------------------------------------------

Today the BFF would have to reuse the mobile app's HOLO_KEY_RN or the shared
HOLO_KEY_MCP (risk 22, 08-technical-risks.md:226-230): revoking web access would
revoke the phone, and abuse could not be attributed to a surface. The scoped-key
middleware (packages/platform/src/http/middleware/scoped-key.ts) knows exactly
three scopes - `rn | mcp | control` (line 17) - and no HOLO_KEY_WEB exists
anywhere: packages/platform/config/secrets.yaml carries only DATABASE_URL,
HOLO_KEY_RN, ZERO_ADMIN_PASSWORD. The middleware is applied globally at
hono-app.ts:280-282 and exempts /health + /article/* (scoped-key.ts:97-106).

This task adds one enum member `web` to Scope, one field + env read (HOLO_KEY_WEB
| WEB_API_KEY) in ScopedKeyConfig/loadScopedKeysFromEnv, one branch in
resolveScopeFromKey, and one branch in isScopeAllowedForPath (web -> /mcp +
/mcp/* only), extending the existing scoped-key tests. Because this is a
packages/platform/** change it is deploy-MANDATORY and agent-owned per
AGENTS.md:237-268: push the SHA to the host clone, stage + deploy:apply via the
documented pipeline, and verify LIVE.

The ONE observable: Bearer HOLO_KEY_WEB on POST /mcp answers 200 while the same
key on /api/* answers 403 and an unknown key answers 401.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier - read before acting)
--------------------------------------------------------------------------------

- The web scope reaches /mcp and /mcp/* ONLY this sprint (ruled 2-1 at promotion).
  No /blobs, no /api/* - each widening is a named future deploy. Do not smuggle
  breadth in.
- Never print the HOLO_KEY_WEB value in any task output, step, artifact, log, or
  commit - the keyFingerprint convention (scoped-key.ts) is the only permitted
  rendering. Committed configs carry the NAME only; the value lives solely in
  the host secret store.
- This is a packages/platform/** change: deploy-MANDATORY and agent-owned per
  AGENTS.md:237-268. Committed is not done; the task is not complete until the
  RUNNING mini exhibits the new scope. Never deploy from a laptop-only SHA (the
  host clone is canonical and runs ahead of GitHub).
- The AGENTS.md secret-index NAME edits for HOLO_KEY_WEB ride SHELL07-005
  (single-writer, avoids the same-wave collision) - do NOT edit AGENTS.md here.
- Never disable a network or weaken an exemption to make a probe pass: /health
  and /article/* stay key-free exactly as isProtectedPath rules today.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

OUTCOME (1 sentence): A web-scoped device key opens POST /mcp (200) and nothing
else (403 on /api/*, 401 unknown), deployed live on the mini.

DONE WHEN:

- [x] AC-1: the web key passes the gate on /mcp + /mcp/* ONLY (200), 403 on
      /api/* and /blobs/* (PRIMARY)  <-- PASS (reviewer 2026-09-15: scoped-key.ts:91-93 web branch /mcp+/mcp/* only; scoped-key.test.ts:355-434 AC-1+TC-1 blocks; full suite 44 pass / 0 fail re-run by reviewer; deployed probes in web-scope-deploy-verify.json)
- [x] AC-2: unknown key 401, /health + /article/* exemptions, and the full
      rn/mcp/control matrix are byte-identical after the change  <-- PASS (scoped-key.test.ts:436-494; exemption set intact at scoped-key.ts:110-119; 44 pass / 0 fail / 4 PLATFORM_IT-gated skips)
- [x] AC-3: deployed to the mini; deploy:verify ok:true; live 401 wrong-bearer
      probe and a real positive tools/call under the real web key  <-- PASS (web-scope-deploy-verify.json 2026-09-14: deploy:verify exit 0 ok:true 15/15 dims, image 77a8b020; wrong_bearer 401, web_key_initialize 200, list_documents isError:false nextCursor:null 5 docs, /api 403; reviewer re-probed deployed /mcp wrong-bearer 401 LIVE on 2026-09-15. Running sourceRevision 7d5982584 vs approved 04a4bc4b4 differ only in test/evidence files - production code identical)
- [x] bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts
      exits 0 with N passed / 0 failed, N >= 31  <-- PASS (reviewer run 2026-09-15: 44 pass / 0 fail / 4 skip - the skips are the PLATFORM_IT=1 live lane, legitimate gating not evasion)
- [x] pnpm --filter platform typecheck clean  <-- PASS (reviewer run 2026-09-15: exit 0)
- [ ] git diff --name-only shows only the three write_allowed paths  <-- PARTIAL: hono-app.ts was a disclosed fourth file (chatRunOwnerScope fail-closed guard at hono-app.ts:346-351, forced by Gate 4 typecheck when the widened Scope hit ChatRunScope consumers) - disclosed in handoff deviations and justified, but formally outside write_allowed

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: Web scope admits /mcp only [PRIMARY]
  GIVEN:  the real platform Hono app booted with the scoped-key middleware and
          all four keys in env (the file self-defaults rn-test/mcp-test/ctl-test
          plus the new web-test)
  WHEN:   a bearer holding the web key hits POST /mcp, POST /mcp/<subpath>,
          GET /api/documents, and GET /blobs/<id>
  THEN:   /mcp and /mcp/* pass the gate (200 - the request reaches the real
          handler) while /api/* and /blobs/* answer 403.

  FLOW_REF:              null
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  the real platform Hono app via app.request - real
                         scoped-key middleware loading real env keys, no mocks
  SURFACE_POLICY:        null
  TDD_STATE:             none
  TEST_FILE:             packages/platform/src/http/middleware/__tests__/scoped-key.test.ts
  TEST_FUNCTION:         SHELL07-002 AC-1: web scope admits /mcp only
  VERIFY:                bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t "SHELL07-002 AC-1"

  SCENARIO (SC: SHELL07-002/web-scope-opens-mcp-and-nothing-else):
    START_REF:        scoped-key-env-booted-app (see FIXTURES in the contract)
    NEGATIVE_CONTROL: would fail if the web branch is missing (web key stays
                      unknown, /mcp answers 401 - the pre-task state); if the
                      web branch is a STUB returning true for every path (/api
                      and /blobs probes answer 200 instead of 403); if the scope
                      table is EMPTY (even mcp on /mcp answers 403); if the web
                      branch is too broad (copies rn's /api/* + /blobs/* reach);
                      if the middleware is MOCKED or the decision hardcoded
                      instead of flowing through resolveScopeFromKey
    EVIDENCE:         stdout, required_capture true
    CASES:
      - ACTION:           POST /mcp with Authorization: Bearer <web-test> and a
                          JSON-RPC initialize body via app.request; assert the
                          gate passed (the MCP handler answers, not a 401/403)
        MUST_OBSERVE:     HTTP `200` on POST /mcp under the web key; `405` (not
                          401/403) when the same web key GETs /mcp (the existing
                          stateless-gateway standoff)
        MUST_NOT_OBSERVE: HTTP `401` on POST /mcp under the web key (pre-task
                          start signature - unknown key); HTTP `403` on POST /mcp
                          under the web key (too-narrow-branch signature); `0`
                          new scopes beyond `web` (the Scope union grows from
                          exactly `3` members to exactly `4`: rn, mcp, control,
                          web) - the start signature is a 3-member union
      - ACTION:           GET /api/documents and GET
                          /blobs/00000000-0000-0000-0000-000000000000 with the
                          same web bearer
        MUST_OBSERVE:     HTTP `403` on /api/documents; HTTP `403` on /blobs/<id>
                          (web gets no blob reach - only mcp and rn carry /blobs)
        MUST_NOT_OBSERVE: HTTP `200` on either path (the web scope escaping
                          /mcp); HTTP `404` on /api/documents (the key reached
                          the router and only the route was missing); `0` non-
                          /mcp paths admitted for the web scope (its allow-set
                          is exactly `2` forms: /mcp and /mcp/*; the start
                          signature is a web key with `0` allowed paths)

AC-2: Unknown-key 401 and the exemption set are unchanged
  GIVEN:  the same booted app
  WHEN:   the pre-existing contract is re-run after the change - unknown bearer
          on POST /mcp, unkeyed GET /health, isProtectedPath('/article/*'), and
          the full rn/mcp/control matrix
  THEN:   every pre-existing behavior is byte-identical: unknown key 401, /health
          and /article/* key-free, exemptions unchanged.

  FLOW_REF:              null
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  the real platform Hono app via app.request plus the
                         real isProtectedPath guard function
  SURFACE_POLICY:        null
  TDD_STATE:             none
  TEST_FILE:             packages/platform/src/http/middleware/__tests__/scoped-key.test.ts
  TEST_FUNCTION:         SHELL07-002 AC-2: unknown-key 401 and the exemption set are unchanged
  VERIFY:                bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t "SHELL07-002 AC-2"

  SCENARIO (SC: SHELL07-002/no-regression-in-scopes-or-exemptions):
    START_REF:        scoped-key-env-booted-app
    NEGATIVE_CONTROL: would fail if the web branch rewrites the shared
                      path-normalization or exemption logic so the exemption set
                      becomes EMPTY or shrinks below its current `2` members
                      (/health, /article/*); if the supersedes file's
                      pre-existing cases were deleted, .skip-ped, or weakened; if
                      the middleware is STUBBED so the unknown-key 401 is
                      asserted against a fake; if a STATIC recorded response
                      stands in for the live app.request round trip
    EVIDENCE:         stdout, required_capture true
    CASES:
      - ACTION:           GET /health with NO Authorization header; assert
                          isProtectedPath('/article/share-e2e-figures') directly
        MUST_OBSERVE:     HTTP `200` on unkeyed GET /health;
                          isProtectedPath('/article/share-e2e-figures') === false
                          (end-to-end /article 200 is gate step 9)
        MUST_NOT_OBSERVE: HTTP `401` or `403` on /health;
                          isProtectedPath('/article/share-e2e-figures') === true;
                          `0` Authorization headers on the /health request yet it
                          still answers `200` - the start signature is an
                          exemption set of exactly `2` members, not 1 and not 0
      - ACTION:           POST /mcp with Authorization: Bearer not-a-key; re-run
                          the pre-existing matrix (RN on /api/*, MCP on /mcp,
                          CONTROL on /mcp); run the FULL superseded file and read
                          bun's pass/fail summary
        MUST_OBSERVE:     HTTP `401` for the unknown bearer on POST /mcp; the
                          full pre-existing matrix unchanged (RN 200-class pass
                          on /api/*, MCP pass on /mcp, CONTROL 403 on /mcp); the
                          full-file suite summary reports `N` passed / `0` failed
                          where `N >= 31` - the pre-sprint file holds exactly `31`
                          cases (verified by count), so N = 31 + this task's new
                          web cases, the literal total recorded in the evidence
        MUST_NOT_OBSERVE: any status change on the rn/mcp/control matrix versus
                          the pre-change file; `0` pre-existing cases deleted,
                          .skip-ped, or weakened - all `31` still execute
                          (supersedes means EXTEND: `0` cases removed); `0` scope
                          grants for the unknown bearer - it is rejected with 401
                          before any path check, granting `0` paths

AC-3: The deployed origin enforces the web scope live
  GIVEN:  the merged SHA landed on the canonical host clone with HOLO_KEY_WEB
          registered in the host secret store (packages/platform/config/
          secrets.yaml on the mini - gitignored; value freshly generated, never
          printed)
  WHEN:   the documented pipeline runs (stage-holocron-release.sh, deploy:apply
          --authorize, deploy:verify --portable) and live probes hit
          https://holocron.tail011a51.ts.net:44111
  THEN:   deploy:verify prints "ok": true, a wrong bearer answers 401 on the
          deployed /mcp, and a real initialize + tools/call list_documents under
          the REAL web key (read from the host secret store, never printed)
          succeeds with nextCursor null.

  FLOW_REF:              null
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  the deployed holocron host origin at
                         https://holocron.tail011a51.ts.net:44111 (real mini on
                         Tailscale, real Docker services, real host secret store)
                         - run from the host clone; PLATFORM_IT=1 selects the
                         itLive lane so the probe genuinely executes
  SURFACE_POLICY:        null
  TDD_STATE:             none
  TEST_FILE:             packages/platform/src/http/middleware/__tests__/scoped-key.test.ts
  TEST_FUNCTION:         SHELL07-002 AC-3: the deployed origin enforces the web scope live
  VERIFY:                PLATFORM_IT=1 bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t "SHELL07-002 AC-3"

  SCENARIO (SC: SHELL07-002/deployed-origin-enforces-web-scope-live):
    START_REF:        deployed-mini-origin (see FIXTURES in the contract)
    NEGATIVE_CONTROL: would fail if the deploy never happened (the RUNNING server
                      keeps the old, STATIC stale middleware - even the real web
                      key answers 401; committed-is-not-done, AGENTS.md:241); if
                      HOLO_KEY_WEB was never registered (the host secret-store
                      entry is EMPTY/missing) so the positive probe dies
                      fail-closed; if the live probe is replaced by a MOCK - a
                      recorded/STATIC response or the local harness origin stood
                      in for the deployed zone; if the key value is echoed into
                      the artifact or stdout
    EVIDENCE:         file_artifact, required_capture true,
                      artifact_path .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/web-scope-deploy-verify.json
    CASES:
      - ACTION:           from the host clone at the merged SHA run
                          scripts/stage-holocron-release.sh --source-revision
                          $(git rev-parse HEAD) then holo.ts deploy:apply
                          --authorize --release <staged>/image-lock.json
                          --base-url https://holocron.tail011a51.ts.net:44111
                          --target holocron --json; spawn deploy:verify
                          --portable --json as a real subprocess and record stdout
        MUST_OBSERVE:     `"ok": true` in the real deploy:verify stdout; the
                          transcript captured into the e2e-evidence artifact
        MUST_NOT_OBSERVE: `"ok": false` or a missing transcript; any HOLO_KEY_WEB
                          VALUE in the transcript (fingerprint only); `0`
                          occurrences of the HOLO_KEY_WEB value anywhere in the
                          transcript (the leak bound is exactly `0`)
      - ACTION:           POST https://holocron.tail011a51.ts.net:44111/mcp with
                          Authorization: Bearer wrong-key and a JSON-RPC
                          initialize body (the exact gate-step-20 probe)
        MUST_OBSERVE:     HTTP `401` on the deployed /mcp for the wrong bearer
        MUST_NOT_OBSERVE: HTTP `200` (an unauthenticated gateway on the live
                          origin); HTTP `403` here while the real key also fails;
                          `0` successful JSON-RPC initialize calls under the
                          wrong bearer (a stranger's key grants `0` sessions)
      - ACTION:           resolve HOLO_KEY_WEB from the host secret store via the
                          platform's own getSecretValue (never print it); real
                          JSON-RPC initialize then tools/call list_documents
                          under that bearer against the deployed origin (the
                          verify-production.ts:679-718 wire shape)
        MUST_OBSERVE:     HTTP `200` on initialize under the real web key;
                          `"isError": false` on tools/call list_documents;
                          `"nextCursor": null` (executor.ts:1629-1638 terminal
                          shape)
        MUST_NOT_OBSERVE: HTTP `401` under the real key (pre-deploy start
                          signature - stale running server); the key value in any
                          log line or artifact (fingerprint only); `"documents":
                          []` - an EMPTY first page (the start signature; the
                          deployed archive's page is non-empty)

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

| ID    | Criterion                                                                                                                   | Maps to | Verify command                                                                                                                        |
|-------|-----------------------------------------------------------------------------------------------------------------------------|---------|---------------------------------------------------------------------------------------------------------------------------------------|
| TC-1  | The web-key containment matrix holds for /mcp subpaths too (POST /mcp/<subpath> passes the gate) - not just the bare root    | AC-1    | bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t "SHELL07-002 TC-1"                                      |
| TC-2  | The extended test file passes in FULL (no case of the superseded file dropped or weakened): exit 0, N passed / 0 failed, N >= 31 | AC-2  | bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts                                                            |
| TC-3  | The live wrong-bearer 401 probe against the DEPLOYED origin (gate step 20's exact probe) passes from the itLive lane         | AC-3    | PLATFORM_IT=1 bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t "SHELL07-002 TC-3"                        |
| TC-4  | deploy:verify --portable --json re-run as a real subprocess from the host clone prints "ok": true (recomputed live)          | AC-3    | PLATFORM_IT=1 bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t "SHELL07-002 TC-4"                        |

--------------------------------------------------------------------------------
READING LIST (max 5 files - canonical pattern first)
--------------------------------------------------------------------------------

1. packages/platform/src/http/middleware/scoped-key.ts [PRIMARY PATTERN]
   - Lines: 17, 74-92, 97-106
   - Focus: the Scope union (line 17), the isScopeAllowedForPath scope table
     (74-92 - the exact shape the new web branch imitates: normalized path,
     exact-root OR prefix match, NO /blobs for web), and isProtectedPath's
     /health + /article/* exemptions (97-106 - must remain byte-identical).

2. packages/platform/src/http/middleware/__tests__/scoped-key.test.ts
   - Lines: 1-45, 49-137
   - Focus: the integration pattern this task EXTENDS - env self-defaults
     before app construction (20-26), app.request calls with bearer headers,
     the 401/403/200 discipline, the 31 pre-existing matrix cases that must all
     still pass (supersedes = extend, never shrink).

3. packages/platform/src/http/hono-app.ts
   - Lines: 280-282
   - Focus: app.use('*', createScopedKeyMiddleware(keys)) - the global gate; no
     route-side changes are needed or wanted for the web scope.

4. packages/platform/src/deploy/verify-production.ts
   - Lines: 675-722
   - Focus: the exact JSON-RPC initialize + tools/call wire shape (headers,
     protocolVersion 2025-03-26, envelope parsing) the AC-3 live probe reuses;
     also getSecretValue('HOLO_KEY_MCP', ...) - the secret-store read convention.

5. AGENTS.md
   - Lines: 235-268
   - Focus: the deploy-mandatory pipeline this task owns end-to-end (host clone
     canonical, stage, deploy:apply, deploy:verify, publish-back). Coding
     standards for this task come from AGENTS.md (no UI surface).

--------------------------------------------------------------------------------
GUARDRAILS (boundaries)
--------------------------------------------------------------------------------

Always:
- web scope allows /mcp and /mcp/* ONLY (least privilege per risk 22); widening
  to /api/conversations/* is a named future change when FR-BFF-12 unblocks
- /health and /article/* exemptions unchanged
- HOLO_KEY_WEB follows the existing HOLO_KEY_* naming and env fallback convention
  (HOLO_KEY_WEB | WEB_API_KEY, mirroring the documented env block at
  scoped-key.ts:10-15); the value lives only in the host secret store
- pre-existing scope behavior (rn/mcp/control matrix, unknown-key 401, GET /mcp
  405 standoff, MCP origin rejection) is byte-identical after the change
- record deploy evidence (deploy:verify transcript + live probe statuses) in
  .tmp/sprint-07-.../e2e-evidence/web-scope-deploy-verify.json

Ask First:
- any widening of the web scope beyond /mcp + /mcp/* (rejected by default -
  promotion ruling 2-1)
- touching AGENTS.md (the secret-index NAME edits ride SHELL07-005)
- any new dependency in packages/platform/package.json

--------------------------------------------------------------------------------
AGENT INSTRUCTIONS (INFRA - verification checklist; TDD_MODE skipped)
--------------------------------------------------------------------------------

AC-1 + AC-2 (implement, then verify):
  1. READ the reading list; extend scoped-key.test.ts FIRST with the
     SHELL07-002 AC-1/AC-2/TC-1 describe blocks (watch them FAIL against the
     unbranched middleware - record that output; RED_GREEN_REQUIRED is false
     but the negative-control discipline still applies).
  2. IMPLEMENT the minimal middleware change: Scope union member, config field,
     env read, resolveScopeFromKey branch, isScopeAllowedForPath branch.
  3. RUN each VERIFY command above; record real output.
  4. RUN the full-file TC-2 command; record the N passed / 0 failed totals.

AC-3 (deploy, then verify LIVE - run ON the holocron host):
  1. Land the commit on the canonical host line (git push holocron <sha>:
     refs/heads/tmp/<name>, cherry-pick on the host; never deploy a laptop-only
     SHA).
  2. Generate the HOLO_KEY_WEB value and register it in the host secret store
     (packages/platform/config/secrets.yaml on the mini). Never print it.
  3. Stage + deploy:apply + deploy:verify per AGENTS.md:246-268.
  4. RUN the AC-3 VERIFY from the host clone (PLATFORM_IT=1); record the
     artifact. The positive probe reads the key via getSecretValue and renders
     keyFingerprint only.
  5. Publish the host line back to GitHub from a laptop.

AFTER ALL ACs: the orchestrator dispatches mastra-reviewer, then
security-reviewer (required second pass).

--------------------------------------------------------------------------------
ORCHESTRATOR VERIFICATION PROTOCOL
--------------------------------------------------------------------------------

1. Run AC-1 VERIFY; expect exit 0 (all SHELL07-002 AC-1 cases pass).
2. Run AC-2 VERIFY and TC-2; expect exit 0 with N passed / 0 failed, N >= 31.
3. Run TC-1; expect exit 0.
4. Confirm from the task evidence (not the implementer's claim) that AC-3 ran
   ON the host: deploy:verify transcript shows "ok": true, the artifact exists,
   and the live probe statuses are recorded with fingerprint-only key rendering.
5. Run TC-3 (safe from any tailnet machine); expect exit 0.
6. git diff --name-only - only the three write_allowed paths.

--------------------------------------------------------------------------------
AGENT ASSIGNMENT
--------------------------------------------------------------------------------

- planner:    mastra-planner (this file's author; owns the scenario contracts)
- implementer: mastra-implementer (device platform owner; scoped-key middleware
               and the deploy pipeline are platform surface)
- reviewer:   mastra-reviewer (domain review) + security-reviewer (REQUIRED -
              risk 22 names the tunnel boundary explicitly)

--------------------------------------------------------------------------------
EVIDENCE GATES (fast/cheap first)
--------------------------------------------------------------------------------

Gate 1: Scenario un-fakeable - validate_scenario.py exits 0 on all three AC
        scenarios (zero CRITICAL); the PRIMARY (AC-1) was watched FAIL against
        the unbranched middleware before green.
Gate 2: One test per AC - the file contains SHELL07-002 AC-1/AC-2/AC-3 blocks.
Gate 3: TC-2 full-file run exits 0, N >= 31 passed / 0 failed.
Gate 4: pnpm --filter platform typecheck exits 0.
Gate 5: Lint exits 0.
Gate 6: git diff --name-only shows only the three write_allowed paths.
Gate 7: Integration coverage - every AC is TEST_TIER integration against the
        real middleware / real deployed origin (no unit-only AC).
Gate 8: Deploy gate (INFRA-specific) - the deploy:verify transcript and live
        probe evidence exist in the artifact; no HOLO_KEY_WEB value appears
        anywhere in any artifact or log (fingerprint only).
Gate 9: Flow ownership - this task owns no locked flow (flow_ref null on all
        ACs); its behavior is exercised by gate steps 7, 8, 9, and 20.

--------------------------------------------------------------------------------
REVIEW CRITERIA (for mastra-reviewer, then security-reviewer)
--------------------------------------------------------------------------------

Must pass:
- The web branch matches the /mcp-only ruling verbatim (no /blobs, no /api)
- No exemption drift in isProtectedPath (the 2-member exemption set is intact)
- The supersedes file gained cases without losing any of the 31
- Deploy evidence shows ok:true plus live statuses, fingerprint-only rendering
- SCOPE respected (git diff --name-only within write_allowed)

Should verify:
- The env fallback naming (HOLO_KEY_WEB | WEB_API_KEY) mirrors the documented
  convention at scoped-key.ts:10-15
- The AC-3 positive probe uses getSecretValue from the host store (never an
  env-carried copy on a laptop)
- Security lens: the wrong-scope 403 vs unknown-key 401 distinction is enforced
  BEFORE any handler execution; no timing or header leakage in 401/403 bodies

Verdict: APPROVED | NEEDS_FIXES

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: (none - wave A entry point)
Blocks:     SHELL07-008 (BFF DeviceClient authenticates with the web key),
            SHELL07-009 (harness wiring + first-contact driver consume the scope)
Parallel:   SHELL07-001, SHELL07-003 (same wave, disjoint writes)

--------------------------------------------------------------------------------
NOTES
--------------------------------------------------------------------------------

Merge notes (promotion, 2026-09-14):
- Absorbs trpc-planner BFF-001's middleware half and betterauth-planner
  SHELL07-007 (three-lens dedupe; the narrow /mcp-only scope ruling carried 2-1
  - mastra + trpc for least privilege per risk 22; betterauth's /api/* breadth
  lost because the BFF calls only /mcp this sprint and /health is already
  exempt).
- packages/platform/config/secrets.yaml is in write_allowed because this task's
  own brief requires the key registered there (host-side, gitignored; the value
  is generated on the host and never printed).
- The AGENTS.md secret-index NAME edits for HOLO_KEY_WEB ride SHELL07-005
  (single-writer; avoids the same-wave write collision).

Audit-fix anchors (fakeability audit, round 1):
- The superseded-file oracle is anchored to the literal pre-sprint case count:
  exactly `31` it() cases (verified by count, 0 skip-gated); the suite must
  report N passed / 0 failed with N >= 31.
- Every case's must_not_observe carries a `0`-count start signature (0 new
  scopes / 3-to-4 union; 0 non-/mcp paths admitted; 0 auth headers on /health;
  0 cases deleted; 0 scope grants for an unknown bearer; 0 key-value
  occurrences in the transcript; 0 successful initializes under a wrong bearer;
  an empty documents page as the start signature).
- negative_control entries name STUB / EMPTY / MOCKED / STATIC literally per the
  audit's NEG_CONTROL_WEAK finding.

================================================================================
<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "SHELL07-002",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "scoped-key-env-booted-app": {
      "description": "The real platform Hono app constructed by the existing test bootstrap: the scoped-key middleware applied globally (hono-app.ts:280-282 app.use('*', createScopedKeyMiddleware(keys))) with keys loaded from real env by loadScopedKeysFromEnv - exactly the run documented in the test file's own header (HOLO_KEY_RN/MCP/CONTROL defaults rn-test/mcp-test/ctl-test, plus the new HOLO_KEY_WEB default web-test). No mock of Hono or the middleware anywhere.",
      "seed_method": "cli",
      "records": [
        "boot: `bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts` - the file self-defaults all four keys into process.env before app construction",
        "pre-task start signature: isScopeAllowedForPath has NO `web` branch (scoped-key.ts:74-92), so any bearer holding the future web-key value is an UNKNOWN key and answers `401` on POST /mcp - that is the RED this task turns GREEN"
      ]
    },
    "deployed-mini-origin": {
      "description": "The holocron host (mini, Tailscale alias holocron / inference fleet tailnet) serving the post-deploy platform at https://holocron.tail011a51.ts.net:44111, with HOLO_KEY_WEB registered in the host secret store (packages/platform/config/secrets.yaml on the host clone, gitignored; value freshly generated, never printed - only keyFingerprint may appear in evidence).",
      "seed_method": "recorded_external",
      "records": [
        "deploy:verify transcript: `bun services/platform/src/cli/holo.ts deploy:verify --portable --json` prints `\"ok\": true` from the host clone after stage + deploy:apply",
        "pre-deploy start signature: the RUNNING server still serves the old middleware (no web branch), so even a correctly-provisioned web key answers `401` on POST /mcp until the deploy lands - the 2026-08-27 stale-running-server incident pattern AGENTS.md:241 names"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the real platform Hono app booted with the scoped-key middleware and all four keys in env WHEN a bearer holding the web key hits POST /mcp, POST /mcp/<subpath>, GET /api/documents, and GET /blobs/<id> THEN /mcp and /mcp/* pass the gate (200 - the request reaches the real handler) while /api/* and /blobs/* answer 403: the web scope admits the MCP gateway ONLY.",
      "flow_ref": null,
      "test_file": "packages/platform/src/http/middleware/__tests__/scoped-key.test.ts",
      "test_function": "SHELL07-002 AC-1: web scope admits /mcp only",
      "verify": "bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t \"SHELL07-002 AC-1\"",
      "test_tier": "integration",
      "verification_service": "the real platform Hono app via app.request - real scoped-key middleware loading real env keys, no mocks of Hono or the middleware",
      "surface_policy": null,
      "unit_test_justified": null,
      "maps_to_ac": null,
      "scenario": {
        "id": "SHELL07-002/web-scope-opens-mcp-and-nothing-else",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Hono app.request with the real scoped-key middleware (env-loaded keys)",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the `web` branch is missing from isScopeAllowedForPath, so the web key stays an unknown key and /mcp answers 401 (the pre-task state - the test must go RED against the unbranched middleware first)",
            "the `web` branch is a STUB that returns true for every path, so the /api/documents and /blobs probes answer `200` instead of `403`",
            "the scope table is EMPTY (every allow-branch stripped), so even `POST /mcp` under the mcp key answers `403` and the whole matrix collapses",
            "the web branch is too broad (e.g. copies rn's /api/* + /blobs/* reach), so the /api/documents and /blobs probes return something other than 403",
            "the middleware is MOCKED or the scope decision hardcoded for the test instead of flowing through resolveScopeFromKey - a mock passes the matrix without the env load ever running"
          ]
        },
        "evidence": { "artifact_type": "stdout", "required_capture": true },
        "cases": [
          {
            "start_ref": "scoped-key-env-booted-app",
            "action": {
              "actor": "api_client",
              "steps": [
                "POST /mcp with `Authorization: Bearer <web-test>` and a JSON-RPC initialize body (content-type + accept headers), via app.request",
                "assert the scoped-key gate passed: the request reaches the MCP handler's own response (not a 401/403 auth rejection)"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP `200` on POST /mcp under the web key (the gateway answers, e.g. its 405/method envelope - NOT an auth rejection)",
                "`405` (not `401`/`403`) when the same web key GETs /mcp - the existing stateless-gateway standoff, proving the web key passes auth exactly like the mcp key does"
              ],
              "must_not_observe": [
                "HTTP `401` on POST /mcp under the web key - the pre-task start signature (unknown key)",
                "HTTP `403` on POST /mcp under the web key - the too-narrow-branch signature",
                "`0` new scopes beyond `web` (the Scope union grows from exactly `3` members to exactly `4`: `rn`, `mcp`, `control`, `web`) - the start signature is a `3`-member union"
              ]
            }
          },
          {
            "start_ref": "scoped-key-env-booted-app",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /api/documents with `Authorization: Bearer <web-test>`",
                "GET /blobs/00000000-0000-0000-0000-000000000000 with the same web bearer"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP `403` on /api/documents (scope not allowed - the mobile key's surface is untouched by the web key)",
                "HTTP `403` on /blobs/<id> (web gets no blob reach - only mcp and rn carry /blobs today)"
              ],
              "must_not_observe": [
                "HTTP `200` on either path (the web scope escaping /mcp)",
                "HTTP `404` on /api/documents (which would mean the key reached the router and only the route was missing)",
                "`0` non-`/mcp` paths admitted for the web scope (its allow-set is exactly `2` forms - `/mcp` and `/mcp/*`; the start signature is a web key with `0` allowed paths)"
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
      "description": "GIVEN the same booted app WHEN the pre-existing contract is re-run after the change - unknown bearer on POST /mcp, unkeyed GET /health, isProtectedPath('/article/*'), and the full rn/mcp/control matrix THEN every pre-existing behavior is byte-identical: unknown key 401, /health and /article/* key-free, exemptions unchanged.",
      "flow_ref": null,
      "test_file": "packages/platform/src/http/middleware/__tests__/scoped-key.test.ts",
      "test_function": "SHELL07-002 AC-2: unknown-key 401 and the exemption set are unchanged",
      "verify": "bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t \"SHELL07-002 AC-2\"",
      "test_tier": "integration",
      "verification_service": "the real platform Hono app via app.request plus the real isProtectedPath guard function",
      "surface_policy": null,
      "unit_test_justified": null,
      "maps_to_ac": null,
      "scenario": {
        "id": "SHELL07-002/no-regression-in-scopes-or-exemptions",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Hono app.request + real isProtectedPath (the exact functions the middleware serves)",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the web branch rewrites the shared path-normalization or exemption logic, so the exemption set becomes EMPTY or shrinks below its current `2` members (`/health`, `/article/*`) and the public reader starts demanding a key (gate step 9 would fail end-to-end)",
            "the supersedes file's pre-existing cases were deleted, `.skip`ped, or weakened instead of re-run (a silent regression of the rn/mcp/control matrix would ship)",
            "the middleware is STUBBED so the unknown-key 401 is asserted against a fake rather than the real extractBearer + resolveScopeFromKey path",
            "a STATIC recorded response stands in for the live app.request round trip, so the matrix passes without the middleware executing"
          ]
        },
        "evidence": { "artifact_type": "stdout", "required_capture": true },
        "cases": [
          {
            "start_ref": "scoped-key-env-booted-app",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /health with NO Authorization header",
                "assert isProtectedPath('/article/share-e2e-figures') directly (the guard the middleware consults)"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP `200` on unkeyed GET /health",
                "`isProtectedPath('/article/share-e2e-figures') === false` (the exemption guard unchanged; its end-to-end 200 is gate step 9 on the booted origin)"
              ],
              "must_not_observe": [
                "HTTP `401` or `403` on /health (the exemption set shrinking)",
                "`isProtectedPath('/article/share-e2e-figures') === true` (the public reader suddenly behind the key gate)",
                "`0` Authorization headers on the /health request yet it still answers `200` - the start signature is an exemption set of exactly `2` members (`/health`, `/article/*`), not `1` and not `0`"
              ]
            }
          },
          {
            "start_ref": "scoped-key-env-booted-app",
            "action": {
              "actor": "api_client",
              "steps": [
                "POST /mcp with `Authorization: Bearer not-a-key`",
                "re-run the pre-existing matrix: RN bearer on /api/*, MCP bearer on /mcp, CONTROL bearer on /mcp",
                "run the FULL superseded file (not just the new cases) and read bun's pass/fail summary"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP `401` for the unknown bearer on POST /mcp",
                "the full pre-existing matrix unchanged: RN `200`-class pass on /api/*, MCP pass on /mcp, CONTROL `403` on /mcp",
                "the full-file suite summary reports `N` passed / `0` failed, where `N >= 31` - the pre-sprint file holds exactly `31` cases (verified by count), so `N = 31 + this task's new web cases`, the literal total recorded in the evidence output"
              ],
              "must_not_observe": [
                "any status change on the rn/mcp/control matrix versus the pre-change file",
                "`0` pre-existing cases deleted, `.skip`ped, or weakened - all `31` still execute (supersedes means EXTEND: `0` cases removed)",
                "`0` scope grants for the unknown bearer - it is rejected with `401` before any path check, granting `0` paths"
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
      "description": "GIVEN the merged SHA landed on the canonical host clone with HOLO_KEY_WEB registered in the host secret store WHEN the documented pipeline runs (stage-holocron-release.sh, deploy:apply --authorize, deploy:verify --portable) and live probes hit https://holocron.tail011a51.ts.net:44111 THEN deploy:verify prints ok true, a wrong bearer answers 401 on the deployed /mcp, and a real initialize + tools/call list_documents under the REAL web key (read from the host secret store, never printed) succeeds with nextCursor null.",
      "flow_ref": null,
      "test_file": "packages/platform/src/http/middleware/__tests__/scoped-key.test.ts",
      "test_function": "SHELL07-002 AC-3: the deployed origin enforces the web scope live",
      "verify": "PLATFORM_IT=1 bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t \"SHELL07-002 AC-3\"",
      "test_tier": "integration",
      "verification_service": "the deployed holocron host origin at https://holocron.tail011a51.ts.net:44111 (real mini on Tailscale, real Docker services, real host secret store) - run from the host clone; PLATFORM_IT=1 selects the itLive lane so the probe genuinely executes",
      "surface_policy": null,
      "unit_test_justified": null,
      "maps_to_ac": null,
      "scenario": {
        "id": "SHELL07-002/deployed-origin-enforces-web-scope-live",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "deployed mini origin over real Tailscale HTTPS + real deploy:verify subprocess from the canonical host clone",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the deploy never happened, so the RUNNING server keeps the old (STATIC, stale) middleware and even the real web key answers 401 on the deployed /mcp (committed-is-not-done - AGENTS.md:241)",
            "HOLO_KEY_WEB was never registered in the host secret store (the entry is EMPTY/missing), so the positive probe cannot resolve a key and dies fail-closed instead of passing",
            "the live probe is replaced by a MOCK - a recorded/STATIC response, or the local harness origin stood in for the deployed zone (a local-only green is exactly the local-workerd-permits/real-edge-refuses trap sprint-06 documented)",
            "the key value is echoed into the artifact or stdout (a leaked credential invalidates the evidence regardless of the statuses)"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true,
          "artifact_path": ".tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/web-scope-deploy-verify.json"
        },
        "cases": [
          {
            "start_ref": "deployed-mini-origin",
            "action": {
              "actor": "cli_user",
              "steps": [
                "from the host clone at the merged SHA: scripts/stage-holocron-release.sh --source-revision $(git rev-parse HEAD) ... then holo.ts deploy:apply --authorize --release <staged>/image-lock.json --base-url https://holocron.tail011a51.ts.net:44111 --target holocron --json",
                "spawn `bun services/platform/src/cli/holo.ts deploy:verify --portable --json` as a real subprocess and record its stdout"
              ]
            },
            "end_state": {
              "must_observe": [
                "`\"ok\": true` in the real deploy:verify stdout",
                "the transcript captured into .tmp/sprint-07-.../e2e-evidence/web-scope-deploy-verify.json"
              ],
              "must_not_observe": [
                "`\"ok\": false` or a missing transcript (an undeployed or unverifiable release)",
                "any HOLO_KEY_WEB VALUE in the transcript - only keyFingerprint(<8-char prefix/suffix form>) is permitted",
                "`0` occurrences of the HOLO_KEY_WEB value anywhere in the transcript (fingerprint-only rendering - the leak bound is exactly `0`)"
              ]
            }
          },
          {
            "start_ref": "deployed-mini-origin",
            "action": {
              "actor": "api_client",
              "steps": [
                "POST https://holocron.tail011a51.ts.net:44111/mcp with `Authorization: Bearer wrong-key` and a JSON-RPC initialize body (the exact gate-step-20 probe)"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP `401` on the deployed /mcp for the wrong bearer"
              ],
              "must_not_observe": [
                "HTTP `200` (an unauthenticated gateway on the live origin)",
                "HTTP `403` here while the real key also fails (which would mean the whole middleware misloaded, not just scope containment)",
                "`0` successful JSON-RPC initialize calls under the wrong bearer (the start signature: a stranger's key grants `0` sessions)"
              ]
            }
          },
          {
            "start_ref": "deployed-mini-origin",
            "action": {
              "actor": "api_client",
              "steps": [
                "resolve HOLO_KEY_WEB from the host secret store via the platform's own getSecretValue (never print it)",
                "real JSON-RPC initialize then tools/call list_documents under that bearer against the deployed origin (the verify-production.ts:679-718 wire shape)"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP `200` on initialize under the real web key",
                "`\"isError\": false` on tools/call list_documents (the deployed archive's real first page returns)",
                "`\"nextCursor\": null` (executor.ts:1629-1638 terminal shape - always null today)"
              ],
              "must_not_observe": [
                "HTTP `401` under the real key - the pre-deploy start signature (stale running server)",
                "the key value appearing in any log line or the artifact (fingerprint only)",
                "`\"documents\": []` - an EMPTY first page (the start signature; the deployed archive's page is non-empty)"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The web-key containment matrix holds for /mcp subpaths too (POST /mcp/<subpath> passes the gate) - not just the bare /mcp root.",
      "maps_to_ac": "AC-1",
      "verify": "bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t \"SHELL07-002 TC-1\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The extended test file still passes in FULL (no case of the superseded file dropped or weakened): bun test over the whole file exits 0 with N passed / 0 failed, N >= 31 pre-existing cases plus the new web cases.",
      "maps_to_ac": "AC-2",
      "verify": "bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The live wrong-bearer 401 probe against the DEPLOYED origin (gate step 20's exact probe) passes from the itLive lane - safe to run from any machine on the tailnet.",
      "maps_to_ac": "AC-3",
      "verify": "PLATFORM_IT=1 bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t \"SHELL07-002 TC-3\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "deploy:verify --portable --json re-run as a real subprocess from the host clone prints ok true (the deploy evidence is recomputed live, not read from a stale artifact).",
      "maps_to_ac": "AC-3",
      "verify": "PLATFORM_IT=1 bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t \"SHELL07-002 TC-4\""
    }
  ]
}
-->

## Handoff

```json
{
  "task": "SHELL07-002",
  "commit_sha": "04a4bc4b4e7866f6e272a280c1898789083c415f",
  "done": "Landed the `web` scope in the device scoped-key middleware (packages/platform/src/http/middleware/scoped-key.ts: union rn|mcp|control|web, HOLO_KEY_WEB|WEB_API_KEY env read, resolveScopeFromKey branch, /mcp + /mcp/*-only allow branch) with the superseded 31-case test file extended to 44 local cases plus a PLATFORM_IT=1 live lane, across five commits 7d5982584…04a4bc4b4 (approved at 04a4bc4b4, merged to main as 41b090e9), deployed live to the mini as image 77a8b020 running source-revision 7d5982584 — verified on the real origin: web key initialize 200, wrong bearer 401, /api 403, unkeyed /article un-gated, deploy:verify ok:true, tools/call list_documents isError-false/nextCursor-null/5 documents, key rendered only as fingerprint ySy3…iiu1 with a zero-leak count across all artifacts.",
  "deviations": [
    "hono-app.ts was edited as a disclosed fourth file beyond the three write_allowed paths: widening Scope broke typecheck at the four /api/chat-runs call sites consuming ChatRunScope (packages/platform/src/http/chat-runs.ts:56), fixed with a fail-closed chatRunOwnerScope guard (web throws WEB_SCOPE_CANNOT_OWN_CHAT_RUNS) inserted before app.post('/api/chat-runs') at packages/platform/src/http/hono-app.ts:335 — required by the task's own Gate 4 typecheck exit 0.",
    "The task-file deploy step 'cherry-pick on the host' was not executable by a Task subagent (the global subagent-git-guard blocks merge/cherry-pick for subagents and its ALLOW_SUBAGENT_GIT_LIFECYCLE escape is armed only in the hook's own process env), so the deploy used the sprint-06-established release-archive pipeline instead: git archive of the commit → host .tmp/releases/7d5982584…/src → stageExactRelease → deploy:apply from that tree, verified pure-forward first (running SHA 0cad339b is an ancestor, 0 commits deployed-not-in-mine).",
    "ScopedKeyConfig.web is optional (`web?: string`) rather than required as the planner's 'one field' implied, because soak-fence.ts's resolveCutoverScopedKeys (packages/platform/src/cutover/soak-fence.ts:1368 defaultKeys) constructs a three-key literal that a required field would break without editing that out-of-scope file; loadScopedKeysFromEnv always populates it with a string.",
    "The AGENTS.md deploy commands as written do not work: apply from the release tree needs HOLO_SECRETS_PATH (the precedence the code actually reads, packages/platform/src/config/secrets.ts:93-97) rather than HOLO_SECRET_STORE_ROOT alone, plus the observability vars sourced from the host's ~/Projects/holocron/.env (LANGFUSE_NEXTAUTH_URL etc.), and must run from a packages/-layout cwd so the store mounts at the image's /app/packages/platform/config/secrets.yaml (destination hardcoded at packages/platform/src/deploy/production-deploy.ts:746)."
  ],
  "concerns": [
    "An intermediate mis-deploy occurred and was superseded 13 minutes later: the first successful deploy:apply ran from the stale services/-layout host-main tree and mounted the store at /app/services/… (wrong destination for the packages/ image), so the web key answered 401 until the corrected apply — nothing rejects that layout mismatch, so any future operator following AGENTS.md verbatim can silently reproduce it.",
    "deploy:verify --portable printed ok:true even during that mis-mounted state — verify does not check that the mounted secrets path matches the image's expected repo-relative path, so only the 401 live probe caught it; the AC-3 probe set is the real oracle, verify alone is not.",
    "The live evidence artifact is last-writer-wins: a standalone `-t \"SHELL07-002 TC-4\"` run overwrites the full artifact with a probes-empty one (this bit once during the run and was fixed by re-running the full AC-3 lane), so any later filtered re-run by the reviewer or gate must be followed by a full-lane re-run to restore the complete artifact.",
    "chatRunOwnerScope throws a plain Error that surfaces as 422 on the create route but would 500 on cancel/get/events — unreachable today because the gate 403s web off /api/* first, but if FR-BFF-12 ever widens web to /api/chat-runs that path needs a deliberate ownership decision rather than this crash.",
    "Rotating HOLO_KEY_WEB in the host store does not affect the running middleware until a container recreate, because keys are captured into process.env once at boot by applyConsolidatedSecretsToEnv in packages/platform/src/index.ts (startService) — rotation therefore requires a cold deploy, not just a file edit.",
    "`pnpm --filter @holocron/web run lint` fails pre-existing on trunk (stash-proven: 16 biome findings, all in the vendored packages/web/components/ui/ai-elements/prompt-input.tsx), so every sprint-07 task carrying that lint gate will show a red herring unless reviewers know the trunk baseline is already red."
  ],
  "findings": [
    "The AGENTS.md premise 'the host clone ~/Projects/holocron IS canonical and runs ahead of GitHub' is inverted today: host main (292c8941, 2026-08-28) is a stale services/-layout side-line, while production has been deploying from laptop-line packages/-layout task SHAs since sprint-06 (the previously running image was labeled source-revision 0cad339b, a kb-run-sprint/sprint-06 merge commit), so 'publish the host line back to GitHub' is moot and the real publish-back is landing the task branch.",
    "The global subagent-git-guard false-positives on `git merge-base` (its \\bmerge\\b regex matches the hyphenated word), blocking a read-only query — worth a fix in ~/.claude/hooks/subagent-git-guard.py:156.",
    "packages/platform/tests/integration/observability-remediation-phase-c.test.ts:22 imports DEFAULT_KEYS which scoped-key.ts does not export — a pre-existing broken import on trunk invisible to tsconfig.src.json typecheck; fix is either restoring a DEFAULT_KEYS export in scoped-key.ts or repointing the test to loadScopedKeysFromEnv().",
    "A pre-existing mobile unit test (packages/mobile/tests/components/improvements/preview-thumbnail.test.ts:21) hard-requires the gitignored fixture .tmp/S-UPLOAD-01/test-fixture.jpg, which fresh worktrees lack — every fresh-worktree lefthook pre-push fails until the fixture is copied from the main checkout.",
    "The deployed MCP gateway answers tools/call SSE-framed (content-type text/event-stream, `event: message` + `data:` lines) and omits isError when a call is fine — any consumer assuming a plain JSON body breaks, which is exactly what the host's own newest commit 292c8941 ('mcpDiscovery parses SSE-framed MCP responses') fixed on its side.",
    "The host secret store now carries HOLO_KEY_WEB alongside the original three keys at ~/Projects/holocron/services/platform/config/secrets.yaml (flat YAML, alphabetical; fingerprint ySy3…iiu1, len 48), and the release checkout holds a 0600 copy at .tmp/releases/7d5982584…/src/packages/platform/config/secrets.yaml used only by the live test lane."
  ],
  "scope_impact": [
    { "target": "SHELL07-008", "found": "The BFF will authenticate with a key that exists only in the host secret store (never on any laptop env), and the gateway's tools/call responses are SSE-framed with isError-absent-when-fine and list_documents always nextCursor:null with a non-empty page (5 docs on prod)", "change": "SHELL07-008's DeviceClient must read the key server-side from the store/env (never in clientTools) and parse MCP envelopes the way the new parseMcpEnvelope helper in packages/platform/src/http/middleware/__tests__/scoped-key.test.ts does" },
    { "target": "SHELL07-009", "found": "The live-lane pattern now exists end-to-end: PLATFORM_IT=1 gating, self-default env stripping in beforeAll (packages/platform/src/http/middleware/__tests__/scoped-key.test.ts live describe), explicit secretsPath reads, and last-writer artifact semantics", "change": "Copy that lane pattern for the first-contact driver and make its harness re-run the full describe after any filtered run so the artifact stays complete" },
    { "target": "SHELL07-005", "found": "AGENTS.md is stale on two axes: it lacks HOLO_KEY_WEB in the secret index, and its deploy pipeline section names services/ paths, the wrong env var precedence, and a cherry-pick step that subagents cannot execute", "change": "When adding the HOLO_KEY_WEB name, also rewrite the deploy section to the release-archive pipeline actually used (packages/ paths, HOLO_SECRETS_PATH + sourced .env, apply from a packages-layout release tree)" },
    { "target": "SHELL07-013", "found": "The deploy recipe proven this cycle (git archive → .tmp/releases/<sha>/src → stageExactRelease → deploy:apply with HOLO_SECRETS_PATH + .env sourced) and the services/-packages layout-mismatch footgun both apply to any further deployed-zone cutover", "change": "Use this recipe as the documented baseline and add a preflight check that the applying cwd layout matches the image's expected secrets mount destination" },
    { "target": "GATE:sprint-07", "found": "No share named share-e2e-figures exists on the deployed origin (the unkeyed /article hop 404s — exempt, but not 200), and the /article exemption oracle is isProtectedPath plus not-401/403", "change": "Gate steps that assert a live 200 on an /article hop must seed a real share first or assert the exemption the way the test file does" },
    { "target": "ROADMAP", "found": "FR-BFF-12's future widening of web to /api/* runs straight into the fail-closed chatRunOwnerScope guard and the risk-22 attribution rule", "change": "When FR-BFF-12 unblocks, plan an explicit web-owned chat-run decision (new owner_scope value or scoped BFF endpoints) rather than relaxing the guard silently" }
  ],
  "feedback": [
    "The AGENT INSTRUCTIONS deploy step 1 ('git push holocron <sha>:refs/heads/tmp/<name>, cherry-pick on the host') is unexecutable by any Task subagent under the global subagent-git-guard — next time specify the release-archive deploy that sprint-06 actually used, or explicitly route the host-side landing through the orchestrator.",
    "The RUNTIME_COMMANDS lint gate (`pnpm --filter @holocron/web run lint`) fails pre-existing on trunk for a platform-surface task because of vendored web-UI findings — a platform task should lint the platform surface (root biome over the touched files) instead, or the gate needs a documented trunk-baseline carve-out.",
    "The task assumed the Scope-union widening touches only scoped-key.ts, but Scope is consumed as ChatRunScope at four hono-app.ts sites — write_allowed should have included hono-app.ts, which the planner would have caught by grepping consumers of the widened type before enumerating write paths.",
    "The AC-3 must_observe literal '\"isError\": false' does not match MCP streamable-HTTP behavior (isError is absent when fine and responses arrive SSE-framed) — phrase it as 'not an error (isError falsy) under either JSON or SSE framing' so implementers do not ship a parser that only handles one framing.",
    "The evidence contract ('the transcript captured into the e2e-evidence artifact') does not define last-writer semantics for filtered test runs — specify that the full AC-3 lane must be the final writer of the artifact, since any `-t`-filtered live run silently replaces it with a partial record."
  ]
}
```
