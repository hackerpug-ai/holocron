# FIX-AWD-002-1 - Check both failures when the Postgres port is closed

================================================================================
TASK: FIX-AWD-002-1 - Check both failures when the Postgres port is closed
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P0
POINTS:     1
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

> Proposed By: mcp-implementer
> Sprint: oc-archive-way-back
> Effort: 1 (One integration case and its local helpers.)
> Covers: Fixes AWD-002 finding R3 under ruling q-01-01.

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

When Postgres is unreachable, the closed-port case proves both the protected door's refusal and the error a caller receives when get_document reaches the database.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Keep the published TASK-AWD-002.md and its dependency list byte for byte.
- Keep the real TCP refusal check, every original tool-error assertion, the other four cases and their default helper behavior.
- Never mock a failure, skip a case or accept either response in place of the other.
- No product or workflow changes, deployments, production access, remote Cloudflare writes or secret output.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] The old case reproduces R3 on the AWD-002 candidate.
- [ ] The revised case observes both failures independently and all five cases pass together on the combined candidate.
- [ ] The report identifies both commits and records the standalone result for AC-4 and the other four cases.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Ruling q-01-01 authorizes this linked FIX for R3. AWD-002 AC-5 requires a valid key to be refused when the revoked list cannot be read. The existing gateway probe expects 200, so it fails before get_document runs. Main lacks this key check. The FIX lands first and AWD-002 then takes it in.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The protected door refuses the request [PRIMARY]
  GIVEN: the AWD-002 key check and a Postgres TCP port verified to refuse connections
  WHEN:  the closed-port case calls the real protected /mcp endpoint with a valid key
  THEN:  it observes HTTP 503, code KEY_CHECK_UNAVAILABLE and the message "Could not check the client key. Try again later."

AC-2: A failed document read still returns a tool error
  GIVEN: the same closed port and the Postgres data plane
  WHEN:  get_document independently attempts a real read over MCP stdio
  THEN:  there is no JSON-RPC error, isError is true, the code is DATA_PLANE_READ_FAILED, the message contains postgres_document_read_failed and the error text is present and non-null

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/tests/integration/sprint33-mcp-01-get-document-data-plane.test.ts (MODIFY)

writeProhibited:
- .spec/tasks/oc-archive-way-back/TASK-AWD-002.md — Preserve the published task and dependencies byte for byte.
- packages/platform/src/ — R3 authorizes no product change.
- .github/workflows/ — Leave workflows unchanged.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Under q-01-01 edit only the closed-port AC-4 case at original lines 667-696 and strictly necessary test-local imports or helpers for gateway startup/probe (120-225), response parsing (250-300) and stdio (368-425).
- Preserve the default 200 probe and database selection for the other cases.

Ask First:
- Any change outside those lines and necessary imports, or to any other case.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/tests/integration/sprint33-mcp-01-get-document-data-plane.test.ts (MODIFY) — Assert both failures within the existing AC-4 case.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/tests/integration/sprint33-mcp-01-get-document-data-plane.test.ts [PRIMARY PATTERN] — verifiedClosedPort, startMcpGateway, runStdio and AC-4
2. .spec/tasks/oc-archive-way-back/TASK-AWD-002.md — AC-5 and the original write limits
3. AWD-002/cycle-1.verdict.json — R3 and its s33-base.log and s33-cand.log evidence

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

Changing the gate, the executor, shared fixtures or the source task. R1 and R2 remain with AWD-002.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- Independently review this contract and the exact combined diff under the shared remediation attempt budget. Verify both observations, all original tool assertions and all five passing cases.
- Keep AWD-002 blocked pending the combined proof and independent re-review of R1 and R2 under the original contract before landing.

Should check:
- Compare the other cases and helper defaults with main. Confirm that the standalone failure is the missing key check.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use a disposable local holocron_nonprod database with DATABASE_URL supplied through the environment and external provider keys unset. In a detached scratch worktree at AWD-002 commit 072d065b7c7ba64bdfd802932efc67d867ac900e run the first command before the edit. Apply only the FIX test diff and run the whole file. Run the file on the FIX branch alone and record the expected AC-4 failure and four passing cases. Remove the disposable worktree and container after verification.

- PLATFORM_IT=1 pnpm exec vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint33-mcp-01-get-document-data-plane.test.ts -t 'AC-4:'
- PLATFORM_IT=1 pnpm exec vitest run --project integration --maxWorkers=1 packages/platform/tests/integration/sprint33-mcp-01-get-document-data-plane.test.ts
- pnpm exec biome check packages/platform/tests/integration/sprint33-mcp-01-get-document-data-plane.test.ts

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/platform/tests/integration/sprint33-mcp-01-get-document-data-plane.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      ".spec/tasks/oc-archive-way-back/TASK-AWD-002.md (Preserve the published task and dependencies byte for byte.)",
      "packages/platform/src/ (R3 authorizes no product change.)",
      ".github/workflows/ (Leave workflows unchanged.)"
    ]
  },
  "requirements": [
    {
      "description": "With AWD-002 and a verified closed Postgres port, the real protected /mcp door receives a valid key and returns HTTP 503, KEY_CHECK_UNAVAILABLE and the message Could not check the client key. Try again later.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "In the same AC-4 case a real get_document read over MCP stdio against the same closed port returns no JSON-RPC error, isError true, DATA_PLANE_READ_FAILED, a message containing postgres_document_read_failed and present non-null error text. All five cases pass together with AWD-002 and the other cases and helper defaults stay unchanged.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [],
  "task_id": "FIX-AWD-002-1",
  "task_type": "FIX",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
