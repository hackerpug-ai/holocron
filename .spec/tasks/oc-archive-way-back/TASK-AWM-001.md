================================================================================
TASK: AWM-001 - Let the scheduled jobs run as the application role, and check the research tables by name
================================================================================

TASK_TYPE:  MIGRATION
PRIORITY:   P0
POINTS:     3
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-archive-way-back
> Effort: 2 (Small change, but a grant that is too wide stays unnoticed, and one that is too narrow lets a job stop halfway.)
> Covers: UC-MIGR-04/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The two platform checks that fail on main pass for the right reason: all sixteen scheduled jobs finish as holocron_app with no right they do not use, and the schema check knows the four research tables by name.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never edit a landed migration, 0000 to 0053.
- Never grant more than context.x-grants: no ALL, no ON ALL TABLES, no default privileges, no TRUNCATE, no role membership, nothing to PUBLIC.
- Never run a grant, a migration or these tests against a live or shared database, and never start Postgres as a lasting service.
- Never make a check pass by loosening it: no at-least count, no skipped job, no caught denial.
- Never deploy, never call a paid service, and never change the machine's network settings.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] A server made by startCluster answered as Postgres 18, created the vector extension, and ran the landed old-system way-back tests, with each result recorded.
- [ ] Both failures are recorded from unchanged main, and the same checks pass on the result.
- [ ] All 16 jobs succeed as holocron_app, on an empty database and on one with due rows.
- [ ] No conversation is left busy by a call, plan or chat run the jobs ended.
- [ ] The grants before and after 0054 differ by exactly the list.
- [ ] db:verify --merges passes with the four research tables and fails by name on a missing or an extra one.
- [ ] The ordinal check passes with 0054 last, and 0000 to 0053 are unchanged.
- [ ] No server, test database or temporary directory is left behind.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: On main, db/verify.ts and three tests want exactly three research tables, but landed migration 0039 added a fourth, research_web_calls. An earlier run also recorded that 12 of the 16 jobs get permission denied as holocron_app, because they moved to that role without grants on the tables they sweep. The platform code on main has not changed since.

Gap: Two landed checks fail on main, and AWB-001 may not be reviewed until every landed migration check passes.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Every job runs as the application role [PRIMARY]
  GIVEN: a fresh database with all migrations applied and CREATE revoked from holocron_app and PUBLIC
  WHEN:  jobs:run-all runs as holocron_app
  THEN:  it exits 0, 16 jobs fire and leave 16 job_runs rows, no output holds 42501 or permission denied, and the existing assertions still hold, with the research count replaced by the four names

AC-2: A job finishes what it starts
  GIVEN: the same database with an overdue task; a stalled chat run, an approved tool call and a running plan with a running step, each in its own busy conversation; a stuck audio segment and audio job; a stuck assimilation session; an open voice session; telemetry older than 90 days; a subscription source; and content not yet in the feed
  WHEN:  jobs:run-all runs as holocron_app
  THEN:  all 16 jobs succeed; every overdue row has reached its final state and the old telemetry is gone; no conversation is busy; the tool call and the plan each left one message; and the feed item and the digest exist

AC-3: Only the listed grants are added
  GIVEN: a database at 0053, with holocron_app's table grants and all rows recorded
  WHEN:  0054 is applied, and its SQL is run a second time
  THEN:  the grants differ by exactly the list in context.x-grants, holocron_app still cannot create a table, and no table, column or row has changed apart from the migration's own ledger row

AC-4: The research tables are checked by name
  GIVEN: a migrated database; then one with research_web_calls missing; then one with an extra research_ table
  WHEN:  db:verify --merges runs on each
  THEN:  the first passes and lists research_findings, research_iterations, research_sessions and research_web_calls; the others fail, naming the table; and a forbidden shell table or a core table without its system column still fails as before

AC-5: The migration order holds
  GIVEN: the repository after this task
  WHEN:  the ordinal check runs and the diff against main is read
  THEN:  migrations run from 0000 to 0054 with no gap or repeat, and 0000 to 0053 are byte for byte unchanged


--------------------------------------------------------------------------------
IMPLEMENTATION STEPS (ordered, blockers first)
--------------------------------------------------------------------------------

1. Look for Postgres first: PG_BIN, then Homebrew's postgresql@18, then PATH. If a Postgres 18 with pgvector is already there, install nothing. Otherwise install Homebrew's postgresql@18 and pgvector.
2. Start a cluster in a new temporary directory with startCluster from packages/platform/src/migrate/local-cluster.ts. Check that it answers as version 18 and can create the vector extension. Report both versions and where the binaries are.
3. On unchanged main, run the landed tests in packages/platform/tests/integration/way-back/old-system and the two failing checks on that server, and record each result. Report a landed way-back test that fails here as a finding on main; do not edit it.
4. Take the two commits named in context.x-candidate, check them against every criterion, and finish what is missing.
5. Run the checks again, stop the server and remove its directory.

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
- packages/platform/src/db/schema/ — RESEARCH_TRIO stays the three core tables; other code relies on that.
- packages/platform/src/queue/ — The jobs are right. They lack privileges, not code.
- packages/platform/src/catalog/merges.ts — It counts the targets of the finished Convex merge, which are still three.
- packages/platform/src/migrate/ — AWB-001 and AWB-002 work there.
- packages/platform/tests/integration/way-back/ — AWB-001 and AWB-002 work there.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Record the failures on unchanged main before applying any change, then the passes with the same checks.
- Follow the landed grant migrations: act only when holocron_app exists.
- Keep every existing assertion in the three tests; replace a stale count with the exact names.
- Insert the due rows as the owner and run the jobs as holocron_app.
- Pass the commit hooks and commit the work.

Ask First:
- Any grant that is not listed, even if a job turns out to need it.
- Changing a job.
- Going on when main already has another 0054.
- Installing anything other than postgresql@18, pgvector and what Homebrew brings with them.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/db/verify.ts (MODIFY): Checks the research tables by name: the three core ones plus research_web_calls
- packages/platform/src/db/migrations/0054_job_table_grants.sql (NEW): The listed grants and nothing else
- packages/platform/tests/integration/sprint31-migration-truth.test.ts (MODIFY): The four names, a missing one and an unexpected one
- packages/platform/tests/integration/sprint31-no-runtime-ddl.test.ts (MODIFY): The four names, the exact grants, and the sixteen jobs over due rows
- packages/platform/tests/integration/merges-collapsed.test.ts (MODIFY): Its expected research list, which has the same stale three

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/db/migrations/0037_queue_durable_app_dml_grants.sql [PRIMARY PATTERN]
   - Focus: The same kind of repair for the queue tables
2. packages/platform/src/queue/jobs-handlers/
   - Focus: The statements of the 12 refused jobs, above all the ones followed by .catch(() => {})
3. packages/platform/src/db/verify.ts
   - Lines: 46-155
   - Focus: The fixed count at line 83, and the discriminator and shell checks that stay
4. packages/platform/tests/integration/sprint31-no-runtime-ddl.test.ts
   - Focus: The database setup and runHoloAsApp, both reusable; the stale count near line 290
5. packages/platform/tests/integration/db/share-token-uniqueness.test.ts
   - Lines: 142-161
   - Focus: Building a copy of the migrations that stops before a given number

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- AWB-001's migration and code.
- The checks that need the inference fleet, Cloudflare or the old system's host.
- research-embedding-backfill and improvements-embedding-backfill, which hide a refusal and report success. Granting them access would start real embedding work; name them under risks.
- Deploying the platform or changing a live grant.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- The migration holds the listed grants and nothing else, and a test fails if one is added or removed.
- The jobs ran as holocron_app with CREATE revoked, over due rows as well as an empty database.
- The verify check names the four tables, and a fifth or a missing one fails it.
- The failing and passing results come from the same checks, the failing one on unchanged main.
- No landed migration, job or existing assertion was weakened or removed.

Should check:
- The grant comparison covers every public table, not only the seventeen.
- RESEARCH_TRIO still holds three tables.
- The due-row test looks at the rows afterwards, not at the jobs' own report.
- The checks ran on a server started by the platform's own startCluster, which answered as version 18 and created the vector extension.
- No Postgres process is left running.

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
    "Local Postgres databases holocron_s31_01_fresh, holocron_s31_01_collide and holocron_s31_01_ddl",
    "Homebrew on the build machine",
    "packages/archive local wrangler dev port 8791"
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
      "packages/platform/src/db/schema/ (RESEARCH_TRIO stays the three core tables; other code relies on that.)",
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
      "description": "Migration 0054 gives holocron_app exactly the seventeen listed table grants, changes no other privilege, table or row apart from its own ledger row, and applies safely twice.",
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
