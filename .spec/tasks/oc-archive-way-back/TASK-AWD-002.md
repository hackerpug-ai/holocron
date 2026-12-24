================================================================================
TASK: AWD-002 - Refuse revoked keys on the old system and check that every withdrawal and revocation is still in force
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     8
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

> Proposed By: mcp-planner
> Sprint: oc-archive-way-back
> Effort: 3 (Blast radius: a check that passes wrongly would let the old system become the truth with a withdrawn link open or a revoked key working, and a mistake at the key gate locks every caller out.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

After the way back the old system refuses every key revoked on the archive, and one command names each withdrawal and revocation it found in force, or refuses its verdict and names the one that is not.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never say in force for something the running door did not answer for: an error, a timeout or another system's door is could not check.
- Never print a whole share token, a key, a key hash or a database password.
- Never write to either system from verify or status.
- Never drop an entry: every withdrawal and revocation in the collection appears by name in the result.
- Never let a revoked key through because the revoked list could not be read.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] A good way back prints every withdrawal and revocation by name and exits 0.
- [ ] Each kind of broken state exits 1 and is named, with the rest still listed.
- [ ] A door that is down, failing or the wrong one never gives an in-force verdict.
- [ ] A key recorded as revoked is refused at /mcp, /api and /blobs on the next call, and other keys are not.
- [ ] An unreadable revoked list refuses with 503; an unprepared database behaves as today.
- [ ] holo old-system prepare, pause, status and resume work on a local database and refuse any other.
- [ ] Before-and-after comparison shows no change, and no output holds a secret.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The old door compares a bearer with four keys from its environment and keeps no list of revoked ones. The archive can hold one of those same keys, imported by its hash. If that key is revoked on the archive, the old system still accepts it after the way back. Nothing checks withdrawals or revocations on the old system.

Gap: The way back may name the old system the truth only after every withdrawal and revocation is confirmed there, each by name, at the door callers use.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Each one is named, then the verdict [PRIMARY]
  GIVEN: a finished collection with withdrawals and key revocations, and an old system that holds all of them, paused or not
  WHEN:  the operator runs the check against its running door
  THEN:  it exits 0 and names every withdrawn link by its document title and every revoked key by its client name, says how each was confirmed, and the counts equal the collection's

AC-2: One that is not in force stops the verdict
  GIVEN: the same collection and an old system where a withdrawn link opens its document, or a withdrawn document is public under another link, or a revoked key is not recorded, or the door does not refuse it
  WHEN:  the check runs
  THEN:  it exits 1, names each one not in force and what was found instead, still lists the others, and does not print an in-force verdict

AC-3: Not being able to check is not a pass
  GIVEN: a door that is down, answers with an error or belongs to a different database, or a collection that is damaged
  WHEN:  the check runs
  THEN:  it says what could not be checked and why, exits with the could-not-read code, or the refused code for the collection, and gives no in-force verdict

AC-4: A revoked key stops working on the old system
  GIVEN: a key the old system accepts today, including one the archive imported by its hash
  WHEN:  it is recorded as revoked while the server runs
  THEN:  the next call with it to /mcp, /api or /blobs is refused with 401, code KEY_REVOKED and the client's name and day; other keys work as before, and a new key later issued under the same name is not refused

AC-5: An unreadable list refuses
  GIVEN: a revoked list that cannot be read, and separately a database that was never prepared
  WHEN:  a valid key calls a protected route
  THEN:  with the unreadable list the call is refused with 503 and a message saying the key could not be checked; the database that was never prepared accepts the key as today; public articles and health answer in both

AC-6: The operator can work the pause
  GIVEN: an old-system database on this machine
  WHEN:  he prepares it, pauses it, asks its status and resumes it from his terminal
  THEN:  each command says which database it acted on and what is now true, repeats safely, and a database on another machine, or none named, is refused before any connection

AC-7: Checking changes nothing and leaks nothing
  GIVEN: a paused old system and a finished collection
  WHEN:  the check and the status run, pass or fail, as text and as JSON
  THEN:  no row or file on the old system or in the collection changes, the archive is not contacted, and no output or error holds a whole token, a key, a hash or a password


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/way-back/revoked-keys.ts (NEW)
- packages/platform/src/way-back/verify-in-force.ts (NEW)
- packages/platform/src/way-back/old-system-pause.ts (MODIFY)
- packages/platform/src/cli/commands/old-system.ts (NEW)
- packages/platform/src/cli/holo.ts (MODIFY)
- packages/platform/src/http/middleware/scoped-key.ts (MODIFY)
- packages/platform/src/http/hono-app.ts (MODIFY)
- packages/platform/src/http/middleware/__tests__/scoped-key.test.ts (MODIFY)
- packages/platform/tests/integration/way-back/old-system/** (NEW)

writeProhibited:
- packages/platform/src/migrate/archive-journal.ts — AWJ-003 owns the collection format and its reader; import openCollection.
- packages/platform/src/db/migrations/ — AWD-001 already creates revoked_client_keys.
- packages/platform/src/cli/commands/clients.ts — holo clients works on the archive and belongs to AWJ-002.
- packages/platform/src/cutover/ — The older fence stays as it is.
- packages/archive/ — The archive's own key check and door are finished in its own tasks.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Ask the running door, and confirm first that it serves the database being checked.
- Use the MIGRATE_EXIT codes and the flag, preview and redaction habits of holo links.
- Take the door key and the database address from the environment, never from the command line.
- Pass the commit hooks and commit the work.

Ask First:
- Letting pause or prepare act on a database that is not on this machine.
- Any new route that needs no key.
- Counting a withdrawal or revocation as in force on the database's word alone when the door disagrees.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/way-back/revoked-keys.ts (NEW): Records revoked keys for the reconcile and decides whether a key is refused
- packages/platform/src/way-back/verify-in-force.ts (NEW): The check the migration runner imports and the command prints
- packages/platform/src/way-back/old-system-pause.ts (MODIFY): Only what status needs to list revoked clients
- packages/platform/src/cli/commands/old-system.ts (NEW): holo old-system prepare, pause, resume, status and verify
- packages/platform/src/cli/holo.ts (MODIFY): Hands old-system to its command and lists it in help
- packages/platform/src/http/middleware/scoped-key.ts (MODIFY): Refuses a revoked key after the scope check
- packages/platform/src/http/hono-app.ts (MODIFY): The status route the check reads
- packages/platform/src/http/middleware/__tests__/scoped-key.test.ts (MODIFY): Keeps the scope cases meaningful when no database is reachable
- packages/platform/tests/integration/way-back/old-system/** (NEW): Good, broken and unreachable cases against a real door and Postgres

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/cli/commands/links.ts [PRIMARY PATTERN]
   - Focus: Flag parsing, token preview, redaction and exit codes to follow
2. packages/platform/src/http/middleware/scoped-key.ts
   - Focus: The one key gate; it knows four keys from the environment and no revocations
3. packages/archive/src/door/auth.ts
   - Focus: The archive's KEY_REVOKED wording to match
4. packages/platform/src/http/hono-app.ts
   - Lines: 215-300
   - Focus: The public article routes the withdrawal check calls, and where the key gate sits
5. packages/platform/src/cli/commands/clients.ts
   - Lines: 20-45, 380-455
   - Focus: import-legacy: a key the old system uses can exist on the archive by the same hash

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Writing the revocations and withdrawals into the old system during the way back, and changing the serving side (the migration runner calls this task's functions).
- Checking the terminal state of research runs: Fulcrum's, by the owner's decision of 2026-12-09.
- Withdrawals made before the window: the old system keeps no record of them, and the snapshot already carries their effect.
- Following shared links on the public reader through the rehearsal (the public reader's part and holo links check).
- Issuing or rotating keys on the old system, and deploying it.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- No path gives an in-force verdict when any entry was not confirmed by the right, running door.
- Every withdrawal and revocation in the collection is named, and the counts match.
- A revoked key is refused by hash on every protected route, with no restart.
- An unreadable list refuses; a database that was never prepared does not.
- No whole token, key, hash or password in any output, error or log.

Should check:
- A key without the scope for a route still gets today's 403.
- The status route needs a key and returns no hash.
- prepare, pause and resume refuse a database on another machine before connecting.
- The check works while the old system is paused.
- The good case fails when each confirmation is removed in turn.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** AWD-001 (the revoked_client_keys table, the system id, the pause functions its commands call, and the same hono-app.ts and key-gate test file), AWJ-003 (openCollection and the journal, document and client key parts it reads, and the holo.ts it edits first)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "packages/archive local wrangler dev port 8791"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/way-back/revoked-keys.ts (NEW)",
      "packages/platform/src/way-back/verify-in-force.ts (NEW)",
      "packages/platform/src/way-back/old-system-pause.ts (MODIFY)",
      "packages/platform/src/cli/commands/old-system.ts (NEW)",
      "packages/platform/src/cli/holo.ts (MODIFY)",
      "packages/platform/src/http/middleware/scoped-key.ts (MODIFY)",
      "packages/platform/src/http/hono-app.ts (MODIFY)",
      "packages/platform/src/http/middleware/__tests__/scoped-key.test.ts (MODIFY)",
      "packages/platform/tests/integration/way-back/old-system/** (NEW)"
    ],
    "write_prohibited": [
      "packages/platform/src/migrate/archive-journal.ts (AWJ-003 owns the collection format and its reader; import openCollection.)",
      "packages/platform/src/db/migrations/ (AWD-001 already creates revoked_client_keys.)",
      "packages/platform/src/cli/commands/clients.ts (holo clients works on the archive and belongs to AWJ-002.)",
      "packages/platform/src/cutover/ (The older fence stays as it is.)",
      "packages/archive/ (The archive's own key check and door are finished in its own tasks.)"
    ]
  },
  "requirements": [
    {
      "description": "Each one is named, then the verdict: given a finished collection with withdrawals and key revocations, and an old system that holds all of them, paused or not, when the operator runs the check against its running door, then it exits 0 and names every withdrawn link by its document title and every revoked key by its client name, says how each was confirmed, and the counts equal the collection's.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "One that is not in force stops the verdict: given the same collection and an old system where a withdrawn link opens its document, or a withdrawn document is public under another link, or a revoked key is not recorded, or the door does not refuse it, when the check runs, then it exits 1, names each one not in force and what was found instead, still lists the others, and does not print an in-force verdict.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "Not being able to check is not a pass: given a door that is down, answers with an error or belongs to a different database, or a collection that is damaged, when the check runs, then it says what could not be checked and why, exits with the could-not-read code, or the refused code for the collection, and gives no in-force verdict.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "A revoked key stops working on the old system: given a key the old system accepts today, including one the archive imported by its hash, when it is recorded as revoked while the server runs, then the next call with it to /mcp, /api or /blobs is refused with 401, code KEY_REVOKED and the client's name and day; other keys work as before, and a new key later issued under the same name is not refused.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "An unreadable list refuses: given a revoked list that cannot be read, and separately a database that was never prepared, when a valid key calls a protected route, then with the unreadable list the call is refused with 503 and a message saying the key could not be checked; the database that was never prepared accepts the key as today; public articles and health answer in both.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "The operator can work the pause: given an old-system database on this machine, when he prepares it, pauses it, asks its status and resumes it from his terminal, then each command says which database it acted on and what is now true, repeats safely, and a database on another machine, or none named, is refused before any connection.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    },
    {
      "description": "Checking changes nothing and leaks nothing: given a paused old system and a finished collection, when the check and the status run, pass or fail, as text and as JSON, then no row or file on the old system or in the collection changes, the archive is not contacted, and no output or error holds a whole token, a key, a hash or a password.",
      "id": "AC-7",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/way-back/old-system-pause.ts",
    "packages/platform/src/cli/holo.ts",
    "packages/platform/src/http/middleware/scoped-key.ts",
    "packages/platform/src/http/hono-app.ts",
    "packages/platform/src/http/middleware/__tests__/scoped-key.test.ts"
  ],
  "task_id": "AWD-002",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
