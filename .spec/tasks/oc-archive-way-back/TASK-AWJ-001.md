================================================================================
TASK: AWJ-001 - Record every acknowledged archive change in a journal, with a pause the database enforces
================================================================================

TASK_TYPE:  MIGRATION
PRIORITY:   P0
POINTS:     5
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-archive-way-back
> Effort: 3 (The migration puts triggers on every document save, share and key revocation, so a wrong one either blocks all saves or silently loses a change the way back must return.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

From this migration on, each committed document save or update, figure file, share, withdrawal and key revocation leaves exactly one journal row in the same transaction, and a paused archive cannot commit any of them.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never insert, change or delete a journal row outside the triggers, in code or in a test.
- Never insert a row from the migration: production is read-only and may gain only tables, indexes and triggers.
- Never drop, rename or retype anything.
- Never let last_used_at stamps or background work reach the journal.
- Never print a key hash or a whole share token.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Each kind of change, made through a real tool or command, leaves one row with the agreed fields.
- [ ] Refused, rolled-back, repeated and no-change calls leave none.
- [ ] A paused archive aborts every journaled change and still reads.
- [ ] A document at the size limit saves and updates.
- [ ] The two tests that list the migrations know the fourth, and the archive lanes pass.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The archive has three migrations and no record of what changed after a given moment. The door tools write D1 in batches, sharing is a single UPDATE, and holo clients revoke writes D1 directly through wrangler without passing the door. Nothing stops a write that was admitted just before a pause.

Gap: The way back needs every acknowledged change, including the ones made outside the door, and a pause after which no change can land.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Each real change leaves one matching row [PRIMARY]
  GIVEN: a migrated archive and a client key that may read and write
  WHEN:  a document is saved, its text updated, its title alone updated, it is shared and then withdrawn, a document with a figure is delivered through research_deliver, and a key is revoked with holo clients revoke
  THEN:  the journal holds, in commit order, exactly one row for each change and one for each figure, with the class, op, subject and payload in context.x-interface; the withdraw row names the token that had been live

AC-2: Nothing else leaves a row
  GIVEN: the same archive
  WHEN:  a call is refused, a write batch rolls back, an identical delivery is retried, an update or a second share changes nothing, a key is only used, a key is issued or reissued, or the embedding and cleanup cron runs
  THEN:  the journal gains no row, and its numbers have no gap

AC-3: A paused archive cannot commit a journaled change
  GIVEN: an archive whose control row says paused
  WHEN:  a statement tries to save, update, share, withdraw, deliver or revoke, including one inside a batch prepared before the pause
  THEN:  the database aborts it with ARCHIVE_PAUSED, the whole batch leaves nothing behind, and reads and last-used stamps still work; once the pause is cleared the same change commits and is journaled

AC-4: The largest legal document still saves
  GIVEN: a document at the door's size limit
  WHEN:  it is saved and then updated
  THEN:  both succeed as they did before the migration, and each leaves a journal row that holds no document text

AC-5: The migration only adds
  GIVEN: an archive already holding documents, figures, links and keys
  WHEN:  the migration is applied, and applied again
  THEN:  existing rows are unchanged, no row is inserted in any archive table, the second run has nothing to apply, and the forward-only check passes


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/archive/migrations/0004_way_back_journal.sql (NEW)
- packages/archive/tests/workerd/mutation-journal.test.ts (NEW)
- packages/archive/tests/sprint-01/cli-revoke-journal.test.ts (NEW)
- packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts (MODIFY)
- packages/platform/tests/unit/migrate-d1-resume-identity.test.ts (MODIFY)
- packages/archive/README.md (MODIFY)

writeProhibited:
- packages/archive/migrations/0001_door_v1.sql — Applied migrations never change; the same holds for 0002 and 0003.
- packages/archive/src/ — The triggers do the recording. The door's answer while paused is AWJ-002.
- packages/platform/src/ — The operator's commands are AWJ-003; the loader stays as it is.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Follow docs/code-quality/profile.md: migrations live in packages/archive/migrations/.
- Drive changes through the real tools and holo clients revoke, on real local D1 and R2.
- Pass the commit hooks and commit the work.

Ask First:
- Changing any table, column, class, op, payload field or abort text in context.x-interface: AWJ-002, AWJ-003 and three other planners build on it.
- Recording a class of change that is not listed there.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/archive/migrations/0004_way_back_journal.sql (NEW): The journal, the control table, the recording triggers and the pause triggers
- packages/archive/tests/workerd/mutation-journal.test.ts (NEW): Real door writes against real local D1 and R2
- packages/archive/tests/sprint-01/cli-revoke-journal.test.ts (NEW): holo clients revoke leaves its row, and is stopped by the pause
- packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts (MODIFY): Lists the fourth migration
- packages/platform/tests/unit/migrate-d1-resume-identity.test.ts (MODIFY): Runs the loader over the schema that has the triggers
- packages/archive/README.md (MODIFY): Says what the journal and the control row mean

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/archive/migrations/0002_delivery_staging.sql [PRIMARY PATTERN]
   - Focus: The existing trigger that aborts a delivery batch: the pattern for the pause triggers
2. packages/archive/migrations/0001_door_v1.sql
   - Focus: documents, document_assets, file_objects and client_keys, and the passages triggers
3. packages/archive/src/door/tools/delivery-cleanup.ts
   - Lines: 294-420
   - Focus: The delivery batch inserts the file row before its document_assets row, so a trigger can read the hash and size
4. packages/archive/src/door/tools/share.ts
   - Lines: 52-80
   - Focus: A withdrawal clears the token in the same statement, so the row must take the old value
5. packages/platform/src/cli/commands/clients.ts
   - Lines: 320-545
   - Focus: Revoke and issue write D1 directly through wrangler, past the door

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Research requests, delivery bookkeeping and chat changes: out of this outcome.
- Issued and imported keys: the outcome keeps revocations only.
- The moving message a caller reads (AWJ-002) and the operator commands (AWJ-003).
- Pruning the journal.
- Applying the migration to any Cloudflare archive.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- Every path that changes a journaled column is recorded, including holo clients revoke.
- The withdraw row carries the old token and the revoke row the key's stored hash.
- No journaled change commits while paused.
- The migration inserts no row and only adds.
- No test or code inserts a journal row directly.

Should check:
- No-change updates and repeated shares leave no row.
- A document at the size limit still saves.
- The names in context.x-interface are used exactly.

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
      "packages/archive/migrations/0004_way_back_journal.sql (NEW)",
      "packages/archive/tests/workerd/mutation-journal.test.ts (NEW)",
      "packages/archive/tests/sprint-01/cli-revoke-journal.test.ts (NEW)",
      "packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts (MODIFY)",
      "packages/platform/tests/unit/migrate-d1-resume-identity.test.ts (MODIFY)",
      "packages/archive/README.md (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/migrations/0001_door_v1.sql (Applied migrations never change; the same holds for 0002 and 0003.)",
      "packages/archive/src/ (The triggers do the recording. The door's answer while paused is AWJ-002.)",
      "packages/platform/src/ (The operator's commands are AWJ-003; the loader stays as it is.)"
    ]
  },
  "requirements": [
    {
      "description": "Every committed content, asset, share and client-key change writes exactly one mutation_journal row in its own transaction, whichever path made it, including holo clients revoke, which never passes through the door.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "Refused, rolled-back, repeated and no-change calls, key use, key issue and background work write no journal row, and seq stays contiguous.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "While archive_control.paused_at is set, D1 aborts every statement that would make a journaled change, so nothing already admitted can land after the pause.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "Journaling does not lower the size of document the door accepts, and the journal never holds document text or file bytes.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "Migration 0004 is forward-only, inserts no row and leaves existing rows unchanged.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts",
    "packages/platform/tests/unit/migrate-d1-resume-identity.test.ts",
    "packages/archive/README.md"
  ],
  "task_id": "AWJ-001",
  "task_type": "MIGRATION",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "6b64e2f2cf18c7c6d890c223fd8b307561c606e2",
  "task": "AWJ-001",
  "test_summary": {
    "changed_files": [
      "packages/archive/README.md",
      "packages/archive/migrations/0004_way_back_journal.sql",
      "packages/archive/tests/sprint-01/cli-revoke-journal.test.ts",
      "packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts",
      "packages/archive/tests/workerd/mutation-journal.test.ts",
      "packages/platform/tests/unit/migrate-d1-resume-identity.test.ts"
    ],
    "risks": [
      "Root lint initially failed only on the ignored driver file consumed/cycle-1.report.json. I preserved that report and reran the same command successfully on all 15,583 tracked files exported from the verified candidate index.",
      "Verification was local. Hosted D1 remains unverified. Local workerd has a lower row limit than the door, so the full-size test uses the real handlers on SQLite. No remote database access, deployment, push or merge."
    ],
    "summary": "Migration 0004 journals committed archive changes and enforces the write pause in D1. For F-1, I reproduced Wrangler 4.127.1 merging the last three triggers and ledger insert. The new regression test failed with 6 parts instead of 9 on 44e9872cd. Replacing both CASE expressions with iif preserved share behavior and produced 9 separate statements. For F-2, I corrected the asset lookup comment without changing behavior. F-3 was unchanged. The full door, CLI and unit suites last ran on 44e9872cd with 23, 11 and 819 tests passing respectively, and 31 unit tests pending.",
    "tests": [
      {
        "command": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/workerd/mutation-journal.test.ts --reporter=verbose",
        "output": "4 passed on local D1 and R2, including a 2,134,016-byte save and update.",
        "result": "pass"
      },
      {
        "command": "pnpm test:cli cli-revoke-journal",
        "output": "1 passed. The local CLI covered paused revoke, resume and reissue.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-MIGRATION",
        "output": "3 passed. Wrangler 4.127.1 returned nine ordered statements. The populated D1 upgrade and reapply passed. SQLite saved and updated 8,323,072 bytes before and after 0004. The remote Vectorize test was excluded.",
        "result": "pass"
      },
      {
        "command": "node --input-type=commonjs -",
        "output": "Compared the two migrations on in-memory SQLite via stdin. All 81 share combinations matched, including 27 with NEW.is_public NULL. There were 72 changes and 9 no-ops.",
        "result": "pass"
      },
      {
        "command": "pnpm exec vitest run --project unit packages/platform/tests/unit/migrate-d1-resume-identity.test.ts",
        "output": "9 passed.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive run check:forward-only",
        "output": "forward-only ok: 4 migrations",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck",
        "output": "tsgo --noEmit exited 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run lint",
        "output": "Exit 0 on a clean copy of the candidate. Biome checked 1,840 files and reported 739 warnings and 219 infos.",
        "result": "pass"
      },
      {
        "command": "pnpm biome check packages/archive/tests/sprint-01/cli-revoke-journal.test.ts packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts packages/archive/tests/workerd/mutation-journal.test.ts packages/platform/tests/unit/migrate-d1-resume-identity.test.ts",
        "output": "4 files checked. No fixes needed.",
        "result": "pass"
      },
      {
        "command": "git diff --check aa41728649f813e66063e38f0fe433c2046a4f2a HEAD",
        "output": "Exit 0. Both follow-up commits passed their hooks.",
        "result": "pass"
      }
    ]
  }
}
```
