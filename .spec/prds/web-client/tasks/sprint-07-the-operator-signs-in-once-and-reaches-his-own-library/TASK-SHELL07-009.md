# TASK: SHELL07-009 — E2E harness web-key wiring plus the real Worker→device MCP first-contact proof driver (risks 17/18)
================================================================================
TASK: SHELL07-009 - E2E harness web-key wiring plus the real Worker→device MCP first-contact proof driver (risks 17/18)
================================================================================

SPRINT:              sprint-07-the-operator-signs-in-once-and-reaches-his-own-library
TASK_TYPE:           INFRA
STATUS:     Completed

Commit: a9c70204b11a7a6e797d55db938f3f2f33e898ed
PRIORITY:            P1
POINTS:              3
WAVE:                C
AGENT:               planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
PROPOSED-BY:         mastra-planner
TDD_MODE:            skipped
RED_GREEN_REQUIRED:  false

RUNTIME_COMMANDS:
  test:      E2E_ORIGIN_URL=http://127.0.0.1:4111 E2E_HOLO_KEY_WEB=e2e-web-bff-key bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs
  typecheck: pnpm --filter @holocron/web run typecheck
  lint:      pnpm --filter @holocron/web run lint

PROGRESS: 1/2 ACs complete (reviewer-verified 2026-09-15: AC-2 PASS; AC-1 PARTIAL - artifact lost; artifact-state DONE-WHEN FAIL as annotated)

--------------------------------------------------------------------------------
BACKGROUND
--------------------------------------------------------------------------------

PRD risks 17/18 (08-technical-risks.md:200-206) REQUIRE one real Worker-to-device
MCP call before any BFF code depends on the path: the MCP transport's origin rules
for server-to-server calls are explicitly unverified. Today the e2e-web harness has
zero HOLO_KEY_WEB wiring (grep-clean across scripts/lib/e2e-web/): neither
harness.mjs nor devvars.mjs mentions the key anywhere, so the origin boots WITHOUT
it and the pinned web key is an unknown key that answers 401 on initialize. The
run-scoped-key precedent already exists - PLAT-013's HOLO_KEY_MCP wiring
(harness.mjs:858-875 origin boot env with its never-committed rationale comment,
:1380-1386 Playwright-env export of the same resolved key).

This task wires the harness exactly like that precedent across all three seams -
the origin boot env, the Worker .dev.vars provisioning line (adopting and extending
SHELL07-005's BETTER_AUTH_* shape: a stale 005-era file left by a hard-killed run is
adopted, an operator-owned foreign file still refused fail-closed), and the
Playwright-env export as E2E_HOLO_KEY_WEB - and ships the proof as a lane .test.mjs
(the sprint-06 mcp-005-share-link-drivers.test.mjs precedent) that performs a real
JSON-RPC initialize + tools/call list_documents under the web key against
E2E_ORIGIN_URL through the shared packages/web/scripts/lib/platform-mcp-call.mjs
helper (mcpCallTool + keyFingerprint - no MCP SDK dependency, no re-implemented
envelope handling), writing the evidence artifact. The driver runs against the
harness-held stack (gate step 1's held Worker + origin on 127.0.0.1:4111) exactly as
gate step 11 commands it; it never boots its own origin and never reads the database
directly - the ONLY read path is the MCP tool.

The ONE observable: gate step 11's command (the full unfiltered lane) passes
with an artifact that run itself wrote, recording 19 documents and nextCursor
null over the real wire.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier - read before acting)
--------------------------------------------------------------------------------

- The e2e key is run-scoped and NEVER committed to root .env, .env.example, or
  secrets.yaml values - the exact HOLO_KEY_MCP precedent (harness.mjs:867-875): a
  committed key changes what the public surface can be driven to do.
- The driver speaks the REAL MCP wire - raw JSON-RPC initialize then tools/call
  list_documents with Bearer and accept: application/json, text/event-stream -
  REUSING packages/web/scripts/lib/platform-mcp-call.mjs (mcpCallTool +
  keyFingerprint). No MCP SDK dependency, no re-implemented envelope handling.
- Never print the key: the driver renders keyFingerprint(key) only
  (platform-mcp-call.mjs convention). The pinned default `e2e-web-bff-key` is the
  sole value that may appear in logs, exactly like `e2e-revoke-mcp-key` before it.
- Adopt, never clobber: devvars.mjs's content gate must treat a .dev.vars left by a
  hard-killed SHELL07-005-era run (BETTER_AUTH_* shape, pre-HOLO_KEY_WEB) as harness
  provisioning (adopted) while STILL refusing an operator-owned foreign file
  fail-closed - preserve the existing adoption contract when extending the shape.
- The harness.mjs:21 stale-comment fix (documents=18/3 -> 19/6) rides SHELL07-005
  (wave B, landed before this task runs) - do NOT duplicate the edit; if it is
  somehow still stale when you start, that is a SHELL07-005 defect to report, not a
  drive-by fix here.
- The evidence artifact is last-writer-wins - the SHELL07-002 live-lane
  lesson, observed for real during its own run: a standalone filtered re-run
  (`-t "SHELL07-002 TC-4"`) overwrote the complete artifact with a probes-empty
  one, and only a full-lane re-run restored it. The shared
  web-scope-first-contact.json therefore has an ordered evidence contract:
  every filtered `-t` verify below is an INTERMEDIATE check that may leave a
  partial artifact on disk; the full unfiltered lane (the RUNTIME_COMMANDS
  test line - gate step 11's exact command) MUST be the last artifact-writing
  command in every verification sequence, re-run after any filtered verify.
  The driver makes the difference detectable rather than trust-based: the
  artifact's metadata carries a `blocks` manifest naming the SHELL07-009
  describes that contributed to that write, and only the full lane's write
  carries all five (AC-1, AC-2, TC-1, TC-2, TC-3).

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

OUTCOME (1 sentence): A run-scoped web key flows through the whole e2e harness, and
a real JSON-RPC first-contact driver proves 19 documents over the wire.

DONE WHEN:

- [ ] AC-1: a real initialize + tools/call list_documents under the web key returns
      exactly 19 documents with nextCursor null, artifact written from the parsed
      response (PRIMARY)  <-- PARTIAL: the lane ran real and green at implement time (.tmp/SHELL07-009/green/full-lane.log: 8 pass / 0 fail, documents=19 nextCursor=null, five-block manifest; watched RED in red/) BUT the evidence artifact web-scope-first-contact.json was destroyed with the implementer worktree - it does not exist on main today (repo-wide find: 0 hits) and TC-2 re-run by reviewer 2026-09-15 FAILS with 'evidence artifact missing'
- [x] AC-2: all three harness seams carry the same ambient-wins-resolved
      HOLO_KEY_WEB (origin env, .dev.vars, Playwright export); the 005-era shape is
      adopted, operator files still refused with the exact remedy  <-- PASS (reviewer re-ran the AC-2 block offline 2026-09-15: 3 pass / 0 fail - provisioningBody/isHarnessProvisioningShape/provisionWorkerDevVars exercised for real)
- [x] E2E_ORIGIN_URL=http://127.0.0.1:4111 E2E_HOLO_KEY_WEB=e2e-web-bff-key bun test
      packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs exits 0
      with every SHELL07-009 block passing  <-- PASS at implement time on substituted port 4222 (.tmp/SHELL07-009/green/full-lane.log: 8 pass / 0 fail) - the literal 4111 command is NOT runnable on this machine (operator launchd service holds it, per handoff)
- [x] pnpm --filter @holocron/web run typecheck clean  <-- PASS (reviewer run 2026-09-15: exit 0)
- [x] git diff --name-only shows only the three write_allowed paths  <-- PASS (reviewer verified the landing commit efb4cd7b0 touched exactly: plat-017 lane, devvars.mjs, harness.mjs)
- [ ] the shared artifact's final on-disk state is written by the full
      unfiltered lane after any filtered verify - its `blocks` manifest lists
      all five SHELL07-009 describes (AC-1, AC-2, TC-1, TC-2, TC-3)  <-- FAIL: the artifact is absent on main (worktree cleanup destroyed the gitignored .tmp path; the evidence did not survive the landing) - restore by re-running the full lane against a held stack and preserving the artifact outside a disposable worktree

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: Real Worker-to-device MCP first contact under the web key [PRIMARY]
  GIVEN:  the harness-held stack (real Postgres seed of 19 documents, real Hono
          origin on 127.0.0.1:4111 booted with the run-scoped web key)
  WHEN:   the driver performs a real JSON-RPC initialize then tools/call
          list_documents under E2E_HOLO_KEY_WEB
  THEN:   initialize answers 200, list_documents returns exactly 19 documents with
          nextCursor null, and the evidence artifact records the real response.

  FLOW_REF:              null
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  the real e2e-web harness stack: real Postgres seed
                         (19 documents via holo seed:e2e --reset --json), the real
                         Hono origin on 127.0.0.1:4111, and the real MCP JSON-RPC
                         wire (initialize + tools/call) through
                         packages/web/scripts/lib/platform-mcp-call.mjs
  SURFACE_POLICY:        null
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs
  TEST_FUNCTION:         SHELL07-009 AC-1: real Worker-to-device MCP first contact under the web key
  VERIFY:                E2E_ORIGIN_URL=http://127.0.0.1:4111 E2E_HOLO_KEY_WEB=e2e-web-bff-key bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs -t "SHELL07-009 AC-1"

  SCENARIO (SC: SHELL07-009/real-first-contact-over-the-wire):
    START_REF:        harness-held-stack-with-web-key (see FIXTURES in the contract)
    NEGATIVE_CONTROL: would fail if the harness origin is booted without
                      HOLO_KEY_WEB (the pre-task state), so the pinned key is
                      unknown and initialize answers 401 - the test must be
                      watchable RED against an unwired harness; if the driver stubs
                      the MCP wire (a mocked initialize or an SDK-faked envelope)
                      instead of real JSON-RPC over HTTP through the shared helper;
                      if the artifact is written from a fixture or a hardcoded 19
                      rather than parsed from the real tools/call response body; if
                      SHELL07-002's web branch is missing or too narrow, so the
                      authenticated call dies at the scoped-key gate
    EVIDENCE:         file_artifact, required_capture true,
                      artifact_path .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/web-scope-first-contact.json
    CASES:
      - ACTION:           resolve the key ambient-wins style:
                          `process.env.E2E_HOLO_KEY_WEB?.trim() ||
                          process.env.HOLO_KEY_WEB?.trim() || "e2e-web-bff-key"`
                          (gate step 11 exports E2E_HOLO_KEY_WEB; under the managed
                          harness the Playwright-env export supplies it); POST
                          {E2E_ORIGIN_URL}/mcp initialize (protocolVersion
                          2025-03-26, Bearer key, accept: application/json,
                          text/event-stream) via mcpCallTool's wire path; POST
                          tools/call list_documents {} and parse the REAL result
                          content
        MUST_OBSERVE:     initialize result envelope present (HTTP `200`, JSON-RPC
                          result, no error); `"documents": 19` - the seeded
                          archive's single page, parsed from the real response;
                          `"nextCursor": null` - the executor's terminal shape when
                          hasMore is false (executor.ts:1629-1638); the artifact
                          .tmp/sprint-07-.../e2e-evidence/web-scope-first-contact.json
                          written from the parsed response, with keyFingerprint
                          (never the key) in its metadata and a `blocks` manifest
                          of the contributing SHELL07-009 describes (all five on
                          the full lane's write - the detectable full-lane
                          signature)
        MUST_NOT_OBSERVE: HTTP `401` on initialize - the pre-wiring start signature
                          (origin booted without the web key); `"documents": 0` or
                          `[]` (an empty/start-state response satisfying the count
                          check vacuously); a `404` on POST {origin}/mcp (a wrong
                          base URL - proving the local Worker instead of the
                          origin)

AC-2: Harness wiring carries the run-scoped web key on every seam
  GIVEN:  the real devvars.mjs and harness.mjs modules
  WHEN:   the harness provisions the run for a sprint-07 boot
  THEN:   all three seams carry the same ambient-wins-resolved HOLO_KEY_WEB: the
          origin boot env, the Worker .dev.vars provisioning line (adopting
          SHELL07-005's extended BETTER_AUTH_* shape - a stale 005-era file is
          adopted, an operator file still refused), and the Playwright-env export
          E2E_HOLO_KEY_WEB.

  FLOW_REF:              null
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  the real scripts/lib/e2e-web/devvars.mjs module
                         (provisioningBody, isHarnessProvisioningShape,
                         provisionWorkerDevVars imported and exercised - the actual
                         code the harness runs), plus the harness-held origin for
                         the resolution-equality leg
  SURFACE_POLICY:        null
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs
  TEST_FUNCTION:         SHELL07-009 AC-2: harness wiring carries the run-scoped web key on every seam
  VERIFY:                bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs -t "SHELL07-009 AC-2"

  SCENARIO (SC: SHELL07-009/harness-wiring-three-seams-one-key):
    START_REF:        devvars-provisioning-shapes (see FIXTURES in the contract)
    NEGATIVE_CONTROL: would fail if the dev-vars line and the origin env resolve
                      differently (e.g. one hardcodes the default while the other
                      honors ambient), so a boot under an operator-exported
                      HOLO_KEY_WEB gives the Worker a key the origin rejects; if
                      isHarnessProvisioningShape is not extended to the SHELL07-005
                      BETTER_AUTH_* shape, so every run after a hard-killed
                      005-era harness wedges behind a manual rm (the adoption
                      contract devvars.mjs:61-68 exists to prevent); if the content
                      gate is loosened into a substring match that would also adopt
                      an operator-owned file (clobbering operator state - the
                      fail-closed contract broken); if the wiring is asserted by
                      string-matching harness.mjs source instead of exercising the
                      real provisioning functions (a grep-proof, not a behavior
                      proof)
    EVIDENCE:         stdout, required_capture true
    CASES:
      - ACTION:           call the real provisioningBody(originUrl) with no ambient
                          HOLO_KEY_WEB; inspect the returned provisioning body for
                          the HOLO_KEY_WEB line
        MUST_OBSERVE:     the body contains the literal line
                          `HOLO_KEY_WEB=e2e-web-bff-key` (the pinned default, same
                          resolution as the origin boot env); the body still
                          contains the SHELL07-005 lines
                          (`BETTER_AUTH_URL=http://127.0.0.1:8788`,
                          `AUTH_ALLOW_BOOTSTRAP=1`) - the adopted shape EXTENDED,
                          not replaced
        MUST_NOT_OBSERVE: `0` occurrences of `HOLO_KEY_WEB` in the pre-task body
                          (the start signature: ORIGIN_BASE_URL + CF Access pair +
                          BETTER_AUTH_* only, with no HOLO_KEY_WEB line yet); the
                          key value appearing in any committed file (root .env,
                          .env.example, secrets.yaml - run-scoped only)
      - ACTION:           call the real isHarnessProvisioningShape with (a) a
                          SHELL07-005-era body (no HOLO_KEY_WEB line) and (b) the
                          full post-009 body; call provisionWorkerDevVars against a
                          temp webDir pre-seeded with an operator-foreign .dev.vars
                          and assert the refusal
        MUST_OBSERVE:     `isHarnessProvisioningShape(<005-era body>) === true`
                          (adopted - a hard-killed prior run cannot wedge later
                          boots); `isHarnessProvisioningShape(<post-009 body>) ===
                          true`; the operator-foreign file attempt THROWS the exact
                          remedy message the code emits at devvars.mjs:76-80,
                          containing the literal substrings `non-harness content
                          already exists` and `refuses to overwrite an
                          operator-provisioned file` (refused fail-closed, never
                          overwritten)
        MUST_NOT_OBSERVE: `false` for the 005-era body (the wedge the adoption
                          contract forbids); a silent overwrite of the
                          operator-owned file; `0` bytes of the operator-owned file
                          modified - the refusal fires before any write (the
                          operator file present at provision time is the start
                          signature, left byte-identical)
      - ACTION:           with ambient `HOLO_KEY_WEB=x-web-ambient` exported,
                          re-run provisioningBody and compare against the
                          origin-boot resolution expression
                          `env.HOLO_KEY_WEB?.trim() || "e2e-web-bff-key"`; assert
                          both seams resolve to the SAME value under the ambient
                          override
        MUST_OBSERVE:     the dev-vars line reads `HOLO_KEY_WEB=x-web-ambient`
                          (ambient wins, identically to the harness.mjs:874
                          HOLO_KEY_MCP precedent); the two seams' resolved values
                          are `===`-equal under the override
        MUST_NOT_OBSERVE: `HOLO_KEY_WEB=e2e-web-bff-key` in the body while ambient
                          is set (a divergent default - the Worker would hold a key
                          the origin refuses); the ambient value echoed into any
                          committed file or artifact

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

| ID    | Criterion                                                                                                                    | Maps to | Verify command                                                                                                                                                  |
|-------|------------------------------------------------------------------------------------------------------------------------------|---------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------|
| TC-1  | The containment negatives hold over the real origin wire: an unknown bearer's initialize answers 401, and the web key on GET /api/documents answers 403 (web scope reaches /mcp ONLY - gate step 8's both-ways proof, driven programmatically) | AC-1    | E2E_ORIGIN_URL=http://127.0.0.1:4111 E2E_HOLO_KEY_WEB=e2e-web-bff-key bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs -t "SHELL07-009 TC-1" |
| TC-2  | The evidence artifact round-trips: after the AC-1 run, the artifact on disk parses as JSON and contains "documents": 19 and "nextCursor": null (recomputed from the file, not from the in-memory response; TC-2 deliberately does NOT require the full-lane `blocks` manifest - a filtered AC-1 write already satisfies it, and full-lane completeness is the orchestrator protocol's post-lane check) | AC-1    | E2E_ORIGIN_URL=http://127.0.0.1:4111 E2E_HOLO_KEY_WEB=e2e-web-bff-key bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs -t "SHELL07-009 TC-2" |
| TC-3  | With NO key env exported at all (neither E2E_HOLO_KEY_WEB nor HOLO_KEY_WEB), the driver's internal pinned-default resolution still authenticates against the harness-booted origin - proving the origin-env seam and the driver resolve the key identically (the same expression in both places) | AC-2    | E2E_ORIGIN_URL=http://127.0.0.1:4111 bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs -t "SHELL07-009 TC-3" |

--------------------------------------------------------------------------------
READING LIST (max 5 files - canonical pattern first)
--------------------------------------------------------------------------------

1. scripts/lib/e2e-web/harness.mjs [PRIMARY PATTERN]
   - Lines: 858-875, 1380-1386
   - Focus: the PLAT-013 run-scoped HOLO_KEY_MCP precedent - origin boot env
     (`HOLO_KEY_MCP: env.HOLO_KEY_MCP?.trim() || "e2e-revoke-mcp-key"` with its
     never-committed rationale comment) at 867-875, and the Playwright-env export
     of the same resolved key at 1380-1386. The HOLO_KEY_WEB wiring imitates BOTH
     blocks verbatim in shape.

2. scripts/lib/e2e-web/devvars.mjs
   - Lines: 41-100
   - Focus: provisioningBody (41 - gains the HOLO_KEY_WEB line after SHELL07-005's
     BETTER_AUTH_* lines), isHarnessProvisioningShape (55 - the content gate that
     must adopt both the 005-era and post-009 shapes), provisionWorkerDevVars (70 -
     the adopt-vs-refuse-fail-closed contract to preserve, refusal message at
     76-80).

3. packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs [CLOSEST ANALOGUE]
   - Lines: 1-45
   - Focus: the lane-driver pattern this task follows - real subprocesses/wire
     only, no mocks, the PLATFORM_IT/itLive opt-in gating convention for live
     lanes, and the documented run header a stranger copies verbatim.

4. packages/web/scripts/lib/platform-mcp-call.mjs [REUSE, DO NOT REWRITE]
   - Lines: 1-50
   - Focus: the shared JSON-RPC wire helper (initialize before tools/call, SSE
     data: line + application/json envelope handling, die-on-failure honesty
     contract, keyFingerprint-only logging). The driver calls mcpCallTool - the
     web key is just the mcpKey argument.

5. packages/platform/src/mcp/executor.ts [CONTRACT SOURCE]
   - Lines: 1629-1638
   - Focus: list_documents' terminal shape - { documents: rows.slice(0, limit),
     hasMore, nextCursor: null } - the driver's `documents === 19` /
     `nextCursor === null` assertions come from THIS code, and the
     accepted-but-ignored input cursor (tools/schemas/documents.ts:73-76) stays a
     declared latent gap, not this sprint's work.

--------------------------------------------------------------------------------
GUARDRAILS (boundaries)
--------------------------------------------------------------------------------

Always:
- the e2e key is run-scoped and NEVER committed to root .env or secrets.yaml (the
  HOLO_KEY_MCP precedent at harness.mjs:867-875, with its stated reason); ambient
  wins - an operator-exported HOLO_KEY_WEB is authoritative, else the sprint's
  pinned `e2e-web-bff-key`
- three seams carry the SAME resolution expression
  `env.HOLO_KEY_WEB?.trim() || "e2e-web-bff-key"`: the origin boot env
  (harness.mjs:858-875 pattern), the Worker .dev.vars provisioning line
  (devvars.mjs:41 provisioningBody + :55 content gate, extended to the SHELL07-005
  BETTER_AUTH_* shape), and the Playwright-env export (harness.mjs:1380-1386
  pattern, exported as E2E_HOLO_KEY_WEB so lane drivers authenticate identically)
- the driver speaks the REAL MCP wire via the shared helper
  (packages/web/scripts/lib/platform-mcp-call.mjs - initialize before tools/call,
  die-on-failure, fingerprint-only logging); no MCP SDK dependency is added
- the driver asserts the BFF contract's terminal shape on the single page:
  `documents === 19`, `nextCursor === null` (executor.ts:1629-1638 returns exactly
  this when hasMore is false), plus the 401 (unknown bearer) and 403 (web key on
  /api/documents) negatives, and writes
  .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/web-scope-first-contact.json
- the driver runs against the harness-held stack (gate step 1's held Worker +
  origin on 127.0.0.1:4111) exactly as gate step 11 commands it; it never boots its
  own origin and never reads the database directly - the ONLY read path is the MCP
  tool
- evidence ordering: the shared artifact is last-writer-wins, so after ANY
  filtered `-t` verify (AC-1, AC-2, TC-1, TC-2, TC-3) the full unfiltered lane
  is re-run as the last artifact-writing command; the artifact's `blocks`
  manifest (all five SHELL07-009 describes) is the full-lane signature the
  orchestrator protocol and Gate 3 assert

Ask First:
- touching the BFF procedures themselves (SHELL07-008 owns the tRPC router +
  DeviceClient that CONSUME this proof)
- duplicating the harness.mjs:21 stale-comment fix (SHELL07-005 owns it - if it is
  still stale at task start, report the 005 defect; do not drive-by fix)
- any cursor-honoring extension to list_documents (declared latent gap at 19 docs;
  later-sprint device work)
- a deployed-zone leg for the driver (gate step 20 + SHELL07-002 AC-3 already
  prove the deployed origin; this driver is the local-harness first-contact proof
  risks 17/18 demand)
- any new dependency or re-implemented MCP envelope handling (reuse
  platform-mcp-call.mjs - the shared wire helper)

--------------------------------------------------------------------------------
AGENT INSTRUCTIONS (INFRA - verification checklist; TDD_MODE skipped)
--------------------------------------------------------------------------------

AC-1 + AC-2 (implement, then verify):
  1. READ the reading list; boot the harness-held stack first (`pnpm e2e:web
     --hold`) - the driver runs against gate step 1's held Worker + origin and
     never boots its own origin.
  2. WRITE the lane test file FIRST with the SHELL07-009 AC-1/AC-2/TC-1..TC-3
     describe blocks and watch AC-1 FAIL against the unwired harness (the origin
     boots without HOLO_KEY_WEB, so initialize answers 401) - record that output;
     RED_GREEN_REQUIRED is false but the negative-control discipline still applies.
  3. IMPLEMENT the minimal wiring: the three seams in harness.mjs + devvars.mjs
     (ONE ambient-wins resolution expression everywhere), extending
     isHarnessProvisioningShape to the SHELL07-005 BETTER_AUTH_* shape while
     preserving the operator-file refusal (the devvars.mjs:76-80 remedy).
  4. RUN each VERIFY command above against the held harness; record real output;
     confirm the artifact is written from the parsed response with keyFingerprint
     (never the key) in its metadata. Then RE-RUN the full unfiltered lane (the
     RUNTIME_COMMANDS test line, no -t filter) as the last artifact-writing
     command after those filtered runs, so the artifact's final state is the
     complete full-lane write - its `blocks` manifest lists all five SHELL07-009
     describes; record that run's output too.

AFTER ALL ACs: the orchestrator dispatches mastra-reviewer.

--------------------------------------------------------------------------------
ORCHESTRATOR VERIFICATION PROTOCOL
--------------------------------------------------------------------------------

1. Run AC-1 VERIFY against the held harness; expect exit 0 (all SHELL07-009 AC-1
   cases pass) and the evidence artifact on disk.
2. Run AC-2 VERIFY; expect exit 0.
3. Run TC-1 and TC-2; expect exit 0 each. Run TC-3 with NO key env exported;
   expect exit 0.
4. RE-RUN the full unfiltered lane after the filtered runs above (the
   RUNTIME_COMMANDS test line - gate step 11's exact command, no -t filter);
   expect exit 0 with every SHELL07-009 block passing. Last-writer-wins makes
   this run the artifact's FINAL writer; any later filtered re-run (by reviewer
   or gate) must again be followed by this full-lane re-run before the artifact
   is read as authoritative.
5. Confirm from the artifact file (not the implementer's claim) that it parses as
   JSON and carries "documents": 19 / "nextCursor": null with fingerprint-only key
   rendering, and that its `blocks` manifest lists all five SHELL07-009 describes
   (AC-1, AC-2, TC-1, TC-2, TC-3) - a partial manifest means a filtered run was
   the last writer: re-run the full lane (step 4) before accepting.
6. Grep the three write_allowed files plus root .env, .env.example, and
   packages/platform/config/secrets.yaml for key values - only the pinned
   `e2e-web-bff-key` default may appear, and only in the harness files.
7. git diff --name-only - only the three write_allowed paths.

--------------------------------------------------------------------------------
AGENT ASSIGNMENT
--------------------------------------------------------------------------------

- planner:    mastra-planner (this file's author; owns the scenario contracts)
- implementer: mastra-implementer (device platform owner; the harness seams and the
               MCP wire proof are platform surface)
- reviewer:   mastra-reviewer (domain review)

--------------------------------------------------------------------------------
EVIDENCE GATES (fast/cheap first)
--------------------------------------------------------------------------------

Gate 1: Scenario un-fakeable (validated: validate_scenario.py — zero
        CRITICAL/HIGH); the PRIMARY (AC-1) was watched FAIL against the unwired
        harness before green.
Gate 2: One test per AC - the file contains SHELL07-009 AC-1/AC-2 blocks.
Gate 3: The full lane run (the RUNTIME_COMMANDS test line - gate step 11's exact
        command) exits 0 with every SHELL07-009 block passing, run as the LAST
        artifact-writing command after any filtered verify; the artifact it
        leaves carries the full five-block manifest (a partial manifest fails
        this gate - re-run the full lane, exactly the SHELL07-002 restore move).
Gate 4: pnpm --filter @holocron/web run typecheck exits 0.
Gate 5: Lint exits 0.
Gate 6: git diff --name-only shows only the three write_allowed paths.
Gate 7: Integration coverage - every AC is TEST_TIER integration against the real
        harness stack / the real devvars.mjs functions (no unit-only AC).
Gate 8: Harness discipline (INFRA-specific) - the driver ran against gate step 1's
        held origin + Worker (it never booted its own origin and never read the
        database directly); no key VALUE appears in any committed file or artifact
        (fingerprint only; the pinned `e2e-web-bff-key` default is the sole
        permitted rendering).
Gate 9: Flow ownership - this task owns no locked flow (flow_ref null on all ACs);
        its behavior is exercised by gate steps 7, 8, and 11.

--------------------------------------------------------------------------------
REVIEW CRITERIA (for mastra-reviewer)
--------------------------------------------------------------------------------

Must pass:
- The driver uses mcpCallTool (not a re-implemented wire)
- The three seams share one resolution expression
- isHarnessProvisioningShape accepts BOTH provisioning generations while still
  refusing operator files (the devvars.mjs:76-80 remedy message)
- The artifact carries documents:19 / nextCursor:null from the real response with
  fingerprint-only key rendering
- No committed file gained a key value
- The 401/403 negatives (TC-1) are present - a driver that only proves the
  positive is half a containment proof
- The shared artifact's final state is a full-lane write (its `blocks` manifest
  lists all five SHELL07-009 describes); any filtered verify was followed by
  the full-lane re-run - a partial artifact left by a filtered run is the exact
  SHELL07-002 failure mode, not an acceptable end state
- SCOPE respected (git diff --name-only within write_allowed)

Should verify:
- The dev-vars line and the origin env resolve identically under an ambient
  override (TC-3's no-env leg proves the pinned-default path resolves the same in
  both places)
- The lane header documents the run so a stranger can copy it verbatim (the
  mcp-005 precedent)
- harness.mjs:21 stayed untouched (SHELL07-005 owns the comment fix)

Verdict: APPROVED | NEEDS_FIXES

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: SHELL07-002 (web scope - the origin must accept the key),
            SHELL07-005 (the extended .dev.vars provisioning shape lands first)
Blocks:     SHELL07-010 (indirectly: the BFF runtime key path it proves)
Parallel:   SHELL07-007, SHELL07-008 (same wave, disjoint writes)

--------------------------------------------------------------------------------
NOTES
--------------------------------------------------------------------------------

Merge notes (promotion, 2026-09-14):
- Absorbs trpc-planner BFF-001's harness half (run-scoped HOLO_KEY_WEB origin env
  + devvars + Playwright export).
- Moved wave B→C: it and SHELL07-005 both edit harness.mjs/devvars.mjs, and
  cloudflare-planner's coordination note requires provisioning-shape changes to
  sequence adoptably (SHELL07-005 lands the BETTER_AUTH_* shape first; this task
  adopts it and adds the HOLO_KEY_WEB line).
- The staged proposal's harness.mjs:21 boy-scout comment fix transferred to
  SHELL07-005 at merge - deliberately NOT duplicated here.

Scenario amendment (render, 2026-09-14, planner-owned, orchestrator-authorized):
- AC-2's scenario (harness-wiring-three-seams-one-key) was amended in the proposal
  to satisfy the fakeability validator (was 1 CRITICAL WEAK_ORACLE + 2 HIGH
  NEG_OBSERVE_WEAK): case[1]'s operator-refusal must_observe is now anchored on
  the literal remedy substrings the code emits at devvars.mjs:76-80 (`non-harness
  content already exists` / `refuses to overwrite an operator-provisioned file`),
  and case[0]/case[1] must_not_observe carry explicit 0-count start signatures.
  No other scenario content changed; validate_scenario.py now exits 0 on both AC
  scenarios (zero CRITICAL/HIGH).

Evidence-ordering amendment (revise, 2026-09-14, planner-owned,
orchestrator-authorized per SHELL07-002's landed handoff scope_impact):
- SHELL07-002's live lane proved the shared-artifact hazard on itself: its
  evidence artifact is last-writer-wins, and one standalone filtered re-run
  (-t "SHELL07-002 TC-4") overwrote the complete artifact with a probes-empty
  one mid-run; only a full-lane re-run restored it, and its handoff now
  requires that re-run discipline for any later filtered run. This task copies
  that lane pattern, so its evidence contract pins the ordering: the five
  filtered `-t` verifies are intermediate checks, the full unfiltered lane is
  the required final artifact-writing run after any of them, and the
  artifact's `blocks` manifest (all five SHELL07-009 describes) is the
  detectable full-lane signature the orchestrator protocol, Gate 3, and the
  reviewer assert. No verify command was weakened, deleted, or removed; the
  objective, frozen fields, and the gate flow are untouched.

================================================================================
<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "SHELL07-009",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "harness-held-stack-with-web-key": {
      "description": "The managed e2e-web harness stack held from gate step 1 (pnpm e2e:web --hold): cold-booted real Postgres seeded by the real entrypoint (holo seed:e2e --reset --json — EXPECTED_SEED {documents: 19, document_assets: 6}, harness.mjs:167), the real Hono origin on 127.0.0.1:4111 booted with the run-scoped HOLO_KEY_WEB=e2e-web-bff-key (ambient wins else pinned), and the built Worker on 127.0.0.1:8788 with the same value provisioned into its run-scoped .dev.vars.",
      "seed_method": "cli",
      "records": [
        "the seed self-report in the held harness output contains `\"documents\": 19` (gate step 1's expected output)",
        "the origin's scoped-key gate accepts Bearer e2e-web-bff-key on POST /mcp and refuses unknown bearers with `401` (SHELL07-002 landed in wave A)",
        "pre-task start signature: neither harness.mjs nor devvars.mjs mentions HOLO_KEY_WEB anywhere — the origin boots WITHOUT the web key, so the pinned key is unknown and initialize answers `401`"
      ]
    },
    "devvars-provisioning-shapes": {
      "description": "The real devvars.mjs module imported by the driver: provisioningBody(originUrl) after this task emits ORIGIN_BASE_URL + the SHELL07-005 BETTER_AUTH_* block + the new HOLO_KEY_WEB line; isHarnessProvisioningShape content-gates adoption; provisionWorkerDevVars refuses operator files fail-closed.",
      "seed_method": "public_api",
      "records": [
        "module import from the lane: `import { provisioningBody, isHarnessProvisioningShape } from \"../../../../scripts/lib/e2e-web/devvars.mjs\"` — the REAL functions, no re-implementation",
        "the SHELL07-005-era shape (ORIGIN_BASE_URL + CF Access placeholders + BETTER_AUTH_* lines, WITHOUT HOLO_KEY_WEB) is a legitimate prior harness provisioning — adoptable, never a wedge",
        "an operator-owned .dev.vars with foreign content is refused with the exact remedy message — the existing fail-closed contract at devvars.mjs:70-100"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the harness-held stack (real Postgres seed of 19 documents, real Hono origin on 127.0.0.1:4111 booted with the run-scoped web key) WHEN the driver performs a real JSON-RPC initialize then tools/call list_documents under E2E_HOLO_KEY_WEB THEN initialize answers 200, list_documents returns exactly 19 documents with nextCursor null, and the evidence artifact records the real response.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs",
      "test_function": "SHELL07-009 AC-1: real Worker-to-device MCP first contact under the web key",
      "verify": "E2E_ORIGIN_URL=http://127.0.0.1:4111 E2E_HOLO_KEY_WEB=e2e-web-bff-key bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs -t \"SHELL07-009 AC-1\"",
      "test_tier": "integration",
      "verification_service": "the real e2e-web harness stack: real Postgres seed (19 documents via holo seed:e2e --reset --json), the real Hono origin on 127.0.0.1:4111, and the real MCP JSON-RPC wire (initialize + tools/call) through packages/web/scripts/lib/platform-mcp-call.mjs",
      "surface_policy": null,
      "unit_test_justified": null,
      "maps_to_ac": null,
      "scenario": {
        "id": "SHELL07-009/real-first-contact-over-the-wire",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real harness origin + real Postgres seed + real MCP JSON-RPC wire under the run-scoped web key",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the harness origin is booted without HOLO_KEY_WEB (the pre-task state), so the pinned key is unknown and initialize answers 401 — the test must be watchable RED against an unwired harness",
            "the driver stubs the MCP wire (a mocked initialize or an SDK-faked envelope) instead of real JSON-RPC over HTTP through the shared helper",
            "the artifact is written from a fixture or a hardcoded 19 rather than parsed from the real tools/call response body",
            "SHELL07-002's web branch is missing or too narrow, so the authenticated call dies at the scoped-key gate"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true,
          "artifact_path": ".tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/web-scope-first-contact.json"
        },
        "cases": [
          {
            "start_ref": "harness-held-stack-with-web-key",
            "action": {
              "actor": "api_client",
              "steps": [
                "resolve the key ambient-wins style: `process.env.E2E_HOLO_KEY_WEB?.trim() || process.env.HOLO_KEY_WEB?.trim() || \"e2e-web-bff-key\"` (gate step 11 exports E2E_HOLO_KEY_WEB; under the managed harness the Playwright-env export supplies it)",
                "POST {E2E_ORIGIN_URL}/mcp initialize (protocolVersion 2025-03-26, Bearer key, accept: application/json, text/event-stream) via mcpCallTool's wire path",
                "POST tools/call list_documents {} and parse the REAL result content"
              ]
            },
            "end_state": {
              "must_observe": [
                "initialize result envelope present (HTTP `200`, JSON-RPC result, no error)",
                "`\"documents\": 19` — the seeded archive's single page, parsed from the real response",
                "`\"nextCursor\": null` — the executor's terminal shape when hasMore is false (executor.ts:1629-1638)",
                "the artifact .tmp/sprint-07-.../e2e-evidence/web-scope-first-contact.json written from the parsed response, with keyFingerprint (never the key) in its metadata and a `blocks` manifest naming the SHELL07-009 describes that contributed to this write — all five (AC-1, AC-2, TC-1, TC-2, TC-3) on the full unfiltered lane's write, the detectable full-lane signature (last-writer-wins: a filtered `-t` run may leave a partial manifest and must be followed by the full-lane re-run)"
              ],
              "must_not_observe": [
                "HTTP `401` on initialize — the pre-wiring start signature (origin booted without the web key)",
                "`\"documents\": 0` or `[]` (an empty/start-state response satisfying the count check vacuously)",
                "a `404` on POST {origin}/mcp (a wrong base URL — proving the local Worker instead of the origin)"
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
      "description": "GIVEN the real devvars.mjs and harness.mjs modules WHEN the harness provisions the run for a sprint-07 boot THEN all three seams carry the same ambient-wins-resolved HOLO_KEY_WEB: the origin boot env, the Worker .dev.vars provisioning line (adopting SHELL07-005's extended BETTER_AUTH_* shape — a stale 005-era file is adopted, an operator file still refused), and the Playwright-env export E2E_HOLO_KEY_WEB.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs",
      "test_function": "SHELL07-009 AC-2: harness wiring carries the run-scoped web key on every seam",
      "verify": "bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs -t \"SHELL07-009 AC-2\"",
      "test_tier": "integration",
      "verification_service": "the real scripts/lib/e2e-web/devvars.mjs module (provisioningBody, isHarnessProvisioningShape, provisionWorkerDevVars imported and exercised — the actual code the harness runs), plus the harness-held origin for the resolution-equality leg",
      "surface_policy": null,
      "unit_test_justified": null,
      "maps_to_ac": null,
      "scenario": {
        "id": "SHELL07-009/harness-wiring-three-seams-one-key",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real devvars.mjs module functions + the real harness-booted origin (no harness code re-implemented in the test)",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the dev-vars line and the origin env resolve differently (e.g. one hardcodes the default while the other honors ambient), so a boot under an operator-exported HOLO_KEY_WEB gives the Worker a key the origin rejects",
            "isHarnessProvisioningShape is not extended to the SHELL07-005 BETTER_AUTH_* shape, so every run after a hard-killed 005-era harness wedges behind a manual rm (the adoption contract devvars.mjs:61-68 exists to prevent)",
            "the content gate is loosened into a substring match that would also adopt an operator-owned file (clobbering operator state — the fail-closed contract broken)",
            "the wiring is asserted by string-matching harness.mjs source instead of exercising the real provisioning functions (a grep-proof, not a behavior proof)"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "devvars-provisioning-shapes",
            "action": {
              "actor": "cli_user",
              "steps": [
                "call the real provisioningBody(originUrl) with no ambient HOLO_KEY_WEB",
                "inspect the returned provisioning body for the HOLO_KEY_WEB line"
              ]
            },
            "end_state": {
              "must_observe": [
                "the body contains the literal line `HOLO_KEY_WEB=e2e-web-bff-key` (the pinned default, same resolution as the origin boot env)",
                "the body still contains the SHELL07-005 lines (`BETTER_AUTH_URL=http://127.0.0.1:8788`, `AUTH_ALLOW_BOOTSTRAP=1`) — the adopted shape EXTENDED, not replaced"
              ],
              "must_not_observe": [
                "`0` occurrences of `HOLO_KEY_WEB` in the pre-task body (the start signature: ORIGIN_BASE_URL + CF Access pair + BETTER_AUTH_* only, with no HOLO_KEY_WEB line yet)",
                "the key value appearing in any committed file (root .env, .env.example, secrets.yaml — run-scoped only)"
              ]
            }
          },
          {
            "start_ref": "devvars-provisioning-shapes",
            "action": {
              "actor": "cli_user",
              "steps": [
                "call the real isHarnessProvisioningShape with (a) a SHELL07-005-era body (no HOLO_KEY_WEB line) and (b) the full post-009 body",
                "call provisionWorkerDevVars against a temp webDir pre-seeded with an operator-foreign .dev.vars and assert the refusal"
              ]
            },
            "end_state": {
              "must_observe": [
                "`isHarnessProvisioningShape(<005-era body>) === true` (adopted — a hard-killed prior run cannot wedge later boots)",
                "`isHarnessProvisioningShape(<post-009 body>) === true`",
                "the operator-foreign file attempt THROWS the exact remedy message the code emits at devvars.mjs:76-80, containing the literal substrings `non-harness content already exists` and `refuses to overwrite an operator-provisioned file` (refused fail-closed, never overwritten)"
              ],
              "must_not_observe": [
                "`false` for the 005-era body (the wedge the adoption contract forbids)",
                "a silent overwrite of the operator-owned file",
                "`0` bytes of the operator-owned file modified - the refusal fires before any write (the operator file present at provision time is the start signature, left byte-identical)"
              ]
            }
          },
          {
            "start_ref": "devvars-provisioning-shapes",
            "action": {
              "actor": "cli_user",
              "steps": [
                "with ambient `HOLO_KEY_WEB=x-web-ambient` exported, re-run provisioningBody and compare against the origin-boot resolution expression `env.HOLO_KEY_WEB?.trim() || \"e2e-web-bff-key\"`",
                "assert both seams resolve to the SAME value under the ambient override"
              ]
            },
            "end_state": {
              "must_observe": [
                "the dev-vars line reads `HOLO_KEY_WEB=x-web-ambient` (ambient wins, identically to the harness.mjs:874 HOLO_KEY_MCP precedent)",
                "the two seams' resolved values are `===`-equal under the override"
              ],
              "must_not_observe": [
                "`HOLO_KEY_WEB=e2e-web-bff-key` in the body while ambient is set (a divergent default — the Worker would hold a key the origin refuses)",
                "the ambient value echoed into any committed file or artifact"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The containment negatives hold over the real origin wire: an unknown bearer's initialize answers 401, and the web key on GET /api/documents answers 403 (web scope reaches /mcp ONLY — gate step 8's both-ways proof, driven programmatically).",
      "maps_to_ac": "AC-1",
      "verify": "E2E_ORIGIN_URL=http://127.0.0.1:4111 E2E_HOLO_KEY_WEB=e2e-web-bff-key bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs -t \"SHELL07-009 TC-1\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The evidence artifact round-trips: after the AC-1 run, the artifact on disk parses as JSON and contains \\\"documents\\\": 19 and \\\"nextCursor\\\": null (recomputed from the file, not from the in-memory response). TC-2 deliberately does NOT require the full-lane `blocks` manifest (a filtered AC-1 write already satisfies it); full-lane completeness is asserted by the orchestrator protocol's post-lane artifact check.",
      "maps_to_ac": "AC-1",
      "verify": "E2E_ORIGIN_URL=http://127.0.0.1:4111 E2E_HOLO_KEY_WEB=e2e-web-bff-key bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs -t \"SHELL07-009 TC-2\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "With NO key env exported at all (neither E2E_HOLO_KEY_WEB nor HOLO_KEY_WEB), the driver's internal pinned-default resolution still authenticates against the harness-booted origin — proving the origin-env seam and the driver resolve the key identically (the same expression in both places).",
      "maps_to_ac": "AC-2",
      "verify": "E2E_ORIGIN_URL=http://127.0.0.1:4111 bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs -t \"SHELL07-009 TC-3\""
    }
  ]
}
-->

## Handoff

```json
{
  "task": "SHELL07-009",
  "commit_sha": "a9c70204b11a7a6e797d55db938f3f2f33e898ed",
  "done": "Landed (merged to main as efb4cd7b0) the run-scoped web key on all three e2e-web harness seams through one shared ambient-wins expression: devvars.mjs now exports E2E_WEB_KEY_DEFAULT (devvars.mjs:77) and resolveE2eWebKey (devvars.mjs:88), provisioningBody embeds the byte-stable SHELL07-005 BETTER_AUTH_* block plus HOLO_KEY_WEB (devvars.mjs:96), isHarnessProvisioningShape adopts all five provisioning generations while still refusing operator files fail-closed before any write (devvars.mjs:125), and harness.mjs boots the origin with HOLO_KEY_WEB (harness.mjs:899), exports E2E_HOLO_KEY_WEB to Playwright (harness.mjs:1479), and appends only the PUBLIC_DOCS_ORIGIN line after the module body (harness.mjs:667). The new lane packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs proves real Worker-to-device MCP first contact through the shared mcpCallTool/keyFingerprint helper against the harness-held stack: watched RED first (initialize 401 against the unwired origin, 0 pass / 8 fail, artifact untouched), then all five filtered verifies green and the full unfiltered lane green (8/8) as the final artifact-writing run, leaving documents=19 / nextCursor=null parsed from the real response with the five-block manifest and fingerprint-only key rendering. Typecheck exits 0, lint contributes zero findings, scope is exactly the three write_allowed paths plus .tmp/SHELL07-009 evidence, and no key value reached root .env, .env.example, or secrets.yaml.",
  "deviations": [
    "The task file (reading list, devvars.mjs:41/:55) assumed SHELL07-005 landed the BETTER_AUTH_* lines inside provisioningBody, but 005 actually landed them as a harness-side append with a strip-before-remove normalize, so I moved the exact byte-stable block into devvars.mjs's provisioningBody to satisfy AC-2's observable contract (the body must contain BETTER_AUTH_URL and AUTH_ALLOW_BOOTSTRAP=1) and reduced the harness append/strip machinery to the single PUBLIC_DOCS_ORIGIN line.",
    "Every verify ran against E2E_ORIGIN_URL=http://127.0.0.1:4222 with E2E_BASE_URL=http://127.0.0.1:8789 (recorded in .tmp/SHELL07-009/e2e-env.sh) because port 4111 is held by the operator's launchd `holo service:up`, applying the SHELL07-005 port-substitution precedent rather than the RUNTIME_COMMANDS' literal 4111.",
    "The scenario's initialize protocolVersion 2025-03-26 'via mcpCallTool's wire path' conflicts with the shared helper's internally pinned 2025-11-25, so I kept platform-mcp-call.mjs untouched (the reuse-do-not-rewrite rule wins) and used 2025-03-26 only in the lane's own raw status probe.",
    "The pre-provision stripHarnessAppendedLines call was deleted as redundant (harness.mjs:643-651 comment) because adoption through the extended isHarnessProvisioningShape now recovers every stale generation directly, a small departure from 005's normalize-then-adopt flow."
  ],
  "concerns": [
    "The unbound canonical Worker's derived .dev.vars (harness.mjs:1192 writes provisioningBody there) now also receives the BETTER_AUTH_* bindings and HOLO_KEY_WEB where it previously got only the 3-line module body, so watch any unbound-posture oracle that assumes absent auth bindings (PUBLIC_DOCS_ORIGIN/SELF blanking via --var is unaffected).",
    "Any later filtered `-t` run re-triggers last-writer-wins: an AC-1-filtered run leaves blocks=[AC-1] and a non-AC-1 filtered run leaves the previous artifact untouched, so every filtered verify by reviewer or gate must be followed by the full unfiltered lane before the artifact is read as authoritative.",
    "Ambient divergence: if the gate environment exports a stale ambient HOLO_KEY_WEB when booting the held stack, the origin boots with it while gate step 11 exports E2E_HOLO_KEY_WEB=e2e-web-bff-key, and the lane 401s — the same property the HOLO_KEY_MCP precedent has, so the gate env must be free of ambient HOLO_KEY_WEB.",
    "Repo lint exits 1 on 16 pre-existing findings in untouched files (components/ui/*, e2e/sprint-04/og-card-variants.spec.ts, styles/tokens.css), so any gate demanding literal lint exit 0 fails until those trunk failures are cleared out-of-scope.",
    "Dead sibling hold wrappers from SHELL07-004/005 (zsh + sleep processes) still linger with no live stack or advisory lock behind them, so a future holder-release must match the sleep by its parent shell's worktree path, not by pattern alone."
  ],
  "findings": [
    "Gate step 11's literal 4111 command is not runnable as-written on this machine: the operator's `holo service:up` (launchd-parented, not an e2e stack) holds 4111, the harness auto-relocates its booted origin off 4111 in that state, and the pinned command would then probe the operator's origin with the pinned e2e key and get 401 from the wrong service.",
    "A fresh worktree's local D1 has no auth tables until `pnpm --filter @holocron/web exec wrangler d1 migrations apply DB --local` runs once — Gate 6b's auth bootstrap fails closed (harness exit 5, SCHEMA_MISMATCH) before that, and nothing in the harness applies D1 migrations automatically.",
    "Private e2e clusters must use Homebrew postgresql@18 with pgvector 0.8.5: postgres@16 lacks the vector extension and `holo db:provision-nonprod` fails on it (my 5545 cluster is stopped with data retained under .tmp/s009-pgdata; restart with .tmp/SHELL07-009/e2e-env.sh plus pg_ctl for reviewer cycles).",
    "SHELL07-005's landed provisioning architecture differed from what this task file described, which means later task files touching harness.mjs/devvars.mjs should be re-anchored against the landed code at merge time rather than the staged proposal's assumption.",
    "The evidence-ordering design is enforced in the lane itself, not just in protocol: a process that captured no real AC-1 response writes nothing (verified during RED), so the SHELL07-002 probes-empty-clobber failure mode is structurally prevented for this artifact."
  ],
  "scope_impact": [
    { "target": "SHELL07-010", "found": "The BFF runtime key path this task proves is now concrete: the Worker's .dev.vars carries HOLO_KEY_WEB from provisioningBody (devvars.mjs:96) and the harness exports E2E_HOLO_KEY_WEB (harness.mjs:1479), and the lane's driver resolution `E2E_HOLO_KEY_WEB || HOLO_KEY_WEB || 'e2e-web-bff-key'` authenticates identically to the origin.", "change": "Its DeviceClient tests can consume the provisioned binding and reuse the PLAT-017 lane pattern (held stack + resolveWebKey + mcpCallTool) instead of inventing a key path; the accepted-but-ignored list_documents cursor remains the declared latent gap at 19 docs." },
    { "target": "SHELL07-013", "found": "HOLO_KEY_WEB is a Worker-read binding (BFF authenticating TO the origin), so the deployed Worker cannot get it from wrangler.jsonc vars any more than BETTER_AUTH_SECRET.", "change": "Add `wrangler secret put HOLO_KEY_WEB` to the deployed-zone provisioning sequence alongside the BETTER_AUTH_SECRET put this task file already anticipates." },
    { "target": "GATE:sprint-07-the-operator-signs-in-once-and-reaches-his-own-library", "found": "Gate step 11's exact command hardcodes E2E_ORIGIN_URL=http://127.0.0.1:4111 while the operator's `holo service:up` holds 4111 and the harness relocates off occupied ports.", "change": "The gate must either run with 4111 free (stop service:up for the gate window) or pin-and-record a substituted origin port for both the held stack and step 11's command, exactly as this implementation did." },
    { "target": "ROADMAP", "found": "The e2e-web harness now carries four scoped keys end to end (MCP precedent plus the new web seam) with one shared resolution helper, and repo lint still exits 1 on 16 pre-existing findings in packages/web.", "change": "Note the harness key-seam pattern as the template for any future scoped key, and schedule a small cleanup task for the 16 pre-existing lint findings if a literal lint-zero gate is ever required." }
  ],
  "feedback": [
    "The reading list and AC-2 fixture described a devvars.mjs shape ('provisioningBody gains the HOLO_KEY_WEB line after the BETTER_AUTH_* lines') that the landed SHELL07-005 code did not have, so the task should have pinned the landed append/strip architecture and named the move as work rather than assuming the lines were already there.",
    "The scenario text pairs 'protocolVersion 2025-03-26' with 'via mcpCallTool's wire path', but the shared helper pins 2025-11-25 internally — future tasks should either drop the version string or mark it probe-only, since the binding instruction (reuse the helper unmodified) necessarily overrides it.",
    "TC-2's must-contain phrasing '\"documents\": 19' is ambiguous between a count field and an array; this lane stores both (a count named documents plus document_ids of length 19 recomputed from the file), and the criterion should say which it means.",
    "RUNTIME_COMMANDS hardcodes 4111 with no port-substitution note even though the sprint's own SHELL07-005 handoff established that precedent — the task file should reference it next to the command so implementers don't discover the occupied-port reality mid-run."
  ]
}
```
