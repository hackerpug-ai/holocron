# MOVE-006 — `holo migrate parity` shows each moving content type's source and destination counts side by side, checks every share link and search vector by identity, and holds the move at not done while anything differs

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Sequence: 4 · Wave: C
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** No command prints a source count beside a destination count, so nobody can tell whether a copy is complete. `bin/holo migrate parity` prints `unknown command: migrate` (observed 2026-11-04 at `fcf04b190`).

**Why it matters.** UC-MIGR-01 AC-2 and AC-3 (T-MIGR-002, T-MIGR-003): source and destination counts side by side for each content type, and the move held at not done while any differs. CAP-SHAR-01 needs every share link carried with the same token, document and live state, and OBL-MIGR01-6 needs the vector ids to equal the passage ids, because equal counts can hide a wrong index. Gate steps 10, 25, 26, 27, 28, 29 and 30 read this report.

**Current.** MOVE-010 provides `openSource(<snapshot dir>)`; MOVE-011 provides `readDestination(env)` (D1 counts through `wrangler d1 execute --remote`, R2 objects through Cloudflare's R2 list API, Vectorize ids through paged `list-vectors`) and the `MOVING_TABLES` / `LEFT_ON_OLD_SYSTEM` lists; MOVE-007 provides `runKnownAnswerSearches()` and exports `doorUrl()` and `padRow()` from `clients.ts`; SHR-001 provides `compareShareLinks()`, `SOURCE_SHARE_LINKS_SQL` and `DESTINATION_SHARE_LINKS_SQL`. On 2026-11-04 the old system held 1,886 documents, 11,895 passages, 1,155 file objects and 72 share tokens, all live.

**Desired.** `holo migrate parity --snapshot <dir> --env <name> [--searches <file>] [--json]` prints a `source:` and a `destination:` line, a padded table of every moving type with both counts and `same` or `differs`, the `left on the old system:` line, the creation-writer line, one line per changed share link, the known-answer summary, and the verdict last; exit 0 done, 1 not done, 2 malformed or no `--env`, 4 could not check.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Read the source count from the snapshot's restored Postgres and the destination count from the archive's own D1, R2 and Vectorize at the moment of the command; never from the runner's checkpoint or log (OBL-MIGR01-2).
- MUST: Count every type in MOVE-011's `MOVING_TABLES` plus share tokens and search vectors; print the types in `LEFT_ON_OLD_SYSTEM` (chat history, citations) on one `left on the old system:` line with their source counts and reason, which does not hold the move.
- MUST: Count a file object on the destination only when its D1 row exists and its R2 object exists with the row's byte size; count search vectors as equal only when the set of vector ids equals the set of D1 passage ids (OBL-MIGR01-6).
- MUST: Compare share links with SHR-001's `compareShareLinks()` on the rows of `SOURCE_SHARE_LINKS_SQL` (the snapshot, through `openSource().query`) and `DESTINATION_SHARE_LINKS_SQL` (the rehearsal D1, through MOVE-011's SELECT-only D1 path), print its result unchanged under `share_links` in `--json`, and read the share-token row `same` and `move: done` only while `share_links.matches` is true (CAP-SHAR-01).
- MUST: Derive `move: done` from all checks at once: counts, share-link identity, vector identity, creation writer 0, and MOVE-007's known-answer verdict; the not-done line names every failing check as a plain clause.
- NEVER: Read `move: done` on equal counts alone: a carried link turned private, or a wrong-id index of the right size, holds the move.
- NEVER: Print a whole share token: a token prints as its first 8 characters and `…`; one `share link changed:` line per change up to 10, then `and <n> more`.
- NEVER: Run without `--env`: its absence exits 2 with MOVE-011's sentence `holo migrate: production is never read or written by a rehearsal command; pass --env <rehearsal stack>`.
- NEVER: Report a door refusal or an unreachable fleet `embed` role as not done: either exits 4.
- STRICTLY: The table has the header row `TYPE  SOURCE  DESTINATION  RESULT`, columns padded with MOVE-007's exported `padRow()`, human numbers with thousands separators; tests match rows by whitespace runs, for example /documents\s+1,886\s+1,886\s+same/.
- STRICTLY: The verdict is always the last line: `move: done`, or `move: not done — <clause>; <clause>` with clauses in table order: `<type> differ: source <n>, destination <m>`, `<k> share link changed (listed above)`, `search vectors differ: <a> passages have no vector, <b> vectors have no passage`, `creation writer recorded on <a> of <n> imported documents (must be 0)`, `known-answer searches not passed: …`, `known-answer searches not run — pass --searches <file>`.
- STRICTLY: `--json` keys are snake_case: `move` (`done` | `not done`), `reasons`, `source {snapshot, taken_at}`, `destination {env, d1, door}`, `counts[{type, source, destination, same}]`, `left_on_old_system[{type, count, why}]`, `creation_writer {documents, with_writer}`, `share_links` (SHR-001's return unchanged), `vectors {passages, vectors, missing, extra}`, `searches`.

## SPECIFICATION

**Objective:** `holo migrate parity` prints every moving content type's source and destination counts side by side from both live stores, checks every share link and every vector by identity, and reports `move: done` only when everything matches and the known-answer searches pass.

**Success state:** On the snapshot rehearsal every row reads `same` (documents 1,886 and 1,886 on 2026-11-05 figures, file objects 1,155 and 1,155, passages 11,895 and 11,895, share tokens 72 and 72 with `72 of 72 links identical`, search vectors 11,895 with every id matching), chat history and citations are named on the `left on the old system:` line, and the last line is `move: done`; anything that differs turns the last line into `move: not done — <reason>; <reason>` and exit 1.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **empty_rehearsal_with_snapshot** (cli): The fixture snapshot `<run>/snap` (made by the real runner) beside an empty rehearsal archive: the rehearsal stack right after `bin/holo migrate reset --env rehearsal` (LOAD-001), before `holo migrate rehearse` has run; a read key issued on it by `bin/holo clients issue migrate-<run> --scopes archive:read --env rehearsal` (reset keeps client keys).
  - rehearsal D1 documents count 0
  - rehearsal bucket 0 objects
  - rehearsal Vectorize index 0 vectors for this archive
- **rehearsed_fixture** (cli): The fixture snapshot copied onto the rehearsal archive by the real runner: starting from an empty rehearsal archive (`bin/holo migrate reset --env rehearsal`, LOAD-001), `bin/holo migrate rehearse --dataset fixture --snapshot <run>/snap --env rehearsal` ran every registered stage in order (export, d1-import with the full-text index, r2-upload, embed-queue) to its last line `rehearsal copied — vectors are made in the background; …`, and the test then polled `bin/holo migrate vectors --env rehearsal` until it printed `missing 0, extra 0` (the rehearsal Worker's minute cron makes the vectors through Workers AI into `cf-bge-large-en-v1.5`, about 8 minutes for 200 documents); a read key exists on the rehearsal archive, issued by `bin/holo clients issue migrate-<run> --scopes archive:read --env rehearsal` and revoked in afterAll.
  - the rehearsal D1 holds 200 documents and the rehearsal bucket holds 3 objects named by `file_objects.r2_key`
  - the rehearsal Vectorize index holds one vector per migrated passage id
- **known_answers_fixture** (cli): `<run>/known-answers.json` written by the test, shaped `[{"query": "…", "document": "<id or exact title>"}]` and named q01…q05 by file order: q01 `frugal tariff math` → document 20 `Serving economics of small models` (`00000000-0000-4000-8000-b00000000014`), none of whose words appears in that document's title or text even as a substring (measured 2026-11-08 through the rehearsal door: rank 1 of 10, `search_fts` totalResults 0); q02 `Batch size above 32 stops improving throughput on the smaller node` → document 18; q03–q05 the exact titles of three other public documents in the world, each naming its own document.
  - 5 searches
  - exactly 1 search (q01) whose words appear nowhere in its document

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Each moving type's two counts sit side by side, and the move reads done only when everything matches [PRIMARY]

**GIVEN** the fixture snapshot `<run>/snap` beside the rehearsal archive, first emptied by `bin/holo migrate reset --env rehearsal`, then rehearsed by the real runner with its vectors made, a read key in `HOLO_ARCHIVE_KEY` and the five-search file `<run>/known-answers.json`  
**WHEN** the operator runs `bin/holo migrate parity --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json` on the empty archive and on the rehearsed one, then without `--searches`, then with one carried link turned private on the new archive only (`--json` and human), then with that link set back  
**THEN** the empty archive prints the header row `TYPE  SOURCE  DESTINATION  RESULT`, exactly 7 rows, `documents  200  0  differs`, the `left on the old system:` line naming chat history and citations, and a last line starting `move: not done — documents differ: source 200, destination 0` (exit 1); the rehearsed archive reads `same` on every row, `share tokens` with `links identical (same token, same document, same live state)`, `search vectors` with `every id matches a passage`, `creation writer recorded on 0 of 200 imported documents`, `known-answer searches: passed — 5 of 5 …` and `move: done` (exit 0), every count equal to its store's own count; without `--searches` the last line is `move: not done — known-answer searches not run — pass --searches <file>` (exit 1); the private link leaves every count equal but turns the share-token row to `differs`, names the document with an 8-character token and `…`, and ends `move: not done — 1 share link changed (listed above)` (exit 1) until the link is set back and `move: done` returns

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-MIGR01-counts-side-by-side` |
| Test file | `packages/platform/tests/integration/migrate/counts.test.ts` |
| Test function | `FLOW-MIGR01-counts-side-by-side` |
| Tier | `e2e` |
| Verification service | the real `bin/holo` CLI reading the snapshot's restored Postgres 18 cluster and the rehearsal stack's real D1, R2 bucket and Vectorize index on Cloudflare |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-counts-side-by-side"` |
| Positive example | after rehearsing the fixture: `documents  200  200  same` … `file objects  3  3  same` … `share tokens  <n>  <n>  same — <n> of <n> links identical (same token, same document, same live state)` … `search vectors  <p>  <p>  same — every id matches a passage` … `creation writer recorded on 0 of 200 imported documents` … `move: done`, exit 0 |
| RED input | today `bin/holo migrate parity ...` prints `unknown command: migrate` and exits 2; no command anywhere prints a source count beside a destination count |

SCENARIO_SUMMARY: Against an empty and then a rehearsed archive the operator reads each type's source and destination counts side by side, `move: not done` and then `move: done`; a missing search file and a carried link turned private each hold the move with a named reason.

### AC-2 — One missing file holds the move at not done until it is restored [not primary]

**GIVEN** the rehearsed fixture: the rehearsal archive holding the fixture's 200 documents and 3 file objects with their vectors made  
**WHEN** the test reads one file object's `r2_key` from the rehearsal D1, deletes that object with `wrangler r2 object delete <rehearsal bucket>/<r2_key> --remote`, the operator runs parity, runs `bin/holo migrate rehearse --dataset fixture --snapshot <run>/snap --env rehearsal` again, and runs parity again  
**THEN** the first parity reads `file objects  3  2  differs` with every other row `same` and the last line `move: not done — file objects differ: source 3, destination 2` (exit 1); the rehearse's `r2-upload:` line reports 1 object uploaded and 2 already verified; the second parity reads `file objects  3  3  same` and `move: done` (exit 0)

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-MIGR01-mismatch-holds` |
| Test file | `packages/platform/tests/integration/migrate/counts.test.ts` |
| Test function | `FLOW-MIGR01-mismatch-holds` |
| Tier | `e2e` |
| Verification service | the real `bin/holo` CLI reading the snapshot's restored Postgres 18 cluster and the rehearsal stack's real D1, R2 bucket and Vectorize index; the R2 object removed with real `wrangler r2 object delete --remote` and restored by the real `holo migrate rehearse` |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-mismatch-holds"` |
| Positive example | after deleting one R2 object: `move: not done — file objects differ: source 3, destination 2`, exit 1; after the rehearse rerun: `move: done`, exit 0 |
| RED input | today `bin/holo migrate parity ...` prints `unknown command: migrate` and exits 2, so no verdict exists to hold |

SCENARIO_SUMMARY: The operator deletes one file from the new archive, reads `move: not done` naming file objects and both counts, reruns the rehearsal, which uploads exactly that file, and reads `move: done`.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `bin/holo migrate parity` prints a row matching /documents\s+200\s+200\s+same/ when the fixture has been rehearsed. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-counts-side-by-side"` |
| TC-2 | `bin/holo migrate parity` ends `move: done` when every row is same and the searches pass. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-counts-side-by-side"` |
| TC-3 | `bin/holo migrate parity` ends `move: not done` when run without `--searches`. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-counts-side-by-side"` |
| TC-4 | `bin/holo migrate parity` ends `move: not done — 1 share link changed (listed above)` when one carried link is private on the new archive only. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-counts-side-by-side"` |
| TC-5 | `bin/holo migrate parity` ends `move: not done — file objects differ: source 3, destination 2` when one R2 object is deleted. | AC-2 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-mismatch-holds"` |
| TC-6 | `bin/holo migrate parity` ends `move: done` when the rehearse rerun has uploaded the deleted object again. | AC-2 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-mismatch-holds"` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :154-158 — T-MIGR-002 and T-MIGR-003
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :12-35 — the ported tables; chat history and citations have no D1 table yet (left on the old system pending the owner)
- packages/archive/migrations/0001_door_v1.sql :150-180 — file_objects.r2_key and document_assets on the destination
- packages/platform/src/mcp/executor.ts :1983-2001 — the old system's unshare erases the token, so withdrawn tokens with a token are rare
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md :172-186 — a wrong-id index fails even when counts match
- packages/platform/src/cli/commands/clients.ts :545-580 — the column padding `list` uses; export and reuse it for the counts table instead of a second padder

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/counts.ts (NEW)
- packages/platform/src/migrate/parity.ts (NEW)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/integration/migrate/counts.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/migrate/share-links.ts - SHR-001's comparison; called, never copied
- packages/platform/src/migrate/destination.ts and packages/platform/src/migrate/bundle.ts - MOVE-011's reader and lists
- packages/platform/src/migrate/known-answers.ts and packages/platform/src/cli/commands/clients.ts - MOVE-007's
- packages/platform/src/migrate/load/** - the cloudflare-workers lens's stages
- packages/archive/** - the verdict reads the archive's stores; it changes nothing in the archive package

**EXCLUSIVE RESOURCES**: `cf:holocron-archive-rehearsal` — both flows empty, rehearse and perturb the one shared rehearsal stack, so no other task's rehearsal test may run at the same time.

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01, CAP-EMBD-01, CAP-SHAR-01
- **prd**: UC-MIGR-01 AC-2; UC-MIGR-01 AC-3; T-MIGR-002; T-MIGR-003; OBL-MIGR01-2; OBL-MIGR01-3; OBL-MIGR01-6; CHG-015; 11-e2e-testing.md migration rehearsal gates (per-table count parity, share-token parity, file integrity, embedding completeness); J-MIGRATION-WATCH count leg
- **provide**: `holo migrate parity --snapshot <dir> --env <name> [--searches <file>] [--json]` with exit 0 done / 1 not done / 2 bad input or no `--env` / 4 could not check
- **provide**: `countSides({snapshot, env})` → per-type {source, destination, same, detail}
- **consume**: MOVE-010 `openSource(<snapshot dir>)` and the migrate group
- **consume**: MOVE-011 `readDestination(env)`, `MOVING_TABLES` and `LEFT_ON_OLD_SYSTEM`
- **consume**: MOVE-007 `runKnownAnswerSearches()`, and `doorUrl()` and `padRow()` exported from `clients.ts`
- **consume**: SHR-001 `compareShareLinks()`, `SOURCE_SHARE_LINKS_SQL`, `DESTINATION_SHARE_LINKS_SQL`
- **consume**: the cloudflare-workers lens's rehearsal stack, imported rows, uploaded objects and vectors (output to count, not code)
- **boundary_contract**: read only on both sides
- **boundary_contract**: the verdict names every failing check
- **boundary_contract**: production (the top-level configuration) is refused, through `readDestination`
- **boundary_contract**: `--json` keys are snake_case: `move` (`done` | `not done`), `reasons`, `source`, `destination`, `counts[{type, source, destination, same}]`, `left_on_old_system`, `creation_writer`, `share_links` (SHR-001's return unchanged), `vectors`, `searches`

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md (T-MIGR-002, T-MIGR-003)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (migration rehearsal gates: per-table count parity, share-token parity, file integrity, embedding completeness)
- frontend-designer wording, section G (round `proposals/frontend-designer.part1.json`); nextjs-planner's share-link change sentences (round `fusion/nextjs-planner.part1.json`)

**Interaction notes**

- THE HEADER: `source: snapshot <absolute dir> (the old system, taken <UTC time>)` and `destination: rehearsal archive holocron-archive-rehearsal (door https://holocron-archive-rehearsal.justin-d51.workers.dev/mcp)` (the door from `doorUrl()`).
- THE TABLE ROWS, in this order: documents, sources, passages, attachments, file objects, share tokens, search vectors. The share-token row reads `share tokens  72  72  same — 72 of 72 links identical (same token, same document, same live state)` or `share tokens  72  72  differs — 1 link changed`; the vector row reads `search vectors  11,895  11,895  same — every id matches a passage`.
- AFTER THE TABLE: `left on the old system: chat history 137 conversations, 1,171 chat messages; citations 164 — the new archive has no table for them yet; the old system keeps them and every snapshot holds a copy`; then `creation writer recorded on 0 of 1,886 imported documents`; then each `share link changed: document <id> "<title>" (token 1a2b3c4d…) — <sentence>`; then MOVE-007's one `known-answer searches: …` line; then the verdict.
- SHARE-LINK SENTENCES by change code: `missing` — this link is on the old system but not on the new archive; anyone holding it would find nothing. `token_changed` — this document's link has a different address on the new archive; the link already sent would stop working. `other_document` — this link opens a different document on the new archive. `live_state_changed` — this link is live on one side and private on the other. `not_on_source` — this link is not shared on the old system; carrying it would reopen a link that was withdrawn or never shared.
- GATE STEPS 28 AND 29 read the JSON with `jq` paths `.move`, `.share_links.identical`, `.share_links.live`, `.share_links.differences[] | {document_id, change, token}` and `.share_links.matches`; keep those names.

**Pattern:**

```ts
// packages/platform/src/migrate/parity.ts
const counts = await countSides({ snapshot, env });            // counts.ts: MOVING_TABLES, file objects with R2 size, vector ids
const shareLinks = compareShareLinks(
  await source.query(SOURCE_SHARE_LINKS_SQL),
  await destination.select(DESTINATION_SHARE_LINKS_SQL));
const searches = searchesFile ? await runKnownAnswerSearches({ snapshot, env, searches: searchesFile }) : null;
const reasons = [...countReasons(counts), ...shareReasons(shareLinks), ...vectorReasons(counts), ...writerReasons(counts), ...searchReasons(searches)];
print(reasons.length === 0 ? 'move: done' : `move: not done — ${reasons.join('; ')}`);
process.exitCode = reasons.length === 0 ? 0 : 1;
```

**Pattern source:** packages/platform/src/cli/commands/clients.ts:545-580 (the column padding to reuse) and packages/archive/migrations/0001_door_v1.sql:150-180 (file_objects.r2_key and document_assets on the destination)

**Anti-pattern:** Destination counts from the checkpoint; file objects counted from D1 rows alone; vectors compared by count alone; share tokens compared by count alone; a second share-link comparison instead of SHR-001's; a whole token in the output; a verdict line that is not last.

## AGENT INSTRUCTIONS (TDD Flow)

Read `source.ts`, `destination.ts`, `bundle.ts`, `known-answers.ts`, `share-links.ts` and `clients.ts` (lines 545-580) as MOVE-010, MOVE-011, MOVE-007 and SHR-001 left them. Write `packages/platform/tests/integration/migrate/counts.test.ts` first with both tokens and capture both flows' RED with `run_flow.py --expect red`: each fails because `bin/holo migrate parity` prints `unknown command: migrate`. Then write `counts.ts` and `parity.ts`, register `parity` in `commands/migrate.ts`, and turn both flows GREEN with their locked commands. The share-link drill and the R2 deletion are actions under test, not seeds; restore what each case changed before the next.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED FLOW-MIGR01-counts-side-by-side | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-04-watch-the-move-and-know-it-worked --flow FLOW-MIGR01-counts-side-by-side --expect red` | exit non-zero: `bin/holo migrate parity` prints `unknown command: migrate` | the tree as it stands before this task's code, with the test written |
| RED FLOW-MIGR01-mismatch-holds | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-04-watch-the-move-and-know-it-worked --flow FLOW-MIGR01-mismatch-holds --expect red` | exit non-zero: `bin/holo migrate parity` prints `unknown command: migrate` | the tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-counts-side-by-side"` | exit 0 | after rehearsing the fixture: `documents  200  200  same` … `file objects  3  3  same` … `share tokens  <n>  <n>  same — <n> of <n> links identical (same token, same document, same live state)` … `search vectors  <p>  <p>  same — every id matches a passage` … `creation writer recorded on 0 of 200 imported documents` … `move: done`, exit 0 |
| GREEN AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-mismatch-holds"` | exit 0 | after deleting one R2 object: `move: not done — file objects differ: source 3, destination 2`, exit 1; after the rehearse rerun: `move: done`, exit 0 |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/counts.ts packages/platform/src/migrate/parity.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/integration/migrate/counts.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports no code from `packages/archive` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The move verdict is the migration runner's own judgement (mastra lens): it composes the source reader, the destination reader, the share-link comparison and the known-answer result into one report and one exit code.

## EVIDENCE GATES

- both flows' RED captures (`.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-counts-side-by-side.red.log`, `.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-mismatch-holds.red.log`) and GREEN evidence (`.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-counts-side-by-side.json`, `.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-mismatch-holds.json`)
- each printed count beside the store's own `count(*)` or id count in the GREEN evidence
- no whole share token, no key and no stub, mock, skipped test or fake success anywhere in the diff or the evidence
- integration obligation `IO-FLOW-MIGR01-counts-side-by-side` (post-integration, mandatory): The obligation passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-counts-side-by-side"` exits 0 on the trunk, with the empty archive reading `move: not done`, the rehearsed archive reading `same` on every row and `move: done`, and a carried link turned private holding the move at `1 share link changed (listed above)`. Available after: LOAD-001, LOAD-002, LOAD-004, LOAD-005, MOVE-005, MOVE-006, MOVE-007, MOVE-011, SHR-001.
- integration obligation `IO-FLOW-MIGR01-mismatch-holds` (post-integration, mandatory): The obligation passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t "FLOW-MIGR01-mismatch-holds"` exits 0 on the trunk, with one deleted R2 object reading `move: not done — file objects differ: source 3, destination 2` and the rehearse rerun restoring `move: done`. Available after: LOAD-004, MOVE-005, MOVE-006, MOVE-011.

## REVIEW CRITERIA

- Both flows ran the real `bin/holo` CLI against the snapshot's restored Postgres and the rehearsal stack's real D1, R2 and Vectorize; each negative control fails the stated way
- The share-token row and `move: done` read `share_links.matches` from SHR-001's `compareShareLinks()`; no second comparison exists
- File objects need the R2 object with the row's size; vectors need equal id sets; the verdict is the last line and names every failing check
- Missing `--env` exits 2; a door refusal or a down `embed` role exits 4
- Standing reviewer `security-reviewer` reviews alongside `mastra-reviewer`: share tokens print as 8 characters and `…` only
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MOVE-010 (the reader of the snapshot's restored cluster and the migrate group), MOVE-011 (the destination reader every destination count comes from, and the moving-table lists), MOVE-007 (the known-answer verdict the move verdict includes, and the exported door address and column padding), SHR-001 (compareShareLinks and the two share statements the verdict runs)
- **Blocks:** MOVE-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- lefthook.yml
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE-COMMON.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

OPEN OWNER QUESTIONS (not answered; the run asks them before it starts): question 1, the operator's ~25 known-answer searches (without them the gate's parity never reads `move: done`); question 5, the gate's 67 share tokens against the 72 the old system held on 2026-11-04 — the steps read the snapshot's own count on both sides; question 6, whether chat history and citations stay on the old system (as written here) or move now, which would move them from the `left on the old system:` line into the table once a destination table exists; question 8, whether the rehearsal machine's `CLOUDFLARE_API_TOKEN` can list R2 objects, which MOVE-011's reader needs for the file-object count.

FUSION F5 (2026-11-04): this task depends on SHR-001 and owns the wire: the call to `compareShareLinks()` and the `share_links` key sit only in this task's `write_allowed` (`parity.ts`, `counts.ts`). SHR-001 writes only `share-links.ts` and its own test.

FUSION F6: chat history and citations have no destination table; `LEFT_ON_OLD_SYSTEM` in `bundle.ts` names them and this report prints them on one line that does not hold the move. The plan departs from 03-data-schema.md and T-MIGR-001 here until the owner answers question 6.

SHARE TOKENS (F7): the frozen gate sentence says 67; this report compares the snapshot's own count on both sides plus identity. The gate sentence is not changed here.

GATE STEPS: 10, 25, 28 and 29 act out FLOW-MIGR01-counts-side-by-side; 26 and 27 act out FLOW-MIGR01-mismatch-holds; step 30 reruns this command after MOVE-008's delta.

## Amendments

AMENDMENT 1 (2026-11-08) — the q01 fixture datum, not the rule. Cause: MOVE-007 measured, on the live rehearsed archive, that its original q01 (`cost per token across providers` → document 20) could not satisfy the contract it was written against — document 20 ranked 14 of 100 and the door's `search_fts` answered totalResults 1 for that query, so "inside the door's first 10" and "zero archive-wide lexical matches" could not both hold. MOVE-007 amended q01 to `frugal tariff math` → document 20 `Serving economics of small models` (`00000000-0000-4000-8000-b00000000014`), measured at rank 1 of 10 with `search_fts` totalResults 0, and none of its three words appears in that document's title or body even as a substring. This task passes the same five-search file into `parity`, so its `known_answers_fixture` now names the measured q01 — in the FIXTURES section and in the REQUIREMENT-CONTRACT fixture description alike. `parity` itself is unchanged: it still prints MOVE-007's one `known-answer searches: …` line and still reads `move: done` only when that verdict passes.

What did NOT change: the five-search count, q02–q05, the "exactly 1 search (q01) whose words appear nowhere in its document" property, every expected output line and exit code (0 done, 1 not done, 2 malformed or no `--env`, 4 could not check), both flows and their `run_cmd`s, the ≥ 80 % same-top rule, the found-within-10 depth, the `--json` keys, the WRITE-ALLOWED set and the exclusive resource. The rule this amendment preserves is intact: a search found by meaning alone needs the named document inside the door's first 10 **and** `lexical_matches` 0. The fixture was moved to meet the rule; the rule was not relaxed. No code change is implied.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "MOVE-006",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "empty_rehearsal_with_snapshot": {
   "description": "The fixture snapshot `<run>/snap` (made by the real runner) beside an empty rehearsal archive: the rehearsal stack right after `bin/holo migrate reset --env rehearsal` (LOAD-001), before `holo migrate rehearse` has run; a read key issued on it by `bin/holo clients issue migrate-<run> --scopes archive:read --env rehearsal` (reset keeps client keys).",
   "seed_method": "cli",
   "records": [
    "rehearsal D1 documents count 0",
    "rehearsal bucket 0 objects",
    "rehearsal Vectorize index 0 vectors for this archive"
   ]
  },
  "rehearsed_fixture": {
   "description": "The fixture snapshot copied onto the rehearsal archive by the real runner: starting from an empty rehearsal archive (`bin/holo migrate reset --env rehearsal`, LOAD-001), `bin/holo migrate rehearse --dataset fixture --snapshot <run>/snap --env rehearsal` ran every registered stage in order (export, d1-import with the full-text index, r2-upload, embed-queue) to its last line `rehearsal copied — vectors are made in the background; …`, and the test then polled `bin/holo migrate vectors --env rehearsal` until it printed `missing 0, extra 0` (the rehearsal Worker's minute cron makes the vectors through Workers AI into `cf-bge-large-en-v1.5`, about 8 minutes for 200 documents); a read key exists on the rehearsal archive, issued by `bin/holo clients issue migrate-<run> --scopes archive:read --env rehearsal` and revoked in afterAll.",
   "seed_method": "cli",
   "records": [
    "the rehearsal D1 holds 200 documents and the rehearsal bucket holds 3 objects named by `file_objects.r2_key`",
    "the rehearsal Vectorize index holds one vector per migrated passage id"
   ]
  },
  "known_answers_fixture": {
   "description": "`<run>/known-answers.json` written by the test, shaped `[{\"query\": \"…\", \"document\": \"<id or exact title>\"}]` and named q01…q05 by file order: q01 `frugal tariff math` → document 20 `Serving economics of small models` (`00000000-0000-4000-8000-b00000000014`), none of whose words appears in that document's title or text even as a substring (measured 2026-11-08 through the rehearsal door: rank 1 of 10, `search_fts` totalResults 0); q02 `Batch size above 32 stops improving throughput on the smaller node` → document 18; q03–q05 the exact titles of three other public documents in the world, each naming its own document.",
   "seed_method": "cli",
   "records": [
    "5 searches",
    "exactly 1 search (q01) whose words appear nowhere in its document"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the fixture snapshot `<run>/snap` beside the rehearsal archive, first emptied by `bin/holo migrate reset --env rehearsal`, then rehearsed by the real runner with its vectors made, a read key in `HOLO_ARCHIVE_KEY` and the five-search file `<run>/known-answers.json` WHEN the operator runs `bin/holo migrate parity --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json` on the empty archive and on the rehearsed one, then without `--searches`, then with one carried link turned private on the new archive only (`--json` and human), then with that link set back THEN the empty archive prints the header row `TYPE  SOURCE  DESTINATION  RESULT`, exactly 7 rows, `documents  200  0  differs`, the `left on the old system:` line naming chat history and citations, and a last line starting `move: not done — documents differ: source 200, destination 0` (exit 1); the rehearsed archive reads `same` on every row, `share tokens` with `links identical (same token, same document, same live state)`, `search vectors` with `every id matches a passage`, `creation writer recorded on 0 of 200 imported documents`, `known-answer searches: passed — 5 of 5 …` and `move: done` (exit 0), every count equal to its store's own count; without `--searches` the last line is `move: not done — known-answer searches not run — pass --searches <file>` (exit 1); the private link leaves every count equal but turns the share-token row to `differs`, names the document with an 8-character token and `…`, and ends `move: not done — 1 share link changed (listed above)` (exit 1) until the link is set back and `move: done` returns",
   "flow_ref": "FLOW-MIGR01-counts-side-by-side",
   "test_file": "packages/platform/tests/integration/migrate/counts.test.ts",
   "test_function": "FLOW-MIGR01-counts-side-by-side",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-counts-side-by-side\"",
   "positive_example": "after rehearsing the fixture: `documents  200  200  same` … `file objects  3  3  same` … `share tokens  <n>  <n>  same — <n> of <n> links identical (same token, same document, same live state)` … `search vectors  <p>  <p>  same — every id matches a passage` … `creation writer recorded on 0 of 200 imported documents` … `move: done`, exit 0",
   "red_input": "today `bin/holo migrate parity ...` prints `unknown command: migrate` and exits 2; no command anywhere prints a source count beside a destination count",
   "test_tier": "e2e",
   "verification_service": "the real `bin/holo` CLI reading the snapshot's restored Postgres 18 cluster and the rehearsal stack's real D1, R2 bucket and Vectorize index on Cloudflare",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/migration-runner-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real `bin/holo` CLI reading the snapshot's restored Postgres 18 cluster and the rehearsal stack's real D1, R2 bucket and Vectorize index on Cloudflare",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "destination counts are taken from the runner's own checkpoint instead of the stores, so the empty archive reads `200` for documents",
      "a moving content type is missing from the report, so `attachments` or `search vectors` has no row",
      "file objects are counted from D1 rows only, so a deleted R2 object is not seen",
      "the verdict ignores the known-answer result, so `move: done` prints with no `--searches`",
      "the vector row compares counts only, so a same-count wrong-id index reads `same`",
      "share tokens are compared by count only, so a carried link turned private still reads `move: done`",
      "the report prints a whole share token, so a link anyone could open lands in scrollback"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "db_query",
      "api_response"
     ],
     "examples": [
      "`documents  200  200  same`",
      "`move: done`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves each content type's source count, read from the snapshot's Postgres, is printed beside its destination count, read from the archive's own D1, bucket and index, and that the move reads done only when every pair is equal and the known-answer searches pass",
     "examples": [
      "a counts table built from openSource and readDestination",
      "a verdict that composes counts, vector identity, compareShareLinks and runKnownAnswerSearches"
     ]
    },
    "cases": [
     {
      "start_ref": "empty_rehearsal_with_snapshot",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`bin/holo migrate parity --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the header row `TYPE  SOURCE  DESTINATION  RESULT` (columns separated by runs of spaces)",
        "exactly 7 table rows, one each for `documents`, `sources`, `passages`, `attachments`, `file objects`, `share tokens` and `search vectors`",
        "a row matching /documents\\s+200\\s+0\\s+differs/",
        "a row matching /file objects\\s+3\\s+0\\s+differs/",
        "a `left on the old system:` line naming chat history and citations",
        "last line starting `move: not done — documents differ: source 200, destination 0`",
        "exit code 1"
       ],
       "must_not_observe": [
        "`move: done`",
        "a destination count other than `0`",
        "a `citations` or `chat messages` row in the table"
       ]
      }
     },
     {
      "start_ref": "rehearsed_fixture",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`bin/holo migrate parity --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json`",
        "compare each source count with `select count(*)` through `openSource('<run>/snap')` and each destination count with `wrangler d1 execute ... --env rehearsal --remote` and `wrangler vectorize list-vectors`"
       ]
      },
      "end_state": {
       "must_observe": [
        "a row matching /documents\\s+200\\s+200\\s+same/",
        "a row matching /file objects\\s+3\\s+3\\s+same/",
        "the share tokens row reading `same` with `links identical (same token, same document, same live state)`",
        "`same` on every row, including `search vectors` with `every id matches a passage`",
        "`creation writer recorded on 0 of 200 imported documents`",
        "`known-answer searches: passed — 5 of 5 found their document on the new archive`",
        "last line `move: done`",
        "exit code 0",
        "every printed count equal to that store's own `count(*)` or id count"
       ],
       "must_not_observe": [
        "`differs`",
        "`move: not done`",
        "a destination count of 0"
       ]
      }
     },
     {
      "start_ref": "rehearsed_fixture",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the same command without `--searches`"
       ]
      },
      "end_state": {
       "must_observe": [
        "last line `move: not done — known-answer searches not run — pass --searches <file>`"
       ],
       "must_not_observe": [
        "`move: done`",
        "exit code 0"
       ]
      }
     },
     {
      "start_ref": "rehearsed_fixture",
      "action": {
       "actor": "cli_user",
       "steps": [
        "read one shared document id with `wrangler d1 execute <rehearsal D1> --env rehearsal --remote --json --command \"select id from documents where share_token is not null order by id limit 1\"`",
        "turn it private on the new archive only: `wrangler d1 execute <rehearsal D1> --env rehearsal --remote --command \"update documents set is_public = 0 where id = '<id>'\"`",
        "`bin/holo migrate parity --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json --json`, then the same command without `--json`",
        "set `is_public = 1` back on that id and run the human command again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the JSON `move` is `not done` and `share_links.matches` is false with one difference whose `change` is `live_state_changed` and whose `token` is 9 characters long",
        "the share tokens row matching /share tokens\\s+(\\d+)\\s+\\1\\s+differs/ (equal counts, still differs)",
        "a `share link changed:` line naming that document id",
        "last line `move: not done — 1 share link changed (listed above)` and exit code 1",
        "after the link is set back: last line `move: done` and exit code 0"
       ],
       "must_not_observe": [
        "`move: done` while the link is private",
        "an empty `share_links.differences` (0 changed links) while the link is private",
        "a full share token printed",
        "a row matching /documents\\s+200\\s+200\\s+differs/"
       ]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the rehearsed fixture: the rehearsal archive holding the fixture's 200 documents and 3 file objects with their vectors made WHEN the test reads one file object's `r2_key` from the rehearsal D1, deletes that object with `wrangler r2 object delete <rehearsal bucket>/<r2_key> --remote`, the operator runs parity, runs `bin/holo migrate rehearse --dataset fixture --snapshot <run>/snap --env rehearsal` again, and runs parity again THEN the first parity reads `file objects  3  2  differs` with every other row `same` and the last line `move: not done — file objects differ: source 3, destination 2` (exit 1); the rehearse's `r2-upload:` line reports 1 object uploaded and 2 already verified; the second parity reads `file objects  3  3  same` and `move: done` (exit 0)",
   "flow_ref": "FLOW-MIGR01-mismatch-holds",
   "test_file": "packages/platform/tests/integration/migrate/counts.test.ts",
   "test_function": "FLOW-MIGR01-mismatch-holds",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-mismatch-holds\"",
   "positive_example": "after deleting one R2 object: `move: not done — file objects differ: source 3, destination 2`, exit 1; after the rehearse rerun: `move: done`, exit 0",
   "red_input": "today `bin/holo migrate parity ...` prints `unknown command: migrate` and exits 2, so no verdict exists to hold",
   "test_tier": "e2e",
   "verification_service": "the real `bin/holo` CLI reading the snapshot's restored Postgres 18 cluster and the rehearsal stack's real D1, R2 bucket and Vectorize index; the R2 object removed with real `wrangler r2 object delete --remote` and restored by the real `holo migrate rehearse`",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/migration-runner-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real `bin/holo` CLI reading the snapshot's restored Postgres 18 cluster and the rehearsal stack's real D1, R2 bucket and Vectorize index; the R2 object removed with real `wrangler r2 object delete --remote` and restored by the real `holo migrate rehearse`",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the verdict is computed from D1 rows only, so the deleted R2 object leaves `move: done`",
      "the not-done line does not name the type, so `file objects` and its two counts are missing",
      "the rerun of rehearse trusts its checkpoint, so the deleted object is never uploaded again and `move: done` never returns"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "`move: not done — file objects differ: source 3, destination 2`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves one missing file object on the new archive holds the move at not done naming the type and both counts, and that restoring it lets the move reach done",
     "examples": [
      "an R2 listing joined to file_objects rows in the counts",
      "a stage verify that re-uploads a missing object"
     ]
    },
    "cases": [
     {
      "start_ref": "rehearsed_fixture",
      "action": {
       "actor": "cli_user",
       "steps": [
        "read one `r2_key` with `wrangler d1 execute <rehearsal D1> --env rehearsal --remote --json --command \"select r2_key from file_objects order by id limit 1\"`",
        "`wrangler r2 object delete <rehearsal bucket>/<r2_key> --remote`",
        "`bin/holo migrate parity --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "a row matching /file objects\\s+3\\s+2\\s+differs/",
        "last line `move: not done — file objects differ: source 3, destination 2`",
        "exit code 1",
        "every other row `same`"
       ],
       "must_not_observe": [
        "`move: done`",
        "exit code 0"
       ]
      }
     },
     {
      "start_ref": "rehearsed_fixture",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`bin/holo migrate rehearse --dataset fixture --snapshot <run>/snap --env rehearsal`",
        "`bin/holo migrate parity --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the `r2-upload:` stage line reporting 1 object uploaded and 2 already verified",
        "a row matching /file objects\\s+3\\s+3\\s+same/",
        "last line `move: done`",
        "exit code 0"
       ],
       "must_not_observe": [
        "`differs`",
        "`move: not done`",
        "0 objects uploaded"
       ]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "`bin/holo migrate parity` prints a row matching /documents\\s+200\\s+200\\s+same/ when the fixture has been rehearsed.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-counts-side-by-side\"",
   "positive_example": "`documents  200  200  same` under `TYPE  SOURCE  DESTINATION  RESULT`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`bin/holo migrate parity` ends `move: done` when every row is same and the searches pass.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-counts-side-by-side\"",
   "positive_example": "last line `move: done` and exit 0 on the rehearsed fixture with the five-search file"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`bin/holo migrate parity` ends `move: not done` when run without `--searches`.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-counts-side-by-side\"",
   "positive_example": "last line `move: not done — known-answer searches not run — pass --searches <file>` and exit 1"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`bin/holo migrate parity` ends `move: not done — 1 share link changed (listed above)` when one carried link is private on the new archive only.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-counts-side-by-side\"",
   "positive_example": "with `is_public = 0` set on one shared document of the rehearsal D1: share-token counts equal, row `differs`, last line `move: not done — 1 share link changed (listed above)`"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`bin/holo migrate parity` ends `move: not done — file objects differ: source 3, destination 2` when one R2 object is deleted.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-mismatch-holds\"",
   "positive_example": "after `wrangler r2 object delete` of one fixture object: `file objects  3  2  differs` and that last line, exit 1"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`bin/holo migrate parity` ends `move: done` when the rehearse rerun has uploaded the deleted object again.",
   "maps_to_ac": "AC-2",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-mismatch-holds\"",
   "positive_example": "after the rerun: `file objects  3  3  same` and `move: done`, exit 0"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/migrate/counts.ts (NEW)",
   "packages/platform/src/migrate/parity.ts (NEW)",
   "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
   "packages/platform/tests/integration/migrate/counts.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/platform/src/migrate/share-links.ts - SHR-001's comparison; called, never copied",
   "packages/platform/src/migrate/destination.ts and packages/platform/src/migrate/bundle.ts - MOVE-011's reader and lists",
   "packages/platform/src/migrate/known-answers.ts and packages/platform/src/cli/commands/clients.ts - MOVE-007's",
   "packages/platform/src/migrate/load/** - the cloudflare-workers lens's stages",
   "packages/archive/** - the verdict reads the archive's stores; it changes nothing in the archive package"
  ]
 },
 "exclusive_resources": [
  "cf:holocron-archive-rehearsal"
 ],
 "integration_obligations": [
  {
   "id": "IO-FLOW-MIGR01-counts-side-by-side",
   "owner_task_id": "MOVE-006",
   "flow_ref": "FLOW-MIGR01-counts-side-by-side",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-counts-side-by-side\"` exits 0 on the trunk, with the empty archive reading `move: not done`, the rehearsed archive reading `same` on every row and `move: done`, and a carried link turned private holding the move at `1 share link changed (listed above)`.",
   "available_after": [
    "LOAD-001",
    "LOAD-002",
    "LOAD-004",
    "LOAD-005",
    "MOVE-005",
    "MOVE-006",
    "MOVE-007",
    "MOVE-011",
    "SHR-001"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/platform/src/migrate/counts.ts",
    "packages/platform/src/migrate/parity.ts",
    "packages/platform/src/cli/commands/migrate.ts",
    "packages/platform/tests/integration/migrate/counts.test.ts",
    "packages/platform/src/migrate/destination.ts",
    "packages/platform/src/migrate/share-links.ts",
    "packages/platform/src/migrate/known-answers.ts",
    "packages/platform/src/migrate/load/d1-import.ts",
    "packages/platform/src/migrate/load/r2-upload.ts",
    "packages/platform/src/migrate/load/reembed.ts"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "MOVE-006",
     "flow_ref": "FLOW-MIGR01-counts-side-by-side",
     "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-counts-side-by-side\""
    }
   ]
  },
  {
   "id": "IO-FLOW-MIGR01-mismatch-holds",
   "owner_task_id": "MOVE-006",
   "flow_ref": "FLOW-MIGR01-mismatch-holds",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-mismatch-holds\"` exits 0 on the trunk, with one deleted R2 object reading `move: not done — file objects differ: source 3, destination 2` and the rehearse rerun restoring `move: done`.",
   "available_after": [
    "LOAD-004",
    "MOVE-005",
    "MOVE-006",
    "MOVE-011"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/platform/src/migrate/counts.ts",
    "packages/platform/src/migrate/parity.ts",
    "packages/platform/tests/integration/migrate/counts.test.ts",
    "packages/platform/src/migrate/destination.ts",
    "packages/platform/src/migrate/load/r2-upload.ts",
    "packages/platform/src/migrate/rehearse.ts"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "MOVE-006",
     "flow_ref": "FLOW-MIGR01-mismatch-holds",
     "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/counts.test.ts -t \"FLOW-MIGR01-mismatch-holds\""
    }
   ]
  }
 ]
}
-->

## Handoff

```json
{
  "task": "MOVE-006",
  "commit_sha": "dbe17858c88d4b9d6a0e0b5f7ea95b3cbe9a2060",
  "done": "Built MOVE-006's verdict: `counts.ts` (`countSides({snapshot, env})` reads the snapshot's restored Postgres read-only and the named environment's own D1/R2/Vectorize through MOVE-011's `readDestination`, counting a file object only when its `r2_key` is really in the bucket at the row's `byte_size`, comparing search vectors by id set against the D1 passage ids, and share tokens only through SHR-001's `compareShareLinks()` over `SOURCE_SHARE_LINKS_SQL`/`DESTINATION_SHARE_LINKS_SQL`), `parity.ts` (one report — header, seven padded rows built with MOVE-007's `padRow()`, the `left on the old system:` line, the creation-writer line, one `share link changed:` line per change with an 8-character token and `…`, MOVE-007's known-answer summary — and the verdict always last, naming every failing check), and the `parity` registration in the migrate group (no `--env` exits 2 with MOVE-011's sentence; a refused door key or dead fleet `embed` role exits 4). I watched it work on the real rehearsal stack: on the emptied archive every destination count is 0 and the last line starts `move: not done — documents differ: source 200, destination 0`; after the real `migrate rehearse` and its vectors every row reads `same` (documents 200/200, sources 200/200, passages 220/220, attachments 6/6, file objects 3/3, share tokens 19/19 identical, search vectors 220/220 every id matches a passage) with `creation writer recorded on 0 of 200 imported documents` and `move: done`; without `--searches` it says which file to pass; one carried link turned private keeps every count equal, names the document with `e2e-shar…` and holds `1 share link changed (listed above)`; one R2 object deleted by hand reads `file objects 3 2 differs` and the rehearse rerun uploads exactly it (`r2-upload: uploaded 1 of 1, re-uploaded 1, already verified 2`) until `move: done` returns.",
  "deviations": [
    "The worktree had no `node_modules`; I ran `pnpm install --frozen-lockfile --prefer-offline` (29 s) before any lane run.",
    "The stored `wrangler` OAuth login expired mid-lane and its refresh produced an invalid token (`Invalid access token [code: 9109]`); I repaired it twice with `wrangler login --browser=false` plus the browser consent (Authorize) and re-ran, per the task's stated repair. No product change was involved.",
    "`run_flow.py` overwrites the test's declared artifact with its own receipt after the run, so the test also prints what it observed (`[<flow>] observed: {...}`, keys redacted) — the copied GREEN logs therefore carry the printed rows, the verdicts, and each store's own count beside them."
  ],
  "concerns": [
    "The repaired OAuth token lives ~1 hour; a lane pair that runs longer needs the same login repair mid-run (both green captures finished inside one token lifetime).",
    "`counts.ts` reads the destination D1 through the LOAD lane's `createCfApi().rows` with an explicit SELECT-only guard, because MOVE-011's D1 path is private to `destination.ts` (write-prohibited); destination COUNTS still come only from `readDestination`.",
    "The vector identity reads every D1 passage id (220 here, ~11,895 on the real archive) in one query and every Vectorize id in memory; acceptable at this size, worth paging for the production cutover.",
    "Two config readers are in the graph (`destination.ts`'s JSONC parser and `load/cf-api.ts`'s); both read `packages/archive/wrangler.jsonc` as data and neither is modified here."
  ],
  "findings": [
    "On the emptied rehearsal archive the honest report names 10 changed links and then `and 9 more share links changed`, and the verdict still leads with `documents differ: source 200, destination 0` — the table order the contract asks for.",
    "With one link private, `share_links` reads `identical 18`, `live.destination 18` against `live.source 19`, one difference with `change: live_state_changed` and a 9-character token, and every count row still `same` — a count-only check would have read `move: done`.",
    "The rehearse rerun on a bucket missing one object prints `export/d1-import/embed-queue: already complete — nothing changed` and only `r2-upload` acts, because LOAD-004's verify reads every object back instead of trusting `r2_key`."
  ],
  "scope_impact": [],
  "feedback": [
    "`run_flow.py --expect green` overwriting the flow's declared artifact makes it hard to keep the run's own observation beside the receipt; printing the observation to stdout (as done here) is the only durable path without touching the runner."
  ]
}
```
