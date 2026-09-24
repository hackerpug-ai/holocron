# PLAT12-001 — Enforce one live share link per token in Postgres with a partial unique index

> Sprint: [`sprint-12-one-document-one-link-verified-before-it-is-sent`](./SPRINT.md) · Sequence: 12 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 2 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: e8f6620b12223382cc2b507af6aecc707585d76c
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

## BACKGROUND

**Problem.** documents.share_token is a bare nullable text column — `"share_token" text,` at packages/platform/src/db/migrations/0000_groovy_stellaris.sql:141 — and nothing in the 52-file migrations directory ever constrains or indexes it again (grep for share_token across migrations/ returns that one line and zero index/unique/constraint lines). Meanwhile selectPublicArticle (packages/platform/src/http/article.ts:41-45) authorizes a stranger with `WHERE share_token = $1 AND is_public = true LIMIT 1`, and selectPublicArticleAsset (:62-70) authorizes that stranger's figure bytes the same way. Two rows carrying one token would make LIMIT 1 pick an arbitrary one and SILENTLY SERVE THE WRONG DOCUMENT at a share URL, with no error anywhere.

**Why it matters.** 'One document, one link' is this sprint's whole promise, and today it is a hope held up by application logic in one device executor (executor.ts:1880-1938). Sprint 12 is the release that first exposes that column to a button in the operator's browser: the BFF gains its first mutation ever and the row control writes share_token through a device hop. The edge flow's AC-5 asserts `select count(*) from documents where id = '…b00000000013' and is_public and share_token is not null` === 1 (gate step 24) — an assertion that is only a database-enforced fact once this index exists. Without it the sprint ships a bearer-capability column with no uniqueness guarantee at the exact moment its write rate goes from 'a developer runs an MCP tool' to 'an operator presses a switch'.

**Current.** `"$PG18/psql" "$DATABASE_URL" -Atc "select indexdef from pg_indexes where tablename='documents' and indexname='documents_share_token_live_unique'"` PRINTS NOTHING AT ALL. That empty line is gate step 5's RED. documents carries exactly four indexes today (legacy-convex-id, documents_status_idx, documents_category_idx, documents_source_run_id_idx) plus the search_vector GIN and the primary key — none of them on share_token. The migrations directory holds 52 files, 0000 through 0051, and db/migrate.ts:72-120 runs a fail-closed uniqueness+contiguity gate over those ordinals BEFORE opening a connection, returning exitCode 2 with zero rows applied on a collision or a gap.

**Desired.** One new hand-written migration at ordinal 0052 creates a PARTIAL unique index named documents_share_token_live_unique on documents (share_token) WHERE share_token IS NOT NULL, preceded by a pre-check that RAISEs and refuses the whole migration if any live token is already held by more than one document — naming the colliding document ids and never the token value. Because seed-e2e.ts:1168 calls applyMigrations for any non-prod DATABASE_URL, gate step 4's held stack lands it automatically, and gate step 5 then reads the byte-exact indexdef and watches the collision probe bite inside a transaction it rolls back. VERIFIED ON A REAL POSTGRES 18 DURING PLANNING: the deparsed indexdef is byte-identical to gate step 5's expected line; the second colliding UPDATE raises `ERROR: duplicate key value violates unique constraint "documents_share_token_live_unique"` (SQLSTATE 23505); the aborted transaction keeps 0 rows; and creating the index over pre-existing duplicates fails with `could not create unique index` rather than deduplicating.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST land at ordinal 0052 as packages/platform/src/db/migrations/0052_documents_share_token_unique.sql.
- MUST: MUST re-verify `ls packages/platform/src/db/migrations/ | tail -1` before writing the file — 0051_domain_tier_uniqueness.sql is the current maximum and another sprint may have taken 0052 since planning.
- MUST: MUST respect db/migrate.ts:72-120, the fail-closed uniqueness+contiguity gate: a second 0051 returns ORDINAL_COLLISION and a jump to 0053 returns ORDINAL_GAP, both exitCode 2 with ZERO migrations applied.
- MUST: MUST name the index exactly documents_share_token_live_unique — gate step 5 and the edge flow both pin that literal.
- MUST: MUST be PARTIAL: `WHERE share_token IS NOT NULL`.
- MUST: MUST produce a deparsed pg_indexes.indexdef reading byte-for-byte `CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)`.
- MUST: MUST fail the whole migration closed when any live share_token is already held by more than one document, naming the colliding document ids.
- MUST: MUST be proved against a REAL migrated Postgres 18 on the sprint's own private cluster (127.0.0.1:55412, database named literally holocron_nonprod). A mocked driver, an in-memory shim, or a hand-written 'expected indexdef' constant compared against itself proves nothing.
- NEVER: NEVER add NOT NULL to share_token.
- NEVER: NEVER add a DEFAULT, a trigger, or a generated expression to share_token — the token is minted by the device (executor.ts:1880-1938) and by nothing else.
- NEVER: NEVER touch is_public. Its nullable-boolean-default-false shape is load-bearing (the list executor COALESCEs it).
- NEVER: NEVER alter 0048's documents_touch_updated_at BEFORE UPDATE trigger.
- NEVER: NEVER deduplicate, NULL, delete, or otherwise rewrite a colliding row. The migration is DDL plus a refusal, nothing else.
- NEVER: NEVER print a share_token VALUE in the refusal message or in any test output — document ids and counts only.
- NEVER: NEVER use CREATE INDEX CONCURRENTLY: migrate.ts:255-262 applies each file inside `sql.begin`, and CONCURRENTLY cannot run in a transaction block — the migration would fail at apply time on every database.
- NEVER: NEVER change the seed, E2E_SEED_VERSION, packages/platform/src/db/schema/documents.ts, packages/platform/src/db/indexes.ts, vitest.workspace.ts, or any file outside write_allowed.
- NEVER: NEVER run drizzle-kit generate — 0048 and 0051 are hand-written and a generate pass would rewrite unrelated migrations.
- STRICTLY: STRICTLY one new index object on documents.
- STRICTLY: STRICTLY nothing else in the migration file: no second index, no ALTER COLUMN, no backfill, no data statement.
- STRICTLY: STRICTLY mirror the 0048/0051 header style: a comment block naming what, why, the pre-flight that was verified, and the report/task that ordered it.
- STRICTLY: STRICTLY the test must FAIL CLOSED without infrastructure, in the fail-closed-harness.test.ts shape: throw in beforeAll when PLATFORM_IT is unset, when DATABASE_URL is unset, or when Postgres is unreachable.
- STRICTLY: STRICTLY no self-skip to green — this file is the only proof that the constraint has teeth.

## SPECIFICATION

**Objective:** Make 'one live share link per token' a database-enforced fact by landing migration 0052's partial unique index documents_share_token_live_unique, which refuses a colliding write and refuses its own application on a corpus that already holds duplicates.

**Success state:** On the sprint's private Postgres 18 (55412, holocron_nonprod) brought up and seeded by gate steps 2 and 4, `select indexdef from pg_indexes where tablename='documents' and indexname='documents_share_token_live_unique'` prints exactly `CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)`; gate step 5's BEGIN/ROLLBACK probe raises `duplicate key value violates unique constraint "documents_share_token_live_unique"` on its second UPDATE and leaves `select count(*) from documents where share_token='collision-probe'` at exactly 0; all 19 seeded documents still hold their own distinct committed tokens; and on a throwaway database that already holds two rows sharing one token, the REAL applyMigrations returns ok:false with no 0052 row in drizzle_migrations and both duplicate rows byte-identical to how it found them.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **s12_private_pg** (cli): This sprint's OWN private Postgres 18 cluster — its own port, its own data directory, and a database named literally holocron_nonprod. Never the shared 5432 cluster: a shared cluster's seed reset wipes other lanes, and assertHolocronNonprodDatabaseUrl (packages/platform/src/db/connection.ts:122-140) refuses any database not named holocron_nonprod for every MCP tool including reads.
  - `export PG18=/opt/homebrew/opt/postgresql@18/bin S12PG=/tmp/holocron-s12-pg DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod` — gate step 1's environment, verbatim
  - `mkdir -p "$S12PG"; [ -d "$S12PG/data" ] || "$PG18/initdb" -D "$S12PG/data" -U "$USER" -A trust; "$PG18/pg_ctl" -D "$S12PG/data" status || "$PG18/pg_ctl" -D "$S12PG/data" -o "-p 55412 -k $S12PG" -l "$S12PG/pg.log" -w start; "$PG18/createdb" -h 127.0.0.1 -p 55412 holocron_nonprod` — gate step 2, verbatim
  - `"$PG18/psql" "$DATABASE_URL" -Atc "select current_database() || ':' || current_setting('port')"` prints exactly `holocron_nonprod:55412` (sprint 11 holds 55411; 55412 is this sprint's port)
  - the cluster must carry pgvector: applyMigrations runs `CREATE EXTENSION IF NOT EXISTS vector` before applying any file (migrate.ts:227-229), and every seed on this cluster already depends on it
- **migrated_seeded_world** (cli): s12_private_pg after the REAL seed entrypoint has run. seed-e2e.ts:1168 calls applyMigrations for any non-prod DATABASE_URL, so this single command both MIGRATES (landing 0052) and seeds — which is exactly why gate step 4's held stack satisfies gate step 5 with no separate migrate step.
  - `DATABASE_URL="$DATABASE_URL" bun packages/platform/src/cli/holo.ts seed:e2e --reset --json | tail -1` prints a JSON line containing `"ok": true`, `"seed_version": 19`, `"documents": 19`, `"document_assets": 6`
  - ALL 19 seeded documents carry a NON-NULL and DISTINCT share_token by construction: E2E_RETOKENED_SHARE_TOKENS (seed-e2e.ts:194-208) covers documents 2-12, 18 and 19, and e2eDerivedShareToken (:232-238) gives every other document its own `e2e-share-token-00000000-0000-4000-8000-<n>` value. Zero seeded rows hold share_token NULL, and zero pairs collide — so 0052 lands clean on a freshly seeded world. This is the pre-flight the migration header must state.
  - the two gate subjects are present and shaped as gate step 6 pins them: `00000000-0000-4000-8000-b00000000007|E2E Document 7 (academic)|t|share-e2e-legacy|3` and `00000000-0000-4000-8000-b00000000013|E2E Document 19 (general)|t|share-e2e-revoked|0`
  - `select count(*) from drizzle_migrations` reads 53 once 0052 lands (52 files 0000-0051 today, + 0052)
- **scratch_duplicate_db** (cli): A throwaway database the test CREATES and DROPS on the same cluster, migrated to 0051 only, then given two documents rows that deliberately share one non-null share_token. It exists to prove the migration refuses a corrupt corpus instead of quietly repairing it. It is never the seeded corpus and never holocron_nonprod itself.
  - created through the real client: `createSql(adminUrl)` against the cluster's /postgres database, `DROP DATABASE IF EXISTS holocron_plat12_001_dup` then `CREATE DATABASE holocron_plat12_001_dup` — the landed precedent is packages/platform/tests/integration/sprint31-migration-truth.test.ts:52-64, which does exactly this for holocron_s31_01_fresh
  - migrated to 0051 by the REAL migrator over a copied directory: cpSync(MIGRATIONS_DIR, `.tmp/PLAT12-001/migrations-pre-0052`), delete 0052_documents_share_token_unique.sql from the copy, then `applyMigrations({ databaseUrl: scratchUrl, migrationsDir: copy })`. Removing only the top ordinal keeps the contiguity gate green (migrate.ts:106-118 checks min..max).
  - the duplicate pair is then written DIRECTLY into this throwaway database — the only way to manufacture a pre-existing duplicate, since a fresh database has no rows to UPDATE. SCOPE STATED PLAINLY: `.spec/e2e-policy/operator-shell-surface.json`'s banned_patterns (which include `INSERT\s+INTO\s+documents`) govern packages/web/e2e/** specs through e2e_surface_check.py --test <spec> --policy; this is a packages/platform vitest integration test writing to a database it created seconds earlier and drops in afterAll. No seeded corpus, no product surface, no e2e lane, no policy amendment.
  - dropped in afterAll with pg_terminate_backend + DROP DATABASE, on every terminal path

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — migration 0052 lands on a real migrated Postgres and the live index reads byte-exact

**GIVEN** migrated_seeded_world on s12_private_pg — the sprint's private Postgres 18 at 127.0.0.1:55412, database holocron_nonprod, migrated and seeded through the real seed entrypoint  
**WHEN** the test reads pg_indexes, drizzle_migrations and information_schema.columns over the real connection, and calls the exported checkMigrationOrdinals() over the real migrations directory  
**THEN** indexdef for documents_share_token_live_unique is byte-identical to gate step 5's expected line, drizzle_migrations holds exactly one row hashed 0052_documents_share_token_unique.sql, the ordinal gate is green with 52 as the maximum ordinal, and documents.share_token is still a nullable text column

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/db/share-token-uniqueness.test.ts` |
| Test function | `PLAT12-001 AC-1 — migration 0052 lands and documents_share_token_live_unique reads byte-exact on a real migrated Postgres` |
| Tier | `integration` |
| Verification service | real migrated Postgres 18 on the sprint's private cluster (127.0.0.1:55412, database holocron_nonprod), driven by the real postgres.js client and the real applyMigrations/checkMigrationOrdinals exports |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real migrated Postgres 18 (127.0.0.1:55412, holocron_nonprod) — no mocked driver, no in-memory shim
- **negative control** — would fail if:
  - the migration file is absent, empty, or comment-only — the indexdef query returns zero rows, which is gate step 5's RED today
  - the index is created without UNIQUE — indexdef reads `CREATE INDEX`, not `CREATE UNIQUE INDEX`
  - the index is created without the partial predicate — indexdef carries no `WHERE (share_token IS NOT NULL)` tail
  - the index is created on a different key (share_token, is_public), with NULLS NOT DISTINCT, or under a different name — the byte-exact comparison fails on any of them
  - the index is a stub created at runtime by application code or by a test helper rather than by the migration — drizzle_migrations carries no 0052 row
  - the file lands at an ordinal other than 0052 — checkMigrationOrdinals returns ORDINAL_COLLISION or ORDINAL_GAP and applyMigrations refuses with exitCode 2 and zero rows applied
  - the migration added NOT NULL to share_token — information_schema reports is_nullable NO
  - the test runs against a mock connection or a disconnect-tolerant shim — the indexdef assertion would pass with the cluster stopped
- **evidence**: db_query (capture required: True)
- **case 1** — start `migrated_seeded_world` · actor: platform integration test (vitest, real postgres.js connection)
  - step: select indexdef from pg_indexes where tablename='documents' and indexname='documents_share_token_live_unique'
  - step: select count(*) from drizzle_migrations where hash = '0052_documents_share_token_unique.sql'
  - step: select indexname from pg_indexes where tablename='documents' order by indexname
  - step: select data_type, is_nullable from information_schema.columns where table_name='documents' and column_name='share_token'
  - step: call checkMigrationOrdinals() over packages/platform/src/db/migrations and read ok, errors and the maximum ordinal
  - step: write the observed indexdef and the index inventory to .tmp/PLAT12-001/green/index-shape.json
  - must_observe: indexdef is byte-identical to `CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)`
  - must_observe: exactly `1` drizzle_migrations row hashed `0052_documents_share_token_unique.sql`
  - must_observe: checkMigrationOrdinals() returns ok `true` with `0` errors and `52` as the maximum ordinal
  - must_observe: information_schema reports documents.share_token as data_type `text`, is_nullable `YES`
  - must_observe: exactly `1` index on documents whose name contains `share_token`, named `documents_share_token_live_unique`
  - must_not_observe: `0` rows returned by the indexdef query (today's RED, an empty result)
  - must_not_observe: an indexdef missing the literal `UNIQUE`
  - must_not_observe: an indexdef missing the literal `WHERE (share_token IS NOT NULL)`
  - must_not_observe: is_nullable `NO` on share_token
  - must_not_observe: a second new index on documents introduced by 0052 (the expected added-index count is `1`, never `2`)
  - must_not_observe: any ORDINAL_COLLISION, ORDINAL_GAP or ORDINAL_INVALID entry — the expected error count is `0`

</details>

### AC-2 — a second document taking a live share_token is REJECTED by the index, and the probe leaves nothing behind

**GIVEN** migrated_seeded_world, with documents 00000000-0000-4000-8000-b00000000007 and 00000000-0000-4000-8000-b00000000013 both present and zero rows currently holding the literal 'collision-probe'  
**WHEN** both rows are UPDATEd to share_token = 'collision-probe' inside ONE transaction — gate step 5's collision probe, verbatim  
**THEN** the second UPDATE raises SQLSTATE 23505 naming documents_share_token_live_unique, the transaction rolls back, exactly 0 rows keep 'collision-probe', and both subjects still hold the tokens they held immediately before the probe

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/db/share-token-uniqueness.test.ts` |
| Test function | `PLAT12-001 AC-2 — a second document taking a live share_token is rejected by documents_share_token_live_unique` |
| Tier | `integration` |
| Verification service | real migrated Postgres 18 on the sprint's private cluster (127.0.0.1:55412, holocron_nonprod) — the rejection is raised by the real engine, never by a test assertion standing in for it |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real migrated Postgres 18 (127.0.0.1:55412, holocron_nonprod)
- **negative control** — would fail if:
  - THE STATE OF THE WORLD TODAY — no index at all, an empty constraint surface: both UPDATEs succeed, two rows carry one token, the count reads 2, and selectPublicArticle's LIMIT 1 (http/article.ts:41-45) would then serve an arbitrary one of them at that share URL. This is the defect the task exists to close and it is what this AC fails on if the migration is a no-op.
  - the index is created NON-unique — both UPDATEs succeed and the count reads 2
  - uniqueness is enforced only in executor.ts application logic — a direct SQL write (which is what an operator-driven BFF mutation ultimately becomes) still collides, so this AC is the proof the guard is BELOW the application
  - the error is raised by something other than this index (a CHECK constraint, a trigger, a foreign key) — the constraint name in the raised error is not documents_share_token_live_unique
  - the error is a stub client-side throw from a mock driver with no SQLSTATE — err.code is not 23505, which is how a mocked driver or a hand-rolled pre-check would present
  - the probe is run OUTSIDE a transaction, or the rollback is skipped — a row keeps 'collision-probe' afterwards or a subject's token changes, mutating the seeded corpus the two locked flows depend on
  - the first UPDATE is what raises (a row-level trigger or a mis-scoped constraint) rather than the second — the probe must show UPDATE 1 succeeding before the collision
- **evidence**: db_query (capture required: True)
- **case 1** — start `migrated_seeded_world` · actor: platform integration test (vitest, real postgres.js transaction)
  - step: read and record both subjects: select id, share_token from documents where id in ('00000000-0000-4000-8000-b00000000007','00000000-0000-4000-8000-b00000000013') — throw if either row is missing, never substitute another document
  - step: assert select count(*) from documents where share_token='collision-probe' is 0 before the probe
  - step: open one transaction and run `update documents set share_token='collision-probe' where id='00000000-0000-4000-8000-b00000000007'` then the same update for '…b00000000013', capturing the raised error
  - step: let the transaction roll back (the driver aborts it; never COMMIT)
  - step: re-read both subjects and the collision-probe count outside the transaction
  - step: write the captured SQLSTATE, constraint name and post-state to .tmp/PLAT12-001/green/collision-probe.json
  - must_observe: the FIRST update affects exactly `1` row
  - must_observe: the SECOND update throws with SQLSTATE `23505`
  - must_observe: the thrown error names the literal `documents_share_token_live_unique` (postgres.js exposes it as constraint_name; the message text reads `duplicate key value violates unique constraint "documents_share_token_live_unique"`)
  - must_observe: `select count(*) from documents where share_token='collision-probe'` reads exactly `0` after the transaction
  - must_observe: document …b00000000007's share_token is byte-identical to the value read immediately before the probe
  - must_observe: document …b00000000013's share_token is byte-identical to the value read immediately before the probe
  - must_observe: `select count(*) from documents` still reads exactly `19`
  - must_not_observe: `2` rows carrying 'collision-probe' (the expected count is `0`)
  - must_not_observe: a successful second UPDATE reporting `1` row affected
  - must_not_observe: an error whose code is not `23505`, including a `null` or empty code from a mock
  - must_not_observe: an error naming any constraint other than documents_share_token_live_unique
  - must_not_observe: either subject's share_token differing from its pre-probe value, or reading `NULL`
  - must_not_observe: a documents count other than `19` after the probe

</details>

### AC-3 — the index is PARTIAL — every documents row may hold share_token NULL at once, and the column shape is untouched

**GIVEN** migrated_seeded_world, where all 19 seeded documents currently hold a non-null distinct token  
**WHEN** every documents row is set to share_token = NULL inside ONE transaction that is then rolled back, and the column metadata for share_token and is_public is read  
**THEN** the NULLing raises no error and all 19 rows hold NULL simultaneously inside that transaction, share_token is still nullable text, is_public is still a nullable boolean defaulting to false, and nothing persists after the rollback

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/db/share-token-uniqueness.test.ts` |
| Test function | `PLAT12-001 AC-3 — the index is partial: every documents row may hold share_token NULL at once and the column shape is untouched` |
| Tier | `integration` |
| Verification service | real migrated Postgres 18 on the sprint's private cluster (127.0.0.1:55412, holocron_nonprod) |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real migrated Postgres 18 (127.0.0.1:55412, holocron_nonprod)
- **negative control** — would fail if:
  - the migration added NOT NULL to share_token — the NULLing raises SQLSTATE 23502 and a half-shared archive becomes impossible to represent
  - the migration touched is_public (added NOT NULL, dropped or changed the default) — information_schema no longer reports boolean / YES / false, and the list executor's COALESCE over it changes behaviour underneath every library row
  - the migration added a DEFAULT, a trigger, or a generated expression to share_token — a NULLed row comes back carrying a value, which would mint links the device never issued
  - the rolled-back probe actually persisted — any seeded document is left with an empty (NULL) token afterwards, which would silently destroy the corpus the two locked flows and sprint 06's circulating-links spec depend on
  - the test drives a mock or stub connection rather than the real engine — the NULL census would be an assertion about the test's own fixture rather than about Postgres
  - HONEST LIMIT, STATED: a NON-partial unique index also permits many NULLs (Postgres treats NULLs as distinct by default), so this AC alone cannot discriminate partial from non-partial. AC-1's byte-exact indexdef is that discriminator. This AC's teeth are the NOT NULL / is_public / default regressions above.
- **evidence**: db_query (capture required: True)
- **case 1** — start `migrated_seeded_world` · actor: platform integration test (vitest, real postgres.js transaction)
  - step: record select count(*) from documents and select count(*) from documents where share_token is not null before the probe
  - step: open one transaction, run `update documents set share_token = null`, and read `select count(*) from documents where share_token is null` inside it
  - step: let the transaction roll back (never COMMIT)
  - step: read data_type, is_nullable and column_default for documents.share_token and documents.is_public from information_schema.columns
  - step: re-read the seeded token census outside the transaction
  - step: write the in-transaction NULL census and the column metadata to .tmp/PLAT12-001/green/partial-predicate.json
  - must_observe: `update documents set share_token = null` raises `0` errors and reports exactly `19` rows
  - must_observe: inside the transaction, `count(*) where share_token is null` reads exactly `19` — many NULLs coexist under the index
  - must_observe: documents.share_token: data_type `text`, is_nullable `YES`, column_default `null`
  - must_observe: documents.is_public: data_type `boolean`, is_nullable `YES`, column_default `false`
  - must_observe: after the rollback, `count(*) where share_token is not null` reads exactly `19`, byte-equal to the pre-probe count
  - must_observe: after the rollback, `select count(*) from (select share_token from documents where share_token is not null group by share_token having count(*) > 1) x` reads exactly `0`
  - must_not_observe: SQLSTATE `23502` (not-null violation) on the NULLing update
  - must_not_observe: a non-null share_token on a row the probe NULLed inside the transaction (the in-transaction non-null count must be `0`)
  - must_not_observe: is_public reported as is_nullable `NO`
  - must_not_observe: a column_default on share_token other than `null`
  - must_not_observe: fewer than `19` non-null tokens after the rollback, or any seeded row left empty

</details>

### AC-4 — the migration FAILS CLOSED on pre-existing duplicates and rewrites no data

**GIVEN** scratch_duplicate_db — a throwaway database on the same cluster, migrated to 0051 through the real migrator, then holding two documents rows that share one non-null share_token  
**WHEN** the REAL applyMigrations runs against it with the full migrations directory, so 0052 is the only file left to apply  
**THEN** it returns ok:false with an error naming 0052 and the refusal code, drizzle_migrations holds no 0052 row, no index was created, and BOTH duplicate rows survive byte-identical — no dedupe, no NULLing, no delete, and no token value in the message

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/db/share-token-uniqueness.test.ts` |
| Test function | `PLAT12-001 AC-4 — the migration fails closed on pre-existing duplicate share_tokens and rewrites no data` |
| Tier | `integration` |
| Verification service | real Postgres 18 on the sprint's private cluster (127.0.0.1:55412) — a throwaway database the test creates, migrates through the real applyMigrations, and drops |
| Surface policy | `None` |
| Verify | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres 18, real applyMigrations over the real migrations directory — the failure is produced by the engine and the migrator, never by a test-side simulation
- **negative control** — would fail if:
  - the migration deduplicates, NULLs, or deletes one of the colliding rows to make itself apply — after the run the two rows are no longer both present with their original tokens, which is the single worst outcome available here: a migration that silently un-shares a document the operator published
  - the migration is a no-op (an empty file, comment-only, `CREATE INDEX` without UNIQUE, or an index on a different column) — applyMigrations returns ok:true over a duplicate-bearing corpus and the 0052 row lands
  - the migration swallows its own failure (an EXCEPTION handler, `IF NOT EXISTS` used to mask a real error, a DO block that RAISEs NOTICE instead of EXCEPTION) — ok:true with the duplicates still in place, the most dangerous false green in this task
  - the migration is recorded despite failing — drizzle_migrations carries the 0052 hash, so a later run skips the file and the database is permanently unprotected while claiming to be migrated
  - the refusal prints a share_token VALUE — a bearer capability that authorizes a stranger (http/article.ts:41-45) leaks into migration logs and CI output
  - the scratch database was never actually migrated (an empty database, or a mock/stub migrator) — the pre-state assertion that drizzle_migrations already holds 0000 through 0051 fails, so the whole AC cannot pass vacuously
  - the scratch database is the seeded holocron_nonprod itself — the test would be writing duplicates into the corpus the locked flows read
- **evidence**: stdout (capture required: True)
- **case 1** — start `scratch_duplicate_db` · actor: platform integration test (vitest) driving the real applyMigrations export
  - step: create the throwaway database on the cluster, migrate it with the real applyMigrations over a copy of the migrations directory with 0052 removed, and assert ok:true plus 52 drizzle_migrations rows (0000 through 0051) as the pre-state
  - step: write two documents rows into that throwaway database carrying the same non-null share_token (the only way to manufacture a pre-existing duplicate; see the fixture's scope statement)
  - step: run applyMigrations({ databaseUrl: scratchUrl }) with the REAL migrations directory
  - step: read ok, exitCode, errors, migrationsApplied and the drizzle_migrations rows
  - step: re-read both duplicate rows and pg_indexes on the throwaway database
  - step: write the migrator result and the untouched row pair to .tmp/PLAT12-001/green/fail-closed-duplicates.json, then drop the database
  - must_observe: pre-state: drizzle_migrations holds exactly `52` rows and exactly `0` rows hashed `0052_documents_share_token_unique.sql`
  - must_observe: applyMigrations returns ok `false` with exitCode `1`
  - must_observe: the joined errors contain the literal `0052_documents_share_token_unique.sql`
  - must_observe: the joined errors contain the literal refusal code `MIGRATION_0052_DUPLICATE_SHARE_TOKEN`
  - must_observe: the error text names BOTH colliding document ids (exactly `2` ids)
  - must_observe: migrationsApplied contains `0` entries named 0052_documents_share_token_unique.sql
  - must_observe: after the refused run, drizzle_migrations still holds exactly `0` rows hashed `0052_documents_share_token_unique.sql`
  - must_observe: after the refused run, exactly `2` duplicate rows are present, both holding the SAME original share_token and their original is_public value
  - must_observe: after the refused run, pg_indexes reports exactly `0` rows named documents_share_token_live_unique on that database
  - must_not_observe: ok `true` on a duplicate-bearing database
  - must_not_observe: either duplicate row deleted, left empty (NULL), or carrying a rewritten token — the surviving pair count must never drop below `2`
  - must_not_observe: the duplicate share_token VALUE anywhere in the error text or the captured evidence (the expected occurrence count is `0`)
  - must_not_observe: a `1`-row 0052 entry in drizzle_migrations (the expected count is `0`)
  - must_not_observe: the index existing on the throwaway database (the expected pg_indexes count is `0`)
  - must_not_observe: the throwaway database surviving the run — afterAll must leave `0` databases named holocron_plat12_001_dup

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | pg_indexes.indexdef for documents_share_token_live_unique is byte-identical to gate step 5's expected line. | AC-1 | happy_path | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-1"` |
| TC-2 | drizzle_migrations holds exactly one row whose hash is 0052_documents_share_token_unique.sql. | AC-1 | happy_path | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-1"` |
| TC-3 | checkMigrationOrdinals() returns ok true with 52 as the maximum ordinal. | AC-1 | edge_case | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-1"` |
| TC-4 | The second UPDATE taking a share_token already live on another row raises SQLSTATE 23505. | AC-2 | error_case | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-2"` |
| TC-5 | The raised error names the constraint documents_share_token_live_unique. | AC-2 | error_case | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-2"` |
| TC-6 | Zero documents rows hold the literal collision-probe after the aborted transaction. | AC-2 | negative_control | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-2"` |
| TC-7 | Setting share_token to NULL on every documents row inside one transaction raises no error. | AC-3 | edge_case | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-3"` |
| TC-8 | information_schema reports documents.is_public as a nullable boolean defaulting to false. | AC-3 | negative_control | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-3"` |
| TC-9 | applyMigrations returns ok false against a database already holding two rows with one share_token. | AC-4 | error_case | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-4"` |
| TC-10 | drizzle_migrations holds zero rows hashed 0052_documents_share_token_unique.sql on that duplicate-bearing database. | AC-4 | error_case | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-4"` |
| TC-11 | Both duplicate rows keep their original share_token after the refused migration. | AC-4 | negative_control | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-4"` |
| TC-12 | The refusal message contains neither duplicate share_token value. | AC-4 | negative_control | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t "PLAT12-001 AC-4"` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md` :gate steps 2, 5, 6 and 24 — the four gate steps this task owns; step 5 carries the byte-exact indexdef, the collision probe and the 0-count confirmation — copy those literals, never re-derive them
- `packages/platform/src/db/migrations/0048_documents_updated_at.sql` :1-16, 30-41 — THE pattern source: the most recent hand-written migration on the documents table. Header comment shape (what / why / the report that ordered it / 'Hand-written, no drizzle-kit generate'), quoted identifiers, $$-quoted plpgsql. Its documents_touch_updated_at BEFORE UPDATE trigger also fires inside every rolled-back probe in this task's test — harmless, because nothing commits.
- `packages/platform/src/db/migrations/0051_domain_tier_uniqueness.sql` :1-20 — the immediately preceding ordinal and the house precedent for a uniqueness-closing index: CREATE UNIQUE INDEX IF NOT EXISTS, a header stating the race it closes, and the pre-flight sentence ('Verified pre-flight: zero duplicate rows') this migration must write its own version of
- `packages/platform/src/db/migrate.ts` :52-125, 186-215, 245-270 — ORDINAL_RE and the fail-closed uniqueness+contiguity gate (exitCode 2, zero applied), and the apply loop: each file runs inside ONE sql.begin transaction with tx.unsafe(body) — which is why CREATE INDEX CONCURRENTLY is impossible here and why a failed 0052 records no drizzle_migrations row
- `packages/platform/src/db/migrations/0000_groovy_stellaris.sql` :128-145 — the documents table as declared: `"is_public" boolean DEFAULT false,` then `"share_token" text,` — the bare nullable column this task constrains, and the is_public shape that must not move
- `packages/platform/src/http/article.ts` :30-73 — selectPublicArticle and selectPublicArticleAsset — the LIMIT 1 lookups that authorize a stranger on share_token alone. This is the blast radius the index closes and the reason the refusal must never print a token value.
- `packages/platform/src/mcp/executor.ts` :1880-1938 — share_document mints mcp-<uuid> and returns the existing token idempotently; unshare_document NULLs the column. The only minting path, and the reason the index must be partial.
- `packages/platform/src/db/seed-e2e.ts` :180-238, 1166-1172 — E2E_RETOKENED_SHARE_TOKENS + e2eDerivedShareToken prove all 19 seeded documents carry a DISTINCT non-null token (the pre-flight that says 0052 lands clean), and :1168 shows seed:e2e itself calls applyMigrations — the link that makes gate step 4 land this migration for gate step 5
- `packages/platform/tests/integration/sprint31-migration-truth.test.ts` :1-70, and the fresh-namespace helpers — the landed precedent for AC-4's scratch database: dropAndCreateDb via the real client, HOLO_MIGRATIONS_DIR / migrationsDir overrides, evidence written under .tmp/<TASK>/
- `packages/platform/tests/integration/fail-closed-harness.test.ts` :1-95 — the mandatory shape for this test's beforeAll: throw on missing PLATFORM_IT, missing DATABASE_URL, or unreachable Postgres — never it.skip. A suite that goes green with the cluster stopped is fiction.
- `packages/platform/tests/integration/db-migrate.test.ts` :1-80 — the house negative-control vocabulary for migration tests (dead URL fails closed, invalid SQL rejected by the real engine). NOTE it imports vitest but is on the BUN_TEST_FILES exclusion list in vitest.workspace.ts:29-38 — do NOT copy its runner assumption; the new file is a vitest integration-lane file.
- `vitest.workspace.ts` :110-135 — the integration lane's include is packages/platform/tests/integration/**/*.{test,spec}.{js,ts,tsx}, so the new db/ subdirectory is collected with NO config change — and the lane's env contract (PLATFORM_IT=1 + DATABASE_URL). Read only; this file is write-prohibited.
- `packages/platform/src/db/connection.ts` :111-140 — assertHolocronNonprodDatabaseUrl — why the sprint's database must be named literally holocron_nonprod, and why AC-4's throwaway database is reached with an explicit URL through createSql rather than through any MCP path
- `packages/platform/src/db/schema/documents.ts` :30-66 — the drizzle TS table: shareToken has no index entry and must not gain one (write-prohibited). Read it to confirm the SQL-only boundary contract, matching 0051's two indexes which exist in no TS file.
- `~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md` :whole file — the scenario block contract every AC above is written against

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/db/migrations/0052_documents_share_token_unique.sql (NEW)
- packages/platform/tests/integration/db/share-token-uniqueness.test.ts (NEW)
- .tmp/PLAT12-001/** (NEW — evidence and the 0052-less migrations copy AC-4 builds; no product surface)

**WRITE-PROHIBITED**

- packages/platform/src/db/migrations/0000_groovy_stellaris.sql and every other existing migration
- packages/platform/src/db/schema/documents.ts
- packages/platform/src/db/indexes.ts
- packages/platform/src/db/seed-e2e.ts
- packages/platform/src/db/migrate.ts
- packages/platform/src/mcp/executor.ts
- packages/platform/src/http/article.ts
- vitest.workspace.ts
- vitest.config.ts
- scripts/check-test-lanes.ts
- .spec/e2e-policy/**
- packages/web/**

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: constraint:documents_share_token_live_unique (partial unique index on documents (share_token) WHERE share_token IS NOT NULL, migration 0052)
- **provide**: gate step 5's first expected line: pg_indexes.indexdef reads CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)
- **provide**: gate step 5's collision probe: a second row taking a live token raises SQLSTATE 23505 naming documents_share_token_live_unique and keeps 0 rows
- **provide**: the database-enforced fact behind gate step 24 and the edge flow's AC-5 'one link per document' (tokens_after: 1) — until now enforced only by executor.ts application logic
- **consume**: packages/platform/src/db/migrate.ts — applyMigrations (fail-closed ordinal uniqueness+contiguity gate at :72-120, then one transaction per migration file at :255-262) and the exported checkMigrationOrdinals
- **consume**: packages/platform/src/db/seed-e2e.ts:1168 — seed:e2e calls applyMigrations for any non-prod DATABASE_URL, so gate step 4's `pnpm e2e:web --no-playwright --hold` is what actually lands 0052 before gate step 5 reads it
- **consume**: the sprint's private Postgres 18 cluster (gate step 2): port 55412, database named literally holocron_nonprod
- **boundary_contract**: The index is PARTIAL (WHERE share_token IS NOT NULL) — unshare NULLs the token (executor.ts:1935-1938) and in a half-shared archive most rows are NULL at once.
- **boundary_contract**: The migration NEVER rewrites or deduplicates data. A duplicate live token is a real integrity defect and must surface as a FAILED migration naming the colliding document rows — never a silent dedupe, NULLing, or delete.
- **boundary_contract**: The refusal names document ids and a count, NEVER a share_token VALUE. A token is a bearer capability with no second factor (http/article.ts:41-45 authorizes a stranger on share_token = $1 AND is_public = true, LIMIT 1), and Postgres's own native duplicate DETAIL prints the key value — which is exactly why the pre-check raises first.
- **boundary_contract**: share_token stays device-minted only: no NOT NULL, no DEFAULT, no trigger, no generated value, no BFF-visible field. executor.ts:1880-1938 remains the only minting path.
- **boundary_contract**: is_public is NOT touched. Its nullable-boolean-with-default-false shape is load-bearing — the list executor COALESCEs it.
- **boundary_contract**: E2E_SEED_VERSION stays 19 and the seed report stays documents=19 / document_assets=6. This task changes no seed line.
- **boundary_contract**: The index is SQL-only, declared in the migration and NOT in the drizzle TS table (packages/platform/src/db/schema/documents.ts). That is the landed house precedent: 0051's two unique indexes exist in SQL and in no TS file, and 0048 states 'Hand-written (0045 house style; no drizzle-kit generate)'. Do not run drizzle-kit generate.
- **boundary_contract**: The index is NOT added to COVERING_BTREE_INDEXES (packages/platform/src/db/indexes.ts). verify.ts:298 walks declared->live (a live index absent from the catalog is not an error), and indexes.ts is outside write_allowed.

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md (gate steps 2, 5, 6, 24)
- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/human-flows.json (edge flow deviation 6: 'exactly 1 active token row' is a COLUMN assertion made database-enforced by PLAT12-001's partial unique index)
- .spec/prds/web-client/10-technical-requirements/03-data-schema.md (share_token lives ON documents; there is no token table)
- .tmp/kb-sprint-tasks-plan/sprint-12-one-document-one-link-verified-before-it-is-sent/proposals/mastra-planner.json (the brief and the four boundary contracts carried forward here)

**Interaction notes**

- MIGRATION SHAPE (two statements, nothing else). Header comment in 0048/0051 style naming: the defect (bare nullable share_token, article.ts:41-45 authorizes a stranger on it with LIMIT 1), the task, and the PRE-FLIGHT ACTUALLY RUN ('verified on the sprint's seeded cluster: zero share_token values held by more than one document — all 19 seeded tokens are distinct by construction, seed-e2e.ts:194-238'). Then: (1) a DO $$ ... $$ block that groups documents by share_token WHERE share_token IS NOT NULL HAVING count(*) > 1 and, when any group exists, RAISEs EXCEPTION with a message beginning `MIGRATION_0052_DUPLICATE_SHARE_TOKEN:` carrying the number of duplicated token VALUES and the colliding document IDS — never a token value — and naming the remedy (unshare the wrong rows through the real platform API; this migration never rewrites data). (2) `CREATE UNIQUE INDEX IF NOT EXISTS "documents_share_token_live_unique" ON "documents" ("share_token") WHERE "share_token" IS NOT NULL;`. Identifier quoting in the source is irrelevant to the oracle: Postgres deparses pg_indexes.indexdef from the catalog, so the stored definition is the unquoted `public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)` form either way — VERIFIED on a real Postgres 18 during planning.
- WHY THE PRE-CHECK EXISTS AT ALL: the plain CREATE UNIQUE INDEX already fails closed on duplicates — Postgres answers `ERROR: could not create unique index "documents_share_token_live_unique" / DETAIL: Key (share_token)=(<token>) is duplicated.` (verified live). That native failure is correct but it PRINTS THE TOKEN, a bearer capability, into migration logs, and it names no document. The DO block runs first so the operator gets actionable ids and the token never reaches a log. Keep it to one block; do not grow it into a repair routine.
- TEST SHAPE: one vitest file, four `it`s named exactly as the test_function fields above, inside a describe naming the task. beforeAll throws (never skips) when PLATFORM_IT !== '1', when DATABASE_URL is unset, or when the cluster is unreachable — copy fail-closed-harness.test.ts:59-84. One real postgres.js connection from createSql(DATABASE_URL); afterAll ends it. AC-2 and AC-3 drive real transactions that are ALWAYS rolled back (throw inside sql.begin, or read-then-rollback) so the seeded corpus is byte-identical afterwards — the read-only-oracle convention. AC-4 owns its own throwaway database and drops it in afterAll on every terminal path.
- AC-4 MECHANICS: cpSync(MIGRATIONS_DIR, '.tmp/PLAT12-001/migrations-pre-0052'), rm the 0052 file from the COPY (never the real directory), applyMigrations({ databaseUrl: scratchUrl, migrationsDir: copy }) -> ok true with 52 recorded files (removing only the TOP ordinal keeps the contiguity gate green: migrate.ts:106-118 walks min..max). Then write the duplicate pair into that throwaway database, then applyMigrations({ databaseUrl: scratchUrl }) against the REAL directory so 0052 is the only file left to apply, and read the structured result.
- SUBJECT IDS ARE READ, NEVER ASSUMED: AC-2 reads documents …b00000000007 and …b00000000013's current tokens immediately before the probe and compares against those READ values afterwards. It must NOT assert the literals share-e2e-legacy / share-e2e-revoked — gate step 11 and the two locked flows spend both tokens during the gate, and a re-share mints mcp-<uuid>. It MUST throw if either id is missing rather than substituting another row.

**Pattern:** Hand-written Drizzle SQL migration at the next ordinal: a fail-closed plpgsql pre-check that refuses corrupt data by id, followed by one partial unique index — applied by the existing one-transaction migrator, proved by a vitest integration test against a real Postgres.

**Pattern source:** `packages/platform/src/db/migrations/0048_documents_updated_at.sql:1-41; packages/platform/src/db/migrations/0051_domain_tier_uniqueness.sql:1-20; packages/platform/src/db/migrate.ts:245-270; packages/platform/tests/integration/fail-closed-harness.test.ts:59-95; packages/platform/tests/integration/sprint31-migration-truth.test.ts:52-70`

**Anti-pattern:** CREATE INDEX CONCURRENTLY (impossible inside migrate.ts's per-file transaction). A non-partial unique index, or one built with NULLS NOT DISTINCT. Adding NOT NULL to share_token. Touching is_public. A DELETE/UPDATE/ON-CONFLICT clause that dedupes the collision away. An EXCEPTION handler or a RAISE NOTICE that lets the migration apply over duplicates. Running drizzle-kit generate instead of hand-writing the file. Registering the index in indexes.ts or schema/documents.ts (outside write_allowed; 0051 set the SQL-only precedent). A test that self-skips without PLATFORM_IT, that mocks postgres.js, that asserts an expected indexdef constant against itself, that COMMITs a probe against the seeded corpus, or that manufactures its duplicate pair in holocron_nonprod instead of a throwaway database.

## AGENT INSTRUCTIONS (TDD Flow)

No RED/GREEN ceremony for this task type. Every verification gate below must still pass against REAL services, and the integration proof is not waived.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED capture (gate step 5's stated RED, before the migration file exists) | `"$PG18/psql" "$DATABASE_URL" -Atc "select indexdef from pg_indexes where tablename='documents' and indexname='documents_share_token_live_unique'" | tee .tmp/PLAT12-001/red/indexdef-before.txt` | no output at all — an empty file. This is the sprint's own words for today's state; capture it before writing 0052 so the GREEN has something to be compared against. |
| ordinal re-verification (0051 is still the maximum) | `ls packages/platform/src/db/migrations/*.sql | tail -1` | 0051_domain_tier_uniqueness.sql — if another sprint has taken 0052 since planning, STOP and report blocked rather than colliding: migrate.ts returns exitCode 2 with zero migrations applied on ORDINAL_COLLISION |
| migration applies through the REAL entrypoint | `DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun packages/platform/src/cli/holo.ts seed:e2e --reset --json | tail -1` | a JSON line containing "ok": true, "seed_version": 19, "documents": 19, "document_assets": 6 — seed-e2e.ts:1168 runs applyMigrations, so this is the command that actually lands 0052 in the gate |
| gate step 5 first half, verbatim | `"$PG18/psql" "$DATABASE_URL" -Atc "select indexdef from pg_indexes where tablename='documents' and indexname='documents_share_token_live_unique'"` | exactly: CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL) |
| gate step 5 second half, verbatim (collision probe) | `"$PG18/psql" "$DATABASE_URL" -c "begin; update documents set share_token='collision-probe' where id='00000000-0000-4000-8000-b00000000007'; update documents set share_token='collision-probe' where id='00000000-0000-4000-8000-b00000000013'; rollback;"` | BEGIN, UPDATE 1, then ERROR: duplicate key value violates unique constraint "documents_share_token_live_unique" with DETAIL: Key (share_token)=(collision-probe) already exists. SEE notes: in this -c form psql emits no trailing ROLLBACK tag because the aborted statement string never reaches the rollback; the transaction still rolls back, which the next gate proves. |
| gate step 5 third half, verbatim (nothing was kept) | `"$PG18/psql" "$DATABASE_URL" -Atc "select count(*) from documents where share_token='collision-probe'"` | exactly 0 |
| gate step 6 unchanged (the probe cost the corpus nothing) | `"$PG18/psql" "$DATABASE_URL" -Atc "select d.id, d.title, d.is_public, coalesce(d.share_token,'NULL') from documents d where d.id in ('00000000-0000-4000-8000-b00000000007','00000000-0000-4000-8000-b00000000013') order by d.id"` | 00000000-0000-4000-8000-b00000000007|E2E Document 7 (academic)|t|share-e2e-legacy and 00000000-0000-4000-8000-b00000000013|E2E Document 19 (general)|t|share-e2e-revoked — the two rows exactly as gate step 6 pins them |
| GREEN lane (all four ACs) | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration` | exit 0 with 4 passed, 0 failed, 0 skipped |
| the lane has teeth (fail-closed, not skip-to-green) | `pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration` | NON-ZERO exit with a beforeAll error naming PLATFORM_IT — run with the env var unset. A pass here means the suite is fiction and the task is NOT complete. |
| the lane has teeth (cluster down) | `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration` | NON-ZERO exit naming an unreachable Postgres — run with the cluster stopped ("$PG18/pg_ctl" -D "$S12PG/data" -w stop), then restart it. A pass with Postgres down means no real service was touched. |
| idempotent re-apply | `DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun packages/platform/src/cli/holo.ts seed:e2e --reset --json | tail -1 && "$PG18/psql" "$DATABASE_URL" -Atc "select count(*) from drizzle_migrations where hash='0052_documents_share_token_unique.sql'"` | ok true again, and exactly 1 — the file is recorded once and skipped on every later run |
| vitest lane guard (the new file did not break the lane bands) | `pnpm test:lanes` | exit 0 with the integration lane inside its 250-400 band and unit/live unchanged |
| typecheck (platform, includes tests) | `pnpm --filter platform typecheck:all` | exit 0 |
| lint | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/db/share-token-uniqueness.test.ts` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED: the 0052 migration, the new test file, and .tmp/PLAT12-001/**. Any other path is a scope violation. |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: A single hand-written Postgres DDL migration in packages/platform plus one vitest integration test that drives the REAL migrator (applyMigrations) against a REAL Postgres 18. No agent, workflow, tool, processor or model is involved; the mastra triad owns packages/platform's data layer and already authored this sprint's seed/share_token integrity ruling, so the planner who found the missing constraint hands it to the implementer who has the platform's migration house style (0048/0051) and the reviewer who will refuse an index that is created by application code, by drizzle-kit generate, or by a no-op file.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/PLAT12-001/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section

## DEPENDENCIES

- Depends on: —
- Blocks: E2E12-003, EDGE12-001

## CODING STANDARDS

- packages/platform/AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- packages/platform/src/db/migrations/0048_documents_updated_at.sql (migration header + hand-written house style)
- packages/platform/src/db/migrations/0051_domain_tier_uniqueness.sql (uniqueness-index house style)

## NOTES

VERIFIED DURING PLANNING ON A REAL POSTGRES 18 (not inferred): (a) the deparsed pg_indexes.indexdef for this index is byte-identical to gate step 5's expected line, whatever the quoting in the source SQL; (b) the second colliding UPDATE raises `ERROR: duplicate key value violates unique constraint "documents_share_token_live_unique"`, SQLSTATE 23505, and the aborted transaction keeps 0 rows; (c) two or more NULL share_tokens coexist under the index; (d) creating the index over pre-existing duplicates fails with `could not create unique index "documents_share_token_live_unique" / DETAIL: Key (share_token)=(<value>) is duplicated.` — the engine refuses rather than dedupes, and it PRINTS THE TOKEN, which is why 0052's own pre-check raises first with ids only. || DECLARED FINDING ON GATE STEP 5 (not a defect this task can fix, and it does not change any AC): step 5's second probe is written as `psql "$DATABASE_URL" -c "begin; update…; update…; rollback;"` and its expected output ends '…then ROLLBACK'. In the -c form psql sends the whole string as ONE simple query, so once the second UPDATE errors the remainder is discarded and the explicit `rollback;` never executes — psql prints BEGIN, UPDATE 1, ERROR, DETAIL and NO ROLLBACK tag. The transaction still rolls back (the step's own next command, `select count(*) … = 0`, is the proof, and it holds). Verified remedy if the gate text is ever corrected: feeding the same four statements on stdin (`psql "$DATABASE_URL" <<'SQL' … SQL`) makes each a separate dispatch and psql then prints BEGIN / UPDATE 1 / ERROR / DETAIL / ROLLBACK — the step's stated output exactly. Raised for the orchestrator; SPRINT.md is settled and this task changes none of its words. || WRITE_ALLOWED ADDITION, STATED NOT SMUGGLED: the handed list carried two files; I added `.tmp/PLAT12-001/**` because every verification gate above captures evidence and AC-4 builds a 0052-less copy of the migrations directory there. It is the house pattern (TASK-LIB11-006 carries `.tmp/LIB11-006/** (NEW)`) and it touches no product surface. || BANNED-PATTERN SCOPE, STATED: AC-4 writes documents rows directly. `.spec/e2e-policy/operator-shell-surface.json` bans `INSERT INTO documents` for packages/web/e2e/** specs, enforced by e2e_surface_check.py --test <spec> --policy; this is a packages/platform vitest integration test writing into a throwaway database (holocron_plat12_001_dup) it creates and drops in the same run. The seeded corpus is never written to by this task — AC-2 and AC-3 mutate only inside transactions that are rolled back. No policy amendment is requested or needed. || BLOCKS EDGE EXPLAINED: E2E12-003 is a real dependency — gate step 24's `tokens_after: 1` and the edge flow's AC-5 'one link per document' are only database-enforced facts once this index exists (human-flows.json, edge deviation 6 says so in as many words). EDGE12-001 was handed to me in the expansion template and is kept, but honestly: the deploy carries no technical dependency on migration 0052 (the Worker reads no uniqueness guarantee), so that edge is sprint-wave ordering (A before F), not a build dependency. Flagged rather than silently dropped or silently asserted. || WHY THIS TASK'S PROOF CANNOT BE FAKED: a no-op or comment-only 0052 fails AC-1 (zero indexdef rows), AC-2 (no rejection) and AC-4 (ok:true over duplicates) simultaneously; a non-unique index fails AC-1 and AC-2; a non-partial unique index fails AC-1's byte-exact comparison (and AC-3 explicitly declares it cannot discriminate that case, so the reviewer looks at AC-1); a mocked driver fails the two teeth gates above, which require a non-zero exit with the cluster stopped. || SEED PRE-FLIGHT, FOR THE MIGRATION HEADER: all 19 seeded documents carry a non-null share_token and every one is distinct by construction — E2E_RETOKENED_SHARE_TOKENS covers 2-12, 18 and 19 (seed-e2e.ts:194-208) and e2eDerivedShareToken gives every other document its own `e2e-share-token-…<n>` (:232-238). Zero duplicates, zero NULLs, so 0052 lands clean on a freshly seeded world. On a fresh cluster the ordering is even safer: applyMigrations runs at seed-e2e.ts:1168 BEFORE any row is written. || HONEST COST, NAMED: from the moment 0052 lands, ANY database already holding a duplicate live token can no longer be migrated OR seeded (seed:e2e calls applyMigrations first and surfaces mig.errors). That is the intended fail-closed behaviour, and the remedy is to unshare the wrong rows through the real platform API — never a psql rewrite. || human_test_hook: one-live-share-link-per-token.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "PLAT12-001",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": false,
  "requires_seeded_evidence": false
 },
 "fixtures": {
  "s12_private_pg": {
   "description": "This sprint's OWN private Postgres 18 cluster \u2014 its own port, its own data directory, and a database named literally holocron_nonprod. Never the shared 5432 cluster: a shared cluster's seed reset wipes other lanes, and assertHolocronNonprodDatabaseUrl (packages/platform/src/db/connection.ts:122-140) refuses any database not named holocron_nonprod for every MCP tool including reads.",
   "seed_method": "cli",
   "records": [
    "`export PG18=/opt/homebrew/opt/postgresql@18/bin S12PG=/tmp/holocron-s12-pg DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod` \u2014 gate step 1's environment, verbatim",
    "`mkdir -p \"$S12PG\"; [ -d \"$S12PG/data\" ] || \"$PG18/initdb\" -D \"$S12PG/data\" -U \"$USER\" -A trust; \"$PG18/pg_ctl\" -D \"$S12PG/data\" status || \"$PG18/pg_ctl\" -D \"$S12PG/data\" -o \"-p 55412 -k $S12PG\" -l \"$S12PG/pg.log\" -w start; \"$PG18/createdb\" -h 127.0.0.1 -p 55412 holocron_nonprod` \u2014 gate step 2, verbatim",
    "`\"$PG18/psql\" \"$DATABASE_URL\" -Atc \"select current_database() || ':' || current_setting('port')\"` prints exactly `holocron_nonprod:55412` (sprint 11 holds 55411; 55412 is this sprint's port)",
    "the cluster must carry pgvector: applyMigrations runs `CREATE EXTENSION IF NOT EXISTS vector` before applying any file (migrate.ts:227-229), and every seed on this cluster already depends on it"
   ]
  },
  "migrated_seeded_world": {
   "description": "s12_private_pg after the REAL seed entrypoint has run. seed-e2e.ts:1168 calls applyMigrations for any non-prod DATABASE_URL, so this single command both MIGRATES (landing 0052) and seeds \u2014 which is exactly why gate step 4's held stack satisfies gate step 5 with no separate migrate step.",
   "seed_method": "cli",
   "records": [
    "`DATABASE_URL=\"$DATABASE_URL\" bun packages/platform/src/cli/holo.ts seed:e2e --reset --json | tail -1` prints a JSON line containing `\"ok\": true`, `\"seed_version\": 19`, `\"documents\": 19`, `\"document_assets\": 6`",
    "ALL 19 seeded documents carry a NON-NULL and DISTINCT share_token by construction: E2E_RETOKENED_SHARE_TOKENS (seed-e2e.ts:194-208) covers documents 2-12, 18 and 19, and e2eDerivedShareToken (:232-238) gives every other document its own `e2e-share-token-00000000-0000-4000-8000-<n>` value. Zero seeded rows hold share_token NULL, and zero pairs collide \u2014 so 0052 lands clean on a freshly seeded world. This is the pre-flight the migration header must state.",
    "the two gate subjects are present and shaped as gate step 6 pins them: `00000000-0000-4000-8000-b00000000007|E2E Document 7 (academic)|t|share-e2e-legacy|3` and `00000000-0000-4000-8000-b00000000013|E2E Document 19 (general)|t|share-e2e-revoked|0`",
    "`select count(*) from drizzle_migrations` reads 53 once 0052 lands (52 files 0000-0051 today, + 0052)"
   ]
  },
  "scratch_duplicate_db": {
   "description": "A throwaway database the test CREATES and DROPS on the same cluster, migrated to 0051 only, then given two documents rows that deliberately share one non-null share_token. It exists to prove the migration refuses a corrupt corpus instead of quietly repairing it. It is never the seeded corpus and never holocron_nonprod itself.",
   "seed_method": "cli",
   "records": [
    "created through the real client: `createSql(adminUrl)` against the cluster's /postgres database, `DROP DATABASE IF EXISTS holocron_plat12_001_dup` then `CREATE DATABASE holocron_plat12_001_dup` \u2014 the landed precedent is packages/platform/tests/integration/sprint31-migration-truth.test.ts:52-64, which does exactly this for holocron_s31_01_fresh",
    "migrated to 0051 by the REAL migrator over a copied directory: cpSync(MIGRATIONS_DIR, `.tmp/PLAT12-001/migrations-pre-0052`), delete 0052_documents_share_token_unique.sql from the copy, then `applyMigrations({ databaseUrl: scratchUrl, migrationsDir: copy })`. Removing only the top ordinal keeps the contiguity gate green (migrate.ts:106-118 checks min..max).",
    "the duplicate pair is then written DIRECTLY into this throwaway database \u2014 the only way to manufacture a pre-existing duplicate, since a fresh database has no rows to UPDATE. SCOPE STATED PLAINLY: `.spec/e2e-policy/operator-shell-surface.json`'s banned_patterns (which include `INSERT\\s+INTO\\s+documents`) govern packages/web/e2e/** specs through e2e_surface_check.py --test <spec> --policy; this is a packages/platform vitest integration test writing to a database it created seconds earlier and drops in afterAll. No seeded corpus, no product surface, no e2e lane, no policy amendment.",
    "dropped in afterAll with pg_terminate_backend + DROP DATABASE, on every terminal path"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN migrated_seeded_world on s12_private_pg \u2014 the sprint's private Postgres 18 at 127.0.0.1:55412, database holocron_nonprod, migrated and seeded through the real seed entrypoint WHEN the test reads pg_indexes, drizzle_migrations and information_schema.columns over the real connection, and calls the exported checkMigrationOrdinals() over the real migrations directory THEN indexdef for documents_share_token_live_unique is byte-identical to gate step 5's expected line, drizzle_migrations holds exactly one row hashed 0052_documents_share_token_unique.sql, the ordinal gate is green with 52 as the maximum ordinal, and documents.share_token is still a nullable text column",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/db/share-token-uniqueness.test.ts",
   "test_function": "PLAT12-001 AC-1 \u2014 migration 0052 lands and documents_share_token_live_unique reads byte-exact on a real migrated Postgres",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-1\"",
   "test_tier": "integration",
   "verification_service": "real migrated Postgres 18 on the sprint's private cluster (127.0.0.1:55412, database holocron_nonprod), driven by the real postgres.js client and the real applyMigrations/checkMigrationOrdinals exports",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "topology": "single-node",
    "test_tier": "integration",
    "verification_service": "real migrated Postgres 18 (127.0.0.1:55412, holocron_nonprod) \u2014 no mocked driver, no in-memory shim",
    "negative_control": {
     "would_fail_if": [
      "the migration file is absent, empty, or comment-only \u2014 the indexdef query returns zero rows, which is gate step 5's RED today",
      "the index is created without UNIQUE \u2014 indexdef reads `CREATE INDEX`, not `CREATE UNIQUE INDEX`",
      "the index is created without the partial predicate \u2014 indexdef carries no `WHERE (share_token IS NOT NULL)` tail",
      "the index is created on a different key (share_token, is_public), with NULLS NOT DISTINCT, or under a different name \u2014 the byte-exact comparison fails on any of them",
      "the index is a stub created at runtime by application code or by a test helper rather than by the migration \u2014 drizzle_migrations carries no 0052 row",
      "the file lands at an ordinal other than 0052 \u2014 checkMigrationOrdinals returns ORDINAL_COLLISION or ORDINAL_GAP and applyMigrations refuses with exitCode 2 and zero rows applied",
      "the migration added NOT NULL to share_token \u2014 information_schema reports is_nullable NO",
      "the test runs against a mock connection or a disconnect-tolerant shim \u2014 the indexdef assertion would pass with the cluster stopped"
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "migrated_seeded_world",
      "action": {
       "actor": "platform integration test (vitest, real postgres.js connection)",
       "steps": [
        "select indexdef from pg_indexes where tablename='documents' and indexname='documents_share_token_live_unique'",
        "select count(*) from drizzle_migrations where hash = '0052_documents_share_token_unique.sql'",
        "select indexname from pg_indexes where tablename='documents' order by indexname",
        "select data_type, is_nullable from information_schema.columns where table_name='documents' and column_name='share_token'",
        "call checkMigrationOrdinals() over packages/platform/src/db/migrations and read ok, errors and the maximum ordinal",
        "write the observed indexdef and the index inventory to .tmp/PLAT12-001/green/index-shape.json"
       ]
      },
      "end_state": {
       "must_observe": [
        "indexdef is byte-identical to `CREATE UNIQUE INDEX documents_share_token_live_unique ON public.documents USING btree (share_token) WHERE (share_token IS NOT NULL)`",
        "exactly `1` drizzle_migrations row hashed `0052_documents_share_token_unique.sql`",
        "checkMigrationOrdinals() returns ok `true` with `0` errors and `52` as the maximum ordinal",
        "information_schema reports documents.share_token as data_type `text`, is_nullable `YES`",
        "exactly `1` index on documents whose name contains `share_token`, named `documents_share_token_live_unique`"
       ],
       "must_not_observe": [
        "`0` rows returned by the indexdef query (today's RED, an empty result)",
        "an indexdef missing the literal `UNIQUE`",
        "an indexdef missing the literal `WHERE (share_token IS NOT NULL)`",
        "is_nullable `NO` on share_token",
        "a second new index on documents introduced by 0052 (the expected added-index count is `1`, never `2`)",
        "any ORDINAL_COLLISION, ORDINAL_GAP or ORDINAL_INVALID entry \u2014 the expected error count is `0`"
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
   "description": "GIVEN migrated_seeded_world, with documents 00000000-0000-4000-8000-b00000000007 and 00000000-0000-4000-8000-b00000000013 both present and zero rows currently holding the literal 'collision-probe' WHEN both rows are UPDATEd to share_token = 'collision-probe' inside ONE transaction \u2014 gate step 5's collision probe, verbatim THEN the second UPDATE raises SQLSTATE 23505 naming documents_share_token_live_unique, the transaction rolls back, exactly 0 rows keep 'collision-probe', and both subjects still hold the tokens they held immediately before the probe",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/db/share-token-uniqueness.test.ts",
   "test_function": "PLAT12-001 AC-2 \u2014 a second document taking a live share_token is rejected by documents_share_token_live_unique",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-2\"",
   "test_tier": "integration",
   "verification_service": "real migrated Postgres 18 on the sprint's private cluster (127.0.0.1:55412, holocron_nonprod) \u2014 the rejection is raised by the real engine, never by a test assertion standing in for it",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "topology": "single-node",
    "test_tier": "integration",
    "verification_service": "real migrated Postgres 18 (127.0.0.1:55412, holocron_nonprod)",
    "negative_control": {
     "would_fail_if": [
      "THE STATE OF THE WORLD TODAY \u2014 no index at all, an empty constraint surface: both UPDATEs succeed, two rows carry one token, the count reads 2, and selectPublicArticle's LIMIT 1 (http/article.ts:41-45) would then serve an arbitrary one of them at that share URL. This is the defect the task exists to close and it is what this AC fails on if the migration is a no-op.",
      "the index is created NON-unique \u2014 both UPDATEs succeed and the count reads 2",
      "uniqueness is enforced only in executor.ts application logic \u2014 a direct SQL write (which is what an operator-driven BFF mutation ultimately becomes) still collides, so this AC is the proof the guard is BELOW the application",
      "the error is raised by something other than this index (a CHECK constraint, a trigger, a foreign key) \u2014 the constraint name in the raised error is not documents_share_token_live_unique",
      "the error is a stub client-side throw from a mock driver with no SQLSTATE \u2014 err.code is not 23505, which is how a mocked driver or a hand-rolled pre-check would present",
      "the probe is run OUTSIDE a transaction, or the rollback is skipped \u2014 a row keeps 'collision-probe' afterwards or a subject's token changes, mutating the seeded corpus the two locked flows depend on",
      "the first UPDATE is what raises (a row-level trigger or a mis-scoped constraint) rather than the second \u2014 the probe must show UPDATE 1 succeeding before the collision"
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "migrated_seeded_world",
      "action": {
       "actor": "platform integration test (vitest, real postgres.js transaction)",
       "steps": [
        "read and record both subjects: select id, share_token from documents where id in ('00000000-0000-4000-8000-b00000000007','00000000-0000-4000-8000-b00000000013') \u2014 throw if either row is missing, never substitute another document",
        "assert select count(*) from documents where share_token='collision-probe' is 0 before the probe",
        "open one transaction and run `update documents set share_token='collision-probe' where id='00000000-0000-4000-8000-b00000000007'` then the same update for '\u2026b00000000013', capturing the raised error",
        "let the transaction roll back (the driver aborts it; never COMMIT)",
        "re-read both subjects and the collision-probe count outside the transaction",
        "write the captured SQLSTATE, constraint name and post-state to .tmp/PLAT12-001/green/collision-probe.json"
       ]
      },
      "end_state": {
       "must_observe": [
        "the FIRST update affects exactly `1` row",
        "the SECOND update throws with SQLSTATE `23505`",
        "the thrown error names the literal `documents_share_token_live_unique` (postgres.js exposes it as constraint_name; the message text reads `duplicate key value violates unique constraint \"documents_share_token_live_unique\"`)",
        "`select count(*) from documents where share_token='collision-probe'` reads exactly `0` after the transaction",
        "document \u2026b00000000007's share_token is byte-identical to the value read immediately before the probe",
        "document \u2026b00000000013's share_token is byte-identical to the value read immediately before the probe",
        "`select count(*) from documents` still reads exactly `19`"
       ],
       "must_not_observe": [
        "`2` rows carrying 'collision-probe' (the expected count is `0`)",
        "a successful second UPDATE reporting `1` row affected",
        "an error whose code is not `23505`, including a `null` or empty code from a mock",
        "an error naming any constraint other than documents_share_token_live_unique",
        "either subject's share_token differing from its pre-probe value, or reading `NULL`",
        "a documents count other than `19` after the probe"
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
   "description": "GIVEN migrated_seeded_world, where all 19 seeded documents currently hold a non-null distinct token WHEN every documents row is set to share_token = NULL inside ONE transaction that is then rolled back, and the column metadata for share_token and is_public is read THEN the NULLing raises no error and all 19 rows hold NULL simultaneously inside that transaction, share_token is still nullable text, is_public is still a nullable boolean defaulting to false, and nothing persists after the rollback",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/db/share-token-uniqueness.test.ts",
   "test_function": "PLAT12-001 AC-3 \u2014 the index is partial: every documents row may hold share_token NULL at once and the column shape is untouched",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-3\"",
   "test_tier": "integration",
   "verification_service": "real migrated Postgres 18 on the sprint's private cluster (127.0.0.1:55412, holocron_nonprod)",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "topology": "single-node",
    "test_tier": "integration",
    "verification_service": "real migrated Postgres 18 (127.0.0.1:55412, holocron_nonprod)",
    "negative_control": {
     "would_fail_if": [
      "the migration added NOT NULL to share_token \u2014 the NULLing raises SQLSTATE 23502 and a half-shared archive becomes impossible to represent",
      "the migration touched is_public (added NOT NULL, dropped or changed the default) \u2014 information_schema no longer reports boolean / YES / false, and the list executor's COALESCE over it changes behaviour underneath every library row",
      "the migration added a DEFAULT, a trigger, or a generated expression to share_token \u2014 a NULLed row comes back carrying a value, which would mint links the device never issued",
      "the rolled-back probe actually persisted \u2014 any seeded document is left with an empty (NULL) token afterwards, which would silently destroy the corpus the two locked flows and sprint 06's circulating-links spec depend on",
      "the test drives a mock or stub connection rather than the real engine \u2014 the NULL census would be an assertion about the test's own fixture rather than about Postgres",
      "HONEST LIMIT, STATED: a NON-partial unique index also permits many NULLs (Postgres treats NULLs as distinct by default), so this AC alone cannot discriminate partial from non-partial. AC-1's byte-exact indexdef is that discriminator. This AC's teeth are the NOT NULL / is_public / default regressions above."
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "migrated_seeded_world",
      "action": {
       "actor": "platform integration test (vitest, real postgres.js transaction)",
       "steps": [
        "record select count(*) from documents and select count(*) from documents where share_token is not null before the probe",
        "open one transaction, run `update documents set share_token = null`, and read `select count(*) from documents where share_token is null` inside it",
        "let the transaction roll back (never COMMIT)",
        "read data_type, is_nullable and column_default for documents.share_token and documents.is_public from information_schema.columns",
        "re-read the seeded token census outside the transaction",
        "write the in-transaction NULL census and the column metadata to .tmp/PLAT12-001/green/partial-predicate.json"
       ]
      },
      "end_state": {
       "must_observe": [
        "`update documents set share_token = null` raises `0` errors and reports exactly `19` rows",
        "inside the transaction, `count(*) where share_token is null` reads exactly `19` \u2014 many NULLs coexist under the index",
        "documents.share_token: data_type `text`, is_nullable `YES`, column_default `null`",
        "documents.is_public: data_type `boolean`, is_nullable `YES`, column_default `false`",
        "after the rollback, `count(*) where share_token is not null` reads exactly `19`, byte-equal to the pre-probe count",
        "after the rollback, `select count(*) from (select share_token from documents where share_token is not null group by share_token having count(*) > 1) x` reads exactly `0`"
       ],
       "must_not_observe": [
        "SQLSTATE `23502` (not-null violation) on the NULLing update",
        "a non-null share_token on a row the probe NULLed inside the transaction (the in-transaction non-null count must be `0`)",
        "is_public reported as is_nullable `NO`",
        "a column_default on share_token other than `null`",
        "fewer than `19` non-null tokens after the rollback, or any seeded row left empty"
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
   "description": "GIVEN scratch_duplicate_db \u2014 a throwaway database on the same cluster, migrated to 0051 through the real migrator, then holding two documents rows that share one non-null share_token WHEN the REAL applyMigrations runs against it with the full migrations directory, so 0052 is the only file left to apply THEN it returns ok:false with an error naming 0052 and the refusal code, drizzle_migrations holds no 0052 row, no index was created, and BOTH duplicate rows survive byte-identical \u2014 no dedupe, no NULLing, no delete, and no token value in the message",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/db/share-token-uniqueness.test.ts",
   "test_function": "PLAT12-001 AC-4 \u2014 the migration fails closed on pre-existing duplicate share_tokens and rewrites no data",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-4\"",
   "test_tier": "integration",
   "verification_service": "real Postgres 18 on the sprint's private cluster (127.0.0.1:55412) \u2014 a throwaway database the test creates, migrates through the real applyMigrations, and drops",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "topology": "single-node",
    "test_tier": "integration",
    "verification_service": "real Postgres 18, real applyMigrations over the real migrations directory \u2014 the failure is produced by the engine and the migrator, never by a test-side simulation",
    "negative_control": {
     "would_fail_if": [
      "the migration deduplicates, NULLs, or deletes one of the colliding rows to make itself apply \u2014 after the run the two rows are no longer both present with their original tokens, which is the single worst outcome available here: a migration that silently un-shares a document the operator published",
      "the migration is a no-op (an empty file, comment-only, `CREATE INDEX` without UNIQUE, or an index on a different column) \u2014 applyMigrations returns ok:true over a duplicate-bearing corpus and the 0052 row lands",
      "the migration swallows its own failure (an EXCEPTION handler, `IF NOT EXISTS` used to mask a real error, a DO block that RAISEs NOTICE instead of EXCEPTION) \u2014 ok:true with the duplicates still in place, the most dangerous false green in this task",
      "the migration is recorded despite failing \u2014 drizzle_migrations carries the 0052 hash, so a later run skips the file and the database is permanently unprotected while claiming to be migrated",
      "the refusal prints a share_token VALUE \u2014 a bearer capability that authorizes a stranger (http/article.ts:41-45) leaks into migration logs and CI output",
      "the scratch database was never actually migrated (an empty database, or a mock/stub migrator) \u2014 the pre-state assertion that drizzle_migrations already holds 0000 through 0051 fails, so the whole AC cannot pass vacuously",
      "the scratch database is the seeded holocron_nonprod itself \u2014 the test would be writing duplicates into the corpus the locked flows read"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "scratch_duplicate_db",
      "action": {
       "actor": "platform integration test (vitest) driving the real applyMigrations export",
       "steps": [
        "create the throwaway database on the cluster, migrate it with the real applyMigrations over a copy of the migrations directory with 0052 removed, and assert ok:true plus 52 drizzle_migrations rows (0000 through 0051) as the pre-state",
        "write two documents rows into that throwaway database carrying the same non-null share_token (the only way to manufacture a pre-existing duplicate; see the fixture's scope statement)",
        "run applyMigrations({ databaseUrl: scratchUrl }) with the REAL migrations directory",
        "read ok, exitCode, errors, migrationsApplied and the drizzle_migrations rows",
        "re-read both duplicate rows and pg_indexes on the throwaway database",
        "write the migrator result and the untouched row pair to .tmp/PLAT12-001/green/fail-closed-duplicates.json, then drop the database"
       ]
      },
      "end_state": {
       "must_observe": [
        "pre-state: drizzle_migrations holds exactly `52` rows and exactly `0` rows hashed `0052_documents_share_token_unique.sql`",
        "applyMigrations returns ok `false` with exitCode `1`",
        "the joined errors contain the literal `0052_documents_share_token_unique.sql`",
        "the joined errors contain the literal refusal code `MIGRATION_0052_DUPLICATE_SHARE_TOKEN`",
        "the error text names BOTH colliding document ids (exactly `2` ids)",
        "migrationsApplied contains `0` entries named 0052_documents_share_token_unique.sql",
        "after the refused run, drizzle_migrations still holds exactly `0` rows hashed `0052_documents_share_token_unique.sql`",
        "after the refused run, exactly `2` duplicate rows are present, both holding the SAME original share_token and their original is_public value",
        "after the refused run, pg_indexes reports exactly `0` rows named documents_share_token_live_unique on that database"
       ],
       "must_not_observe": [
        "ok `true` on a duplicate-bearing database",
        "either duplicate row deleted, left empty (NULL), or carrying a rewritten token \u2014 the surviving pair count must never drop below `2`",
        "the duplicate share_token VALUE anywhere in the error text or the captured evidence (the expected occurrence count is `0`)",
        "a `1`-row 0052 entry in drizzle_migrations (the expected count is `0`)",
        "the index existing on the throwaway database (the expected pg_indexes count is `0`)",
        "the throwaway database surviving the run \u2014 afterAll must leave `0` databases named holocron_plat12_001_dup"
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
   "description": "pg_indexes.indexdef for documents_share_token_live_unique is byte-identical to gate step 5's expected line.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "drizzle_migrations holds exactly one row whose hash is 0052_documents_share_token_unique.sql.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-1\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "checkMigrationOrdinals() returns ok true with 52 as the maximum ordinal.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-1\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The second UPDATE taking a share_token already live on another row raises SQLSTATE 23505.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-2\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The raised error names the constraint documents_share_token_live_unique.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-2\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Zero documents rows hold the literal collision-probe after the aborted transaction.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-2\""
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "Setting share_token to NULL on every documents row inside one transaction raises no error.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-3\""
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "information_schema reports documents.is_public as a nullable boolean defaulting to false.",
   "maps_to_ac": "AC-3",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-3\""
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "applyMigrations returns ok false against a database already holding two rows with one share_token.",
   "maps_to_ac": "AC-4",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-4\""
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "drizzle_migrations holds zero rows hashed 0052_documents_share_token_unique.sql on that duplicate-bearing database.",
   "maps_to_ac": "AC-4",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-4\""
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "Both duplicate rows keep their original share_token after the refused migration.",
   "maps_to_ac": "AC-4",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-4\""
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "The refusal message contains neither duplicate share_token value.",
   "maps_to_ac": "AC-4",
   "verify": "PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm vitest run packages/platform/tests/integration/db/share-token-uniqueness.test.ts --project integration -t \"PLAT12-001 AC-4\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "PLAT12-001",
  "commit_sha": "e8f6620b12223382cc2b507af6aecc707585d76c",
  "done": "Migration 0052_documents_share_token_unique.sql lands the partial unique index documents_share_token_live_unique on documents (share_token) WHERE share_token IS NOT NULL, after a pre-check that raises MIGRATION_0052_DUPLICATE_SHARE_TOKEN with colliding document ids and no token value. The proof is packages/platform/tests/integration/db/share-token-uniqueness.test.ts against Postgres 18 at 127.0.0.1:55412, database holocron_nonprod: the indexdef matched the gate byte for byte, the second collision update raised SQLSTATE 23505 and rolled back to zero rows, all 19 rows could be NULL inside one rolled-back transaction, and a throwaway duplicate database failed closed with both rows unchanged.",
  "deviations": [
    ".tmp/PLAT12-001/green/fail-closed-duplicates.json records document ids, is_public, and tokens_untouched instead of the share_token bytes, because AC-4 forbids that value in the captured evidence."
  ],
  "concerns": [
    "SPRINT.md:37's psql -c collision probe exits 1, so a set -e gate script stops before the count query that proves the rollback.",
    "seed-e2e.ts:1138 migrates holocron_nonprod before --reset truncates, so a committed duplicate makes SPRINT.md:58's restore fail instead of healing the corpus.",
    "packages/platform/src/db/schema/documents.ts:63 still declares documents_source_run_id_idx, which is not in the live catalog, so a later drizzle-kit generate would try to add it beside documents_source_run_id_uidx."
  ],
  "findings": [
    "On holocron_nonprod, seed:e2e does not take seed-e2e.ts:1168; seed-e2e.ts:1138 calls provisionNonprodNamespace, which applies migrations at nonprod.ts:95.",
    "holo.ts:5025 pretty-prints seed:e2e --json with a third argument of 2, so tail -1 is a closing brace and the ok, seed_version, documents, and document_assets fields are only in the full document.",
    "Before 0052 the live documents indexes already included documents_source_run_id_uidx and documents_publish_idempotency_key_uidx from 0024_mission_pipeline_publish.sql:9, not the plan's documents_source_run_id_idx.",
    "pnpm --filter platform typecheck:all already exits 2 with 509 errors that do not mention this test, matching tsconfig.src.json:2, and removing the new test file left the count at 509.",
    "migrate.ts:263 copies only err.message into the migrator errors, and postgres.js sets that to the primary message, so the native duplicate DETAIL is not what AC-4 reads.",
    "When beforeAll throws, Vitest 4 still exits non-zero but reports Tests 4 skipped, which is the hook failure and not an it.skip."
  ],
  "scope_impact": [
    {
      "target": "GATE:UC-SHARE-01",
      "found": "SPRINT.md:58 expects tail -1 of seed:e2e --json to contain ok, seed_version, documents, and document_assets, but holo.ts:5025 prints pretty JSON whose last line is }.",
      "change": "Judge the full JSON document, or compact it, instead of tail -1."
    },
    {
      "target": "GATE:UC-SHARE-01",
      "found": "SPRINT.md:37's psql -c probe exits 1 after the duplicate-key error even though the transaction rolls back and the following count is 0.",
      "change": "Treat that non-zero psql status as expected, or send the four statements on stdin so a set -e script can continue to the count check."
    }
  ],
  "feedback": [
    "The task cites seed-e2e.ts:1168 as the apply path for holocron_nonprod, but that line is the other branch and the nonprod path is seed-e2e.ts:1138.",
    "The background index census names documents_source_run_id_idx and omits the two unique indexes created in 0024_mission_pipeline_publish.sql:9.",
    "The typecheck:all exit 0 gate cannot pass on this tree, because tsconfig.src.json:2 already says the tests tree is not typecheck-clean."
  ]
}
```
