================================================================================
TASK: LNW-002 - Say plainly that an existing client holds the name when a key issue is refused
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P2
POINTS:     1
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-library-names-writer
> Effort: 0 (One refusal sentence in one function changes; the SQL that protects the existing client stays as it is, and a local CLI test checks the result at once.)
> Covers: UC-CLIENT-01/AC-6

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

An operator who issues a key under a name in use reads that an existing client holds that name and was not changed.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never change the existing client's row on a refused issue: its key hash, hint, scopes, creation date and revocation state stay as they were.
- Never print, log or store the secret generated for a refused issue.
- Never change the issue statement's guard. Only an active name is refused; a revoked name can still be issued again.
- Never issue or revoke a key on a deployed archive in this task.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] The refusal names the existing client, says it was not changed and that no new secret was created, prints no secret and exits non-zero.
- [ ] The existing client's row is identical before and after the refusal.
- [ ] Issuing a revoked client's name again still works as it does today.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: An active name is already refused with exit 1, no secret and no change to the row. The message is `<name> is already issued and active — no new secret was created. Revoke it first to re-issue.`

Gap: The message does not say that an existing client holds the name or that it was not changed.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: A name in use is refused in plain words [PRIMARY]
  GIVEN: An archive with an active client `tablet-reader` holding archive:read
  WHEN:  The operator runs `holo clients issue tablet-reader` again, with the same scopes and then with different ones
  THEN:  Each run exits non-zero and says on stderr that `tablet-reader` is already issued to an existing client, that this client was not changed, that no new secret was created, and what the operator can do next; stdout has no `secret:` line

AC-2: The existing client is untouched
  GIVEN: The same archive, with the client's whole row recorded
  WHEN:  The refused issues run and the row is read again
  THEN:  There is still one `tablet-reader` row and every column equals the recorded value

AC-3: A revoked name can be issued again
  GIVEN: The operator has revoked `tablet-reader`
  WHEN:  The operator runs `holo clients issue tablet-reader --scopes archive:read`
  THEN:  The issue succeeds, prints one new secret, and `tablet-reader` is active again as the same client


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/cli/commands/clients.ts (MODIFY)
- packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts (MODIFY)

writeProhibited:
- packages/archive/src/** — The door does not issue keys, and LNW-001 is changing it.
- packages/archive/migrations/** — No schema change is needed.
- packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts — It already protects re-issue after a revoke and should pass unchanged.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Test through the real `bin/holo` against a run-scoped local archive.
- Keep the words `already issued` and the client's name in the refusal; an existing test looks for both.
- Keep secrets out of test output and evidence.

Ask First:
- Any change to what the issue, revoke or import-legacy commands do.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/cli/commands/clients.ts (MODIFY): The plainer refusal.
- packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts (MODIFY): Cover for the new words and the whole unchanged row, in the CLI lane that already runs it.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/cli/commands/clients.ts [PRIMARY PATTERN]
   - Lines: 319-361
   - Focus: issue(): the guarded insert, the rowless answer that means refused, and today's message.
2. packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts
   - Lines: 128-222
   - Focus: Step 4 already issues an active name twice and checks the refusal and the stored hash.
3. packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts
   - Focus: The re-issue behavior that must stay as it is.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- How import-legacy answers a name that exists.
- The KEY_REVOKED hint in packages/archive/src/door/auth.ts that suggests a command the CLI refuses (docs/code-quality/known-problems.md).
- Issuing the check's keys on the preview archive.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- The message is plain English, names the client and says it was not changed.
- The whole existing row is compared before and after, including a refused issue that asks for different scopes.
- No secret appears on stdout, on stderr or in evidence after a refusal.
- The issue statement's SQL is unchanged.

Should check:
- cli-reissue-after-revoke.test.ts passes unchanged.
- The comment at the top of clients.ts still describes the refusal correctly.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "port:8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/cli/commands/clients.ts (MODIFY)",
      "packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/src/** (The door does not issue keys, and LNW-001 is changing it.)",
      "packages/archive/migrations/** (No schema change is needed.)",
      "packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts (It already protects re-issue after a revoke and should pass unchanged.)"
    ]
  },
  "requirements": [
    {
      "description": "`holo clients issue <name>` for a name an active client holds exits non-zero with a plain reason that names the existing client and says it already holds the name, that it was not changed and that no new secret was created, and tells the operator to choose another name or revoke that client first. No secret is printed.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "A refused issue leaves the existing client's row unchanged in every column, whatever scopes the refused command asked for, and creates no second row.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "Issuing a revoked client's own name again keeps working as it does today: one new secret is printed and the same client becomes active again.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/cli/commands/clients.ts",
    "packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts"
  ],
  "task_id": "LNW-002",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "f8d7099c615588e9b02f9257d9eb6824028ebd7d",
  "task": "LNW-002",
  "test_summary": {
    "changed_files": [
      "packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts",
      "packages/platform/src/cli/commands/clients.ts"
    ],
    "risks": [
      "Before implementation, pnpm test:cli --silent packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts exited 1 before discovery because Vitest parsed the path as the flag value. With --silent=true, 1/1 failed on the old refusal as expected. The new text passed.",
      "Initial pnpm biome check packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts reported one formatting error. Biome formatted the test before commit.",
      "pnpm tsc --noEmit exited 2 on both clean 3608c6e90 and the candidate. Both reported only TS2345 URL type mismatches at packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts:785-786.",
      "pnpm test:cli --reporter=verbose --silent and the same command with NODE_COMPILE_CACHE each exited 1 with 9/10 passing. cli-revoke-propagation-bound.test.ts:191 saw UND_ERR_SOCKET. Its isolated run (pnpm test:cli packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts --reporter=verbose --silent) failed 1/1 on both the candidate and an archive of 3608c6e90. It later passed with default settings.",
      "pnpm test:cli --reporter=verbose --silent --execArgv=\"--import=data:text/javascript,import u from 'file://$PWD/node_modules/undici/index.js';u.setGlobalDispatcher(new u.Agent({pipelining:0}))\" exited 1 with 9/10 passing. cli-client-access-journey.test.ts:332 received 401 instead of 200 once. It passed in isolation and on the subsequent default run.",
      "pnpm test:cli --reporter=verbose --silent in a private TMPDIR exited 1 with 9 passed and 1 skipped. Port 8791 was occupied during cli-revoke-one-alone setup. Its isolated rerun passed. All ten CLI tests passed across runs, with no single clean full run.",
      "pnpm test:unit --maxWorkers=1 --reporter=dot --silent exited 0 with 811 passed and 31 skipped across 113 passed and 5 skipped files. Skips are not counted as passes.",
      "The sprint session has no mounted Ship Commander check or handoff tool and the root package declares no build script. The relevant project checks ran directly. Independent review of this commit remains with the sprint driver. No deployment or remote archive access.",
      "The Cloudflare storage-growth guide was unavailable locally and the sprint role disallowed MCP resource listing. No production query, schema, Worker or binding changed. The full-row read is confined to the one-client local fixture."
    ],
    "summary": "LNW-002 names the existing client, confirms it was unchanged and no new secret was created, and suggests choosing another name or revoking that client first. Only the CLI refusal text changed. The real CLI test checks both streams and all eight D1 columns for identical and different scopes.",
    "tests": [
      {
        "command": "pnpm test:cli packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts --reporter=verbose --silent",
        "output": "2 files, 2 passed with default HTTP settings in a private TMPDIR. Local D1 refused matching and different scopes. The unchanged reissue test admitted the new key (200) and rejected the old one (KEY_UNKNOWN).",
        "result": "pass"
      },
      {
        "command": "node --experimental-strip-types --input-type=module -",
        "output": "Inline bin/holo and local D1 check for tablet-reader. Both refusals exited 1 with empty stdout, no secret on stderr and one unchanged eight-column row. Reissuing archive:read after revocation printed one distinct new secret and preserved the active client ID.",
        "result": "pass"
      },
      {
        "command": "pnpm test:cli packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts --reporter=verbose --silent",
        "output": "1 passed in a private TMPDIR with port 8791 free. Only the revoked client's row changed.",
        "result": "pass"
      },
      {
        "command": "pnpm test:cli packages/archive/tests/sprint-01/cli-client-access-journey.test.ts --reporter=verbose --silent --execArgv=\"--import=data:text/javascript,import u from 'file://$PWD/node_modules/undici/index.js';u.setGlobalDispatcher(new u.Agent({pipelining:0}))\"",
        "output": "1 passed in a private TMPDIR with fresh local HTTP connections.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck",
        "output": "tsgo --noEmit exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/platform typecheck",
        "output": "tsgo --noEmit -p tsconfig.src.json exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm biome check packages/platform/src/cli/commands/clients.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts",
        "output": "2 files checked, no fixes or diagnostics.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run lint",
        "output": "Exit 0. Checked 1,833 files with 739 warnings and 219 informational diagnostics.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run fallow:boundaries",
        "output": "Exit 0. No issues found. Fallow excluded three out-of-root e2e-web entry points.",
        "result": "pass"
      },
      {
        "command": "git diff --check 3608c6e90 HEAD",
        "output": "Exit 0. Only the two allowed files changed. A byte comparison also confirmed unchanged CLI code outside the refusal argument, including the guarded SQL.",
        "result": "pass"
      },
      {
        "command": "python3 -",
        "output": "Checked six local CLI evidence JSON files for raw keys. None found. Refusal evidence showed exit 1 and zero secret lines. The revoked key returned 401 KEY_REVOKED in 48 ms and the other client returned 200.",
        "result": "pass"
      }
    ]
  }
}
```
