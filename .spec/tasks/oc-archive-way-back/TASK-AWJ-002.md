================================================================================
TASK: AWJ-002 - Refuse every archive write with one plain moving message while reads keep answering
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     5
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-archive-way-back
> Effort: 2 (The rule gives 1 (several files, checked locally, with the database fence already in place); rated 2 because the decision sits in front of every tool call and an error there would block reads.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

While the archive is paused, an agent that saves, updates, shares, withdraws, delivers or asks for research, and an operator who revokes a key, are told plainly that the archive is moving and nothing was saved; every read answers as usual.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never refuse a read because of the pause, or because the pause state cannot be read.
- Never report success for a write the fence stopped.
- Never decide by a list of tool names: use the catalog's readOnlyHint.
- Never add a second admission gate: extend the one decision.
- Never reuse the "not live yet" wording for the pause.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Each write tool and alias is refused with the exact message while paused, and stores nothing.
- [ ] Reads, the tool list and the bound reader answer the same paused and live.
- [ ] A write that loses the race to the pause gets the same message, and its staged bytes are collected.
- [ ] The next write after resume saves with no restart.
- [ ] Scope, reserved-name and DOOR_MODE refusals are unchanged, and cfw007-write-lock.e2e.test.ts passes unedited.
- [ ] holo clients revoke says the key still works when the pause stops it, and revokes it after the resume.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The control table and the database fence are on main (migration 0004), and so are holo archive pause and resume. The door does not know about them: admit() refuses writes only when the DOOR_MODE variable is read-only, and says the archive is not live yet. A write the fence aborts comes back as SAVE_FAILED from save and deliver and UPDATE_FAILED from update, while share and withdraw do not catch it, so the caller gets a raw error with no code. A stopped holo clients revoke prints the first line of Wrangler's error, which does not mention the pause.

Gap: An agent writing to a paused archive is told to retry or that the database failed, not that the archive is moving, and the operator is not told that the key he revoked still works.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Every write gets the moving message [PRIMARY]
  GIVEN: a paused archive and a key that may write
  WHEN:  each tool the catalog marks as a write is called, by its name and by its aliases
  THEN:  each is refused with code ARCHIVE_READ_ONLY and the exact message in context.x-interface, and no document, file, link, request or journal row is created

AC-2: Reads never pause
  GIVEN: a paused archive with documents, a live link and a withdrawn link
  WHEN:  every read tool is called, the tools are listed, keys are checked, and the bound reader opens both links
  THEN:  all answer exactly as they do when the archive is live

AC-3: A write caught halfway tells the truth
  GIVEN: a save, update, share, withdrawal or figure delivery that was admitted just before the pause
  WHEN:  the pause lands before it commits
  THEN:  the caller gets the same code, message and action, never a success, an unnamed error, SAVE_FAILED or UPDATE_FAILED; nothing of it is stored, and a delivery's staged bytes are cleaned up as for any failed delivery

AC-4: Pause and resume need no deploy
  GIVEN: a running archive, first with no control row and then with one
  WHEN:  the operator pauses it with holo archive pause and later runs holo archive resume
  THEN:  writes save before the pause, the next write after the pause is refused, and the next write after the resume saves, with the Worker never restarted

AC-5: Other refusals keep their meaning
  GIVEN: keys without the needed scope, an archive in DOOR_MODE read-only that is not paused, and an archive whose control table cannot be read
  WHEN:  a write is tried
  THEN:  a missing scope is still KEY_SCOPE_MISSING, paused or not; the read-only archive still says it is not live yet; delete_document still answers TOOL_UNAVAILABLE; with an unreadable control table the write is refused with the unknown-state message and reads still answer

AC-6: A revocation during the pause says it did not happen
  GIVEN: a paused archive with an active key
  WHEN:  the operator runs holo clients revoke for it
  THEN:  the command exits 1, prints the moving message and says the key still works, prints no revoked line, and the key still opens the door; after the resume the same command revokes it


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/archive/src/door/archive-state.ts (NEW)
- packages/archive/src/door/admission.ts (MODIFY)
- packages/archive/src/door/endpoint.ts (MODIFY)
- packages/archive/src/door/errors.ts (MODIFY)
- packages/archive/src/door/tools/documents.ts (MODIFY)
- packages/archive/src/door/tools/share.ts (MODIFY)
- packages/archive/src/door/tools/deliver.ts (MODIFY)
- packages/platform/src/cli/commands/clients.ts (MODIFY)
- packages/archive/tests/workerd/moving-pause.test.ts (NEW)
- packages/archive/tests/sprint-01/cli-revoke-journal.test.ts (MODIFY)
- packages/archive/README.md (MODIFY)

writeProhibited:
- packages/archive/migrations/ — 0004_way_back_journal.sql is landed and holds the control table and the fence. Migrations are forward-only.
- packages/archive/wrangler.jsonc — The pause is a row, not a variable; DOOR_MODE stays as it is.
- packages/archive/src/door/public-reader.ts — Reading shared links must not learn about the pause.
- packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts — It holds the DOOR_MODE lock's behaviour and must pass as it is.
- packages/platform/src/way-back/ — The old system's pause and its wording are landed.
- packages/platform/src/migrate/archive-journal.ts — The pause, resume and collect commands are landed and only used here.
- packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts — It proves the handlers still work on a database without migration 0004 and must pass as it is.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Keep the scope check first, as admission.ts explains.
- Keep admit() free of I/O: hand it the pause state.
- Test against the real Worker with real local D1 and R2.
- Pass the commit hooks and commit the work.

Ask First:
- Changing the code or a word of the messages in context.x-interface: the old system's doors already say the same sentences.
- Letting a key revocation through during the pause.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/archive/src/door/archive-state.ts (NEW): Reads the control row and recognises the fence's abort
- packages/archive/src/door/admission.ts (MODIFY): Adds the pause to the one decision
- packages/archive/src/door/endpoint.ts (MODIFY): Gives the decision the pause state for write calls
- packages/archive/src/door/errors.ts (MODIFY): Only if the shared refusal fits best there; otherwise leave it alone
- packages/archive/src/door/tools/documents.ts (MODIFY): A fenced save or update answers the moving message
- packages/archive/src/door/tools/share.ts (MODIFY): A fenced share or withdrawal answers it
- packages/archive/src/door/tools/deliver.ts (MODIFY): A fenced delivery answers it and still cleans up
- packages/platform/src/cli/commands/clients.ts (MODIFY): A fenced revocation says the key still works
- packages/archive/tests/workerd/moving-pause.test.ts (NEW): Pause, race, resume and reads on the real Worker
- packages/archive/tests/sprint-01/cli-revoke-journal.test.ts (MODIFY): The operator's revoke during and after the pause; its one assertion on the old raw Wrangler text changes to the new message
- packages/archive/README.md (MODIFY): What a caller and the operator see while paused, added to the existing pause section

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/archive/src/door/admission.ts [PRIMARY PATTERN]
   - Focus: The one decision and the read-only branch to extend
2. packages/archive/src/door/endpoint.ts
   - Lines: 200-275
   - Focus: Where each handler, alias and the reserved name asks for admission
3. packages/archive/src/door/tools/deliver.ts
   - Lines: 229-250, 460-471
   - Focus: How a failed commit is reported and its staged bytes collected
4. packages/platform/src/cli/commands/clients.ts
   - Lines: 477-543, 796-857
   - Focus: What revoke prints, and how executeSql keeps only the first line of Wrangler's failure, which drops the abort text
5. packages/archive/tests/workerd/mutation-journal.test.ts
   - Focus: Calling the Worker with real local D1 and R2 in workerd, and preparing a delivery before the pause

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The old system's doors and their message: landed in packages/platform/src/way-back/old-system-pause.ts.
- The commands that pause, resume and collect: landed as holo archive.
- Who is the serving side after the way back (the migration runner's tasks).
- Fencing a research request that was admitted just before the pause: requests are not journaled in this outcome.
- Pausing background embedding or cleanup, which change nothing the journal keeps.
- Pausing key issue and import.
- Deploying the Worker to any Cloudflare environment.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- Every write tool and alias is refused while paused, chosen by readOnlyHint.
- No read path depends on the pause state.
- A fenced write never answers success, SAVE_FAILED, UPDATE_FAILED or an unnamed error.
- Scope, reserved-name and read-only refusals are unchanged.
- A stopped revocation is never printed as revoked.

Should check:
- The code, message and action match context.x-interface and archiveRefusal word for word.
- A fenced delivery leaves no committed row and its staged bytes are collected.
- Read calls make no extra query, and the save and update handlers do not read archive_control themselves.
- Only the one named assertion changed in cli-revoke-journal.test.ts, apart from added cases.
- A failure other than the pause still answers SAVE_FAILED or UPDATE_FAILED, and other Wrangler failures print as before.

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
    "packages/archive local wrangler dev port 8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/archive/src/door/archive-state.ts (NEW)",
      "packages/archive/src/door/admission.ts (MODIFY)",
      "packages/archive/src/door/endpoint.ts (MODIFY)",
      "packages/archive/src/door/errors.ts (MODIFY)",
      "packages/archive/src/door/tools/documents.ts (MODIFY)",
      "packages/archive/src/door/tools/share.ts (MODIFY)",
      "packages/archive/src/door/tools/deliver.ts (MODIFY)",
      "packages/platform/src/cli/commands/clients.ts (MODIFY)",
      "packages/archive/tests/workerd/moving-pause.test.ts (NEW)",
      "packages/archive/tests/sprint-01/cli-revoke-journal.test.ts (MODIFY)",
      "packages/archive/README.md (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/migrations/ (0004_way_back_journal.sql is landed and holds the control table and the fence. Migrations are forward-only.)",
      "packages/archive/wrangler.jsonc (The pause is a row, not a variable; DOOR_MODE stays as it is.)",
      "packages/archive/src/door/public-reader.ts (Reading shared links must not learn about the pause.)",
      "packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts (It holds the DOOR_MODE lock's behaviour and must pass as it is.)",
      "packages/platform/src/way-back/ (The old system's pause and its wording are landed.)",
      "packages/platform/src/migrate/archive-journal.ts (The pause, resume and collect commands are landed and only used here.)",
      "packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts (It proves the handlers still work on a database without migration 0004 and must pass as it is.)"
    ]
  },
  "requirements": [
    {
      "description": "Every catalog row with readOnlyHint false, and its aliases, answers ARCHIVE_READ_ONLY with the one moving message while paused and changes nothing.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "The pause never refuses or changes a read tool, tools/list, a key check or the PublicReader entrypoint.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "A save, update, share, withdrawal or delivery stopped by the database fence after admission answers the same moving message, stores nothing, and has its staged bytes collected.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The door reads the pause from archive_control on each write call, treating no row as live, so pausing and resuming need no deploy or restart.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "Scope refusals come first, the reserved name and the DOOR_MODE lock keep their own answers, and a door that cannot read the pause refuses writes and still serves reads.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "holo clients revoke during the pause changes nothing, exits non-zero and says the key is still active.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/archive/src/door/admission.ts",
    "packages/archive/src/door/endpoint.ts",
    "packages/archive/src/door/errors.ts",
    "packages/archive/src/door/tools/documents.ts",
    "packages/archive/src/door/tools/share.ts",
    "packages/archive/src/door/tools/deliver.ts",
    "packages/platform/src/cli/commands/clients.ts",
    "packages/archive/tests/sprint-01/cli-revoke-journal.test.ts",
    "packages/archive/README.md"
  ],
  "task_id": "AWJ-002",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "420ee6deb38216f1283100accbbc38eebbdfff8c",
  "task": "AWJ-002",
  "test_summary": {
    "changed_files": [
      "packages/archive/README.md",
      "packages/archive/src/door/admission.ts",
      "packages/archive/src/door/archive-state.ts",
      "packages/archive/src/door/endpoint.ts",
      "packages/archive/src/door/tools/deliver.ts",
      "packages/archive/src/door/tools/documents.ts",
      "packages/archive/src/door/tools/share.ts",
      "packages/archive/tests/sprint-01/cli-revoke-journal.test.ts",
      "packages/archive/tests/workerd/moving-pause.test.ts",
      "packages/platform/src/cli/commands/clients.ts"
    ],
    "risks": [
      "Run terms exclude live access. The preview Vectorize index and remote Wrangler error wording remain unverified. Migration 0004 must precede rollout.",
      "The Cloudflare operations guides were absent locally and the sprint hook blocked MCP resource listing. Evidence uses the supplied OPS rules. No mounted Ship Commander check was available. Independent review of this SHA remains with the sprint driver."
    ],
    "summary": "AWJ-002 extends the single admission decision with a fresh D1 lookup for catalog writes only. Scope and reserved denials stay first. A pause or unreadable state takes precedence over DOOR_MODE. Late journal aborts return the same moving refusal after delivery cleanup. A fenced revoke exits 1 and says the key still works. RED reproduced eight Worker failures and two CLI failures, including raw share errors, SAVE_FAILED, UPDATE_FAILED and truncated Wrangler output. Fixed the test type errors and supplied cached Fallow 3.20.0 to the normal hooks. An earlier CLI run had one ECONNRESET after revoke. All 13 passed in isolation on the final commit. No deployment or live account access.",
    "tests": [
      {
        "command": "pnpm -C packages/archive exec vitest run --config vitest.workers.config.ts tests/workerd/moving-pause.test.ts",
        "output": "10 passed on local D1 and R2, including all five commit races and confirmed figure collection.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run --config vitest.workers.config.ts",
        "output": "24 passed across 6 files, including unchanged CFW-007, journal and bound reader tests.",
        "result": "pass"
      },
      {
        "command": "pnpm test:cli",
        "output": "13 passed across 8 files. Pause, resume and revocation verified on one running Wrangler server.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm test:integration packages/platform/tests/integration/archive-journal/",
        "output": "5 passed across 2 files.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts tests/sprint-01/door-documents.test.ts tests/sprint-01/door-share.test.ts tests/sprint-01/door-deliver-retry.test.ts",
        "output": "8 passed across 4 files.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-MIGRATION",
        "output": "3 local migration cases passed, including saves and updates before and after 0004. One remote index case excluded.",
        "result": "pass"
      },
      {
        "command": "TMPDIR=\"$(realpath \"$TMPDIR\")\" pnpm test:unit",
        "output": "820 passed, 31 skipped.",
        "result": "pass"
      },
      {
        "command": "pnpm typecheck && pnpm -C packages/platform typecheck && pnpm fallow:boundaries",
        "output": "Exit 0. Both typechecks passed and Fallow found no boundary violations.",
        "result": "pass"
      },
      {
        "command": "pnpm run lint on clean git archive exports of 694796e7b and HEAD",
        "output": "Exit 0. Biome ignored the nested worktree directly. The verified candidate export checked 1,875 files with 737 warnings versus 739 on baseline, no errors.",
        "result": "pass"
      },
      {
        "command": "pnpm biome check --error-on-warnings $(git diff --name-only 694796e7b..HEAD -- '*.ts')",
        "output": "9 files passed without warnings.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec tsx --eval (local D1 EXPLAIN QUERY PLAN and metadata for readArchiveState SQL)",
        "output": "OPS-02/10/12. Admission adds one INTEGER PRIMARY KEY lookup per write, previously zero. Reads add none. D1 reported one row read and zero written for each of live, paused and resumed.",
        "result": "pass"
      },
      {
        "command": "bun -e (compare both archiveRefusal results against the platform with deepStrictEqual)",
        "output": "OPS-17. Both codes, messages and actions matched.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec wrangler deploy --dry-run",
        "output": "Wrangler 4.127.1 exited 0, 232.65 KiB gzip. Dry run only.",
        "result": "pass"
      },
      {
        "command": "git diff --check 694796e7b..HEAD && git status --porcelain=v1",
        "output": "Exit 0. Clean worktree and only 10 approved paths changed.",
        "result": "pass"
      }
    ]
  }
}
```
