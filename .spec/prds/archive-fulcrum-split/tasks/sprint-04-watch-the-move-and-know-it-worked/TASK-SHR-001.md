# SHR-001 — The share-link check names every link that did not reach the new archive unchanged (same token, same document, same live state), not just an equal count

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Sequence: 4 · Wave: A
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P1
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

Proposed By: nextjs-planner

## BACKGROUND

**Problem.** The move verdict counts share tokens, and a count cannot tell a link that arrived unchanged from one that went wrong. A re-minted token, a token moved to another document, a live link made private, or a withdrawn link brought back each leave both sides holding the same number of links. A count-only verdict would then read `move: done` while links people already hold open nothing, or open the wrong document.

**Why it matters.** CAP-SHAR-01 carries `share_token` and the withdrawn state through the move verbatim: anyone holding one of the old system's links must still open the same document on the new archive, and a link withdrawn before the move must stay withdrawn. Gate steps 25, 28 and 29 read this check through `holo migrate parity`, and MOVE-006 holds `move: done` until it matches.

**Current.** Observed 2026-11-04 at holocron `8d5ae5f56`: `./bin/holo migrate parity` prints `unknown command: migrate`, and `packages/platform/src/migrate/share-links.ts` does not exist, so nothing compares share links between the old system and a new archive. The old system holds 1,886 documents, 72 of them with a `share_token`, all 72 `is_public = true`, none private with a kept token and no token duplicated (read-only SELECT). A withdrawn link leaves no row on either side: `unshare_document` sets `share_token = NULL` on the device (`packages/platform/src/mcp/executor.ts:1997`) and on the archive door (`packages/archive/src/door/tools/share.ts:79`). The archive's D1 `documents` table stores `share_token` TEXT and `is_public` INTEGER 0/1 with a unique index on every non-null token; the device stores `is_public` as a boolean with the same index.

**Desired.** One module holds two read-only statements and one comparison. The comparison calls a link identical only when its token, its document and its live state all match, and names every other link by document id and kind of change, showing only the token's first 8 characters.

**Scope this task.** The module and its test. MOVE-006 runs the two statements on the restored snapshot and the rehearsal D1, prints the result, and holds the verdict; MOVE-005 and LOAD-002 carry the two columns into the new archive.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: call a link identical only when its token bytes, its document id and its live state all match; Postgres `is_public` boolean and D1 `is_public` 1/0 normalize to one live state before comparing
- MUST: report a destination token that no source row holds as `not_on_source`: on the device a withdrawn link has no token (`unshare_document` sets `share_token = NULL`, `packages/platform/src/mcp/executor.ts:1997`), so an extra token would reopen a withdrawn or never-shared link
- MUST: Return exactly the keys `source`, `destination`, `identical`, `live` (with `source` and `destination`), `differences` (each with `document_id`, `token` and `change`) and `matches`, in snake_case. MOVE-006 prints this object unchanged under `share_links` in `holo migrate parity --json`, and gate steps 28 and 29 read `.share_links.identical`, `.share_links.live`, `.share_links.differences[].document_id`, `.change`, `.token` and `.share_links.matches` (the lead's fusion ruling: one casing per `holo migrate --json` document).
- MUST: Use exactly five change codes: `missing`, `token_changed`, `other_document`, `live_state_changed` and `not_on_source`, with one difference per changed link. A re-minted token is one `token_changed` on that document, never also `missing` and `not_on_source`; two swapped tokens are two `other_document` differences, one per source document.
- MUST: Set `matches` to true exactly when `differences` is empty, and count `identical` as the source links whose token, document id and live state all match on the destination.
- NEVER: print or return a full share token: a difference carries the token's first 8 characters followed by `…`, and the comparison object holds no other token text
- NEVER: write to either store: both statements are read-only SELECTs, and every wrangler statement in the test carries `--local --persist-to <run dir>` because the top-level D1 binding names the production database `holocron-archive`
- NEVER: use the device database or `holocron_nonprod` in the test: the source is a scratch database on the private cluster at 127.0.0.1:55404, dropped on every terminal path
- NEVER: Put a plain-words sentence for a change into the module. The human lines (`share tokens  <n>  <n>  same — <n> of <n> links identical (same token, same document, same live state)`, `share link changed: …`) are MOVE-006's to print and test, so `compareShareLinks` returns codes only.
- NEVER: Print a full seeded token in a test log or an assertion message: log the comparison object as one JSON line, and shorten any token a message names to its first 8 characters and `…`.
- STRICTLY: Read both stores for real in the test: the source through a postgres.js connection to the scratch database running `SOURCE_SHARE_LINKS_SQL`, the destination through `d1Rows(persistTo, DESTINATION_SHARE_LINKS_SQL)`. No row list is written by hand and passed to `compareShareLinks` as if a store had returned it.
- STRICTLY: Seed and drift the destination only through the pinned wrangler (`d1 execute DB --local --persist-to <run dir> --json --command <sql>`), and fail the test on a non-zero exit or `"success": false`, so a seed that did not land can never pass.
- STRICTLY: Start `DESTINATION_SHARE_LINKS_SQL` with `SELECT`: `d1Rows` and MOVE-011's D1 reader both refuse any other statement.
- STRICTLY: Select `id::text` in `SOURCE_SHARE_LINKS_SQL`, so a Postgres uuid and the same id stored as D1 TEXT compare equal.
- STRICTLY: Shorten a token to exactly its first 8 characters followed by the one character `…` (U+2026), 9 characters in all; gate step 28 reads that length as 9.

## SPECIFICATION

**Objective:** `packages/platform/src/migrate/share-links.ts` exports `SOURCE_SHARE_LINKS_SQL`, `DESTINATION_SHARE_LINKS_SQL` and `compareShareLinks(sourceRows, destinationRows)`, which returns `{source, destination, identical, live: {source, destination}, differences: [{document_id, token, change}], matches}`; MOVE-006's move verdict runs the two statements, prints the result unchanged under `share_links` in `holo migrate parity --json`, and reads `move: done` only while `matches` is true.

**Success state:** On a matched pair the check reads `identical` equal to both counts and `matches` true; a re-minted token, a live link turned private, a token the source never held, or two swapped tokens each read `matches` false and name the document and the change, while the two sides still hold equal counts.

**Exports:** From `packages/platform/src/migrate/share-links.ts`: `SOURCE_SHARE_LINKS_SQL`, `DESTINATION_SHARE_LINKS_SQL` and `compareShareLinks(sourceRows, destinationRows)`. Each statement returns rows `{id, share_token, is_public}`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_link_pair** (migration_fixture): A matched source and destination built by the test from rows shaped like the device's real share links. Source: database `holocron_shr001_<run>` on the private Postgres 18 cluster at 127.0.0.1:55404 (data directory `/tmp/holocron-s04-pg`, brought up by the test with `initdb -A trust` and `pg_ctl start -p 55404` when nothing listens there; never the device and never `holocron_nonprod`), built by `applyMigrations` from `packages/platform/src/db/migrate.ts`, holding 7 `documents` rows: 3 live links whose tokens are 36-character bare uuids (the form 60 of the device's 72 links use), 1 live link whose token is `mcp-<uuid>` (40 characters), 1 private document that still holds a token (`is_public = false`), and 2 documents with no token. Destination: a run-scoped local D1 from `createLocalArchive()` in `packages/archive/tests/harness/door-harness.ts` (archive migrations 0001-0003 applied), holding the same 7 ids with the same tokens byte for byte and `is_public` 1 on the same 4 live links and 0 on the other 3, written by `wrangler d1 execute DB --local --persist-to <run dir> --json --command <INSERT>`. The scratch database is dropped and the run directory removed on every terminal path.
  - source: 7 rows in `documents`, 5 with a `share_token`, 4 of those 5 with `is_public = true`
  - destination: the same 7 `documents.id` values, the same 5 `share_token` values byte for byte, `is_public = 1` on the same 4
  - 0 tokens held on only one side

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A link carried unchanged reads identical on both real stores [PRIMARY]

**GIVEN** the matched 7-document pair: a scratch Postgres 18 database built by `applyMigrations` and a run-scoped local D1 built by `createLocalArchive()`, both holding the same 5 tokens byte for byte on the same 5 document ids, 4 of them live and 1 on a private document  
**WHEN** the test reads the source with `SOURCE_SHARE_LINKS_SQL`, the destination with `d1Rows(persistTo, DESTINATION_SHARE_LINKS_SQL)`, and calls `compareShareLinks(sourceRows, destinationRows)`  
**THEN** it returns `{"source":5,"destination":5,"identical":5,"live":{"source":4,"destination":4},"differences":[],"matches":true}`; a Postgres `true` and a D1 `1` read as the same live state, the private link counts on both sides, and the printed line holds none of the 5 tokens in full

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/share-links.test.ts` |
| Test function | `SHR-001-CARRY` |
| Tier | `integration` |
| Verification service | real Postgres 18: a run-scoped scratch database built by the platform's own `applyMigrations` on a private cluster at 127.0.0.1:55404 (`/tmp/holocron-s04-pg`), and a run-scoped real D1 from `createLocalArchive()` (workerd's D1 engine through the pinned `wrangler d1 execute --local --persist-to`, migrated by the archive's own 0001-0003); the gate repeats the check on the rehearsal D1 on Cloudflare |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-CARRY"` |
| Positive example | on the matched 7-document pair, `compareShareLinks` over the rows of the two real stores returns `{"source":5,"destination":5,"identical":5,"live":{"source":4,"destination":4},"differences":[],"matches":true}` |
| RED input | today `packages/platform/src/migrate/share-links.ts` does not exist, so the test's import fails; a comparator that skips the boolean/integer normalization reads the 4 live links of the matched pair as `live_state_changed` and returns `identical` 1 |

SCENARIO_SUMMARY: Seven documents sit in a real Postgres scratch database and a real local D1 with the same five links; the check reads both stores and calls all five identical, the private one included.

### AC-2 — A link that changed is named by document and kind of change while both sides hold the same number of links

**GIVEN** the same matched pair  
**WHEN** the destination alone is changed four ways, each from the restored start: the `mcp-` link's token is re-minted, one live link is made private, an 8th document is added holding a live token no source row holds, and the tokens of two live links are swapped; then every change is written back  
**THEN** the check reads `identical` 4 with one `token_changed`; `identical` 4 with one `live_state_changed` and `live` `{"source":4,"destination":3}`; `source` 5, `destination` 6 with one `not_on_source`; `identical` 3 with two `other_document`; each with `matches` false, the changed document's id, and the token shown as its first 8 characters and `…`; after the write-back it reads `identical` 5, `differences` `[]` and `matches` true

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/platform/tests/integration/migrate/share-links.test.ts` |
| Test function | `SHR-001-DRIFT` |
| Tier | `integration` |
| Verification service | real Postgres 18: a run-scoped scratch database built by the platform's own `applyMigrations` on a private cluster at 127.0.0.1:55404 (`/tmp/holocron-s04-pg`), and a run-scoped real D1 from `createLocalArchive()` (workerd's D1 engine through the pinned `wrangler d1 execute --local --persist-to`, migrated by the archive's own 0001-0003); the gate repeats the check on the rehearsal D1 on Cloudflare |
| Surface policy | `null` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-DRIFT"` |
| Positive example | after the destination's `mcp-` token is replaced with a fresh `mcp-<uuid>`, the check returns `identical` 4 and one difference `{"document_id":"<that id>","token":"<first 8 characters>…","change":"token_changed"}` with `matches` false; after the original token is written back it returns `matches` true |
| RED input | a count-only comparison, the shape every other content type gets in the counts report, returns `matches` true after the destination's `mcp-` token is re-minted, because both sides still hold 5 links |

SCENARIO_SUMMARY: The destination alone has one link re-minted, made private, added or swapped in turn; each time the check names the changed document and its kind of change while both sides hold the same number of links, and after the write-back it matches again.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `identical` equals 5 when both stores hold the same 5 tokens on the same document ids with the same live state. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-CARRY"` | the matched pair: the same 5 tokens on the same 5 ids in both stores, live on the same 4 |
| TC-2 | A link whose source `is_public` is `true` and destination `is_public` is `1` counts as identical. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-CARRY"` | a live link stored as `is_public = true` in Postgres and `is_public = 1` in D1 |
| TC-3 | `source` equals 5 when one of the 5 tokens sits on a private document. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-CARRY"` | the matched pair, whose 5th token sits on a document with `is_public = false` in Postgres and `0` in D1 |
| TC-4 | `matches` is false when one destination token is re-minted and both sides hold 5 links. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-DRIFT"` | the destination's `mcp-` token replaced with a fresh `mcp-<uuid>` while the source keeps the original |
| TC-5 | A difference with `change` `not_on_source` names the document when the destination holds a token no source row holds. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-DRIFT"` | an 8th destination document holding a live token that no source row holds |
| TC-6 | A difference with `change` `live_state_changed` names the document when a live source link is private on the destination. | AC-2 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-DRIFT"` | `is_public = 0` on one destination link whose source row reads `true` |
| TC-7 | No seeded token appears in full in the comparison object when any difference is reported. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-DRIFT"` | the re-minted, privatized, extra-token and swapped pairs, each printed as one JSON line in which every token is 9 characters ending `…` |
| TC-8 | `matches` is true when the drifted rows are written back to their start values. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-DRIFT"` | the original tokens and live states written back and the 8th document deleted |

## READING LIST (canonical pattern first)

- packages/archive/migrations/0001_door_v1.sql :39-78 — the destination `documents` table: `share_token` TEXT, `is_public` INTEGER 0/1, the unique index on every non-null token
- packages/archive/src/door/tools/share.ts :1-80 — DOOR-012 token rules on the archive: a live token is never re-minted, an unshare sets the token to NULL
- packages/platform/src/mcp/executor.ts :1936-2001 — the device's share and unshare: a withdrawn link keeps no token, so withdrawal leaves no row to carry
- packages/platform/src/http/article.ts :31-50 — the old public origin serves a token only while `is_public = true`: live state is part of a link's identity
- packages/archive/tests/harness/door-harness.ts :296-332 — `createLocalArchive()`: a run-scoped D1 with the archive migrations applied
- packages/archive/tests/harness/holo-cli.ts :130-170 — `d1Rows()`: the read-only, SELECT-only D1 reader with `--local --persist-to`
- packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts :148-171 — the reviewed pattern for seeding D1 rows through the pinned wrangler with `--local --persist-to`, failing on `"success": false`
- packages/platform/tests/integration/sprint-11/document-asset-route.test.ts :150-200 — bringing up a private Postgres 18 cluster idempotently with `initdb -A trust` and `pg_ctl start`
- packages/platform/tests/integration/db/share-token-uniqueness.test.ts :100-260 — a scratch database created, migrated with `applyMigrations`, and dropped on every terminal path
- packages/platform/src/db/migrate.ts :155-175 — `applyMigrations({ databaseUrl })`, which builds the real device schema in the scratch database
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :108-122 — CAP-SHAR-01: withdrawal is permanent across the move
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :16 — `share_token` kept verbatim; withdrawn stays withdrawn
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :114-121 — migration rehearsal gates: share-token parity
- .spec/prds/archive-fulcrum-split/ROADMAP.md :694-696 — this sprint's CAP-SHAR-01 segment

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/share-links.ts (NEW)
- packages/platform/tests/integration/migrate/share-links.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/migrate/parity.ts and packages/platform/src/migrate/counts.ts - MOVE-006's; it imports this module, runs the two statements and prints the result
- packages/platform/src/cli/** - MOVE-010 and MOVE-006 own the `holo migrate` commands; this task adds no command
- packages/platform/src/migrate/source.ts, local-cluster.ts, snapshot-layout.ts, destination.ts, bundle.ts, stages.ts and stage-list.ts - MOVE-010's and MOVE-011's readers and runner, used by MOVE-006 as they are
- packages/platform/src/migrate/load/** - the cloudflare-workers lens's import, upload and re-embed stages
- packages/platform/tests/integration/migrate/harness/** - MOVE-010's fixture world; this test brings up its own scratch database
- packages/platform/src/db/** - the device schema is applied as it is
- packages/archive/** - the D1 schema and the test harness are read and imported, never changed
- .spec/e2e-policy/** - this task owns no flow and needs no policy

**EXCLUSIVE RESOURCES:** none. The private cluster at 127.0.0.1:55404 is brought up idempotently and shared by run-scoped databases (`holocron_shr001_<run>`), and the D1 lives in a run-scoped directory, so two runs of this test never collide.

## CAPABILITY CHAIN

- **touches**: CAP-SHAR-01
- **prd**: 11-technical-requirements/09-capability-chains.md CAP-SHAR-01; 11-technical-requirements/03-data-schema.md documents (share_token kept verbatim); 11-technical-requirements/11-e2e-testing.md Migration rehearsal gates (share-token parity); 11-technical-requirements/08-technical-risks.md risk 2; 08-uc-migr.md UC-MIGR-01 AC-2, AC-3
- **provide**: `packages/platform/src/migrate/share-links.ts`: `SOURCE_SHARE_LINKS_SQL` (device/snapshot `documents`: `id::text`, `share_token`, `is_public` where `share_token IS NOT NULL`), `DESTINATION_SHARE_LINKS_SQL` (the same three columns from D1), and `compareShareLinks(sourceRows, destinationRows)` returning `{source, destination, identical, live: {source, destination}, differences: [{document_id, token, change}], matches}` with `change` one of `missing`, `token_changed`, `other_document`, `live_state_changed`, `not_on_source`
- **provide**: the contract MOVE-006 consumes (MOVE-006 depends_on SHR-001): MOVE-006 runs `SOURCE_SHARE_LINKS_SQL` through MOVE-010's `openSource(<snapshot dir>).query()` and `DESTINATION_SHARE_LINKS_SQL` through MOVE-011's SELECT-only D1 path, passes both row sets to `compareShareLinks`, prints the result unchanged under the top-level `share_links` key of `holo migrate parity --json`, and reads `move: done` only while `share_links.matches` is true; that wiring sits in MOVE-006's `write_allowed`, not here
- **provide**: the CAP-SHAR-01 segment proof for this sprint: a share link counts as carried only when its token, its document and its live state are unchanged
- **consume**: at the gate: the restored snapshot's `documents` table (MOVE-004), the share columns carried byte for byte by the transform (MOVE-005), and the rehearsal D1 `documents` table written by the import (LOAD-002)
- **consume**: `documents.share_token`, `documents.is_public` and `documents_share_token_live_unique` in `packages/archive/migrations/0001_door_v1.sql` (Sprint 01 DOOR-003)
- **consume**: `applyMigrations` in `packages/platform/src/db/migrate.ts` (the device schema for the task-level source)
- **consume**: `createLocalArchive()` and `d1Rows()` in `packages/archive/tests/harness/` (Sprint 01 DOOR-016)
- **boundary_contract**: a full share token never leaves the module: differences carry the first 8 characters followed by `…`
- **boundary_contract**: read-only on both stores: no statement the module defines writes
- **boundary_contract**: the private-with-token shape (`is_public = false`, token kept) is carried and compared as private; the device holds 0 such rows today, and the check must not turn one live
- **boundary_contract**: a token on only the destination side is a difference, never ignored

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-SHAR-01)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (documents: share_token kept verbatim)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (Migration rehearsal gates: share-token parity)

**Interaction notes**

- BOUNDARIES: `.fallowrc.jsonc` declares no zone for `packages/archive/**`, and fallow reports only an import from one declared zone into another, so the test's import of `createLocalArchive()` and `d1Rows()` from `packages/archive/tests/harness/` passes `pnpm fallow:boundaries`. This is the first platform test to import archive test code; `share-links.ts` itself imports nothing from `packages/archive`.
- SEEDING THE D1: `d1Rows` refuses any statement that does not start with `SELECT`, and `holo-cli.ts` does not export its wrangler path. Resolve the pinned wrangler the way the harness does (`packages/archive/node_modules/.bin/wrangler` when present, otherwise the repository root's `node_modules/.bin/wrangler`), run it with `cwd` `packages/archive`, and pass `d1 execute DB --local --persist-to <run dir> --json --command <sql>`. Throw on a non-zero exit or `"success": false`, as `executeSql` does in `emb002-embedding-worker.test.ts` lines 148-171.
- D1 ROWS: the archive's `documents` table needs `id` and `created_at` (NOT NULL with no default); seed `id`, `title`, `share_token`, `is_public` and `created_at`. The `delivery_content_fence` trigger refuses an insert only for an id that has an uncommitted delivery staging attempt, so a fresh local D1 accepts the seed. No trigger fires on an UPDATE of `documents`.
- POSTGRES ROWS: every NOT NULL column of the device `documents` table has a default (`0000_groovy_stellaris.sql` line 127), so the source seed sets `id`, `title`, `share_token` and `is_public`. Migration 0052 gives the device the same partial unique index on `share_token` that D1 has, so a duplicate token is refused on both sides.
- CLUSTER: Homebrew Postgres 18 (`/opt/homebrew/opt/postgresql@18/bin`) with pgvector, which `applyMigrations` needs. Bring the cluster up idempotently behind a mkdir lock, as `ensurePrivateCluster()` does in `document-asset-route.test.ts` lines 150-200, with data directory `/tmp/holocron-s04-pg` and port 55404. No other Sprint 04 task uses that port or directory: MOVE-010's `local-cluster.ts` picks a free port.
- IDS: postgres.js returns a uuid as lower-case text and D1 stores the same text, so `id::text` and the D1 `id` compare byte for byte. Seed both sides with the same uuid strings.

**Pattern:**

```ts
export const SOURCE_SHARE_LINKS_SQL =
  'SELECT id::text AS id, share_token, is_public FROM documents WHERE share_token IS NOT NULL ORDER BY id';
export const DESTINATION_SHARE_LINKS_SQL =
  'SELECT id, share_token, is_public FROM documents WHERE share_token IS NOT NULL ORDER BY id';

type ShareRow = { id: string; share_token: string; is_public: boolean | number | null };
const isLive = (row: ShareRow): boolean => row.is_public === true || row.is_public === 1;
const shorten = (token: string): string => `${token.slice(0, 8)}…`;

export function compareShareLinks(source: ShareRow[], destination: ShareRow[]) {
  const destByToken = new Map(destination.map((row) => [row.share_token, row]));
  const destByDoc = new Map(destination.map((row) => [row.id, row]));
  const sourceTokens = new Set(source.map((row) => row.share_token));
  const sourceDocs = new Set(source.map((row) => row.id));
  const differences: { document_id: string; token: string; change: string }[] = [];
  let identical = 0;
  for (const s of source) {
    const d = destByToken.get(s.share_token);
    const reminted = destByDoc.get(s.id);
    if (!d && reminted && !sourceTokens.has(reminted.share_token))
      differences.push({ document_id: s.id, token: shorten(reminted.share_token), change: 'token_changed' });
    else if (!d) differences.push({ document_id: s.id, token: shorten(s.share_token), change: 'missing' });
    else if (d.id !== s.id) differences.push({ document_id: s.id, token: shorten(s.share_token), change: 'other_document' });
    else if (isLive(d) !== isLive(s)) differences.push({ document_id: s.id, token: shorten(s.share_token), change: 'live_state_changed' });
    else identical += 1;
  }
  for (const d of destination)
    if (!sourceTokens.has(d.share_token) && !sourceDocs.has(d.id))
      differences.push({ document_id: d.id, token: shorten(d.share_token), change: 'not_on_source' });
  return {
    source: source.length, destination: destination.length, identical,
    live: { source: source.filter(isLive).length, destination: destination.filter(isLive).length },
    differences, matches: differences.length === 0,
  };
}
```

**Pattern source:** packages/archive/src/door/tools/share.ts:1-80 (token rules); packages/platform/src/mcp/executor.ts:1936-2001 (unshare sets the token to NULL); packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts:148-171 (seeding D1 through the pinned wrangler)

**Anti-pattern:** Comparing counts only; comparing `is_public` with `===` across a Postgres boolean and a D1 integer; filtering the source with `WHERE is_public`; reporting a re-minted token as `missing` plus `not_on_source`; returning or logging a full token; writing to either store from the module; handing `compareShareLinks` a row list written in the test instead of rows read from the two stores; `INSERT OR REPLACE` when seeding D1.

## AGENT INSTRUCTIONS (TDD Flow)

1. Read `createLocalArchive()` and `d1Rows()` in `packages/archive/tests/harness/`, `applyMigrations` in `packages/platform/src/db/migrate.ts`, and the destination `documents` table in `packages/archive/migrations/0001_door_v1.sql` as they are. Change none of them.
2. Write `packages/platform/tests/integration/migrate/share-links.test.ts` first. Its `beforeAll` brings up the private cluster at 127.0.0.1:55404, creates `holocron_shr001_<run>`, runs `applyMigrations({ databaseUrl })`, and inserts the 7 source rows of `share_link_pair`; it calls `createLocalArchive()` and inserts the same 7 ids into the D1 through the pinned wrangler. Its `afterAll` drops the database and calls `dispose()` on every terminal path, including a failed seed. `SHR-001-CARRY` runs the AC-1 case. `SHR-001-DRIFT` runs the four AC-2 changes, each from the restored start, then the write-back, reading both stores again after every change.
3. RED: run both verify commands. They fail importing `packages/platform/src/migrate/share-links.ts`, which does not exist. Save the output in the evidence directory the dispatch names, outside the worktree.
4. GREEN: write `share-links.ts`, run both verify commands, and save the output beside the RED log. The GREEN log holds each case's comparison object as one JSON line and no token in full.
5. Run the lint, typecheck and boundaries gates below, then confirm `git diff --name-only` lists only WRITE-ALLOWED paths.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-CARRY"` | exit 0 | on the matched 7-document pair, `compareShareLinks` over the rows of the two real stores returns `{"source":5,"destination":5,"identical":5,"live":{"source":4,"destination":4},"differences":[],"matches":true}` |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t "SHR-001-DRIFT"` | exit 0 | after the destination's `mcp-` token is replaced with a fresh `mcp-<uuid>`, the check returns `identical` 4 and one difference `{"document_id":"<that id>","token":"<first 8 characters>…","change":"token_changed"}` with `matches` false; after the original token is written back it returns `matches` true |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/share-links.ts packages/platform/tests/integration/migrate/share-links.test.ts` | exit 0 | the task's two files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where `share-links.ts` and its test compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform/src/migrate/share-links.ts` imports nothing outside `packages/platform`, and the test's imports from `packages/archive/tests/harness/` reach no declared zone |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the two listed paths changed |

## AGENT ASSIGNMENT

- planner `nextjs-planner` / implementer `nextjs-implementer` / reviewer `nextjs-reviewer`
- Rationale: A share link is the public reader address (`/article/:shareToken`, `packages/platform/src/http/hono-app.ts:254`) that Sprint 05's reader must find unchanged after the move. The nextjs suite owns that reader surface, and this task is the check that every link in circulation keeps its address, its document and its live state; MOVE-006 runs it inside the move verdict.
- Standing reviewer: `security-reviewer` reviews this task alongside `nextjs-reviewer`, because it reads every share token in both stores.

## EVIDENCE GATES

- RED and GREEN logs in the evidence directory the dispatch names, outside the worktree and never committed
- the GREEN log holds, per case, the comparison object as one JSON line: `source`, `destination`, `identical`, `live`, `differences` and `matches`
- every token in the logs is 9 characters ending `…`; no seeded token appears in full
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Both tests read two real stores: a Postgres 18 scratch database built by `applyMigrations` and a run-scoped local D1 built by the archive's own migrations. No row list was written in the test and handed to `compareShareLinks` as a store's answer.
- Every change in AC-2 was made in the destination D1 through the pinned wrangler, and the written-back pair reads `matches` true, so no answer is cached.
- A re-minted link is one `token_changed`, never `missing` plus `not_on_source`; a swap is two `other_document` differences.
- The returned keys are the snake_case names in CRITICAL CONSTRAINTS, because MOVE-006 prints the object unchanged and gate steps 28 and 29 read those keys.
- Both statements start with `SELECT`, and the module writes nothing.
- security-reviewer: no full token in the module's return value, the test logs or any assertion message; a withdrawn link cannot come back live unnoticed (`not_on_source`, `live_state_changed`); both stores are read only.
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED.

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** MOVE-006

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE-COMMON.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

OPEN OWNER QUESTION (needed by SHR-001, MOVE-006 and LOAD-002; not answered): the move's done-test says 'share tokens 67', but on 2026-11-04 the old system held 72 shared links, all live, and none withdrawn-with-a-token. Should the done-test read 'the same number on both sides, taken from the snapshot' instead of 67? Until the owner answers, gate steps 25, 28 and 29 read the snapshot's own share-token count on both sides. This task's own tests do not wait on the answer.

GATE STEPS that exercise this task: 25 (`share tokens  72  72  same — 72 of 72 links identical (same token, same document, same live state)`, the snapshot's count on both sides), 28 (one carried link turned private on the rehearsal D1 only; `holo migrate parity … --json` reads `{"move":"not done","identical":71,"live":{"source":72,"destination":71},"differences":[{"same_document":true,"change":"live_state_changed","shown":9}],"matches":false}`) and 29 (the link restored; `{"move":"done","identical":72,"differences":[],"matches":true}`). They run on the restored snapshot and the rehearsal D1, so they also wait on the open snapshot questions MOVE-004 waits on.

SHAPE: this task owns no locked flow, so AC-1 is its one PRIMARY criterion and AC-2 is a second task-local criterion on the same file; `integration_obligations` is empty. SHR-001 is in `available_after` of MOVE-006's obligation for FLOW-MIGR01-counts-side-by-side, whose test (`counts.test.ts`) also acts out the share-link change at flow level (gate steps 10, 25, 28 and 29).

SETTLED IN FUSION: MOVE-006 depends on SHR-001, imports its three exports, runs `SOURCE_SHARE_LINKS_SQL` through MOVE-010's `openSource().query` and `DESTINATION_SHARE_LINKS_SQL` through MOVE-011's SELECT-only D1 path, prints the result unchanged under `share_links`, and reads the share-token row `same` and `move: done` only while `share_links.matches` is true. Every `holo migrate --json` document uses snake_case keys (the lead kept `share_links` and `document_id`, declining frontend-designer's camelCase request), and `move` is `done` or `not done`.

WORDING (frontend-designer, for MOVE-006's human lines; this module returns codes only): `missing` — "this link is on the old system but not on the new archive; anyone holding it would find nothing"; `token_changed` — "this document's link has a different address on the new archive; the link already sent would stop working"; `other_document` — "this link opens a different document on the new archive"; `live_state_changed` — "this link is live on one side and private on the other"; `not_on_source` — "this link is not shared on the old system; carrying it would reopen a link that was withdrawn or never shared".

WITHDRAWN STATE: neither database keeps a row for a withdrawn link, because unshare sets the token to NULL. In this sprint 'withdrawn stays withdrawn' is enforced as two checks: no destination token the source lacks (`not_on_source`) and no private link made live (`live_state_changed`). Finding for Sprint 05, reported and not planned here: its link list with live and withdrawn status and its withdrawn sweep need a list of withdrawn tokens that neither database keeps.

GATE NUMBER, SAID PLAINLY: the frozen gate sentence says 67 share tokens; the old system held 72 on 2026-11-04. The gate sentence is not changed here; the steps read the snapshot's own count plus identity.

REAL SERVICES: the tests need Homebrew Postgres 18 with pgvector and the pinned wrangler on the test machine; they need no Cloudflare account and touch neither the device nor `holocron_nonprod`. When Postgres 18 or wrangler is missing they fail; they never skip. The gate steps repeat the check on the rehearsal D1 on Cloudflare.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "SHR-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "share_link_pair": {
   "description": "A matched source and destination built by the test from rows shaped like the device's real share links. Source: database `holocron_shr001_<run>` on the private Postgres 18 cluster at 127.0.0.1:55404 (data directory `/tmp/holocron-s04-pg`, brought up by the test with `initdb -A trust` and `pg_ctl start -p 55404` when nothing listens there; never the device and never `holocron_nonprod`), built by `applyMigrations` from `packages/platform/src/db/migrate.ts`, holding 7 `documents` rows: 3 live links whose tokens are 36-character bare uuids (the form 60 of the device's 72 links use), 1 live link whose token is `mcp-<uuid>` (40 characters), 1 private document that still holds a token (`is_public = false`), and 2 documents with no token. Destination: a run-scoped local D1 from `createLocalArchive()` in `packages/archive/tests/harness/door-harness.ts` (archive migrations 0001-0003 applied), holding the same 7 ids with the same tokens byte for byte and `is_public` 1 on the same 4 live links and 0 on the other 3, written by `wrangler d1 execute DB --local --persist-to <run dir> --json --command <INSERT>`. The scratch database is dropped and the run directory removed on every terminal path.",
   "seed_method": "migration_fixture",
   "records": [
    "source: 7 rows in `documents`, 5 with a `share_token`, 4 of those 5 with `is_public = true`",
    "destination: the same 7 `documents.id` values, the same 5 `share_token` values byte for byte, `is_public = 1` on the same 4",
    "0 tokens held on only one side"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the matched 7-document pair: a scratch Postgres 18 database built by `applyMigrations` and a run-scoped local D1 built by `createLocalArchive()`, both holding the same 5 tokens byte for byte on the same 5 document ids, 4 of them live and 1 on a private document WHEN the test reads the source with `SOURCE_SHARE_LINKS_SQL`, the destination with `d1Rows(persistTo, DESTINATION_SHARE_LINKS_SQL)`, and calls `compareShareLinks(sourceRows, destinationRows)` THEN it returns `{\"source\":5,\"destination\":5,\"identical\":5,\"live\":{\"source\":4,\"destination\":4},\"differences\":[],\"matches\":true}`; a Postgres `true` and a D1 `1` read as the same live state, the private link counts on both sides, and the printed line holds none of the 5 tokens in full",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/share-links.test.ts",
   "test_function": "SHR-001-CARRY",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t \"SHR-001-CARRY\"",
   "positive_example": "on the matched 7-document pair, `compareShareLinks` over the rows of the two real stores returns `{\"source\":5,\"destination\":5,\"identical\":5,\"live\":{\"source\":4,\"destination\":4},\"differences\":[],\"matches\":true}`",
   "red_input": "today `packages/platform/src/migrate/share-links.ts` does not exist, so the test's import fails; a comparator that skips the boolean/integer normalization reads the 4 live links of the matched pair as `live_state_changed` and returns `identical` 1",
   "test_tier": "integration",
   "verification_service": "real Postgres 18: a run-scoped scratch database built by the platform's own `applyMigrations` on a private cluster at 127.0.0.1:55404 (`/tmp/holocron-s04-pg`), and a run-scoped real D1 from `createLocalArchive()` (workerd's D1 engine through the pinned `wrangler d1 execute --local --persist-to`, migrated by the archive's own 0001-0003); the gate repeats the check on the rehearsal D1 on Cloudflare",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres 18: a run-scoped scratch database built by the platform's own `applyMigrations` on a private cluster at 127.0.0.1:55404 (`/tmp/holocron-s04-pg`), and a run-scoped real D1 from `createLocalArchive()` (workerd's D1 engine through the pinned `wrangler d1 execute --local --persist-to`, migrated by the archive's own 0001-0003); the gate repeats the check on the rehearsal D1 on Cloudflare",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the comparator compares counts only, so it cannot tell an identical set from a re-minted one",
      "Postgres `is_public` (boolean `true`) is compared with D1 `is_public` (integer `1`) without normalizing, so 4 live links read `live_state_changed` and `identical` is 1",
      "the source query omits `id::text`, so every uuid id differs from its D1 text id and every link reads `other_document`",
      "the module returns a hardcoded empty `differences` list and never reads either store",
      "the private-with-token row is dropped by a `WHERE is_public` filter, so `source` reads 4"
     ]
    },
    "evidence": {
     "forms": [
      "db_query",
      "stdout"
     ],
     "examples": [
      "the comparison object printed by the test as one JSON line: `{\"source\":5,\"destination\":5,\"identical\":5,\"live\":{\"source\":4,\"destination\":4},\"differences\":[],\"matches\":true}`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the share check reads both real stores and calls a link identical only when its token bytes, its document id and its live state all match",
     "examples": [
      "two read-only SELECT statements, one per store, and a comparison keyed by token",
      "a boolean/integer normalization of `is_public` before comparing"
     ]
    },
    "cases": [
     {
      "start_ref": "share_link_pair",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `SOURCE_SHARE_LINKS_SQL` from `packages/platform/src/migrate/share-links.ts` against the scratch Postgres database",
        "run `DESTINATION_SHARE_LINKS_SQL` against the run's local D1 with `d1Rows(persistTo, DESTINATION_SHARE_LINKS_SQL)` from `packages/archive/tests/harness/holo-cli.ts`",
        "call `compareShareLinks(sourceRows, destinationRows)` and print its result as one JSON line"
       ]
      },
      "end_state": {
       "must_observe": [
        "`source` 5",
        "`destination` 5",
        "`identical` 5",
        "`live` `{\"source\":4,\"destination\":4}`",
        "`differences` `[]`",
        "`matches` `true`"
       ],
       "must_not_observe": [
        "`identical` 0",
        "a `live_state_changed` difference",
        "`source` 4",
        "any of the 5 seeded tokens in full in the printed line"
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
   "description": "GIVEN the same matched pair WHEN the destination alone is changed four ways, each from the restored start: the `mcp-` link's token is re-minted, one live link is made private, an 8th document is added holding a live token no source row holds, and the tokens of two live links are swapped; then every change is written back THEN the check reads `identical` 4 with one `token_changed`; `identical` 4 with one `live_state_changed` and `live` `{\"source\":4,\"destination\":3}`; `source` 5, `destination` 6 with one `not_on_source`; `identical` 3 with two `other_document`; each with `matches` false, the changed document's id, and the token shown as its first 8 characters and `…`; after the write-back it reads `identical` 5, `differences` `[]` and `matches` true",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/migrate/share-links.test.ts",
   "test_function": "SHR-001-DRIFT",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t \"SHR-001-DRIFT\"",
   "positive_example": "after the destination's `mcp-` token is replaced with a fresh `mcp-<uuid>`, the check returns `identical` 4 and one difference `{\"document_id\":\"<that id>\",\"token\":\"<first 8 characters>…\",\"change\":\"token_changed\"}` with `matches` false; after the original token is written back it returns `matches` true",
   "red_input": "a count-only comparison, the shape every other content type gets in the counts report, returns `matches` true after the destination's `mcp-` token is re-minted, because both sides still hold 5 links",
   "test_tier": "integration",
   "verification_service": "real Postgres 18: a run-scoped scratch database built by the platform's own `applyMigrations` on a private cluster at 127.0.0.1:55404 (`/tmp/holocron-s04-pg`), and a run-scoped real D1 from `createLocalArchive()` (workerd's D1 engine through the pinned `wrangler d1 execute --local --persist-to`, migrated by the archive's own 0001-0003); the gate repeats the check on the rehearsal D1 on Cloudflare",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres 18: a run-scoped scratch database built by the platform's own `applyMigrations` on a private cluster at 127.0.0.1:55404 (`/tmp/holocron-s04-pg`), and a run-scoped real D1 from `createLocalArchive()` (workerd's D1 engine through the pinned `wrangler d1 execute --local --persist-to`, migrated by the archive's own 0001-0003); the gate repeats the check on the rehearsal D1 on Cloudflare",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the comparator compares counts only, so a re-minted token leaves `matches` `true` with 5 links on each side",
      "a destination token the source does not hold is ignored, so a link withdrawn on the source (where unshare left no token) could reopen unseen",
      "`is_public` is not part of the comparison, so a live link turned private passes",
      "a difference prints the full token instead of its first 8 characters",
      "the module caches its first answer, so the restored pair still reads `matches` `false`",
      "the module is a stub with a hardcoded `matches: true` and an empty `differences` list that never reads either store"
     ]
    },
    "evidence": {
     "forms": [
      "db_query",
      "stdout"
     ],
     "examples": [
      "`{\"identical\":4,\"differences\":[{\"document_id\":\"<id>\",\"token\":\"mcp-1a2b…\",\"change\":\"token_changed\"}],\"matches\":false}`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the share check names each link that changed between the two real stores, by document id and kind of change, while the two sides hold the same number of links",
     "examples": [
      "a keyed comparison emitting `missing`, `token_changed`, `other_document`, `live_state_changed` and `not_on_source`",
      "a token shortened to 8 characters before it enters any difference"
     ]
    },
    "cases": [
     {
      "start_ref": "share_link_pair",
      "action": {
       "actor": "cli_user",
       "steps": [
        "in the destination D1 only, replace the `mcp-<uuid>` link's token with a fresh `mcp-<uuid>` (`UPDATE documents SET share_token = ?` through `wrangler d1 execute --local --persist-to`)",
        "read both stores again with `SOURCE_SHARE_LINKS_SQL` and `DESTINATION_SHARE_LINKS_SQL` and call `compareShareLinks`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`source` 5 and `destination` 5",
        "`identical` 4",
        "exactly 1 difference: that document's id with `change` `token_changed` and `token` equal to the first 8 characters of the fresh token followed by `…`",
        "`matches` `false`"
       ],
       "must_not_observe": [
        "`matches` `true`",
        "`identical` 5",
        "`differences` empty",
        "the fresh or the original token in full"
       ]
      }
     },
     {
      "start_ref": "share_link_pair",
      "action": {
       "actor": "cli_user",
       "steps": [
        "from the pair restored to its start, set `is_public = 0` on one live link in the destination D1 only",
        "read both stores again with `SOURCE_SHARE_LINKS_SQL` and `DESTINATION_SHARE_LINKS_SQL` and call `compareShareLinks`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`identical` 4",
        "exactly 1 difference with that document's id and `change` `live_state_changed`",
        "`live` `{\"source\":4,\"destination\":3}`",
        "`matches` `false`"
       ],
       "must_not_observe": [
        "`matches` `true`",
        "`differences` empty"
       ]
      }
     },
     {
      "start_ref": "share_link_pair",
      "action": {
       "actor": "cli_user",
       "steps": [
        "from the pair restored to its start, insert an 8th document into the destination D1 only, holding a live token that no source row holds",
        "read both stores again with `SOURCE_SHARE_LINKS_SQL` and `DESTINATION_SHARE_LINKS_SQL` and call `compareShareLinks`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`source` 5",
        "`destination` 6",
        "exactly 1 difference with the 8th document's id and `change` `not_on_source`",
        "`matches` `false`"
       ],
       "must_not_observe": [
        "`matches` `true`",
        "`destination` 5",
        "`differences` empty"
       ]
      }
     },
     {
      "start_ref": "share_link_pair",
      "action": {
       "actor": "cli_user",
       "steps": [
        "from the pair restored to its start, swap the tokens of two live links in the destination D1 only",
        "read both stores again with `SOURCE_SHARE_LINKS_SQL` and `DESTINATION_SHARE_LINKS_SQL` and call `compareShareLinks`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`identical` 3",
        "exactly 2 differences, one per swapped document id, each with `change` `other_document`",
        "`matches` `false`"
       ],
       "must_not_observe": [
        "`matches` `true`",
        "`identical` 5",
        "`differences` empty"
       ]
      }
     },
     {
      "start_ref": "share_link_pair",
      "action": {
       "actor": "cli_user",
       "steps": [
        "write the original tokens and live states back into the destination D1 and delete the 8th document",
        "read both stores again with `SOURCE_SHARE_LINKS_SQL` and `DESTINATION_SHARE_LINKS_SQL` and call `compareShareLinks`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`identical` 5",
        "`differences` `[]`",
        "`matches` `true`"
       ],
       "must_not_observe": [
        "`matches` `false`",
        "a `token_changed` difference",
        "`identical` 0"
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
   "description": "`identical` equals 5 when both stores hold the same 5 tokens on the same document ids with the same live state.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t \"SHR-001-CARRY\"",
   "positive_example": "the matched pair: the same 5 tokens on the same 5 ids in both stores, live on the same 4"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "A link whose source `is_public` is `true` and destination `is_public` is `1` counts as identical.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t \"SHR-001-CARRY\"",
   "positive_example": "a live link stored as `is_public = true` in Postgres and `is_public = 1` in D1"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`source` equals 5 when one of the 5 tokens sits on a private document.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t \"SHR-001-CARRY\"",
   "positive_example": "the matched pair, whose 5th token sits on a document with `is_public = false` in Postgres and `0` in D1"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`matches` is false when one destination token is re-minted and both sides hold 5 links.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t \"SHR-001-DRIFT\"",
   "positive_example": "the destination's `mcp-` token replaced with a fresh `mcp-<uuid>` while the source keeps the original"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "A difference with `change` `not_on_source` names the document when the destination holds a token no source row holds.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t \"SHR-001-DRIFT\"",
   "positive_example": "an 8th destination document holding a live token that no source row holds"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "A difference with `change` `live_state_changed` names the document when a live source link is private on the destination.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t \"SHR-001-DRIFT\"",
   "positive_example": "`is_public = 0` on one destination link whose source row reads `true`"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "No seeded token appears in full in the comparison object when any difference is reported.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t \"SHR-001-DRIFT\"",
   "positive_example": "the re-minted, privatized, extra-token and swapped pairs, each printed as one JSON line in which every token is 9 characters ending `…`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "`matches` is true when the drifted rows are written back to their start values.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/share-links.test.ts -t \"SHR-001-DRIFT\"",
   "positive_example": "the original tokens and live states written back and the 8th document deleted"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/migrate/share-links.ts (NEW)",
   "packages/platform/tests/integration/migrate/share-links.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/platform/src/migrate/parity.ts and packages/platform/src/migrate/counts.ts - MOVE-006's; it imports this module, runs the two statements and prints the result",
   "packages/platform/src/cli/** - MOVE-010 and MOVE-006 own the `holo migrate` commands; this task adds no command",
   "packages/platform/src/migrate/source.ts, local-cluster.ts, snapshot-layout.ts, destination.ts, bundle.ts, stages.ts and stage-list.ts - MOVE-010's and MOVE-011's readers and runner, used by MOVE-006 as they are",
   "packages/platform/src/migrate/load/** - the cloudflare-workers lens's import, upload and re-embed stages",
   "packages/platform/tests/integration/migrate/harness/** - MOVE-010's fixture world; this test brings up its own scratch database",
   "packages/platform/src/db/** - the device schema is applied as it is",
   "packages/archive/** - the D1 schema and the test harness are read and imported, never changed",
   ".spec/e2e-policy/** - this task owns no flow and needs no policy"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->

## Handoff

```json
{
  "task": "SHR-001",
  "commit_sha": "3dbff1570450cbcf11d414bdddd343c50b1d67a6",
  "done": "Added `packages/platform/src/migrate/share-links.ts`, which holds two read-only SELECTs — `SOURCE_SHARE_LINKS_SQL` (device/snapshot side, `id::text` so a Postgres uuid compares byte for byte with the archive's TEXT id) and `DESTINATION_SHARE_LINKS_SQL` (archive side, starts with SELECT because `d1Rows` refuses anything else) — plus `compareShareLinks(sourceRows, destinationRows)` returning exactly `{source, destination, identical, live:{source,destination}, differences:[{document_id, token, change}], matches}`. A link counts identical only when its token bytes, its document id and its live state all match, with Postgres `true` and D1 `1` normalized to one live state; every other link is named once with one of `missing`, `token_changed`, `other_document`, `live_state_changed`, `not_on_source`, and a difference carries the token's first 8 characters and `…` (9 characters). The integration test reads both real stores — a run-scoped scratch Postgres 18 database built by `applyMigrations` on the private cluster at 127.0.0.1:55404, and a run-scoped local D1 from `createLocalArchive()` seeded and drifted only through the pinned `wrangler d1 execute --local --persist-to`, throwing on a non-zero exit or `\"success\": false` — and covers a carried pair, a re-minted token, a link made private, an archive token no source row holds, two swapped tokens, a link the archive lost, and the write-back that reads `matches` true again.",
  "deviations": [
    "A fifth drift case (`missing`, delete one destination link) exists inside SHR-001-DRIFT that AC-2 does not list, and the test prints one `[SHR-001] stores {...}` line naming the scratch database and the D1 run directory. Both live in the two allowed files and change no verify command.",
    "The task's typecheck gate (`pnpm typecheck`) does not compile this task's files: root `tsconfig.json` excludes `packages/platform/**` and `tests/**`. I additionally ran the platform package's own gate (`tsgo --noEmit -p packages/platform/tsconfig.src.json`, exit 0, covers the module) and checked the whole-package project (`-p packages/platform/tsconfig.json`, which covers the test) for my two paths: no errors from them. That project is already dirty — 523 errors at baseline with my files stashed — as its own `tsconfig.src.json` comment documents."
  ],
  "concerns": [
    "`differences` order is the order the stores returned rows, not source order. MOVE-006 must not index into the array when it prints the human lines.",
    "The private-with-token row counts as private only because `isLive()` treats `null`/`undefined` as not live. Today both stores default `is_public`, so this is sound, but a later nullable column would read private silently instead of failing.",
    "The `missing` case is my addition, not the task's; a reviewer who wants SHR-001-DRIFT to match AC-2 literally can drop that one block without touching the module.",
    "The comparison object is small and unbounded only by the number of documents two stores hold (1,886 today); MOVE-006 prints it whole under `share_links`, which is fine at this size but is the largest single object in `holo migrate parity --json`."
  ],
  "findings": [
    "The default vitest reporter here suppresses console output for a passing test, so `console.log`-based evidence — the pattern `packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts:142` uses — never reaches a log produced by the gate's own verify command. `process.stdout.write` does. Any earlier task whose receipts depended on `console.log` printed less than it claimed.",
    "A share token that equals its own document id leaks in full: `document_id` is printed unshortened, and the schema permits token == id. Any fixture or real row shaped that way defeats the 8-character rule without touching the token field.",
    "The `platform` package is named `platform`, not `@holocron/platform`: `pnpm --filter @holocron/platform typecheck` matches nothing and exits 0, which would look like a pass.",
    "Root `tsconfig.json` excludes `packages/platform/**`, so `pnpm typecheck` cannot detect a type error in any platform task, and `packages/platform`'s `typecheck:all` project carries 523 pre-existing errors (proven by stashing my files and re-running).",
    "Homebrew postgresql@18's pgvector lands at `/opt/homebrew/share/postgresql@18/extension/vector.control`, not under `opt/postgresql@18/share/postgresql@18/`, so `CREATE EXTENSION vector` in `applyMigrations` works with no extra configuration — the path the task file implies would have looked missing.",
    "`wrangler d1 execute --command` accepts a multi-row INSERT and a multi-branch `CASE` UPDATE, which is what keeps the ~50 restores in this file under the integration lane's 180 s test timeout (the whole DRIFT case runs in about 21 s)."
  ],
  "scope_impact": [],
  "feedback": [
    "The `typecheck (root)` gate is vacuous for this task: `pnpm typecheck` excludes `packages/platform/**` and `tests/**`. Point the gate at `packages/platform` (its `typecheck` for the module) instead of the repo root.",
    "TC-1 through TC-8 each name one of the two AC verify commands, so their receipts can only duplicate AC-1 and AC-2. Either give the test criteria their own named test cases or drop the TC rows.",
    "AC-1's `RED input` says the test's import fails, which is true and is what I captured, but it is a weak RED for the normalization requirement: a stronger RED would be the comparator without the boolean/integer normalization reading `identical` 1, which no command in the task file can produce.",
    "The fixture should state that a seeded token is never equal to a document id, since `document_id` is printed in full and the token-shortening rule is what the evidence gate checks."
  ]
}
```
