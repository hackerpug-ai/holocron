# TASK: MCP-005 — The real-wire mint driver, the T-READ-024 no-drift proof, a throwaway-document live cutover check, and a targetable revoke driver

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** mcp-implementer · **Type:** INFRA · **Points:** 8 · **Wave:** B
> **Status:** ✅ Completed
> **Commit:** 6dd606e1ba4ec0797705c33e03350926005065b7
> **Priority:** P0 · **Assignee:** mcp-implementer · **Proposed by:** mcp-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Add a mint driver that reads the LIVE `tools/list` description and the LIVE `tools/call` return value and fails when their origins disagree; a three-case integration proof of the same property against real Postgres; a revoke driver that can target any document while still printing its four Sprint-05 records byte-for-byte; and an opt-in `--fetch-live` check that creates a PURPOSE-MADE THROWAWAY document on the production platform, shares THAT, fetches it on the real hostname, and revokes it on both exit paths.

## Why

Nothing in this repo can mint a share link from a shell, so UC-READ-06 AC-2 — 'mint 1 new share link and read the returned URL' — has no runnable proof and T-READ-024's drift check has nowhere to live. Separately, `revoke-e2e-shared-document.mjs:47-48` hard-codes one document id and one token, which is why `journeys/j-cold-forward` step 10 has asserted a 404 on `share-e2e-long` since sprint-02 without ever revoking it.

## How to verify

- **AC-1:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts` — Tests  3 passed (3)
- **AC-2:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts` — Tests  3 passed (3)
- **AC-3:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts` — Tests  3 passed (3)
- **AC-4:** `HOLO_KEY_MCP=e2e-revoke-mcp-key node packages/web/scripts/mint-e2e-share-link.mjs` — exit 0; final line `mint-e2e-share-link: PASS`
- **AC-5:** `HOLO_KEY_MCP=e2e-revoke-mcp-key node packages/web/scripts/revoke-e2e-shared-document.mjs` — exit 0; final line `revoke-e2e-shared-document: PASS`
- **AC-6:** `HOLO_KEY_MCP=e2e-revoke-mcp-key node packages/web/scripts/revoke-e2e-shared-document.mjs --document-id 00000000-0000-4000-8000-b00000000012 --token share-e2e-long` — exit 0; `post-revocation GET /article/share-e2e-long -> 404`
- **AC-7:** `VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com node packages/web/scripts/mint-e2e-share-link.mjs --fetch-live` — exit 0; final line `mint-e2e-share-link --fetch-live: PASS`

## Scope

**WRITE-ALLOWED:**

- `packages/web/scripts/mint-e2e-share-link.mjs`
- `packages/web/scripts/lib/platform-mcp-call.mjs`
- `packages/web/scripts/revoke-e2e-shared-document.mjs`
- `packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts`
- `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs`

**WRITE-PROHIBITED:**

- packages/platform/tests/integration/public-share-mcp-tools.test.ts — left EXACTLY as-is, guard included
- packages/web/e2e/** — other tasks' lanes
- packages/platform/src/public-docs.ts — MCP-004's
- Any file not explicitly listed in WRITE-ALLOWED

## CRITICAL CONSTRAINTS (Never tier)

- NO DIRECT DATABASE WRITES anywhere in this task, INCLUDING cleanup. The ONLY create path is `tools/call store_document`, the ONLY mint path is `tools/call share_document`, the ONLY revoke path is `tools/call unshare_document` — all over `POST /mcp` with a run-scoped `HOLO_KEY_MCP`. Both drivers fail closed and name the missing variable BEFORE any HTTP.

- THE PLATFORM HAS NO DELETE VERB FOR DOCUMENTS — verified against both the registry and the executor: the document tools are exactly `get_document`, `list_documents`, `share_document`, `store_document`, `unshare_document`, `update_document`. `--fetch-live` therefore REVOKES and does NOT delete. One unshared, private, unreachable throwaway remains per gate run at an unguessable UUID. This is ACCEPTED RESIDUE, chosen deliberately over adding a destructive agent-callable tool to tidy a test fixture. Do NOT add a delete tool, do NOT reach for SQL, and do NOT leave a dangling cleanup promise in a log line — PRINT the residue plainly.

- MUST keep `revoke-e2e-shared-document.mjs` printing its four records BYTE-FOR-BYTE with its existing defaults: `pre-revocation GET /article/<token> -> <status>`, `tools/call unshare_document via POST /mcp -> <json>`, `post-revocation GET /article/<token> -> 404`, `origin-log baseline for <token>: N article line(s)`. `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` parses them verbatim. The new flags are purely ADDITIVE with today's values as defaults, which is why `supersedes` is empty; AC-5 is the regression proof.

- STRICTLY: `sprint06-share-url-lockstep.test.ts` contains exactly THREE cases. Committed gate step 10 pins the tail at `Tests  3 passed (3)`, and a tail reading `3 skipped` is a FAILURE, not a pass — `PLATFORM_IT=1` must be set so the proof actually executes.

- MUST keep that integration file STRING-ONLY with NO request to docs.holocrnlib.com. The property under test is that two strings derive from one source; a network hop adds zero signal and would turn Cloudflare outages, DNS and CF Access into red CI builds.

- NEVER TOUCH `packages/platform/tests/integration/public-share-mcp-tools.test.ts:118` or its `if (publicRes.status === 200)` guard. It mints into its own DATABASE_URL then fetches docs.holocrnlib.com, whose Worker reads a DIFFERENT database. The cutover changes which Worker fetches the origin, not which database the origin reads, so it behaves identically before and after. Hardening it to a required 200 would make it fail immediately for a reason unrelated to the cutover.

- `--fetch-live` preflight ORDER IS FORCED and must complete BEFORE anything is created: (1) `HOLO_KEY_MCP` present, (2) `VERIFY_ORIGIN_URL` present and pointed at the PRODUCTION origin — NEVER a silent fallback to `http://127.0.0.1:4111`, which would mint into the wrong database and report a FALSE cutover failure, (3) a credentialed read-only probe of the production origin. On a 403 it MUST halt with exactly: `FAIL: the CF Access service token is not accepted by the Access policy (403, identical to an anonymous request). Re-issue it and confirm it is added to the Access application for origin-docs.holocrnlib.com.`

- NEVER speculate about a credential's length or format in any message. A correct secret in this account is 54 characters. A length heuristic would send an operator chasing a paste error when the real remedy is the Access policy attachment. Never print a secret value; never surface this condition as a 404 or a 502.

- `--fetch-live` MUST revoke the throwaway on the SUCCESS path AND the FAILURE path, in a finally-equivalent block, so a mid-run crash leaves at most a PRIVATE document at an unguessable UUID and never a public one. It may NEVER share a document the operator wrote — only the purpose-made throwaway.

- The mint driver MUST probe its target document BEFORE the unshare and die with `FAIL: document <id> does not exist — run: pnpm seed:e2e --reset --json`. The working database is stale and `00000000-0000-4000-8000-b00000000013` is ABSENT, not null-tokened; a raw NOT_FOUND would send the runner chasing a revocation that never happened.

- PROTOCOL NOTE, do not 'simplify' away: `public-share-mcp-tools.test.ts:39-44` sends `initialize` before `tools/call`, while the shipped Sprint-05 driver POSTs `tools/call` with no `initialize` and passes, because the gateway is stateless (`gateway.ts:82-87`, `sessionIdGenerator: undefined`). The mint driver initializes first regardless.

## SPECIFICATION

**Objective.** The promise and the behaviour of the share tool are provably one value, from a shell and in CI, and a link minted after the cutover is provably reachable.

**Success state.** `node packages/web/scripts/mint-e2e-share-link.mjs` prints `description origin == shareUrl origin -> https://docs.holocrnlib.com (no drift)` then `mint-e2e-share-link: PASS`; the lockstep integration file reports `Tests 3 passed (3)`; the revoke driver's four default records are byte-identical to Sprint 05's; and `--fetch-live` prints `mint-e2e-share-link --fetch-live: PASS` after revoking its throwaway.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN the real MCP wire against real Postgres WHEN `tools/list` and `tools/call share_document` are both driven THEN the origin named in the SERVED description and the origin of the RETURNED shareUrl are the same value — the T-READ-024 no-drift contract.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts`
- **TEST_FUNCTION:** `MCP-005 AC-1: the served share_document description and the returned shareUrl name one origin`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Postgres via PLATFORM_IT=1 plus the real in-process Hono MCP gateway (createHonoApp() -> POST /mcp, initialize then tools/list then tools/call)
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t "MCP-005 AC-1"`
- **GATE STEPS:** 10

**SCENARIO**

```json
{
  "id": "MCP-005/the-served-description-and-the-returned-share-url-name-one-origin",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Postgres plus the real in-process Hono MCP gateway over POST /mcp",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the description stays hardcoded in registry.ts:196 while the return value derives from the const \u2014 today both strings are unchanged relative to each other, which is exactly why no existing test catches the drift",
      "the executor is changed to construct the URL inline instead of calling buildPublicShareUrl, disconnecting the return value from the constant",
      "tools/list returns a share_document entry with an empty description, so the comparison has nothing to disagree with"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded-corpus-v19",
      "action": {
        "actor": "api_client",
        "steps": [
          "POST /mcp with initialize, then tools/list, and select the tool named share_document",
          "POST /mcp with tools/call share_document for document 00000000-0000-4000-8000-b00000000013 against real Postgres",
          "Parse the origin out of the description text and out of the returned shareUrl, and compare"
        ]
      },
      "end_state": {
        "must_observe": [
          "the origin parsed from the served description `===` the origin of the returned shareUrl, 1 strict equality",
          "both resolve to the literal `https://docs.holocrnlib.com`",
          "the tools/call result carries `isError` absent or `false` and a `structuredContent.shareUrl` of length `>= 1` beginning `https://docs.holocrnlib.com/d/`"
        ],
        "must_not_observe": [
          "a description whose origin differs from the returned shareUrl's origin by even 1 character",
          "an empty or missing shareUrl on a successful share_document result",
          "isError: true with a NOT_FOUND message, which means the corpus was not reseeded"
        ]
      }
    }
  ]
}
```

### AC-2

GIVEN the token minted by that same real call WHEN it is tested against both grammars and the documented shape THEN it matches `^https://docs\.holocrnlib\.com/d/[A-Za-z0-9_-]+$`, is accepted by BOTH readers, and carries no character a chat client would swallow.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts`
- **TEST_FUNCTION:** `MCP-005 AC-2: a freshly minted token satisfies both grammars, the documented shape, and chat-client punctuation`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Postgres plus the real grammar modules packages/web/lib/share-token.ts and packages/docs-reader/src/reader.ts
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t "MCP-005 AC-2"`
- **GATE STEPS:** 10

**SCENARIO**

```json
{
  "id": "MCP-005/a-freshly-minted-token-survives-both-grammars-and-a-chat-client",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Postgres plus the real grammar modules from the web tree and the incumbent reader",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "either grammar is widened to rescue a stale fixture name, so hostile path text is accepted before a privileged origin URL is formed",
      "the mint branch is changed to emit a token containing a dot, so a pasted link breaks the moment a chat client appends punctuation",
      "the grammar module is stubbed in the test rather than imported, so the assertion proves nothing about the real readers"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded-corpus-v19",
      "action": {
        "actor": "api_client",
        "steps": [
          "Take the shareToken returned by the real tools/call share_document in AC-1",
          "Test it against isOriginShareToken imported from BOTH real modules",
          "Append each of . ) > , and ; to the token and re-test the grammar"
        ]
      },
      "end_state": {
        "must_observe": [
          "the returned shareUrl matches `^https://docs\\.holocrnlib\\.com/d/[A-Za-z0-9_-]+$`",
          "isOriginShareToken(token) returns true from both modules \u2014 2 of 2 accepted",
          "the token draws only from [A-Za-z0-9-] and the 5 punctuation-appended variants are each REJECTED rather than silently accepted"
        ],
        "must_not_observe": [
          "a token accepted by the incumbent grammar and refused by the web grammar, which would be 1 dead circulating link",
          "a token containing . ) > , or ;",
          "an empty shareToken or a shareUrl with 0 path segments after /d/"
        ]
      }
    }
  ]
}
```

### AC-3

GIVEN a still-public document WHEN it is unshared and then re-shared over the real wire THEN the executor takes its REAL mint branch and returns a NEW `mcp-<uuid>` token, not the idempotent replay of the old one.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts`
- **TEST_FUNCTION:** `MCP-005 AC-3: unshare then share mints a new token rather than replaying the old one`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Postgres plus the real in-process Hono MCP gateway
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t "MCP-005 AC-3"`
- **GATE STEPS:** 10

**SCENARIO**

```json
{
  "id": "MCP-005/unshare-then-share-takes-the-real-mint-branch",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Postgres plus the real in-process Hono MCP gateway",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the driver shares a document that is still public, so executor.ts:1762-1768 returns the EXISTING token and no mint is exercised at all",
      "unshare_document is changed to leave the token in place, so the re-share replays the old value unchanged",
      "the test asserts only that a token came back, which a hardcoded constant would satisfy"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded-corpus-v19",
      "action": {
        "actor": "api_client",
        "steps": [
          "POST /mcp tools/call unshare_document for document 00000000-0000-4000-8000-b00000000013",
          "POST /mcp tools/call share_document for the same document",
          "Compare the newly returned shareToken against the token the document carried before the unshare"
        ]
      },
      "end_state": {
        "must_observe": [
          "the unshare result is exactly {\"documentId\":\"00000000-0000-4000-8000-b00000000013\",\"isPublic\":false} with shareToken omitted",
          "the re-share returns a shareToken beginning `mcp-` followed by a 36-character UUID",
          "the new token differs from `share-e2e-revoked`, so 1 fresh mint occurred rather than a replay"
        ],
        "must_not_observe": [
          "the re-share returning the same share-e2e-revoked token unchanged",
          "a shareToken key present on the unshare result",
          "an empty token or a null shareUrl after the re-share"
        ]
      }
    }
  ]
}
```

### AC-4

GIVEN a running platform origin WHEN `mint-e2e-share-link.mjs` runs from a shell THEN it drives the real MCP wire end to end and prints the no-drift verdict, giving UC-READ-06 AC-2 its first runnable proof.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs`
- **TEST_FUNCTION:** `MCP-005 AC-4: the mint driver drives the real MCP wire from a spawned shell and prints the no-drift verdict`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real Hono platform origin on 127.0.0.1:4111 over POST /mcp with a run-scoped key, against real Postgres, driven as a real spawned subprocess by the bun test wrapper, which asserts its real stdout and exit status
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-4"`
- **GATE STEPS:** 8

**SCENARIO**

```json
{
  "id": "MCP-005/the-mint-driver-proves-no-drift-from-a-shell",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real Hono platform origin on 127.0.0.1:4111 over POST /mcp against real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the driver reads the description from a local import instead of the live tools/list, so a stale SERVED description is invisible and the check degrades to a static string comparison",
      "the origin is disconnected and the driver falls back to a mock response rather than dying and naming the URL",
      "the driver hardcodes the expected origin instead of parsing it from the served description, so the two can drift while the run still passes"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "local-origin-on-4111",
      "action": {
        "actor": "cli",
        "steps": [
          "Spawn `node packages/web/scripts/mint-e2e-share-link.mjs` as a real subprocess from the bun test wrapper, with HOLO_KEY_MCP set and VERIFY_ORIGIN_URL PINNED to `http://127.0.0.1:4111` rather than inherited",
          "Read the printed description line, shareUrl line, and verdict line",
          "Read the exit status"
        ]
      },
      "end_state": {
        "must_observe": [
          "a line reading `description origin == shareUrl origin -> https://docs.holocrnlib.com (no drift)`",
          "a line reading `AC-2 shape ^https://docs\\.holocrnlib\\.com/d/[A-Za-z0-9_-]+$ -> MATCH`",
          "2 acceptance lines naming packages/web/lib/share-token.ts and packages/docs-reader/src/reader.ts, each ending `-> yes`",
          "a final line `mint-e2e-share-link: PASS` and exit status 0"
        ],
        "must_not_observe": [
          "the MCP key value printed anywhere \u2014 only a fingerprint of the form <4 chars>\u2026<4 chars> is permitted",
          "a raw NOT_FOUND instead of the named `run: pnpm seed:e2e --reset --json` remedy when the corpus is stale",
          "an empty shareUrl line or a run that exits 0 with 0 assertion lines printed",
          "the spawned driver inheriting a non-loopback `VERIFY_ORIGIN_URL`: the wrapper pins `http://127.0.0.1:4111` and aborts before 1 HTTP request if the resolved origin is not loopback"
        ]
      }
    }
  ]
}
```

### AC-5

GIVEN the shared JSON-RPC helper has been lifted out WHEN the revoke driver runs with NO flags THEN its four records are byte-identical to the ones Sprint 05 shipped and that its own test parses verbatim.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs`
- **TEST_FUNCTION:** `MCP-005 AC-5: the default revoke run still satisfies the Sprint-05 verbatim parser, 0 cases skipped`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real Hono platform origin on 127.0.0.1:4111 over POST /mcp against real Postgres, plus the real origin access log; the wrapper spawns the UNTOUCHED Sprint-05 parser packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs, which itself spawns the real driver and reads the four records verbatim
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-5"`
- **GATE STEPS:** 11

**SCENARIO**

```json
{
  "id": "MCP-005/the-helper-lift-preserves-the-sprint-05-output-contract",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real Hono platform origin over POST /mcp against real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the helper lift changes the JSON serialisation so the tools/call record's braces or key order differ \u2014 unchanged in meaning but not in bytes, which is what the verbatim parser reads",
      "the driver is refactored to log through a formatter that adds a prefix, silently breaking the sprint-05 test's parser",
      "the revoke is stubbed to skip the real MCP call when the document is already unshared, so the record is printed without a real request"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "local-origin-on-4111",
      "action": {
        "actor": "cli",
        "steps": [
          "Spawn `bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` under PLATFORM_IT=1 as a real subprocess \u2014 the UNTOUCHED Sprint-05 parser, which itself spawns the real driver with NO flags",
          "Read that run's exit status and its reported pass/skip counts",
          "Compare the four printed records against the strings packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs parses"
        ]
      },
      "end_state": {
        "must_observe": [
          "a line `tools/call unshare_document via POST /mcp -> {\"documentId\":\"00000000-0000-4000-8000-b00000000013\",\"isPublic\":false}`",
          "a line `post-revocation GET /article/share-e2e-revoked -> 404`",
          "a line matching `origin-log baseline for share-e2e-revoked: N article line(s)` and a final `revoke-e2e-shared-document: PASS`",
          "4 records total, in the same order Sprint 05 shipped",
          "the spawned Sprint-05 parser exits 0 reporting 0 skipped \u2014 a skipped live case is a FAILURE, not a pass, and PLATFORM_IT=1 is set by this case's own verify command"
        ],
        "must_not_observe": [
          "any record reworded, reordered, or with whitespace changed \u2014 0 differences permitted",
          "a new line inserted between the four that a verbatim parser would mistake for one of them",
          "an empty stdout or a run that exits 0 having printed nothing",
          "the spawned driver inheriting a non-loopback `VERIFY_ORIGIN_URL`: the wrapper pins `http://127.0.0.1:4111` and aborts before 1 HTTP request if the resolved origin is not loopback, because this case really revokes"
        ]
      }
    }
  ]
}
```

### AC-6

GIVEN the new target flags WHEN the revoke driver is pointed at `share-e2e-long` THEN it revokes that document instead of the Sprint-05 fixture, which is what lets the journey's step 10 withdraw its own subject.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs`
- **TEST_FUNCTION:** `MCP-005 AC-6: the targeted revoke withdraws share-e2e-long over the real wire and restores the corpus`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real Hono platform origin on 127.0.0.1:4111 over POST /mcp against real Postgres, driven as a real spawned subprocess by the bun test wrapper, with the corpus restored by the real pnpm seed:e2e --reset --json
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-6"`
- **GATE STEPS:** 12

**SCENARIO**

```json
{
  "id": "MCP-005/the-revoke-driver-can-target-an-arbitrary-document",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real Hono platform origin over POST /mcp against real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the document id stays hardcoded at lines 47-48 and the flags are accepted but unused, so the journey's step 10 still asserts a withdrawal it never causes",
      "the flags default to empty rather than to the Sprint-05 pair, breaking AC-5's byte-identical default run",
      "the targeted revoke is faked by writing is_public = false directly, bypassing the MCP gateway"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded-corpus-v19",
      "action": {
        "actor": "cli",
        "steps": [
          "Spawn the driver as a real subprocess from the bun test wrapper with --document-id 00000000-0000-4000-8000-b00000000012 --token share-e2e-long, VERIFY_ORIGIN_URL PINNED to `http://127.0.0.1:4111` rather than inherited",
          "Read the unshare record and the post-revocation status",
          "Restore the corpus afterwards with pnpm seed:e2e --reset --json"
        ]
      },
      "end_state": {
        "must_observe": [
          "a line `tools/call unshare_document via POST /mcp -> {\"documentId\":\"00000000-0000-4000-8000-b00000000012\",\"isPublic\":false}`",
          "a line `post-revocation GET /article/share-e2e-long -> 404`",
          "a final `revoke-e2e-shared-document: PASS` with exit status 0",
          "the restoring `pnpm seed:e2e --reset --json` runs in a finally-equivalent block and prints `\"ok\": true`, so the corpus is back to 19 documents even when the assertions fail"
        ],
        "must_not_observe": [
          "the driver revoking \u2026b00000000013 while the flags name a different document, which would mean the flags are ignored",
          "a flag parsed but then discarded, leaving the defaults unchanged",
          "an empty document id accepted without an error",
          "the spawned driver inheriting a non-loopback `VERIFY_ORIGIN_URL`: a targeted revoke against production would withdraw 1 real reader's link, so the wrapper aborts before 1 HTTP request unless the resolved origin is loopback"
        ]
      }
    }
  ]
}
```

### AC-7

GIVEN the cutover has landed WHEN `--fetch-live` runs THEN it creates a PURPOSE-MADE THROWAWAY on the production platform, shares THAT, fetches the returned URL on the real hostname with an `x-holocron-cache` header and the throwaway's own title in the body, and revokes it on both the success and failure paths.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs`
- **TEST_FUNCTION:** `MCP-005 AC-7: a throwaway minted after the cutover resolves on the real hostname and is revoked on both exit paths`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** the production platform origin origin-docs.holocrnlib.com behind CF Access over POST /mcp, plus the live docs.holocrnlib.com Cloudflare zone served by the successor Worker, driven as a real spawned subprocess by the bun test wrapper
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-7"`
- **GATE STEPS:** 25

**SCENARIO**

```json
{
  "id": "MCP-005/a-throwaway-link-minted-after-the-cutover-resolves-on-the-real-hostname",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the production platform origin behind CF Access plus the live Cloudflare zone",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "VERIFY_ORIGIN_URL is omitted and the driver silently falls back to http://127.0.0.1:4111, minting into a DIFFERENT database so the live fetch 404s and reports a FALSE cutover failure",
      "the Access service token is not attached to the policy, so the origin answers 403 and the run proceeds to create a document it cannot reach",
      "the check asserts only a 200 and not the throwaway's OWN title, so a cached page or a static shell from any document satisfies it",
      "the revoke is skipped on the failure path, leaving a public link to a test document on the real internet"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "production-origin-behind-access",
      "action": {
        "actor": "cli",
        "steps": [
          "Spawn `node packages/web/scripts/mint-e2e-share-link.mjs --fetch-live` as a real subprocess from the bun test wrapper with VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com, the 1 case in this file permitted to reach production",
          "Run the preflight: HOLO_KEY_MCP present, VERIFY_ORIGIN_URL naming the production origin, and a credentialed read-only probe \u2014 all BEFORE creating anything",
          "POST /mcp tools/call store_document with title sprint-06-cutover-verification-<uuid> and a filler body",
          "POST /mcp tools/call share_document for that new document and read the returned shareUrl",
          "GET that exact URL on https://docs.holocrnlib.com and read status, content type, body and headers",
          "POST /mcp tools/call unshare_document for the throwaway on both the success and the failure path"
        ]
      },
      "end_state": {
        "must_observe": [
          "the live GET returns 200 with a content type beginning text/html",
          "the body contains the throwaway's OWN title sprint-06-cutover-verification-<uuid>, proving it resolved that document and not merely some page",
          "an x-holocron-cache header is present \u2014 the successor stamps it and the incumbent emitted 0 of them, so it is the only reliable discriminator given both emit identical cache-control pairs",
          "a cleanup line `tools/call unshare_document via POST /mcp -> {\"documentId\":\"<doc-uuid>\",\"isPublic\":false}` and a final `mint-e2e-share-link --fetch-live: PASS`",
          "a line stating the accepted residue: 1 unshared throwaway remains, because the platform has 0 delete verbs"
        ],
        "must_not_observe": [
          "0 x-holocron-cache headers on the response, which means the incumbent answered and the cutover has not taken effect",
          "a document the operator wrote being shared \u2014 only the purpose-made throwaway may ever be made public",
          "a run that ends with no cleanup line, leaving a public link circulating",
          "a 403 from the Access probe reported as a 404 or a 502, or any secret value printed"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | Over POST /mcp against real Postgres, the origin in the served description === the origin of the returned shareUrl. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t "MCP-005 AC-1"` |
| TC-2 | AC-2 | The minted token matches the documented shape, passes both real grammar modules, and carries no chat-client punctuation. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t "MCP-005 AC-2"` |
| TC-3 | AC-3 | Unshare then share returns a NEW mcp-<uuid> token, proving the real mint branch ran rather than the idempotent replay. | `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t "MCP-005 AC-3"` |
| TC-4 | AC-4 | The mint driver prints the no-drift verdict, the shape match, both grammar acceptances, and exits 0. | `PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-4"` |
| TC-5 | AC-4 | With its target document absent the mint driver dies naming `run: pnpm seed:e2e --reset --json`, never a raw NOT_FOUND. The wrapper case produces the absent target honestly, with `--document-id 00000000-0000-4000-8000-ffffffffffff` against the real origin, so the probe really 404s — no database was touched to manufacture the condition. | `PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 TC-5"` |
| TC-6 | AC-5 | The default revoke run prints its four records byte-for-byte as Sprint 05 shipped them. | `PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-5"` |
| TC-7 | AC-6 | The targeted run revokes share-e2e-long and reports its post-revocation 404. | `PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-6"` |
| TC-8 | AC-7 | The live check mints a throwaway, fetches it on the real hostname with x-holocron-cache and its own title, then revokes it. | `PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-7"` |
| TC-9 | AC-7 | A real 403 from the production Access policy halts the live run BEFORE anything is created, with the policy-attachment remedy and no speculation about the credential. The wrapper case removes CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET from the spawned environment so the production origin really answers 403, then asserts exit 1, the exact halt line, and 0 `tools/call store_document` lines in stdout. | `PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 TC-9"` |

## READING LIST

- `packages/web/scripts/revoke-e2e-shared-document.mjs:47-48,76-81` — The hard-coded target this task makes settable, and the key-fingerprint convention that must survive.
- `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` — The verbatim parser that makes the four records a contract. Read it before touching a single log line.
- `packages/platform/src/mcp/executor.ts:1762-1783` — The idempotent branch vs the real mint branch — why AC-3 must unshare before it shares.
- `packages/platform/src/mcp/gateway.ts:82-87` — sessionIdGenerator: undefined — why the gateway is stateless and the initialize call is defensive, not required.
- `packages/platform/tests/integration/public-share-mcp-tools.test.ts:12,94-107,118` — The store->share sequence to lift for the throwaway, and the soft live-fetch guard that must NOT be hardened.

## DESIGN

**Pattern.** Two shell drivers over one shared JSON-RPC helper, with the helper extracted because TWO real consumers need identical envelope handling — not a speculative abstraction.

**Anti-pattern.** Hardening the pre-existing soft live fetch at public-share-mcp-tools.test.ts:118 to a required 200. It mints into a different database from the one the hostname's origin reads, so it would fail immediately for a reason unrelated to the cutover.

**Interaction notes.**

- The promised URL exists in FIVE hard-coded places, not two — registry.ts:196, stdio.ts:212-213, and two manifest fixtures. The fixtures are inert this sprint because the string does not change.
- --fetch-live is the ONLY code path in this task that touches the internet or production, and it is opt-in, so CI never depends on the live zone.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each AC in order: write the failing assertion FIRST, capture the RED log under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`, then implement the minimum that turns it green, then refactor. A file-absence failure (`no tests found`, `MODULE_NOT_FOUND`) is NOT an accepted RED proof — the assertion must fail on a VALUE.

**RED PROOF.** Author `sprint06-share-url-lockstep.test.ts` FIRST with all three cases intact and run it before MCP-004 lands. Capture to `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/MCP-005-lockstep.red.log`. The log MUST show case 1 failing on the assertion that the description and the return value are the SAME value — not merely equal strings — and cases 2 and 3 failing on NOT_FOUND for document …b00000000013 until `pnpm seed:e2e --reset --json` has run. A `no tests found` exit is a file-absence failure and is NOT accepted. Reproduce the stale-corpus half independently with `psql "$DATABASE_URL" -tAc "SELECT count(*) FROM documents WHERE id = '00000000-0000-4000-8000-b00000000013'"` printing 0. For the driver ACs, running the script before it exists yields MODULE_NOT_FOUND — record that as a FILE-ABSENCE proof, NOT as behavioural evidence.

## VERIFICATION GATES

- **lockstep integration:** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts` — exit 0; tail reads `Tests  3 passed (3)`; a tail of `3 skipped` is a FAILURE
- **mint driver:** `HOLO_KEY_MCP=e2e-revoke-mcp-key node packages/web/scripts/mint-e2e-share-link.mjs` — exit 0; `description origin == shareUrl origin -> https://docs.holocrnlib.com (no drift)` then `mint-e2e-share-link: PASS`
- **revoke regression:** `HOLO_KEY_MCP=e2e-revoke-mcp-key node packages/web/scripts/revoke-e2e-shared-document.mjs` — exit 0; four records byte-identical to Sprint 05's
- **targeted revoke:** `HOLO_KEY_MCP=e2e-revoke-mcp-key node packages/web/scripts/revoke-e2e-shared-document.mjs --document-id 00000000-0000-4000-8000-b00000000012 --token share-e2e-long` — exit 0; `post-revocation GET /article/share-e2e-long -> 404`
- **sprint-05 driver test still green:** `PLATFORM_IT=1 bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` — exit 0 with ZERO skipped cases — the verbatim parser still matches. It must be `bun test`, not `node --test`: that file imports from `bun:test` (line 26), which node cannot load. And without `PLATFORM_IT=1` its live cases are `it.skip` and a skipped run reads as a pass.

## REVIEW CRITERIA

- Confirm ZERO direct database writes anywhere, including the --fetch-live cleanup. Every create, mint and revoke goes over POST /mcp.
- Confirm the four default revoke records are byte-identical — diff them against the strings the sprint-05 test parses.
- Confirm the lockstep integration file makes NO request to docs.holocrnlib.com and contains exactly three cases.
- Confirm public-share-mcp-tools.test.ts:118 and its guard are untouched.
- Confirm --fetch-live shares ONLY the purpose-made throwaway, never a document the operator wrote, and revokes on BOTH exit paths.
- Confirm no message anywhere speculates about a credential's length or format. A 54-character CF Access secret is valid in this account.
- Confirm the residue is PRINTED plainly rather than left as a dangling cleanup promise — the platform has no delete verb and one private throwaway remains per gate run.

## DEPENDENCIES

- **Depends on:** MCP-004
- **Blocks:** READ06-003

## NOTES

- AC-7 requires EDGE-007's route re-binding; ACs 1-6 are entirely local and run in wave B without waiting on any later wave.

- GATE-TIME PRECONDITION for AC-7 only: a CF Access service token the production origin accepts. As of 2026-09-12 this is VERIFIED — the credentialed probe returns 404 against an anonymous 403.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "MCP-005",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded-corpus-v19": {
      "description": "The local corpus after `pnpm seed:e2e --reset --json` \u2014 the HARD PRECONDITION, because the working database is stale at 18 documents and predates sprint-05's seed.",
      "seed_method": "cli",
      "records": [
        "`\"ok\": true`, `\"seed_version\": 19`, `\"documents\": 19`, `\"document_assets\": 6`",
        "document 00000000-0000-4000-8000-b00000000013 exists with is_public true and share_token share-e2e-revoked",
        "document 00000000-0000-4000-8000-b00000000012 exists with share_token share-e2e-long"
      ]
    },
    "local-origin-on-4111": {
      "description": "The real Hono platform origin on 127.0.0.1:4111 with a run-scoped MCP key, serving POST /mcp and GET /article/:shareToken against the seeded corpus. Never spawned or faked by a driver \u2014 located, health-probed, and named on failure.",
      "seed_method": "cli",
      "records": [
        "HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=<key> bun packages/platform/src/index.ts is listening on 4111",
        "curl of /article/share-e2e-figures prints 200",
        "the access log at packages/platform/.origin-request-log.jsonl records each /article/<token> request"
      ]
    },
    "production-origin-behind-access": {
      "description": "The production platform origin at origin-docs.holocrnlib.com, reachable with a CF Access service token the policy accepts, plus the live docs.holocrnlib.com zone already re-bound to the successor Worker by EDGE-007. A DIFFERENT database from the local corpus, which is exactly why the throwaway must be created there.",
      "seed_method": "recorded_external",
      "records": [
        "gate step 18 recorded the credentialed probe returning 404 and the anonymous control returning 403 \u2014 the split that proves the token passed Access",
        "gate step 21 recorded a cutover poll whose non-200 count was 0",
        "the successor Worker stamps an x-holocron-cache header the incumbent never emitted"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the real MCP wire against real Postgres WHEN `tools/list` and `tools/call share_document` are both driven THEN the origin named in the SERVED description and the origin of the RETURNED shareUrl are the same value \u2014 the T-READ-024 no-drift contract.",
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts",
      "test_function": "MCP-005 AC-1: the served share_document description and the returned shareUrl name one origin",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t \"MCP-005 AC-1\"",
      "test_tier": "integration",
      "verification_service": "real Postgres via PLATFORM_IT=1 plus the real in-process Hono MCP gateway (createHonoApp() -> POST /mcp, initialize then tools/list then tools/call)",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "MCP-005/the-served-description-and-the-returned-share-url-name-one-origin",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Postgres plus the real in-process Hono MCP gateway over POST /mcp",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the description stays hardcoded in registry.ts:196 while the return value derives from the const \u2014 today both strings are unchanged relative to each other, which is exactly why no existing test catches the drift",
            "the executor is changed to construct the URL inline instead of calling buildPublicShareUrl, disconnecting the return value from the constant",
            "tools/list returns a share_document entry with an empty description, so the comparison has nothing to disagree with"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded-corpus-v19",
            "action": {
              "actor": "api_client",
              "steps": [
                "POST /mcp with initialize, then tools/list, and select the tool named share_document",
                "POST /mcp with tools/call share_document for document 00000000-0000-4000-8000-b00000000013 against real Postgres",
                "Parse the origin out of the description text and out of the returned shareUrl, and compare"
              ]
            },
            "end_state": {
              "must_observe": [
                "the origin parsed from the served description `===` the origin of the returned shareUrl, 1 strict equality",
                "both resolve to the literal `https://docs.holocrnlib.com`",
                "the tools/call result carries `isError` absent or `false` and a `structuredContent.shareUrl` of length `>= 1` beginning `https://docs.holocrnlib.com/d/`"
              ],
              "must_not_observe": [
                "a description whose origin differs from the returned shareUrl's origin by even 1 character",
                "an empty or missing shareUrl on a successful share_document result",
                "isError: true with a NOT_FOUND message, which means the corpus was not reseeded"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the token minted by that same real call WHEN it is tested against both grammars and the documented shape THEN it matches `^https://docs\\.holocrnlib\\.com/d/[A-Za-z0-9_-]+$`, is accepted by BOTH readers, and carries no character a chat client would swallow.",
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts",
      "test_function": "MCP-005 AC-2: a freshly minted token satisfies both grammars, the documented shape, and chat-client punctuation",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t \"MCP-005 AC-2\"",
      "test_tier": "integration",
      "verification_service": "real Postgres plus the real grammar modules packages/web/lib/share-token.ts and packages/docs-reader/src/reader.ts",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "MCP-005/a-freshly-minted-token-survives-both-grammars-and-a-chat-client",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Postgres plus the real grammar modules from the web tree and the incumbent reader",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "either grammar is widened to rescue a stale fixture name, so hostile path text is accepted before a privileged origin URL is formed",
            "the mint branch is changed to emit a token containing a dot, so a pasted link breaks the moment a chat client appends punctuation",
            "the grammar module is stubbed in the test rather than imported, so the assertion proves nothing about the real readers"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded-corpus-v19",
            "action": {
              "actor": "api_client",
              "steps": [
                "Take the shareToken returned by the real tools/call share_document in AC-1",
                "Test it against isOriginShareToken imported from BOTH real modules",
                "Append each of . ) > , and ; to the token and re-test the grammar"
              ]
            },
            "end_state": {
              "must_observe": [
                "the returned shareUrl matches `^https://docs\\.holocrnlib\\.com/d/[A-Za-z0-9_-]+$`",
                "isOriginShareToken(token) returns true from both modules \u2014 2 of 2 accepted",
                "the token draws only from [A-Za-z0-9-] and the 5 punctuation-appended variants are each REJECTED rather than silently accepted"
              ],
              "must_not_observe": [
                "a token accepted by the incumbent grammar and refused by the web grammar, which would be 1 dead circulating link",
                "a token containing . ) > , or ;",
                "an empty shareToken or a shareUrl with 0 path segments after /d/"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a still-public document WHEN it is unshared and then re-shared over the real wire THEN the executor takes its REAL mint branch and returns a NEW `mcp-<uuid>` token, not the idempotent replay of the old one.",
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts",
      "test_function": "MCP-005 AC-3: unshare then share mints a new token rather than replaying the old one",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t \"MCP-005 AC-3\"",
      "test_tier": "integration",
      "verification_service": "real Postgres plus the real in-process Hono MCP gateway",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "MCP-005/unshare-then-share-takes-the-real-mint-branch",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Postgres plus the real in-process Hono MCP gateway",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the driver shares a document that is still public, so executor.ts:1762-1768 returns the EXISTING token and no mint is exercised at all",
            "unshare_document is changed to leave the token in place, so the re-share replays the old value unchanged",
            "the test asserts only that a token came back, which a hardcoded constant would satisfy"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded-corpus-v19",
            "action": {
              "actor": "api_client",
              "steps": [
                "POST /mcp tools/call unshare_document for document 00000000-0000-4000-8000-b00000000013",
                "POST /mcp tools/call share_document for the same document",
                "Compare the newly returned shareToken against the token the document carried before the unshare"
              ]
            },
            "end_state": {
              "must_observe": [
                "the unshare result is exactly {\"documentId\":\"00000000-0000-4000-8000-b00000000013\",\"isPublic\":false} with shareToken omitted",
                "the re-share returns a shareToken beginning `mcp-` followed by a 36-character UUID",
                "the new token differs from `share-e2e-revoked`, so 1 fresh mint occurred rather than a replay"
              ],
              "must_not_observe": [
                "the re-share returning the same share-e2e-revoked token unchanged",
                "a shareToken key present on the unshare result",
                "an empty token or a null shareUrl after the re-share"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a running platform origin WHEN `mint-e2e-share-link.mjs` runs from a shell THEN it drives the real MCP wire end to end and prints the no-drift verdict, giving UC-READ-06 AC-2 its first runnable proof.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs",
      "test_function": "MCP-005 AC-4: the mint driver drives the real MCP wire from a spawned shell and prints the no-drift verdict",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 AC-4\"",
      "test_tier": "integration",
      "verification_service": "the real Hono platform origin on 127.0.0.1:4111 over POST /mcp with a run-scoped key, against real Postgres, driven as a real spawned subprocess by the bun test wrapper, which asserts its real stdout and exit status",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "MCP-005/the-mint-driver-proves-no-drift-from-a-shell",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real Hono platform origin on 127.0.0.1:4111 over POST /mcp against real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the driver reads the description from a local import instead of the live tools/list, so a stale SERVED description is invisible and the check degrades to a static string comparison",
            "the origin is disconnected and the driver falls back to a mock response rather than dying and naming the URL",
            "the driver hardcodes the expected origin instead of parsing it from the served description, so the two can drift while the run still passes"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "local-origin-on-4111",
            "action": {
              "actor": "cli",
              "steps": [
                "Spawn `node packages/web/scripts/mint-e2e-share-link.mjs` as a real subprocess from the bun test wrapper, with HOLO_KEY_MCP set and VERIFY_ORIGIN_URL PINNED to `http://127.0.0.1:4111` rather than inherited",
                "Read the printed description line, shareUrl line, and verdict line",
                "Read the exit status"
              ]
            },
            "end_state": {
              "must_observe": [
                "a line reading `description origin == shareUrl origin -> https://docs.holocrnlib.com (no drift)`",
                "a line reading `AC-2 shape ^https://docs\\.holocrnlib\\.com/d/[A-Za-z0-9_-]+$ -> MATCH`",
                "2 acceptance lines naming packages/web/lib/share-token.ts and packages/docs-reader/src/reader.ts, each ending `-> yes`",
                "a final line `mint-e2e-share-link: PASS` and exit status 0"
              ],
              "must_not_observe": [
                "the MCP key value printed anywhere \u2014 only a fingerprint of the form <4 chars>\u2026<4 chars> is permitted",
                "a raw NOT_FOUND instead of the named `run: pnpm seed:e2e --reset --json` remedy when the corpus is stale",
                "an empty shareUrl line or a run that exits 0 with 0 assertion lines printed",
                "the spawned driver inheriting a non-loopback `VERIFY_ORIGIN_URL`: the wrapper pins `http://127.0.0.1:4111` and aborts before 1 HTTP request if the resolved origin is not loopback"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the shared JSON-RPC helper has been lifted out WHEN the revoke driver runs with NO flags THEN its four records are byte-identical to the ones Sprint 05 shipped and that its own test parses verbatim.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs",
      "test_function": "MCP-005 AC-5: the default revoke run still satisfies the Sprint-05 verbatim parser, 0 cases skipped",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 AC-5\"",
      "test_tier": "integration",
      "verification_service": "the real Hono platform origin on 127.0.0.1:4111 over POST /mcp against real Postgres, plus the real origin access log; the wrapper spawns the UNTOUCHED Sprint-05 parser packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs, which itself spawns the real driver and reads the four records verbatim",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "MCP-005/the-helper-lift-preserves-the-sprint-05-output-contract",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real Hono platform origin over POST /mcp against real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the helper lift changes the JSON serialisation so the tools/call record's braces or key order differ \u2014 unchanged in meaning but not in bytes, which is what the verbatim parser reads",
            "the driver is refactored to log through a formatter that adds a prefix, silently breaking the sprint-05 test's parser",
            "the revoke is stubbed to skip the real MCP call when the document is already unshared, so the record is printed without a real request"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "local-origin-on-4111",
            "action": {
              "actor": "cli",
              "steps": [
                "Spawn `bun test packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` under PLATFORM_IT=1 as a real subprocess \u2014 the UNTOUCHED Sprint-05 parser, which itself spawns the real driver with NO flags",
                "Read that run's exit status and its reported pass/skip counts",
                "Compare the four printed records against the strings packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs parses"
              ]
            },
            "end_state": {
              "must_observe": [
                "a line `tools/call unshare_document via POST /mcp -> {\"documentId\":\"00000000-0000-4000-8000-b00000000013\",\"isPublic\":false}`",
                "a line `post-revocation GET /article/share-e2e-revoked -> 404`",
                "a line matching `origin-log baseline for share-e2e-revoked: N article line(s)` and a final `revoke-e2e-shared-document: PASS`",
                "4 records total, in the same order Sprint 05 shipped",
                "the spawned Sprint-05 parser exits 0 reporting 0 skipped \u2014 a skipped live case is a FAILURE, not a pass, and PLATFORM_IT=1 is set by this case's own verify command"
              ],
              "must_not_observe": [
                "any record reworded, reordered, or with whitespace changed \u2014 0 differences permitted",
                "a new line inserted between the four that a verbatim parser would mistake for one of them",
                "an empty stdout or a run that exits 0 having printed nothing",
                "the spawned driver inheriting a non-loopback `VERIFY_ORIGIN_URL`: the wrapper pins `http://127.0.0.1:4111` and aborts before 1 HTTP request if the resolved origin is not loopback, because this case really revokes"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-6",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the new target flags WHEN the revoke driver is pointed at `share-e2e-long` THEN it revokes that document instead of the Sprint-05 fixture, which is what lets the journey's step 10 withdraw its own subject.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs",
      "test_function": "MCP-005 AC-6: the targeted revoke withdraws share-e2e-long over the real wire and restores the corpus",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 AC-6\"",
      "test_tier": "integration",
      "verification_service": "the real Hono platform origin on 127.0.0.1:4111 over POST /mcp against real Postgres, driven as a real spawned subprocess by the bun test wrapper, with the corpus restored by the real pnpm seed:e2e --reset --json",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "MCP-005/the-revoke-driver-can-target-an-arbitrary-document",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real Hono platform origin over POST /mcp against real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the document id stays hardcoded at lines 47-48 and the flags are accepted but unused, so the journey's step 10 still asserts a withdrawal it never causes",
            "the flags default to empty rather than to the Sprint-05 pair, breaking AC-5's byte-identical default run",
            "the targeted revoke is faked by writing is_public = false directly, bypassing the MCP gateway"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded-corpus-v19",
            "action": {
              "actor": "cli",
              "steps": [
                "Spawn the driver as a real subprocess from the bun test wrapper with --document-id 00000000-0000-4000-8000-b00000000012 --token share-e2e-long, VERIFY_ORIGIN_URL PINNED to `http://127.0.0.1:4111` rather than inherited",
                "Read the unshare record and the post-revocation status",
                "Restore the corpus afterwards with pnpm seed:e2e --reset --json"
              ]
            },
            "end_state": {
              "must_observe": [
                "a line `tools/call unshare_document via POST /mcp -> {\"documentId\":\"00000000-0000-4000-8000-b00000000012\",\"isPublic\":false}`",
                "a line `post-revocation GET /article/share-e2e-long -> 404`",
                "a final `revoke-e2e-shared-document: PASS` with exit status 0",
                "the restoring `pnpm seed:e2e --reset --json` runs in a finally-equivalent block and prints `\"ok\": true`, so the corpus is back to 19 documents even when the assertions fail"
              ],
              "must_not_observe": [
                "the driver revoking \u2026b00000000013 while the flags name a different document, which would mean the flags are ignored",
                "a flag parsed but then discarded, leaving the defaults unchanged",
                "an empty document id accepted without an error",
                "the spawned driver inheriting a non-loopback `VERIFY_ORIGIN_URL`: a targeted revoke against production would withdraw 1 real reader's link, so the wrapper aborts before 1 HTTP request unless the resolved origin is loopback"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-7",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the cutover has landed WHEN `--fetch-live` runs THEN it creates a PURPOSE-MADE THROWAWAY on the production platform, shares THAT, fetches the returned URL on the real hostname with an `x-holocron-cache` header and the throwaway's own title in the body, and revokes it on both the success and failure paths.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs",
      "test_function": "MCP-005 AC-7: a throwaway minted after the cutover resolves on the real hostname and is revoked on both exit paths",
      "verify": "PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 AC-7\"",
      "test_tier": "e2e",
      "verification_service": "the production platform origin origin-docs.holocrnlib.com behind CF Access over POST /mcp, plus the live docs.holocrnlib.com Cloudflare zone served by the successor Worker, driven as a real spawned subprocess by the bun test wrapper",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "MCP-005/a-throwaway-link-minted-after-the-cutover-resolves-on-the-real-hostname",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the production platform origin behind CF Access plus the live Cloudflare zone",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "VERIFY_ORIGIN_URL is omitted and the driver silently falls back to http://127.0.0.1:4111, minting into a DIFFERENT database so the live fetch 404s and reports a FALSE cutover failure",
            "the Access service token is not attached to the policy, so the origin answers 403 and the run proceeds to create a document it cannot reach",
            "the check asserts only a 200 and not the throwaway's OWN title, so a cached page or a static shell from any document satisfies it",
            "the revoke is skipped on the failure path, leaving a public link to a test document on the real internet"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "production-origin-behind-access",
            "action": {
              "actor": "cli",
              "steps": [
                "Spawn `node packages/web/scripts/mint-e2e-share-link.mjs --fetch-live` as a real subprocess from the bun test wrapper with VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com, the 1 case in this file permitted to reach production",
                "Run the preflight: HOLO_KEY_MCP present, VERIFY_ORIGIN_URL naming the production origin, and a credentialed read-only probe \u2014 all BEFORE creating anything",
                "POST /mcp tools/call store_document with title sprint-06-cutover-verification-<uuid> and a filler body",
                "POST /mcp tools/call share_document for that new document and read the returned shareUrl",
                "GET that exact URL on https://docs.holocrnlib.com and read status, content type, body and headers",
                "POST /mcp tools/call unshare_document for the throwaway on both the success and the failure path"
              ]
            },
            "end_state": {
              "must_observe": [
                "the live GET returns 200 with a content type beginning text/html",
                "the body contains the throwaway's OWN title sprint-06-cutover-verification-<uuid>, proving it resolved that document and not merely some page",
                "an x-holocron-cache header is present \u2014 the successor stamps it and the incumbent emitted 0 of them, so it is the only reliable discriminator given both emit identical cache-control pairs",
                "a cleanup line `tools/call unshare_document via POST /mcp -> {\"documentId\":\"<doc-uuid>\",\"isPublic\":false}` and a final `mint-e2e-share-link --fetch-live: PASS`",
                "a line stating the accepted residue: 1 unshared throwaway remains, because the platform has 0 delete verbs"
              ],
              "must_not_observe": [
                "0 x-holocron-cache headers on the response, which means the incumbent answered and the cutover has not taken effect",
                "a document the operator wrote being shared \u2014 only the purpose-made throwaway may ever be made public",
                "a run that ends with no cleanup line, leaving a public link circulating",
                "a 403 from the Access probe reported as a 404 or a 502, or any secret value printed"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "Over POST /mcp against real Postgres, the origin in the served description === the origin of the returned shareUrl.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t \"MCP-005 AC-1\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The minted token matches the documented shape, passes both real grammar modules, and carries no chat-client punctuation.",
      "maps_to_ac": "AC-2",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t \"MCP-005 AC-2\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "Unshare then share returns a NEW mcp-<uuid> token, proving the real mint branch ran rather than the idempotent replay.",
      "maps_to_ac": "AC-3",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts -t \"MCP-005 AC-3\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The mint driver prints the no-drift verdict, the shape match, both grammar acceptances, and exits 0.",
      "maps_to_ac": "AC-4",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 AC-4\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "With its target document absent the mint driver dies naming `run: pnpm seed:e2e --reset --json`, never a raw NOT_FOUND. The wrapper case produces the absent target honestly, with `--document-id 00000000-0000-4000-8000-ffffffffffff` against the real origin, so the probe really 404s \u2014 no database was touched to manufacture the condition.",
      "maps_to_ac": "AC-4",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 TC-5\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The default revoke run prints its four records byte-for-byte as Sprint 05 shipped them.",
      "maps_to_ac": "AC-5",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 AC-5\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "The targeted run revokes share-e2e-long and reports its post-revocation 404.",
      "maps_to_ac": "AC-6",
      "verify": "PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 AC-6\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "The live check mints a throwaway, fetches it on the real hostname with x-holocron-cache and its own title, then revokes it.",
      "maps_to_ac": "AC-7",
      "verify": "PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 AC-7\""
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "description": "A real 403 from the production Access policy halts the live run BEFORE anything is created, with the policy-attachment remedy and no speculation about the credential. The wrapper case removes CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET from the spawned environment so the production origin really answers 403, then asserts exit 1, the exact halt line, and 0 `tools/call store_document` lines in stdout.",
      "maps_to_ac": "AC-7",
      "verify": "PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 TC-9\""
    }
  ]
}
-->

## Residue (cycle-3 reviewer, non-blocking MEDIUM — recorded at landing)

Die paths between the throwaway share (`mint-e2e-share-link.mjs:281-286`) and the try (`:405`) — drift detection, shape/grammar failure, malformed share result, node<23.6 grammar-import failure — exit without revoking, leaving the throwaway PUBLIC on production (bounded harm: self-describing junk doc, unguessable UUID; low reachability: drift near-impossible post-MCP-004 single-constant architecture, node downgrade caught by the local gate). Recommendation for EDGE-007 prep / gate step 25: wrap post-share checks so any die revokes first, or at minimum print the throwaway id + manual unshare remedy in those die messages. Full evidence: `.kb-run-sprint/<sprint>/MCP-005/cycle-3.verdict.json`.
