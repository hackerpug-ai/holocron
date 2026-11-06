# Red-team review — Sprint 04 "Watch the move and know it worked"

**Review ID:** 20261105T230148Z-archive-fulcrum-split-s04-s06
**Artifact:** `.spec/prds/archive-fulcrum-split/tasks/sprint-04-watch-the-move-and-know-it-worked`
**Codebase:** `/Users/justinrich/Projects/holocron`
**Reviewed state:** `.spec/reviews/review-evidence-20261105T230148Z-archive-fulcrum-split-s04-s06/candidate-state.txt`
**Mode:** planning — no runtime results exist. Every PASS below is a **planning assessment**, never a runtime pass.
**Seats:** domain reviewer + test-quality reviewer (standing).
**Scoped set read:** SPRINT.md (191 lines, full), human-flows.json (124 lines, full), all 17 `TASK-*.md` AC headings (32 ACs) and all 17 `TASK-*.contract.json` acceptance-criteria blocks, plus `TASK-MOVE-007.md` (570 lines) in full. The two referenced e2e policies were read as verification targets.
**Budget:** exceeded in letter (≈22 shell invocations for ≈17 distinct verification targets, because several calls combined multiple checks); bounded in effect — no repo-wide audit was attempted.

**Candidate identity.** `git rev-parse HEAD` = `dffeb4d1f67dd70921adc727648aa03c1735c62b`. The artifact's frontmatter plans from `21c411756f5cba52f7bb8826e9757113064218fa`; its "Before" was observed at holocron `fcf04b190`. My code checks are against the newer reviewed HEAD, so a plan claim that still holds today is stronger evidence, not weaker. `git status` shows `M .spec/prds/archive-fulcrum-split/state.json` and the untracked review directory; neither is in the scoped set, and I did not read `state.json`.

---

## 1. Acceptance-criterion accounting

Requirement text below is the AC heading verbatim. "Oracle" is the planned test file/function named in the contract. Verdicts are planning assessments: **PASS** = the planned oracle is named, reachable, and its observation discriminates correct from broken; **PARTIAL** = named but at least one of (AC body not read in full, negative path not named, or a finding in §2/§4 weakens it); **UNKNOWN** = cannot assess from the artifact; **N/A** = does not apply.

| AC | Requirement | Verdict | Evidence and limits |
|---|---|---|---|
| MOVE-010/AC-1 | The `holo migrate` group answers, and every read of the old system is refused a write by Postgres itself | PASS (planning) | Contract given/when/then names the group, `frobnicate`, an `INSERT INTO documents` through `openSource`, and `ssh://holocron`; oracle `foundation.test.ts :: MOVE-FOUNDATION-SOURCE`. Today `./bin/holo migrate inventory` exits 2 "unknown command: migrate" (reproduced), so RED is real. Limits: AC body not read in full; the production-write attempt is R-12. |
| MOVE-011/AC-1 | A rehearsal command reads a named archive's counts from that archive's own D1, bucket and index, and refuses production | PASS (planning) | Contract AC gives the preview stack's real D1/bucket/index names and compares `readDestination('preview')` to wrangler's count 100; oracle `copy-contract.test.ts :: MOVE-COPY-DESTINATION-READER`. Limits: AC-2 body not read. |
| MOVE-011/AC-2 | An interrupted rehearsal resumes at the first stage whose result is missing, in `order`, never trusting its checkpoint | PARTIAL | Oracle named (`MOVE-COPY-STAGE-RESUME`); the "never trusting its checkpoint" assertion is the discriminating part and I did not read it. |
| SHR-001/AC-1 | A link carried unchanged reads identical on both real stores | PASS (planning) | Contract AC: matched 7-document pair — scratch Postgres built by `applyMigrations` + run-scoped local D1 built by `createLocalArchive()`, 5 tokens byte-for-byte on 5 document ids, 4 live / 1 private; oracle `share-links.test.ts :: SHR-001-CARRY`. `createLocalArchive`/`d1Rows` exist in `packages/archive/tests/harness/` (reproduced). Identity oracle, not count-only. |
| SHR-001/AC-2 | A link that changed is named by document and kind of change while both sides hold the same number of links | PASS (planning) | Contract AC + TC-4…TC-8 name re-minted, not-on-source, live-state-changed and token-truncation; oracle `SHR-001-DRIFT`. Limits: AC body not read in full. |
| LOAD-001/AC-1 | The rehearsal stack exists apart from preview and production | PASS (planning) | Contract AC starts from "`wrangler.jsonc` declares production and `env.preview` only" — reproduced: only `holocron-archive` and `env.preview`. Creates `env.rehearsal` with a 1024-dim cosine index and metadata indexes; oracle `load-foundation.test.ts :: LOAD-001-STACK`. Note: the AC uses `wrangler vectorize get`, the gate uses `vectorize info`; both commands exist. |
| LOAD-001/AC-2 | The Cloudflare API client sends bound parameters in one transaction and the factory leaves nothing behind | PARTIAL | Oracle `LOAD-001-CF-API`; AC body not read in full. |
| LOAD-001/AC-3 | The rehearsal archive can be emptied again and only the rehearsal archive | PASS (planning) | Contract AC names table counts and both refusals; oracle `LOAD-001-RESET`. Limits: AC body not read. |
| LOAD-002/AC-1 | A killed load resumes without a duplicate and the stage is registered | PASS (planning) | Contract AC: 40-document `export_corpus_40` bundle via `bundle.ts`, SIGKILL after commits, chunk budget; then a `skipped` line, no repeated id, `stage-list.ts` lists `d1-import` after `export`; oracle `LOAD-IMPORT-RESUME`. Strong. |
| LOAD-002/AC-2 | A row the archive cannot hold is refused by name before anything is sent | PARTIAL | Oracle `LOAD-IMPORT-ROW-GUARD`; AC body not read. |
| LOAD-002/AC-3 | Imported documents keep no creation writer and search is rebuilt | PARTIAL | Oracle `LOAD-IMPORT-WRITER-NULL-FTS`; AC body not read. |
| LOAD-003/AC-1 | Only changed and new documents are written and queued | PASS (planning) | Contract AC: 40-doc corpus + second export with 3 edited / 2 new / 35 untouched; then documents 42, 3 at revision 2 with old passage ids in `vector_tombstones`, exactly 5 pending jobs, untouched rows' `updated_at` byte-identical; oracle `LOAD-DELTA-APPLY`. Identity + no-op-preservation oracle. |
| LOAD-003/AC-2 | The delta reports no-change cheaply and times a real change per table | PARTIAL | Oracle `LOAD-DELTA-TIMING`; AC body not read. |
| LOAD-004/AC-1 | Every file object is uploaded and proven by a full read-back | PASS (planning) | Contract AC: 11 real files + 11 matching rows; "uploaded 11 of 11, already verified 0, verified 11 of 11"; independent sha256 and byte length equal the row's; `r2_key = files/<content_hash>`; oracle `LOAD-R2-VERIFIED`. Strong read-back oracle. |
| LOAD-004/AC-2 | A file whose bytes changed is refused, not uploaded | PASS (planning) | Contract AC: `HASH_MISMATCH`, 10 objects, corrupted row's `r2_key` NULL; oracle `LOAD-R2-CORRUPT`. Targeted negative. |
| LOAD-004/AC-3 | A missing file is named and a rerun repairs only what is missing | PASS (planning) | Contract AC: `SOURCE_FILE_MISSING`, "not uploaded 1", rerun "already verified 10", third run "re-uploaded 1"; oracle `LOAD-R2-MISSING-SOURCE`. Strong. |
| LOAD-005/AC-1 | Every migrated passage gets a remote vector and the index is checked by exact id | PASS (planning) | Contract AC: imported 40-doc corpus; then fully embedded with one vector deleted and one foreign added; enqueue "40", every job complete in `cf-bge-large-en-v1.5`, report "vectors: P of P", "missing 0, extra 0"; oracle `FLOW-MIGR01-vectors-remote-before-switch`. Exact-id oracle. |
| LOAD-005/AC-2 | No file in the loader can reach the local fleet | PARTIAL | Oracle `LOAD-EMBED-NO-FLEET-IMPORT`; AC body not read, and the oracle's strength (static import grep vs runtime telemetry) is unverified. |
| LOAD-006/AC-1 | A forced failure rebuilds the corpus into a new index and leaves the first untouched | PASS (planning) | Contract AC records the first index's `vectorCount`, `processedUpToMutation`, sorted-id SHA-256; runs `--force-primary-failure` with `OPENAI_API_KEY`; new index 1536-dim with exactly the D1 passage ids; first index unchanged; oracle `LOAD-REBUILD-NEW-INDEX`. Strong. |
| LOAD-006/AC-2 | Mixed dimensions and unsafe starts are refused | PASS (planning) | Contract AC: 1024→1536 and 1536→1024 refusals naming the dimension; no key/production exits 2; oracle `LOAD-REBUILD-DIMENSION-REFUSED`. Strong negatives. |
| MOVE-001/AC-1 | Before anything moves, the inventory names what moves, what stays and what is unknown, and changes nothing | PASS (planning) | Contract AC: fixture world from `bin/holo db:migrate` + `bin/holo seed:e2e --reset --search-corpus` (both commands exist — reproduced), 200 docs, 3 file objects, one blob deleted; three headings, "bytes found for 2 of 3", "Nothing was changed.", DB checksum + blob listing identical; oracle `FLOW-MIGR01-inventory-before-move`. **Contradicted by T-MIGR-001 on chat history — R-6.** |
| MOVE-001/AC-2 | The inventory reads the real old system on the holocron host | PARTIAL | Oracle `MOVE-INVENTORY-OLD-SYSTEM`; AC body not read. Reads `ssh://holocron` and the Docker volume — an integration dependency, not hermetic (see R-2/R-12 family). |
| MOVE-002/AC-1 | Every file object's bytes are found and checked by size and sha256, and a missing or altered one is named | PASS (planning) | Contract AC: 3 committed PNGs; "3 file objects: bytes found for 3 of 3, every sha256 matches" exit 0; second run after deleting figure-b and overwriting figure-a's first 5 bytes names both; oracle `MOVE-BLOBS-CHECKSUM`. Strong. |
| MOVE-002/AC-2 | On the old system the bytes of all 1,155 file objects are found in the Docker volume and checked on the host | PARTIAL | Oracle `MOVE-BLOBS-OLD-SYSTEM`; AC body not read; requires host Docker volume. |
| MOVE-003/AC-1 | The runner sees rows being written and reports quiet only when nothing changed in the window | PASS (planning) | Contract AC: real scheduler writing `job_runs`; `--watch 10`; stop scheduler, `pg_stat_activity` 0 sessions, rerun reports quiet; oracle `MOVE-WRITERS-GUARD`. Strong negative. |
| MOVE-003/AC-2 | On the old system the runner names the scheduler container and the jobs it writes | PARTIAL | Oracle `MOVE-WRITERS-OLD-SYSTEM`; AC body not read; host dependency. |
| MOVE-004/AC-1 | A snapshot is a consistent restored copy with checked bytes, refused while the source is written or when the target already holds one | PASS (planning) | Contract AC: no-writer snapshot, counts via `openSource`, hashes each file; then writer started → refusal; target already holds one → refusal; oracle `MOVE-SNAPSHOT`. Multiple targeted negatives. |
| MOVE-005/AC-1 | Every exported document carries no creation writer and its share link unchanged, and a rehearsal refuses the wrong dataset | PASS (planning) | Contract AC: snapshot from 200-doc fixture, `manifest.json` `dataset: fixture`; export "documents 200 rows", "creation writer recorded on 0 of 200"; rehearsal refuses the wrong dataset; oracle `MOVE-EXPORT-TRANSFORM`. Strong. |
| MOVE-006/AC-1 | Each moving type's two counts sit side by side, and the move reads done only when everything matches | PASS (planning) | Contract AC: empty archive "differs"/`move: not done` exit 1; rehearsed "same"/`move: done` exit 0; without `--searches` not done; one link private → `identical N-1`, `live_state_changed`; oracle `FLOW-MIGR01-counts-side-by-side`. **Dual PRIMARY with AC-2 — R-11.** |
| MOVE-006/AC-2 | One missing file holds the move at not done until it is restored | PASS (planning) | Contract AC: delete one `r2_key` object → "1,155 1,154 differs" exit 1; rehearse uploads one, "already complete" others; parity "same"/`move: done` exit 0; oracle `FLOW-MIGR01-mismatch-holds`. **Hard-coded 1,155/1,154 — R-5.** |
| MOVE-007/AC-1 | Each known-answer search is judged through the new archive's door and on the old system in one run | PASS (planning) | Full body read. Five-search fixture; empty 0/5 exit 1; rehearsed 5/5 with k≥4 and q01 `meaning_alone: true`/`lexical_matches: 0`; moved q02 "not found in the first 10" 4/5 exit 1; revoked key `KEY_REVOKED` exit 4 no count; q01 removed "none was found by meaning alone" exit 1. Strong negative set. **Meaning-alone scope mismatch — R-3.** |
| MOVE-008/AC-1 | The cutover's catch-up copy is timed stage by stage on real rows, and every count is equal afterwards | PARTIAL | Contract AC: rehearsed fixture + 5-search file; `delta-time --days 7`, reads `delta-timing.json`, parity `move: done`; oracle `MOVE-DELTA-TIME`. **`d of 1 or more` assumption — R-7.** |
| MOVE-010/AC-1 | The `holo migrate` group answers, and every read of the old system is refused a write by Postgres itself | PASS (planning) | See above; duplicate row in the table because SPRINT.md lists MOVE-010's AC once. |
| MOVE-011/AC-1 | A rehearsal command reads a named archive's counts from that archive's own D1, bucket and index, and refuses production | PASS (planning) | See above. |
| MOVE-011/AC-2 | An interrupted rehearsal resumes at the first stage whose result is missing, in `order`, never trusting its checkpoint | PARTIAL | See above. |
| SHR-001/AC-1 | A link carried unchanged reads identical on both real stores | PASS (planning) | See above. |
| SHR-001/AC-2 | A link that changed is named by document and kind of change while both sides hold the same number of links | PASS (planning) | See above. |

**Counts:** PASS 22 · PARTIAL 10 · FAIL 0 · UNKNOWN 0 · N/A 0 — 32 unique ACs. The table lists 37 rows because five ACs repeat in the source headings (MOVE-010/AC-1, MOVE-011/AC-1, MOVE-011/AC-2, SHR-001/AC-1, SHR-001/AC-2); each is counted once in the totals. No AC is FAIL as written, because the task-level ACs parameterize counts. The failures are at the **human-gate sentence** level (§4) and in **source-coverage consistency** (§2).

**What I did not verify:** the full body of 16 of the 17 task files (only AC headings + contract AC blocks). For those ACs, "PASS (planning)" means "the oracle is named and its positive/negative shape is visible in the contract," not "the AC's full when/then was audited." That limit applies to every PARTIAL row and should be read into every PASS row.

---

## 2. Domain findings

### R-1 — The binding gate sentence requires 67 share tokens while every planned observation expects 72 (HIGH)

**Violated requirement:** SPRINT.md:23's Human Testing Gate sentence — "share tokens 67" — is the artifact's definition of done. It contradicts SPRINT.md:25 ("72 share tokens (all live)"), step 2 (:36 "share tokens 72 or more"), step 6 (:40 "share tokens 72"), step 25 (:59 "share tokens 72 72 same"), step 28 (:62 "identical:71 ... live {72,71}"), step 29 (:63 "identical:72"), and ROADMAP.md:570/597/620. ROADMAP.md:77 and :557 and T-MIGR-001's PRD text (`12-e2e-testing-criteria.md:154`) say "67". The owner question at SPRINT.md:28 acknowledges it and asks whether the done-test should read "the same number on both sides, taken from the snapshot" instead of 67 — but leaves the binding sentence at 67 and defers the answer to "before START".
**Triggering condition:** the move carries 72 links (the observed 2026-11-04 state, all live). Reading SPRINT.md:23 literally, a correct 72-link move fails the done-test; the only way to meet exactly 67 is to withdraw five links people already hold. The owner question's own pre-snapshot instruction — "Before the production snapshot is taken, will you share at least one document that carries a figure?" — can raise the count to 73, so even "72" is not stable.
**Impact/severity:** HIGH. The artifact's own definition of done is unsatisfiable as written without a destructive action, and the resolution is an unanswered owner question. A run that follows the sentence literally either fails a correct move or destroys five live links.
**Exact location:** SPRINT.md:23; SPRINT.md:28 (owner question 5); `.spec/prds/archive-fulcrum-split/ROADMAP.md:77`, `:557`; `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md:154`.
**Observed evidence:** `grep -rn "share tokens 67\|share tokens 72"` returned ROADMAP.md:77/:557 (67) and ROADMAP.md:570/:597/:620 (72); SPRINT.md:23 read "share tokens 67" and SPRINT.md:25 read "72 share tokens". Source-traced.
**Validation mode:** source-traced. **Confidence:** HIGH — the two numbers are in the same artifact and the owner question names the conflict.
**Real check:** not run (no runtime exists). The source grep above is the check; it exited 0 and printed both values.
**Fix:** amend SPRINT.md:23 and ROADMAP.md:77/:557 and the T-MIGR-001 text to "the same number on both sides, taken from the snapshot (72 on 2026-11-04; the count from step 6 governs)" — or mark the gate **BLOCKED** on owner question 5 and do not start. Also remove the pre-snapshot "share a document" instruction or state that it may change the token count.

### R-2 — "Runnable by a stranger verbatim" is false; the gate needs owner-authored and owner-only inputs (MEDIUM)

**Violated requirement:** SPRINT.md:32 — "32 — each runnable by a stranger verbatim". The steps require: `~/known-answers.json` written by the owner (owner question 1; steps 10/21/22); `.env` sourced with `CLOUDFLARE_API_TOKEN` (step 1); `ssh holocron` access (steps 5/7/32); the home fleet's `embed` role running (step 10); `OPENAI_API_KEY` in the shell (step 31); a `CLOUDFLARE_API_TOKEN` with Edit on D1/R2/Vectorize for account `d5110b1895ee190e145c0c8756f49879` (owner question 8); and an approved scheduler-stop window (owner question 3). A stranger with none of these cannot run step 1, 5, 7, 10, 21, 22, or 31.
**Triggering condition:** any reviewer or operator who is not the owner tries to follow the steps verbatim. They stop at the first step that needs `.env` or the known-answers file.
**Impact/severity:** MEDIUM. The overclaim invites a reviewer to mark the gate as un-runnable; it also hides that the gate is owner-operated, not self-service. It does not by itself break the gate for the owner.
**Exact location:** SPRINT.md:32; SPRINT.md:28 (owner questions 1, 3, 7, 8); steps 1, 5, 7, 10, 21, 22, 31.
**Observed evidence:** the owner-questions passage (unwrapped from SPRINT.md:28) lists each prerequisite; `grep -rn "OPENAI_API_KEY" .env.example AGENTS.md` returned no hits (see R-13). Source-traced.
**Validation mode:** source-traced. **Confidence:** HIGH.
**Real check:** not run (no runtime). The `grep` for `OPENAI_API_KEY` exited 0 with no output — reproduced.
**Fix:** replace "runnable by a stranger verbatim" with "runnable by the operator on their Mac after the owner questions are answered", and add a **Setup** preamble listing the six prerequisites. Add `OPENAI_API_KEY` to `.env.example` and AGENTS.md's secret index (R-13).

### R-3 — The meaning-alone oracle requires archive-wide word absence, but the owner instruction only guarantees document-level absence (MEDIUM)

**Violated requirement:** SPRINT.md:56 (step 22) — "the first prints `0` (no passage on the rehearsal archive holds that search's words…)". The setup instruction (SPRINT.md:28) says only: "Include at least one search whose words appear nowhere in its document." MOVE-007's AC-1 (line 28) defines `lexical_matches` as the door's `search_fts` totalResults over the whole archive. Three scopes are in play: the gate sentence says "nowhere in the text"; the owner instruction says "nowhere in its document"; step 22 says "no passage on the rehearsal archive".
**Triggering condition:** the owner writes a query absent from its document but whose words co-occur in another document's passage. `toFtsQuery` (`packages/archive/src/door/tools/search.ts:90-96`) splits on whitespace, wraps each term in double quotes and joins with spaces; the FTS5 `MATCH` at `search.ts:104` treats space-separated quoted terms as an implicit AND over one passage. So a query such as "cost per token across providers" can match a different document's passage containing all five words. Step 22 then prints >0 and the gate fails a legitimate owner input, with a confusing message.
**Impact/severity:** MEDIUM. The gate's meaning-alone leg is the PRD's "zero-lexical query" proof (`11-e2e-testing.md:119-120`); a false failure here sends the operator back to re-author 25 searches, and the instruction never told them the archive-wide constraint.
**Exact location:** SPRINT.md:28 (owner question 1), SPRINT.md:56 (step 22), SPRINT.md:23 ("nowhere in the text"); `TASK-MOVE-007.md:28`; `packages/archive/src/door/tools/search.ts:90-96,104`.
**Observed evidence:** `sed -n '86,120p' packages/archive/src/door/tools/search.ts` printed the `toFtsQuery` body (`join(' ')`) and `SELECT_SEARCH_SQL` with `passages_fts MATCH ?`; source-traced. The three scope statements are quoted above from the artifact.
**Validation mode:** source-traced. **Confidence:** HIGH on the contradiction; MEDIUM on how often real production text co-occurs. The fixture's 200-doc synthetic corpus makes the automated case safer than the 1,886-doc human gate.
**Real check:** not run (no runtime). Next check: run `search_fts` for the owner's chosen query against the rehearsed archive and read `totalResults`; if >0, the query fails the meaning-alone rule even though it satisfies the written instruction. Why not run: the rehearsal archive does not exist yet (LOAD-001 builds it).
**Fix:** state the archive-wide requirement in the owner instruction and give a verification command (e.g., "run `holo migrate searches --json` and confirm `lexical_matches: 0` for that query"), **or** relax step 22 to check only the named document's passages. Pick one; the current split is not satisfiable as written.

### R-4 — "About 25" in the owner question, exactly 25 in the gate and step 21 (MEDIUM)

**Violated requirement:** SPRINT.md:28 — "Please write **about 25** meaning searches". SPRINT.md:23 — "the operator's **25** known-answer meaning searches"; SPRINT.md:55 (step 21) — "**25 lines**, one per search in file order (`q01` … `q25`)" and "**25 of 25**"; MOVE-007's STRICTLY — "at least 80% (**20 of 25**)".
**Triggering condition:** the owner writes 24 or 26 entries — which "about 25" invites. Step 21's "25 lines" and "25 of 25" fail; the "20 of 25" bar mis-scales against 24 or 26.
**Impact/severity:** MEDIUM. A correct, well-intentioned owner input fails the gate on a count the instruction said was approximate. Re-running costs the full ~2.5 hours.
**Exact location:** SPRINT.md:28; SPRINT.md:23; SPRINT.md:55; `TASK-MOVE-007.md:33`.
**Observed evidence:** the unwrapped SPRINT.md:28 text and SPRINT.md:55 text. Source-traced.
**Validation mode:** source-traced. **Confidence:** HIGH.
**Real check:** not run (no runtime).
**Fix:** say "exactly 25" in the owner question, or make the gate count the file's entries as N and require "N of N found, at least ceil(0.8·N) same top, at least 1 meaning alone."

### R-5 — Exact counts are hard-coded where the prose allows the snapshot to grow (MEDIUM)

**Violated requirement:** SPRINT.md:36 (step 2 "documents 1,886 **or more**"), SPRINT.md:40 (step 6 "or larger by whatever the old system saved since"), SPRINT.md:59 (step 25 "documents 1,886 **or more**") — versus SPRINT.md:47 (step 13 `"docs": 1886`), SPRINT.md:45 (step 11 "creation writer recorded on 0 of 1,886"), SPRINT.md:61 (step 27 "1 object uploaded and **1,154** already verified"), SPRINT.md:53 (step 19 "vectors: **11895 of 11895**"), SPRINT.md:60 (step 26 "1,155  1,154  differs").
**Triggering condition:** the production snapshot is taken after the 2026-11-04 observation. The "Before" says the old system is being written right now — `holocron-production-scheduler-1` holds 40 sessions and writes ~32,600 `job_runs` rows/hour — and steps 2/6/25 explicitly allow "or more"/"or larger". If documents/passages/file objects exceed 1,886/11,895/1,155, steps 13, 11, 27, 26 and 19 fail a correct run on a literal.
**Impact/severity:** MEDIUM. The gate mixes tolerant "or more" assertions with exact literals in the same walk; a later snapshot produces a false failure at step 13 and cascades.
**Exact location:** SPRINT.md:45, :47, :53, :60, :61 versus :36, :40, :59; also `TASK-MOVE-005.md:133` ("THE REHEARSE OUTPUT" hard-codes the same counts) and `TASK-MOVE-008.md:44` (see R-7).
**Observed evidence:** the step texts quoted above; source-traced. `grep -n "share tokens 67\|share tokens 72"` also shows the same mix at the ROADMAP level.
**Validation mode:** source-traced. **Confidence:** HIGH.
**Real check:** not run (no runtime).
**Fix:** replace every literal with "the snapshot's count from step 6" (or N, N-1 where the step perturbs one row). Keep "or more" only where the step genuinely tolerates growth.

### R-6 — Chat history and citations: the plan says "stays", T-MIGR-001 says "moves", team-contributions says "ports read-only" (MEDIUM)

**Violated requirement:** SPRINT's Source Coverage (:99) claims T-MIGR-001 is covered. T-MIGR-001's PRD text (`12-e2e-testing-criteria.md:154`) puts "chat history" under **PASS "moves"**. `10-team-contributions.md:93` says "chat history ports read-only". The plan's inventory (SPRINT.md:36, step 2) and MOVE-001's AC-1 put chat history under "What stays behind on purpose", and step 2/10/25 expect "the new archive has no table for them yet". Owner question 6 acknowledges the conflict and recommends option 1 (leave them), which "changes the PRD and T-MIGR-001".
**Triggering condition:** a reviewer grades the sprint against T-MIGR-001 as written. The planned behavior fails that criterion's PASS text; a reviewer following the source document marks the sprint as not covering T-MIGR-001.
**Impact/severity:** MEDIUM. A covered source requirement is contradicted by planned behavior; the gate cannot satisfy T-MIGR-001 without a PRD amendment. The owner question defers the decision to "before START".
**Exact location:** SPRINT.md:23 (gate), :36 (step 2), :99 (Source Coverage); `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md:154`; `.spec/prds/archive-fulcrum-split/10-team-contributions.md:93`; SPRINT.md:28 (owner question 6).
**Observed evidence:** the grep of `12-e2e-testing-criteria.md:154` returned "documents 1,825; file objects 1,155 / 480 MB; 67 share tokens; chat history" under PASS "moves"; `10-team-contributions.md:93` returned "chat history ports read-only". Source-traced.
**Validation mode:** source-traced. **Confidence:** HIGH.
**Real check:** not run (no runtime).
**Fix:** record the owner's answer and amend T-MIGR-001's PRD text (option 1) or add the three-table task (option 2) before START. Until then mark the gate **BLOCKED** on question 6. Note the third variant in `10-team-contributions.md:93` — the owner question offers only two options and should name all three.

### R-7 — Step 30 assumes the old system changed documents in the 7-day window (LOW)

**Violated requirement:** SPRINT.md:64 (step 30) — "`catch-up copy of <d> documents … ` with d of 1 or more"; MOVE-008's "Success state" (`TASK-MOVE-008.md:44`) — "documents 1 or more". The "Before" shows 32,600 `job_runs`/hour — queue bookkeeping, not document changes. If no document changed in the 7 days before the snapshot, d=0 and a correct system fails.
**Triggering condition:** a quiet week on the old system. The delta window is "the 7 days before the snapshot"; nothing in the plan seeds a document change into that window.
**Impact/severity:** LOW. It is a false-failure risk on a legitimate quiet week; the step's own prose ("which is a finding for Sprint 07, not a failure of this step") covers only the timing overrun, not the zero-row case.
**Exact location:** SPRINT.md:64; `TASK-MOVE-008.md:44`.
**Observed evidence:** step 30 text and the "Before" queue numbers. Source-traced.
**Validation mode:** source-traced. **Confidence:** MEDIUM — depends on production activity I cannot observe.
**Real check:** not run (no runtime). Next check: after the snapshot, run `select count(*) from documents where updated_at > now() - interval '7 days'` against the restored snapshot; if 0, step 30's "d of 1 or more" is unsatisfiable.
**Fix:** add a "no rows changed in the window" branch that exits 0 with "0 documents changed in the window", or seed one known document change into the snapshot's window before delta-time.

### R-8 — SHR-001 is exercised by gate steps 25/28/29 but absent from the automated-coverage table (LOW)

**Violated requirement:** SPRINT.md:132-138 "Automated Functional Coverage" credits `FLOW-MIGR01-counts-side-by-side` to MOVE-006/AC-1 only, though steps 25, 28 and 29 (`exercises: … SHR-001 …`) and the SHR-001 task exist. The coverage table's contract is one row per flow; SHR-001's AC-1/AC-2 have no row.
**Triggering condition:** a reviewer checks that every exercised task has a coverage row. SHR-001's two ACs are uncovered in the table even though the gate depends on them.
**Impact/severity:** LOW. Traceability gap; the task itself is planned and its oracle is named.
**Exact location:** SPRINT.md:132-138; SPRINT.md:59 (step 25), :62 (step 28), :63 (step 29).
**Observed evidence:** the coverage table lists five flows and five owners; SHR-001 does not appear. Source-traced.
**Validation mode:** source-traced. **Confidence:** HIGH.
**Real check:** not run (no runtime).
**Fix:** add a row `FLOW-MIGR01-share-links-carried | core | 25, 28, 29 | SHR-001/AC-1, AC-2 | packages/archive/tests/integration/share-links.test.ts :: SHR-001-CARRY, SHR-001-DRIFT`.

### R-9 — Gate assertions parse the Inspector CLI's stdout with brittle Python slices and pass a JSON array through `--tool-arg` (LOW)

**Violated requirement:** SPRINT.md:54 (step 20) — `t[t.index("[\n"):]` and `--tool-arg "embedding=$VEC"`; SPRINT.md:56 (step 22) and :57 (step 23) — `json.load(sys.stdin)` on the Inspector's stdout. Any log line or format change breaks the assertion and reports a false failure. Separately, `search_vector`'s Zod input is `embedding: z.array(z.number())` (`packages/archive/src/door/tools/vector.ts:73`); whether the Inspector's `--tool-arg key=value` coerces `[0.1,0.2,…]` to an array or passes a string is not stated. If it passes a string, the tool rejects with an input error and the step fails for the wrong reason.
**Triggering condition:** the Inspector prints a banner, a progress line, or a different JSON envelope; or `--tool-arg` does not JSON-parse values.
**Impact/severity:** LOW. A false failure at step 20/22/23; the rest of the gate is unaffected.
**Exact location:** SPRINT.md:54, :56, :57; `packages/archive/src/door/tools/vector.ts:73`.
**Observed evidence:** the step texts; the Zod schema at `vector.ts:73`. Source-traced. The Inspector's coercion behavior was not verified (no run).
**Validation mode:** source-traced (schema); unresolved (Inspector behavior). **Confidence:** MEDIUM.
**Real check:** not run. Next check: run `npx -y @modelcontextprotocol/inspector@2.2.0 --cli <door> --method tools/call --tool-name search_vector --tool-arg 'embedding=[0.1,0.2]' …` and inspect the tool's error; or read the Inspector 2.2.0 CLI's argument parser.
**Fix:** use the runner's own `--json` verdict where one exists; for the Inspector calls, pass structured arguments via a JSON file or a documented `--tool-arg` form, and assert on a documented output field rather than a substring slice.

### R-10 — First contact quotes the full UC-MIGR-01 promise but only exercises the inventory leg (LOW)

**Violated requirement:** SPRINT.md:66 (step 32) quotes "The operator sees what will move before anything moves, watches counts match after the copy, and gates the switch on meaning-search parity with vectors re-created remotely beforehand" and then runs only `holo migrate inventory`. The step cannot show "counts match after the copy" or "meaning-search parity" with nothing seeded.
**Triggering condition:** a reviewer checks that first contact demonstrates the use case's words. Two of the three promised clauses are unobservable in the step.
**Impact/severity:** LOW. The step is honest about "nothing seeded", so the mismatch is a labelling/overclaim issue, not a broken step. It weakens the "first contact proves the UC" claim.
**Exact location:** SPRINT.md:66.
**Observed evidence:** the step text. Source-traced.
**Validation mode:** source-traced. **Confidence:** HIGH.
**Real check:** not run (no runtime).
**Fix:** label step 32 "first contact — inventory leg" and quote only the inventory sentence of the promise, or state that the copy/parity legs are demonstrated by steps 11–30 on the operator's machine.

### R-11 — MOVE-006 has two ACs marked PRIMARY (LOW)

**Violated requirement:** SPRINT.md's task detail and `TASK-MOVE-006.md` mark AC-1 ("Each moving type's two counts sit side by side…") and AC-2 ("One missing file holds the move at not done…") both `[PRIMARY]`, both with `Primary: true`.
**Triggering condition:** a reviewer or tool that expects one primary AC per task (the task template's contract). Two primaries blur the requirement contract's "primary" semantics.
**Impact/severity:** LOW. Contract hygiene; both ACs are real and planned.
**Exact location:** `TASK-MOVE-006.md:58` and `:79`; `TASK-MOVE-006.contract.json` `planner_json.acceptance_criteria[0].primary` and `[1].primary`.
**Observed evidence:** the AC headings and the contract JSON. Source-traced.
**Validation mode:** source-traced. **Confidence:** HIGH.
**Real check:** not run (no runtime).
**Fix:** mark AC-2 non-primary (or justify the dual primary in the task notes).

### R-12 — MOVE-010's negative control sends an INSERT against the production old system, and the coldboot policy bans that string (MEDIUM)

**Violated requirement:** `TASK-MOVE-010.md` AC-1 opens `ssh://holocron` and sends `INSERT INTO documents (id) VALUES (gen_random_uuid())` to prove Postgres refuses the write. `.spec/e2e-policy/migration-runner-coldboot.json` `forbidden_seed_patterns[0]` bans `(?i)insert\s+into\s+(documents|sources|…)`, and `.spec/e2e-policy/migration-runner-surface.json` `banned_patterns` bans the same. The coldboot policy's `$comment` says "The perturbations the flows themselves name … are actions under test, not seeds", but a static `coldboot_check.py` pass over the test source may still flag the literal.
**Triggering condition:** the coldboot/surface check greps the test file and sees `INSERT INTO documents`. The task's own test is then rejected by the policy that governs it. Separately, the attempt runs against the production old system if the read-only role is misconfigured; the plan asserts the role is read-only but the AC's point is to prove it.
**Impact/severity:** MEDIUM. Either the task's test cannot pass the policy gate (plan unsatisfiable) or the policy is looser than its text (a silent exemption). The production-write attempt is also a real risk if the role is wrong.
**Exact location:** `TASK-MOVE-010.md` AC-1; `.spec/e2e-policy/migration-runner-coldboot.json:4`; `.spec/e2e-policy/migration-runner-surface.json:26`.
**Observed evidence:** the policy text (read in full) and the task's contract AC (`planner_json.acceptance_criteria` for MOVE-010). Source-traced. `coldboot_check.py`'s allowlist behavior was not verified.
**Validation mode:** source-traced (tension); unresolved (checker behavior). **Confidence:** MEDIUM.
**Real check:** not run. Next check: read `~/Projects/brain/tools/gate-evidence/coldboot_check.py` (or run it on `TASK-MOVE-010.md`'s planned test) and observe whether an action-under-test INSERT is exempt. Why not run: outside the scoped set and the tool is in another repo.
**Fix:** confirm the checker exempts actions under test (and record the exemption in the policy), and add an explicit "the reader's role is read-only" assertion before the INSERT attempt so a misconfigured role fails closed without writing.

### R-13 — A new required secret, `OPENAI_API_KEY`, is absent from `.env.example` and the secret index (LOW)

**Violated requirement:** SPRINT.md:65 (step 31) and LOAD-006's AC-1 require `OPENAI_API_KEY` in the shell. AGENTS.md's secret index is "the canonical local source" of credential-bearing names; `.env.example` is the template. Neither contains `OPENAI_API_KEY`.
**Triggering condition:** an operator follows the repo's documented secret setup and never learns the key is needed; step 31 fails with an unset variable.
**Impact/severity:** LOW. A documented-secret gap; the owner question asks for the key, so the owner knows, but the repo's inventory does not.
**Exact location:** SPRINT.md:28 (owner question 7), :65; `.env.example` (6043 bytes, no `OPENAI_API_KEY`); AGENTS.md secret index.
**Observed evidence:** `grep -rn "OPENAI_API_KEY" .env.example AGENTS.md` exited 0 with no output — reproduced.
**Validation mode:** reproduced. **Confidence:** HIGH.
**Fix:** add `OPENAI_API_KEY` to `.env.example` and to AGENTS.md's secret index (name only, no value).

### R-14 — The embedding wait and the bucket-counter wait have no bound or failure branch (LOW)

**Violated requirement:** SPRINT.md:50 (step 16) — "run … every few minutes until it prints `"not_complete": 0`"; SPRINT.md:49 (step 15) — "the counters can trail by a few minutes; rerun until they settle". Neither names a timeout, an abort, or what to do when a job permanently fails.
**Triggering condition:** the minute cron stalls, a document's embedding job fails permanently, or the R2 counters never settle. The operator waits indefinitely; the gate has no failing exit.
**Impact/severity:** LOW. An unbounded wait can hang the gate; the failure mode is silent (the operator cannot tell "slow" from "stuck").
**Exact location:** SPRINT.md:49, :50.
**Observed evidence:** step texts; `MAX_JOBS_PER_PASS = 25` at `packages/archive/src/embedding/worker.ts:71` confirms the 25/pass math but not a failure branch. Source-traced.
**Validation mode:** source-traced. **Confidence:** HIGH.
**Real check:** not run (no runtime).
**Fix:** add "if `not_complete` is not 0 after 120 minutes, stop and print the failing job ids and their document ids" and "if the R2 counters have not settled after 15 minutes, stop and report the last two readings."

### R-15 — The binding gate sentence's document and passage floors sit below the observed counts, so a truncated move passes (MEDIUM)

**Violated requirement:** SPRINT.md:23's Human Testing Gate sentence — "documents **1,825** or more on both sides … passages **11,522** or more". The same artifact's "Before" (SPRINT.md:25) observes **1,886 documents and 11,895 passages**; step 2 (:36) requires "documents 1,886 or more … passages 11,895 or more"; step 25 (:59) requires "documents 1,886 or more … passages 11,895 or more". ROADMAP.md:77 and :557 repeat the sentence's 1,825/11,522; ROADMAP.md:683 says "11,522 passages"; T-MIGR-001's PRD text (`12-e2e-testing-criteria.md:154`) says "documents 1,825; file objects 1,155 / 480 MB". So 1,825/11,522 is a coherent older observation that was never updated, while 1,886/11,895 is the current one — and 480 MB is 23.5 MB short of the observed 503,549,928 bytes.

**Triggering condition:** a run whose export/import silently truncates 61 documents (3.2%) and 373 passages (3.1%) — for example a bundle that stops at a page boundary. Source and destination both read 1,825/11,522, "source count equals destination count" holds, and the sentence's floors are met. The sentence cannot tell 1,825 from 1,886 or 11,522 from 11,895. Because the floor is *below* the observed count, this is the opposite failure mode from R-1: R-1 fails a correct move, R-15 passes a lossy one.

**Impact/severity:** MEDIUM. A 3% content loss satisfies the binding definition of done. The steps save the gate — step 2 and step 25 require ≥1,886/11,895 and would print the truncated count — so this is a sentence-level oracle gap, not a whole-gate one. It compounds R-1 in the same sentence. The parenthetical also omits `sources` and `attachments`, which steps 2/6/25 do check.

**Exact location:** SPRINT.md:23 versus :25, :36, :59; `.spec/prds/archive-fulcrum-split/ROADMAP.md:77`, `:557`, `:683`; `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md:154`.

**Observed evidence:** `grep -n '1,825\|1825\|11,522\|11522' SPRINT.md` returned only line 23; `grep -n '1,886\|1886\|11,895\|11895' SPRINT.md` returned lines 25, 36, 44, 45, 47, 48, 50, 53, 59, 66; ROADMAP.md:77/:557/:683 and criteria:154 printed the 1,825/11,522/480 MB variants. Source-traced.

**Validation mode:** source-traced. **Confidence:** HIGH on the numeric contradiction; MEDIUM on the truncation likelihood.

**Real check:** not run (no runtime). Next check: feed a deliberately truncated bundle (1,825 documents) through the planned `export`/`d1-import` stages and confirm the gate sentence's "1,825 or more" passes while step 2's "1,886 or more" fails. Why not run: the migration runner does not exist yet.

**Fix:** in SPRINT.md:23 (and ROADMAP.md:77/:557/:683 and T-MIGR-001's text) replace 1,825/11,522 with "the snapshot's count from step 6 (1,886/11,895 on 2026-11-04)", correct "480 MB" to "503.5 MB (503,549,928 bytes)", add `sources` and `attachments` to the parenthetical, and keep "or more" only where growth is genuinely tolerated. Fix together with R-1 (same sentence).

### Over-engineering lens

The five conditions for a shrink finding do not hold on this artifact. The heaviest planned work — step 31's forced-primary-failure rebuild into a second 1536-dim index (LOAD-006), MOVE-007's dual-side comparison in one run, and LOAD-006's second provider — is PRD-sourced: T-MIGR-005 requires "force a primary-provider failure and run the scripted rebuild", and UC-MIGR-01 AC-4 requires the same-top comparison in one run. SHR-001's 8-character prefix + dedicated security-reviewer is security-motivated (the link secret), not over-engineering. **No shrink findings.** The one candidate I considered — merging steps 25 and 29's near-identical parity runs — would remove the "restore" half of the negative control and weaken the oracle, so it is not a shrink.

---

## 3. Test-quality audits (planning assessments)

### 3a. Oracle strength — does the observation discriminate correct from broken?

**Strong oracles.** The plan's best oracles read real stores and compare identity, not just counts:
- SHR-001's `compareShareLinks()` compares token, document and live state, and its contract explicitly says "a count-only check would have called this move done" (SPRINT.md:62). That is a designed discriminator.
- LOAD-004's "read each object back and hash it" (`TASK-LOAD-004.contract.json` AC-1) cannot pass on a stubbed upload.
- LOAD-006's "record the first index's `vectorCount`, `processedUpToMutation` and sorted-id SHA-256 … read the first index again" (AC-1) detects a rebuild that deletes or refills the first index.
- LOAD-005's "exact id" check with "one id missing and one id extra" reads `not complete` (AC-1).
- MOVE-007's negative set is the strongest in the sprint: empty archive 0/5, moved document "not found in the first 10", revoked key exit 4 with no count, q01 removed "none was found by meaning alone" (AC-1, TC-1…TC-6).
- MOVE-003's "reports quiet only when nothing changed in the window" plus `pg_stat_activity` 0 sessions (AC-1) is a real two-sided observation.
- MOVE-004's "refused while the source is written or when the target already holds one" (AC-1) is a targeted pair.

**Weak oracles.**
- The binding gate sentence's floors — documents 1,825, passages 11,522 — sit 61 documents and 373 passages below the observed 1,886/11,895 (R-15). A 3.2% truncation passes the sentence; only steps 2/25 catch it. This is the count-floor twin of R-1's exact-count error in the same sentence.
- Step 13's `"docs": 1886` is a count-only literal; it cannot distinguish "correct 1,886" from "correct 1,900" and fails a correct later snapshot (R-5).
- Step 14's "`hits` is at least 90 percent of `passages`" is a ratio; a rebuilt FTS index over the wrong content could still exceed 90%. It does not check that the *right* passages are indexed. The identity check lives in MOVE-007/step 23, so the gate as a whole is covered, but step 14 alone is weak.
- Step 18's "exactly one row" is brittle rather than discriminating: a transient `failed` row that later completes would still leave one row, but a retry row would fail the step even though the archive recovered. It does not check *which* documents are complete.
- Step 22's "prints 0" is an over-strong oracle whose precondition the setup does not guarantee (R-3).
- MOVE-006/AC-1's "move: done" is a conjunction of counts plus SHR-001's identity check; the count half alone would pass a swapped-content archive of the same size. The plan mitigates this by wiring SHR-001 into the same row (step 25 "72 of 72 links identical"), so the row is not count-only. Good — but only because SHR-001 is in the same table; the coverage table does not credit SHR-001 (R-8).

### 3b. Fixture reality — do planned fixtures use real dependencies and meaningful state?

**Strong.** The automated flows use a real 200-document fixture world seeded by the old system's own `bin/holo db:migrate` + `bin/holo seed:e2e --reset --search-corpus` (both commands exist — reproduced), a real rehearsal D1/R2/Vectorize stack, a real MCP SDK client against the deployed door, and the old system's real `rrfHybridDocumentSearch` over the snapshot's restored Postgres with the fleet's real `embed` role. SHR-001 uses a real scratch Postgres + real run-scoped local D1 (`createLocalArchive`/`d1Rows` exist). The human gate uses the real production snapshot. These are not stubbed fixtures.

**Weak or risky.**
- The automated oracles for MOVE-001/AC-2, MOVE-002/AC-2 and MOVE-003/AC-2 read the **real holocron host** over SSH and the Docker volume. That is real data (good) but not hermetic: the integration lane needs host credentials and a reachable host. The plan does not declare how CI obtains them, and the human-flows "verification_service" text says "the old system on the holocron host as it is" without a skip/refusal branch. If the host is unreachable in CI, those tests fail or hang. Severity for this review: an observation, not a finding — the plan intends "real old system" and the integration lane is `PLATFORM_IT=1`-gated. Next check: read `packages/platform/tests/integration/service/harness.ts` and the lane's CI workflow for host access.
- MOVE-007's verification service requires the home fleet's `embed` role and says the test "fails closed when it is down and never skips" (`TASK-MOVE-007.md:185`). That is honest, but it means the integration lane cannot run on a CI runner outside the tailnet. Unresolved: whether this repo's integration lane runs on the operator's laptop or in CI. Next check: read the integration workflow / `vitest.workspace.ts` integration project's environment.
- LOAD-006's AC-1 requires `OPENAI_API_KEY`; the plan does not say what the test does when the key is absent. "Fails closed" is stated for MOVE-007's fleet role but not for LOAD-006's key. Next check: read `TASK-LOAD-006.contract.json` AC-1's negative branch.

### 3c. Negative paths — would the planned test notice rejection failures, missing persistence and wrong side effects?

**Well covered.** Nearly every task has targeted negatives: LOAD-001/AC-3 (production reset refused), LOAD-002/AC-2 (row refused by name before send), LOAD-003/AC-1 (untouched rows' `updated_at` byte-identical — a no-op-preservation check), LOAD-004/AC-2 (corrupt bytes refused), LOAD-004/AC-3 (missing file named; rerun repairs only what is missing), LOAD-005/AC-1 (one id missing + one extra reads not complete), LOAD-006/AC-2 (dimension and unsafe-start refusals), MOVE-001/AC-1 (DB checksum + blob listing identical before/after), MOVE-003/AC-1 (quiet only when nothing changed), MOVE-004/AC-1 (refused while written / target holds one), MOVE-006/AC-1 (not done without `--searches`; not done with one link private), MOVE-006/AC-2 (missing file holds the move), MOVE-007/AC-1 (five negatives), SHR-001/AC-2 (changed link named), MOVE-010/AC-1 (write refused), MOVE-011/AC-1 (production refused).

**Gaps.**
- Step 16/15 have no failure branch (R-14).
- Step 22's "0" has no *positive* control that the query's words are absent archive-wide; it only checks the total, and an empty query would also print 0 (if the meaning-alone search is missing, step 22 passes vacuously). Step 21's summary would catch it, but the step alone is weak.
- Step 30 has no "no rows changed" branch (R-7).
- MOVE-008's "Success state" "documents 1 or more" is the same assumption.

### Stubs-by-plan

**None found.** Every planned oracle runs the real `bin/holo` CLI as a subprocess against a real stack; the surface policy bans `vi.mock`, `.skip`, `.skipIf`, `.fixme`, `.todo`, recorded vectors, and hand-written SQL seeds. The coldboot policy bans content-row SQL, key-row SQL, `r2 object put`, `vectorize insert/upsert`, hand-written manifests and `.wrangler/state`. The tasks' "NEVER" clauses forbid direct D1/Vectorize access from the new-archive side. This is a genuinely stub-free plan. **Positive finding.**

### Missing wiring / dependency satisfiability

- **`bin/holo migrate` does not exist** — confirmed `./bin/holo migrate inventory` exits 2 "unknown command: migrate". That is expected (the sprint builds it) and is the plan's RED. Not a defect; a correct "Before" claim.
- **`env.rehearsal` does not exist** — `packages/archive/wrangler.jsonc` declares only `holocron-archive` and `env.preview`. Expected; LOAD-001 builds it. The planned rehearsal DOOR_URL naming (`holocron-archive-rehearsal.justin-d51.workers.dev/mcp`) follows the preview convention. Good.
- **`packages/platform/tests/integration/migrate/` does not exist** — expected new. Good.
- **vitest `--project integration` exists** — `vitest.workspace.ts:121` defines `name: 'integration'`; `package.json` has `"test:integration": "vitest run --project integration"`. Good. My earlier "no platform vitest config" check was a false alarm: the config is at the repo root, not in `packages/platform`.
- **`holo clients issue`/`revoke` exist and print the planned shapes** — `clients.ts:354-355` prints `door: …` and `secret: …`; `clients.ts:28` documents `revoked <name> <YYYY-MM-DD> UTC`. Step 24's expected output matches. Good.
- **`wrangler r2 object delete --remote` and `wrangler vectorize get-vectors --ids` exist** — both help texts printed the flags. Good.
- **Schema targets exist** — `documents.share_token`, `writer_client_id`, `last_editor_client_id` (`0001_door_v1.sql:59,65,66`); `passages_fts` and `vector_tombstones` (`0001`/`0003`). Steps 13/14/18's SQL is valid against the schema. Good.
- **Door tools exist** — `search_fts`, `hybrid_search`, `search_vector` registered in `catalog.ts:230,243,258`; `hybrid_search` document scope returns `documentId` (`hybrid.ts:251,400`); `search_fts` returns `{results,totalResults}` (`search.ts:171`). Steps 22/23's tool calls are valid. Good.

---

## 4. Human Testing Gate — step-by-step reachability

Reading only each step, what the person does and sees, with setup/command/observation problems. Verdicts are planning assessments. The gate **does** end in first contact on the person's own Mac (step 32), in a fresh shell with their PATH/SSH config — a genuine first-contact step. The seeded isolated flows do not stand in for it. That is a positive.

| Step | What the person does and sees | Verdict | Problem |
|---|---|---|---|
| 1 | `./bin/holo migrate blobs` prints "1,155 file objects: bytes found for 1,155 of 1,155, every sha256 matches (503.5 MB)", "found in: Docker volume holocron-blobs on holocron", the live mount with "0 of 1,155", exit 0; "Nothing on the holocron host changes" | PARTIAL | "Nothing changes" is asserted, not observed by the step; MOVE-010/AC-1's checksum check is the real proof. Command is planned-new (today exits 2). |
| 2 | `./bin/holo migrate inventory` prints `source: ssh://holocron …`, three headings, "share tokens 72 or more", "Nothing was changed.", exit 0 | PARTIAL | R-1 (gate sentence says 67); R-6 (chat history under "stays" contradicts T-MIGR-001); needs `ssh holocron` (R-2). |
| 3 | `./bin/holo migrate writers` prints "the old system's database is being written right now", names the container/sessions/jobs, exit 3 | PASS (planning) | Exit 3 refusal named; container/job names observed in the "Before". If no job name appears in 30 s, the step does not say what to do. |
| 4 | `./bin/holo migrate snapshot --to ~/holocron-snapshot` refuses, names the container and jobs, "Nothing was copied.", exit 3, then `ls` fails | PASS (planning) | Good refusal path. Assumes `~/holocron-snapshot` does not already exist; a prior run's directory would make `ls` succeed and the step's expected line false. |
| 5 | `ssh holocron 'docker stop holocron-production-scheduler-1'`, then `./bin/holo migrate writers` prints "no one is writing…" and exit 0 | PARTIAL | Needs the approved window (unanswered owner question 3) and SSH (R-2). Stopping production pauses the embedding backfill — a real production impact the owner must accept. |
| 6 | `./bin/holo migrate snapshot --to ~/holocron-snapshot`, `du -sh`, prints per-table counts, "file objects 1,155", "share tokens 72", "snapshot ready: $HOME/holocron-snapshot (dataset snapshot)", exit 0, `du` under 2.0G | PARTIAL | "share tokens 72" is hard-coded and can be 73 after the owner shares a document (R-1's triggering condition). "largest document body 90,630 bytes" is hard-coded but the step allows "or the larger values of that day". |
| 7 | Restart the scheduler, `docker ps` shows "Up"; `./bin/holo migrate inventory --source ~/holocron-snapshot` prints "source: snapshot $HOME/holocron-snapshot …" and "the same counts the snapshot printed" | PASS (planning) | "same counts" is tolerant. Needs SSH. |
| 8 | `./bin/holo migrate reset --env rehearsal` prints "rehearsal archive emptied: documents 0, passages 0, file objects 0, vectors 0" exit 0; `--env production` prints the refusal and exit 2 | PASS (planning) | Refusal named. |
| 9 | Issue a read key with `holo clients issue migration-parity-$RUN --scopes archive:read --env rehearsal`, parse `secret:` and `door:`, define `door()`, print "key-set <door>"; never the secret | PASS (planning) | Output shapes confirmed in `clients.ts`. The expected door URL is hard-coded but matches the preview naming convention. `$RUN` stamp makes a second walk possible. |
| 10 | With the home fleet's `embed` role running, `./bin/holo migrate parity …` on the empty archive prints "0 of 25 found", "move: not done — documents differ: source 1,886, destination 0", exit 1 | PARTIAL | "0 of 25" (R-4); "1,886 0" hard-coded (R-5); "chat history … left on the old system" (R-6); needs the owner's file and the fleet role (R-2). |
| 11 | `./bin/holo migrate rehearse …` prints per-stage lines, "creation writer recorded on 0 of 1,886 documents", "rehearsal copied — vectors are made in the background…", exit 0 | PARTIAL | "0 of 1,886" hard-coded (R-5); "1,155" hard-coded (R-5). |
| 12 | Same command again — every stage "already complete — nothing changed", same last line, exit 0 | PASS (planning) | The "already complete" semantics for `embed-queue` (jobs queued but not drained) needs a definition; the stage's verify must treat "jobs queued" as complete. |
| 13 | `wrangler d1 execute DB --env rehearsal --remote --json --command "select count(*) as docs, …"` prints `"docs": 1886`, `"with_writer": 0`, `"with_editor": 0` | PARTIAL | Literal 1886 (R-5). Schema columns confirmed. |
| 14 | FTS + share links + tombstones query prints `passages` ≥ 11,895, `hits` ≥ 90%, `tombstones` 0, `tokens` = inventory's count | PARTIAL | Ratio oracle (weak); "tokens equals the inventory's count" is tolerant. Schema confirmed. |
| 15 | `wrangler r2 bucket info holocron-files-rehearsal` prints `object_count: 1155` or more, `bucket_size: 503549928` or more; "rerun until they settle" | PASS (planning) | No bound on "settle" (R-14). |
| 16 | `wrangler d1 execute … SELECT count(*) … WHERE status != 'complete'` every few minutes until `"not_complete": 0` | PARTIAL | No timeout/failure branch (R-14). 25/pass confirmed (`worker.ts:71`); 1886/25 ≈ 76 min. |
| 17 | `wrangler vectorize info holocron-archive-passages-rehearsal --json` prints `vectorCount` = step 14's passages | PASS (planning) | Good identity-to-count link. |
| 18 | `wrangler d1 execute … GROUP BY status, embedding_space_id` prints exactly one row: complete, `cf-bge-large-en-v1.5`, n = document count | PASS (planning) | "exactly one row" is brittle if a failed/retry row survives; it does not check which documents. |
| 19 | `./bin/holo migrate vectors --env rehearsal` prints "vectors: 11895 of 11895 passages, missing 0, extra 0", "local-fleet embedding calls: 0", exit 0 | PARTIAL | Literal 11895 (R-5); "the number is the passage count" tolerates in intent. |
| 20 | Fetch a passage id and its re-created vector, call `search_vector` with `embedding=$VEC`, print `True True True` | PARTIAL | Brittle Python slice + `--tool-arg` array coercion (R-9); `score>0.99` could fail on float precision. Commands exist (`get-vectors --ids`, `search_vector` params confirmed). |
| 21 | `./bin/holo migrate searches …` prints 25 lines q01…q25, "25 of 25 found", k≥20, m≥1, exit 0 | PARTIAL | "25" exact (R-4); hard-coded summary counts; positive/negative shape is strong. |
| 22 | `search_fts` for the meaning-alone query prints 0; for "the" prints ≥1 | PARTIAL | Archive-wide scope not guaranteed by the owner instruction (R-3); vacuous if no meaning-alone search exists. |
| 23 | `hybrid_search scope=documents limit=10` prints True for the document id | PASS (planning) | `documentId` and `documents` scope confirmed in `hybrid.ts`; third-party MCP client. |
| 24 | Revoke a second key, run searches with it, prints `revoked <name> <date> UTC`, one line naming `KEY_REVOKED`, no q01/not-found lines, exit 4; own key untouched | PASS (planning) | Revoke output confirmed in `clients.ts:28`; strong negative path. |
| 25 | `./bin/holo migrate parity …` prints every row "same", "share tokens 72 72 same — 72 of 72 links identical", "move: done", exit 0 | PARTIAL | "72 72" hard-coded (R-1); "0 of 1,886" hard-coded (R-5); "documents 1,886 or more" tolerant. |
| 26 | Delete one R2 object, run parity → "file objects 1,155 1,154 differs", "move: not done", exit 1 | PARTIAL | Literals 1,155/1,154 (R-5). `--remote` confirmed. Good negative path. |
| 27 | `./bin/holo migrate rehearse …` prints "1 object uploaded and 1,154 already verified", every other stage "already complete"; parity → "same"/"move: done" exit 0 | PARTIAL | "1,154" hard-coded (R-5). |
| 28 | Turn one link private via `UPDATE documents SET is_public = 0 WHERE id = '$D'` (prints 1); parity `--json | jq …` prints `{"move":"not done","identical":71,"live":{"source":72,"destination":71},…}` | PASS (planning) | UPDATE is an action under test (coldboot policy's comment allows it); jq filter works; "identical 71" is N-1 by the step's own note. Hard-coded 71/72 if the snapshot's N differs (R-1/R-5). |
| 29 | Restore the link via UPDATE (prints 1); parity → `{"move":"done","identical":72,…}` | PASS (planning) | "72, or the snapshot's own number" tolerates. |
| 30 | `./bin/holo migrate delta-time … --days 7` prints "catch-up copy of <d> documents …" with d≥1, timing lines, "total … — inside the 10-minute cutover pause", "recorded in …/delta-timing.json", exit 0; parity → "move: done" | PARTIAL | d≥1 assumes document changes in the window (R-7); "inside the pause" branch is handled as a Sprint-07 finding. |
| 31 | `wrangler vectorize info …`; then `./bin/holo migrate reembed … --provider openai --force-primary-failure --into holocron-archive-passages-rehearsal-oai` prints "rebuilt P of P … (1536 dimensions)", "missing 0, extra 0", exit 0; `vectorize info` again shows the same `vectorCount`/`processedUpToMutation` | PARTIAL | Needs `OPENAI_API_KEY` (R-13); "P of P" tolerates. Command is planned-new. |
| 32 | First contact in a fresh shell: `holo migrate inventory` prints the source line, "What will move", "What stays behind on purpose", "What is still unknown", "Nothing was changed.", exit 0; or "cannot reach the old system" and exit 4 | PARTIAL | Quoted promise covers three clauses but only inventory runs (R-10); needs `ssh holocron` (R-2); "nothing seeded" is true but the command reads production. The step does start the product as the person will — positive. |

**Gate-level observations.**
- The gate's "Before" is unusually good: it records the observed RED (`unknown command: migrate`, exit 2), the missing rehearsal env, and the production counts. That makes the gate's opening steps reproducible.
- The gate's 32 steps are mostly runnable on the operator's Mac with the prerequisites. The failures cluster in the count literals (R-1/R-5), the "about 25" instruction (R-4), the meaning-alone scope (R-3), the stranger claim (R-2), and the unbounded waits (R-14).
- The gate does end in first contact on the person's own machine. Positive.

---

## 5. Findings register (summary table)

| ID | Severity | Requirement violated | Validation | Confidence | Fix |
|---|---|---|---|---|---|
| R-1 | HIGH | Gate sentence "share tokens 67" vs observed/expected 72 | source-traced | HIGH | Amend to "the same number on both sides, from the snapshot" or block on owner Q5 |
| R-2 | MEDIUM | "Runnable by a stranger verbatim" | source-traced | HIGH | Restate as "operator after owner questions"; add Setup preamble |
| R-3 | MEDIUM | Meaning-alone oracle needs archive-wide absence; instruction only guarantees document-level | source-traced | HIGH (contradiction) / MEDIUM (likelihood) | State the archive-wide rule + verification command, or relax step 22 to the document |
| R-4 | MEDIUM | "about 25" vs exactly 25 in gate/step 21 | source-traced | HIGH | Say "exactly 25" or count N and scale the 80% bar |
| R-5 | MEDIUM | Exact count literals in steps 11/13/19/26/27 vs "or more" in steps 2/6/25 | source-traced | HIGH | Replace literals with "the snapshot's count from step 6" / N, N-1 |
| R-6 | MEDIUM | Chat history "moves" in T-MIGR-001 vs "stays" in the plan; third variant "ports read-only" | source-traced | HIGH | Amend T-MIGR-001 per owner Q6 or add the tables task; name the third variant |
| R-7 | LOW | Step 30 "d of 1 or more" assumes document changes in 7 days | source-traced | MEDIUM | Add a zero-row branch or seed a change |
| R-8 | LOW | SHR-001 absent from the automated-coverage table | source-traced | HIGH | Add a coverage row for SHR-001/AC-1+AC-2 |
| R-9 | LOW | Brittle Inspector stdout parsing and `--tool-arg` array coercion | source-traced / unresolved | MEDIUM | Use `--json` verdicts or a JSON arg file; verify the Inspector contract |
| R-10 | LOW | First contact quotes the full UC promise but runs only inventory | source-traced | HIGH | Label "inventory leg" or quote only the inventory sentence |
| R-11 | LOW | MOVE-006 has two PRIMARY ACs | source-traced | HIGH | Mark AC-2 non-primary or justify |
| R-12 | MEDIUM | MOVE-010's INSERT against production vs the coldboot/surface policy's banned pattern | source-traced / unresolved | MEDIUM | Confirm the checker's action-under-test exemption; add a read-only-role assertion |
| R-13 | LOW | `OPENAI_API_KEY` absent from `.env.example` and the secret index | reproduced | HIGH | Add the name to both |
| R-14 | LOW | Embedding and bucket-counter waits have no bound/failure branch | source-traced | HIGH | Add timeouts and failure output |
| R-15 | MEDIUM | Gate sentence's floors 1,825 docs / 11,522 passages sit below observed 1,886/11,895, so a 3% truncation passes; PRD text also says 1,825/480 MB | source-traced | HIGH (contradiction) / MEDIUM (likelihood) | Use "the snapshot's count from step 6"; fix 480 MB→503.5 MB; add sources+attachments; fix with R-1 |

**Counts by severity:** CRITICAL 0 · HIGH 1 · MEDIUM 7 · LOW 7. Total 15.

---

## 6. Coverage, commands run, missing observations, uncertainty

**Coverage.** SPRINT.md 1–191 read in full; human-flows.json 1–124 read in full; all 17 task AC headings (32 ACs) enumerated; all 17 contract AC blocks extracted; `TASK-MOVE-007.md` 1–570 read in full; `migration-runner-coldboot.json` and `migration-runner-surface.json` read in full. Not read in full: the bodies of the other 16 `TASK-*.md` files (only AC headings + contract AC blocks). That is the main coverage gap and it caps confidence on PARTIAL AC verdicts.

**Commands actually run (with exits).**
- `./bin/holo migrate inventory` → **exit 2**, "unknown command: migrate" — confirms the "Before" claim.
- `ls .spec/e2e-policy/` → 0; all four named policies exist.
- `grep` over `packages/archive/src/door/` → 0; `search_fts`, `hybrid_search`, `search_vector` registered.
- `grep` over `packages/archive/migrations/` → 0; `share_token`, `writer_client_id`, `last_editor_client_id`, `passages_fts`, `vector_tombstones` present.
- `find packages/platform -maxdepth 2 -name "vitest*"` → 0; no platform-local vitest config; root `vitest.workspace.ts` defines `integration` at line 121.
- `ls packages/platform/tests/integration/migrate` → **exit 1**, "No such file or directory" (expected new).
- `grep clients` in `holo.ts` → 0; `clients issue`/`list` registered; `secret:`/`door:` shapes confirmed.
- `npx wrangler r2 object delete --help` → 0; `--remote` supported.
- `npx wrangler vectorize get-vectors --help` → 0; `--ids` required/supported.
- `grep MAX_JOBS_PER_PASS` → `25` at `worker.ts:71`.
- `grep toFtsQuery/MATCH/totalResults` in `search.ts` → `toFtsQuery` at 90, `MATCH` at 104, `totalResults` at 171.
- `grep documentId/scope` in `hybrid.ts` → `documentId` at 251/400, `scope` enum at 103.
- `grep "share tokens 67\|share tokens 72"` in the PRD → ROADMAP.md:77/:557 (67), :570/:597/:605/:620 (72); `12-e2e-testing-criteria.md:154` (67 + 1,825 documents + 480 MB + chat history moves).
- `grep '1,825\|11,522' SPRINT.md` → only SPRINT.md:23; `grep '1,886\|11,895' SPRINT.md` → lines 25, 36, 44, 45, 47, 48, 50, 53, 59, 66; `ROADMAP.md:683` "11,522 passages" (R-15).
- `grep "chat history"` → `10-team-contributions.md:93` "ports read-only".
- `grep OPENAI_API_KEY .env.example AGENTS.md` → **no hits** (reproduced).
- `grep revoked clients.ts` → `revoked <name> <YYYY-MM-DD> UTC` at line 28.
- `grep seed:e2e\|db:migrate holo.ts` → both commands exist (lines 413, 615).
- `ls packages/archive/tests/harness/` → `createLocalArchive`/`d1Rows` present.
- `python3` JSON extraction of contract ACs for all 17 tasks → 0.

**Missing observations.** No runtime: the rehearsal stack, the migration runner, the door, and the fleet's embed role do not exist yet. I could not observe the production old system's counts, the actual share-token count at snapshot time, the FTS behaviour on the real 1,886-document corpus, or the Inspector's `--tool-arg` coercion. I did not read `coldboot_check.py` or the integration lane's CI workflow.

**Remaining uncertainty.**
1. **Snapshot staleness.** The artifact plans from `21c4117` and observed at `fcf04b190`; the reviewed HEAD is `dffeb4d1`. My code checks are on the newer tree. A planned path/command that changed since the observation could differ; the key ones I checked still exist.
2. **Counts at snapshot time.** R-1/R-5 depend on how many documents/links the old system holds when the owner takes the snapshot. I cannot observe that; the "Before" numbers are 2026-11-04/05.
3. **Corpus co-occurrence.** R-3's likelihood depends on the real 1,886-document text; I could not measure it. The fixture's 200-doc synthetic corpus makes the automated case safer.
4. **CI reachability.** MOVE-001/2/3 AC-2 and MOVE-007's old-side oracle need the holocron host and the home fleet's `embed` role. Whether the integration lane runs on the laptop or in CI is unresolved; if CI, those tests need host/fleet access the plan does not declare.
5. **Policy checker behaviour.** R-12's severity depends on whether `coldboot_check.py` exempts actions under test; I did not run it.
6. **`--tool-arg` coercion.** R-9's step-20 risk depends on the Inspector 2.2.0 CLI's argument parsing; I did not run it.

**Bottom line.** The plan is unusually strong on real-service fixtures, identity oracles and targeted negatives, and it is genuinely stub-free. Its weaknesses are at the seams. The binding gate sentence carries two defects in one line: "share tokens 67" is an exact count that false-fails a correct 72-link move (R-1, HIGH), and "documents 1,825 … passages 11,522" are floors 61 documents and 373 passages below the observed 1,886/11,895, so a 3.2% truncation passes (R-15, MEDIUM). The "stranger verbatim" claim (R-2), the meaning-alone scope (R-3), the "about 25" instruction (R-4), the hard-coded step counts (R-5) and the chat-history source conflict (R-6) are MEDIUMs that will produce false failures or false coverage on a correct run. None of them is a reason to rewrite the sprint; all are fixable in the artifact before START. Three are owner decisions already queued as owner questions (R-1's 67/72, R-6's chat history, and R-2's secret index); R-15's numbers should be fixed alongside R-1's sentence in the same edit.
