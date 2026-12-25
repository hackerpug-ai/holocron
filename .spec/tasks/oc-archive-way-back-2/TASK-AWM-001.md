# AWM-001 - Let the scheduled jobs run as the application role, and check the research tables by name

================================================================================
TASK: AWM-001 - Let the scheduled jobs run as the application role, and check the research tables by name
================================================================================

TASK_TYPE:  MIGRATION
PRIORITY:   P0
POINTS:     3
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-archive-way-back-2
> Effort: 2 (Small change, but a grant that is too wide stays unnoticed, and one that is too narrow lets a job stop halfway.)
> Covers: no criterion of its own. It clears two checks that fail on trunk and hold up AWB-001 (UC-MIGR-04/AC-2).
> Authorized by: the owner's answer to q-01-02 ("Keep every check before review and allow the limited access") and the engineering-manager ruling on q-01-03.

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The two platform checks that fail on trunk pass again for the right reason: all sixteen scheduled jobs finish their work as holocron_app with no right they do not use, and the schema check knows the four research tables by name.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never edit a landed migration (0000 to 0053).
- Never grant more than the table under CONTEXT: no ALL, no ON ALL TABLES, no default privileges, no TRUNCATE, no role membership, nothing to PUBLIC.
- Never run a grant, a migration or these tests against a live or shared database. Use a throwaway Postgres.
- Never make a check pass by loosening it: no "at least three", no skipped job, no caught denial.
- Never deploy, and never call a paid service. The grants reach the live system with a later platform release.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Before any fix, both failures are recorded from the unchanged trunk (RED), and the same commands pass afterwards (GREEN).
- [ ] jobs:run-all exits 0 as holocron_app with 16 of 16 jobs fired, on an empty database and on one with due rows.
- [ ] After the run over due rows, no conversation is left busy by a call, plan or chat run the jobs ended.
- [ ] A test compares holocron_app's grants before and after 0054 and finds exactly the listed difference.
- [ ] db:verify --merges passes with the four research tables, and fails by name on a missing one and on an extra one.
- [ ] The ordinal check passes with 0054 as the last migration, and git shows no change to 0000 to 0053.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state, reproduced on trunk 345d2d16d with a throwaway Postgres 18:

- sprint31-migration-truth.test.ts AC-1 stops at "expected 4 to be 3". Landed migration 0039 added research_web_calls on purpose, as a server-internal table. db/verify.ts still wants exactly three research tables, and so do sprint31-no-runtime-ddl.test.ts and merges-collapsed.test.ts.
- sprint31-no-runtime-ddl.test.ts AC-3 stops because 12 of the 16 jobs get "permission denied" as holocron_app. The jobs moved to this role without grants on the tables they sweep.

Gap: The failure output names 11 tables, but each job reports only its first refusal. Granting just those 11 is not enough, and is worse than nothing:

- audio-stuck-segment-cleanup then fails on audio_jobs, and feed-builder and morning-digest on feed_items.
- toolcall-timeout and agent-plan-timeout catch a refusal on their follow-up writes. With grants on tool_calls and agent_plans alone they mark the call or plan failed, report success, and leave the conversation busy with no message and the plan step running. This was observed.
- audio-transcript-job-processor would pay for a transcript and then fail to store it.

The grants, read from the statements of the 12 refused jobs. holocron_app has none of them today:

| Grant | Tables |
|---|---|
| SELECT, UPDATE | tasks, conversations, audio_segments, audio_jobs, tool_calls, assimilation_sessions, agent_plans, agent_plan_steps, voice_sessions, subscription_sources, subscription_content, audio_transcript_jobs |
| SELECT, INSERT | feed_items, notifications, audio_transcripts |
| SELECT, DELETE | agent_telemetry |
| INSERT | chat_messages |

A trial of exactly this list passed both sprint31 files, and jobs:run-all fired 16 of 16 over due rows. The trial did not cover a stalled chat run or a stored transcript; both grants come from reading the code.

Tasks gets no INSERT on purpose. task-timeout-worker tries an insert that it always rolls back, only to learn whether the status check allows "error". It does not, and a refused insert gives the same answer, "failed".

Migration number: trunk ends at 0053 and the ordinal check refuses a gap or a repeat, so whichever migration lands first must be 0054. This task lands first and takes 0054.

- AWB-001 keeps its requirements, tables and behaviour. When it is refreshed on trunk its unlanded 0054_way_back_fallback.sql becomes 0055_way_back_fallback.sql.
- On its branch (5896b0446) three places change: the file name, src/migrate/way-back/old-side.ts line 101, and tests/integration/way-back/reconcile.test.ts line 509 with the comment below it.
- TASK-AWB-001.md names 0054 in its write scope and in AC-6, and TASK-AWB-003.md mentions it once. The orchestrator settles those names in a revise of their own before the refresh; this task changes neither file.
- The rename is safe because the migration ledger is keyed by file name and AWB-001's file has only been applied to throwaway databases.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Every job runs as the application role [PRIMARY]
  GIVEN: a fresh database with all migrations applied and CREATE revoked from holocron_app and PUBLIC
  WHEN:  jobs:run-all runs as holocron_app
  THEN:  it exits 0, 16 jobs fire and leave 16 job_runs rows, no output holds 42501 or "permission denied", and the test's other assertions pass, with its research count replaced by the four names

AC-2: A job finishes what it starts
  GIVEN: the same database with an overdue task, a stalled chat run, an approved tool call and a running plan with a running step, each of the last three in its own busy conversation; a stuck audio segment and audio job; a stuck assimilation session; an open voice session; telemetry older than 90 days; a subscription source; and content not yet in the feed
  WHEN:  jobs:run-all runs as holocron_app
  THEN:  all 16 jobs succeed; every overdue row has reached its final state and the old telemetry is gone; no conversation is busy; the tool call and the plan each left one message; and the feed item and the digest exist

AC-3: Only the listed grants are added
  GIVEN: a database at 0053, with holocron_app's table grants and all rows recorded
  WHEN:  0054 is applied, and its SQL is run a second time
  THEN:  the recorded grants differ by exactly the table under CONTEXT, holocron_app still cannot create a table, and no table, column or row has changed apart from the migration's own ledger row

AC-4: The research tables are checked by name
  GIVEN: a migrated database; then one with research_web_calls missing; then one with an extra research_ table
  WHEN:  db:verify --merges runs on each
  THEN:  the first passes and lists research_findings, research_iterations, research_sessions and research_web_calls; the others fail, naming the table; and a forbidden shell table or a core table without its system column still fails as before

AC-5: The migration order holds
  GIVEN: the repository after this task
  WHEN:  the ordinal check runs and the diff against trunk is read
  THEN:  migrations run from 0000 to 0054 with no gap or repeat, and 0000 to 0053 are byte for byte unchanged

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/db/verify.ts (MODIFY)
- packages/platform/src/db/migrations/0054_job_table_grants.sql (NEW)
- packages/platform/tests/integration/sprint31-migration-truth.test.ts (MODIFY)
- packages/platform/tests/integration/sprint31-no-runtime-ddl.test.ts (MODIFY)
- packages/platform/tests/integration/merges-collapsed.test.ts (MODIFY)

writeProhibited:
- packages/platform/src/db/migrations/0000 to 0053 — Landed. Grants are added by a new file, never by editing an old one.
- packages/platform/src/db/schema/ — RESEARCH_TRIO stays the three core tables; other code and research.ts's own comment rely on that.
- packages/platform/src/queue/ — The jobs are right. They lack privileges, not code.
- packages/platform/src/catalog/merges.ts — It counts the targets of the finished Convex merge, which are still three.
- packages/platform/src/migrate/ — AWB-001 and AWB-002 work there.
- packages/platform/tests/integration/way-back/ — AWB-001 and AWB-002 work there.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Record RED on the unchanged trunk before the first edit, then GREEN with the same commands.
- Follow the landed grant migrations: a DO block that acts only when holocron_app exists.
- Keep every existing assertion in the three tests. Replace a stale count with the exact names, never with a looser one.
- Insert the due rows as the owner and run the jobs as holocron_app.
- Pass the commit hooks and commit the work.

Ask First:
- Any grant that is not in the table, even if a job turns out to need it. Report the job, the statement and the refusal.
- Changing a job.

Stop and report:
- Trunk already has another 0054 when you start.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/db/verify.ts (MODIFY): Checks the research tables by name: the three core ones plus research_web_calls
- packages/platform/src/db/migrations/0054_job_table_grants.sql (NEW): The grants in the table under CONTEXT, and nothing else
- packages/platform/tests/integration/sprint31-migration-truth.test.ts (MODIFY): The four names, a missing one and an unexpected one
- packages/platform/tests/integration/sprint31-no-runtime-ddl.test.ts (MODIFY): The four names, the exact grants, and the sixteen jobs over due rows
- packages/platform/tests/integration/merges-collapsed.test.ts (MODIFY): Its expected research list, which has the same stale three

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/db/migrations/0037_queue_durable_app_dml_grants.sql [PRIMARY PATTERN]
   - Focus: The same kind of repair for the queue tables: a short reason, then guarded grants
2. packages/platform/src/queue/jobs-handlers/
   - Focus: Every statement of the 12 refused jobs, above all the ones followed by .catch(() => {})
3. packages/platform/src/db/verify.ts
   - Lines: 46-155
   - Focus: The fixed count at line 83, and the discriminator and shell checks that stay
4. packages/platform/tests/integration/sprint31-no-runtime-ddl.test.ts
   - Focus: The database setup and runHoloAsApp, both reusable for the due rows; the stale count near line 290
5. packages/platform/tests/integration/db/share-token-uniqueness.test.ts
   - Lines: 142-161
   - Focus: Building a copy of the migrations that stops before a given number, for AC-3

--------------------------------------------------------------------------------
RUNNING THE CHECKS
--------------------------------------------------------------------------------

Start a throwaway Postgres 18 with pgvector on a free loopback port, using the image pinned in packages/platform/deploy/compose/compose.yaml, trust authentication and no kept volume. Remove it afterwards. Do not use the shared server on port 5432. No model server, key or Cloudflare access is needed.

With DATABASE_URL and DATABASE_URL_OWNER both set to that server's owner address:

- PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint31-migration-truth.test.ts packages/platform/tests/integration/sprint31-no-runtime-ddl.test.ts
- DB_IT=1 bun test packages/platform/tests/integration/merges-collapsed.test.ts, with DATABASE_URL naming a migrated throwaway database. Vitest leaves this file out by configuration, and the test creates and drops tables there.
- PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint31-queue-schema-reconciled.test.ts packages/platform/tests/integration/way-back/old-system/control.test.ts, as neighbours that read grants or migrations. If one fails, run it on the unchanged trunk too and report both results.
- pnpm test:unit

The expected RED is "expected 4 to be 3" in the first file and 12 jobs refused in the second.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- AWB-001's migration, code and task file, and rerunning its checks after the refresh.
- The checks that need the inference fleet or Cloudflare preview access (migrate/foundation, migrate/inventory, migrate/copy-contract).
- research-embedding-backfill and improvements-embedding-backfill. They are not among the 12 refused jobs, but they hide a refusal: as holocron_app they cannot read research_findings, research_iterations or improvement_requests, count nothing missing and report success. For research this was observed with an unembedded finding present. It needs a decision of its own, because granting access would start real embedding work. Name it under risks in the report.
- The comment in tests/sprint-04/harness.test.ts near line 207 that describes the old count. It becomes out of date and harms nothing.
- Deploying the platform or changing a live grant.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- The migration holds the listed grants and nothing else, and a test would fail if one were added or removed.
- The jobs ran as holocron_app with CREATE revoked, over due rows as well as an empty database.
- The verify check names the four tables, and a fifth or a missing one fails it.
- RED and GREEN outputs come from the same commands, and RED from the unchanged trunk.
- No landed migration, job or existing assertion was weakened or removed.

Should check:
- The before-and-after grant comparison covers every public table, not only the seventeen.
- RESEARCH_TRIO still holds three tables.
- The due-row test looks at the rows afterwards and does not rely on the jobs' own report.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks, with the RED and GREEN runs as separate tests entries. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "local Postgres databases holocron_s31_01_fresh, holocron_s31_01_collide and holocron_s31_01_ddl (fixed names, one run per cluster)"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/db/verify.ts (MODIFY)",
      "packages/platform/src/db/migrations/0054_job_table_grants.sql (NEW)",
      "packages/platform/tests/integration/sprint31-migration-truth.test.ts (MODIFY)",
      "packages/platform/tests/integration/sprint31-no-runtime-ddl.test.ts (MODIFY)",
      "packages/platform/tests/integration/merges-collapsed.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/platform/src/db/migrations/0000 to 0053 (Landed. Grants are added by a new file, never by editing an old one.)",
      "packages/platform/src/db/schema/ (RESEARCH_TRIO stays the three core tables; other code and research.ts's own comment rely on that.)",
      "packages/platform/src/queue/ (The jobs are right. They lack privileges, not code.)",
      "packages/platform/src/catalog/merges.ts (It counts the targets of the finished Convex merge, which are still three.)",
      "packages/platform/src/migrate/ (AWB-001 and AWB-002 work there.)",
      "packages/platform/tests/integration/way-back/ (AWB-001 and AWB-002 work there.)"
    ]
  },
  "requirements": [
    {
      "description": "On a fresh database with CREATE revoked, all sixteen jobs of jobs:run-all succeed as holocron_app with no refused privilege, and every existing no-runtime-DDL assertion still holds.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "Run as holocron_app over rows that are due, each job finishes its whole change, including the conversation, message, plan step, audio job and feed rows that go with it.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "Migration 0054 gives holocron_app exactly the seventeen listed table grants, changes no other privilege, table or row (its own ledger row aside), and applies safely twice.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "db:verify --merges accepts exactly the four named research tables and fails by name on a missing or unexpected one; the core discriminator and forbidden-shell checks are unchanged.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "The migration directory runs from 0000 to 0054 with no gap or repeat, and no landed migration file has changed.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/platform/src/db/verify.ts",
    "packages/platform/tests/integration/sprint31-migration-truth.test.ts",
    "packages/platform/tests/integration/sprint31-no-runtime-ddl.test.ts",
    "packages/platform/tests/integration/merges-collapsed.test.ts"
  ],
  "task_id": "AWM-001",
  "task_type": "MIGRATION",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
