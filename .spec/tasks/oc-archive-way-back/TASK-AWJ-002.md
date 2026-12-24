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

While the archive is paused, an agent that saves, updates, shares, withdraws or delivers, and an operator who revokes a key, are told plainly that the archive is moving and nothing was saved; every read answers as usual.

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
- [ ] Reads and the bound reader answer the same paused and live.
- [ ] A write that loses the race to the pause gets the same message.
- [ ] The next write after resume saves with no restart.
- [ ] holo clients revoke says the key still works when the pause stops it, and the existing write-lock tests pass unchanged.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: admit() refuses writes only when the DOOR_MODE variable is read-only, with a message saying the archive is not live yet; changing it needs a deploy. A write the database aborts is answered SAVE_FAILED by save, update and deliver, and share has no handler for it.

Gap: The way back needs a pause that switches at once, says the archive is moving, and gives the same answer to a write already under way.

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
  THEN:  the caller gets the same moving message, never a success or a generic save failure; nothing of it is stored, and a delivery's staged bytes are cleaned up as for any failed delivery

AC-4: Pause and resume need no deploy
  GIVEN: a running archive
  WHEN:  the control row is set to paused and later cleared
  THEN:  the next write is refused, and after clearing the next write saves, with the Worker never restarted

AC-5: Other refusals keep their meaning
  GIVEN: keys without write scope, an archive in DOOR_MODE read-only that is not paused, and a control row that cannot be read
  WHEN:  a write is tried
  THEN:  a missing scope is still KEY_SCOPE_MISSING, paused or not; the read-only archive still says it is not live yet; with an unreadable control row the write is refused with the unknown-state message and reads still answer

AC-6: A revocation during the pause says it did not happen
  GIVEN: a paused archive with an active key
  WHEN:  the operator runs holo clients revoke for it
  THEN:  the command exits non-zero, prints the moving message and says the key still works, and the key stays active; after the pause the same command revokes it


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
- packages/archive/tests/sprint-01/cli-revoke-paused.test.ts (NEW)
- packages/archive/README.md (MODIFY)

writeProhibited:
- packages/archive/migrations/ — AWJ-001 owns the control table and the fence.
- packages/archive/wrangler.jsonc — The pause is a row, not a variable; DOOR_MODE stays as it is.
- packages/archive/src/door/public-reader.ts — Reading shared links must not learn about the pause.
- packages/platform/src/cutover/ — The agent door's pause belongs to mcp-planner's part.
- packages/platform/src/cli/holo.ts — AWJ-003 edits it at the same time.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Keep the scope check first, as admission.ts explains.
- Test against the real Worker with real local D1 and R2.
- Pass the commit hooks and commit the work.

Ask First:
- Changing the code or a word of the messages in context.x-interface: the agent door says the same sentence.
- Letting a key revocation through during the pause.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/archive/src/door/archive-state.ts (NEW): Reads the control row and recognises the fence's abort
- packages/archive/src/door/admission.ts (MODIFY): Adds the pause to the one decision
- packages/archive/src/door/endpoint.ts (MODIFY): Gives the decision the pause state for write calls
- packages/archive/src/door/errors.ts (MODIFY): Only if the shared refusal belongs there
- packages/archive/src/door/tools/documents.ts (MODIFY): A fenced save or update answers the moving message
- packages/archive/src/door/tools/share.ts (MODIFY): A fenced share or withdrawal answers it
- packages/archive/src/door/tools/deliver.ts (MODIFY): A fenced delivery answers it and still cleans up
- packages/platform/src/cli/commands/clients.ts (MODIFY): A fenced revocation says the key still works
- packages/archive/tests/workerd/moving-pause.test.ts (NEW): Pause, race, resume and reads on the real Worker
- packages/archive/tests/sprint-01/cli-revoke-paused.test.ts (NEW): The operator's revoke during and after the pause
- packages/archive/README.md (MODIFY): What a caller sees while paused

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/archive/src/door/admission.ts [PRIMARY PATTERN]
   - Focus: The one decision and the read-only branch to extend
2. packages/archive/src/door/endpoint.ts
   - Lines: 150-290
   - Focus: Where each handler, alias and reserved name asks for admission
3. packages/archive/src/door/tools/deliver.ts
   - Lines: 222-250, 455-475
   - Focus: How a failed commit is reported and its staged bytes collected
4. packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts
   - Focus: How the write lock is proved over the whole catalog in workerd
5. packages/platform/src/cli/commands/clients.ts
   - Lines: 478-545
   - Focus: What revoke prints and how it runs SQL

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The agent door on the old system and its message (mcp-planner).
- Commands that pause and resume (AWJ-003).
- Who is the serving side after the way back (the migration runner).
- Pausing background embedding or cleanup, which change nothing the journal keeps.
- Pausing key issue and import.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- Every write tool and alias is refused while paused, chosen by readOnlyHint.
- No read path depends on the pause state.
- A fenced write never answers success or SAVE_FAILED.
- Scope and read-only refusals are unchanged.
- A stopped revocation is never printed as revoked.

Should check:
- The message matches context.x-interface word for word.
- A fenced delivery leaves no committed row and its staged bytes are collected.
- Read calls make no extra query.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** AWJ-001 (the archive_control row it reads and the ARCHIVE_PAUSED abort it turns into the moving message)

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
      "packages/archive/tests/sprint-01/cli-revoke-paused.test.ts (NEW)",
      "packages/archive/README.md (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/migrations/ (AWJ-001 owns the control table and the fence.)",
      "packages/archive/wrangler.jsonc (The pause is a row, not a variable; DOOR_MODE stays as it is.)",
      "packages/archive/src/door/public-reader.ts (Reading shared links must not learn about the pause.)",
      "packages/platform/src/cutover/ (The agent door's pause belongs to mcp-planner's part.)",
      "packages/platform/src/cli/holo.ts (AWJ-003 edits it at the same time.)"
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
      "description": "A write stopped by the database fence after admission answers the same moving message and stores nothing.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The door reads the pause from archive_control at call time, so pausing and resuming need no deploy or restart.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "Scope refusals come first, the DOOR_MODE lock keeps its own wording, and a door that cannot read the pause refuses writes and still serves reads.",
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
    "packages/archive/README.md"
  ],
  "task_id": "AWJ-002",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
