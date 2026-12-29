UNVERIFIED — FAIL

Deprecated legacy driving path notice: this Product Verification Gate run for `packages/web` fell back to the old path (deprecated in step 2; reason: verify/ folder is a draft: system.md carries the Draft label Stage 5 removes). Every legacy run emits this notice until the product adopts its own driver. Run `/kb-plan-project-verification` Stage 5 for `packages/web` to prove `packages/web/verify/` and remove its Draft label.

## First contact

The operator needs to run `pnpm -C packages/monitor run status` on their own Mac the day after a successful supervised restore, after 15:00 UTC, and confirm that day’s “holocron-monitor alive” message on their phone. No qualifying restore or first-contact observation was available.

## What this means for you

The independent judge reported BLOCKED overall and listed no product defect. The required recomputation returned FAIL because the ledger marks the S8 timing check as failed. The Worker build passed. Six steps passed, S8 failed and eight were incomplete. Web remains at `005539951e36`. The release request stays pending.

The Library now labels document kinds explicitly. The [search and filtering check](comparison.json) passed. Both searches matched the archive, paging showed all 52 matching documents and combining filters reduced the list to three. The writer header check did not finish successfully.

## V-4 · Writer header and archive read

The Winter report header timed out and the archive read after unsharing returned Cloudflare error 1042.

On a disposable preview, save Winter report as laptop, edit it as fulcrum, unshare the private record and read it through the archive. Open the document from the signed-in Library and inspect its header. Compare the result with Orchard, saved by fulcrum and edited by laptop.

**Expected behavior**  The archive read, Library row and document header identify the original writer after editing and withdrawal.

**What happened**  The Winter report row and edited document read showed laptop. The subsequent read after unsharing returned HTTP 404 with workers_dev_script_not_found. The browser timed out after 18 seconds waiting for the header. Orchard showed fulcrum on the row and header. The legacy document retained its label after editing. No incorrect writer was observed.

The judge classified S8 as timing. The preview route also returned 1042 on the first request after laptop revocation. The header timeout has no captured network response, so its relationship to the routing error is unknown. The likely cause is in the check or its environment. See [the browser and archive captures](observations/S8.txt) and [the Library list](images/list8.png).

**Next verification**  Confirm the run-owned preview is serving before exercising the writer journey. Preserve the first response for each read and capture the page and network response if a header times out. Keep routing failures distinct from writer mismatches.

## Steps

**S1 · pass**  Exit 0. 1 journal: match the restored copy’s open window; 2 pause: both doors give the moving message while reads work; 3 collect: whole journal and files; 4 reconcile: keep replaced versions; 5 verify: check every withdrawal and revoked key by name at the old door; 6 authority: open only the old system for writes. Documents, figure bytes, shares, withdrawals, revocations and delivered research return; research requests, delivery records and chats do not. Before handoff restore prior door states and retry; after handoff rerun to open the old door. Keep transcript.json. holo migrate roll-back --old <dir> (--env <name> | --local) [--json]. [Observation](observations/S1.txt)

**S2 · pass**  Command file exit 2. Usage says “Choose one archive with --env (preview, rehearsal) or --local (set HOLO_ARCHIVE_PERSIST_TO).” No share records printed. [Observation](observations/S2.txt)

**S3 · pass**  promotion-token missing=CANARY_TOKEN, status-token missing=CANARY_TOKEN, status-key missing=HOLO_KEY_MCP: each exit=1 stdout_bytes=0. Each names only its missing credential and says “Supply it from Doppler project holocron, config dev.” Promotion stopped with no build output: “Nothing was uploaded and no reader was affected.” No new-canary or .env advice. [Observation](observations/S3.txt)

**S4 · pass**  Exit 0. Worker holocron-web-rehearsal at https://holocron-web-rehearsal.justin-d51.workers.dev; SELF → holocron-web-rehearsal, ARCHIVE → holocron-archive-rehearsal#PublicReader, ASSETS, CF_VERSION_METADATA. “No routes, preview URLs, ORIGIN_BASE_URL, D1 or R2.” “Dry run complete, no upload.” [Observation](observations/S4.txt)

**S5 · pass**  canary https://docs.holocrnlib.com/d/[redacted]: 200, marker holocron-canary-serving present. Command file exit 0; token withheld. [Observation](observations/S5.txt)

**S6 · blocked**  “synthetic nonpublic fixture, no migration loaded”: one shortened [prefix]… row, Seedling measurements, withdrawn, FIGURES 1; “1 links: 0 live, 1 withdrawn”. ARCHIVE entrypoint PublicReader is listed, not a live origin response. No operator snapshot/load receipt, original share record, independent home inventory or approved circulating sample for document comparison, signed-out read or preview attribution check. Figure coverage absent: no live figure hashes to compare. [Observation](observations/S6.txt)

**S7 · blocked**  screens/private.png and screens/missing.png both show “This document is no longer shared.” and “The author has withdrawn it from public sharing.” No stored content visible. Both archive 404s: public, max-age=60, s-maxage=60, identical body SHA-256 d34bae1bb7cbc3abcd8cb3806196b403859501f303a193ea768f4ed8a2be1dfd, leak=false; both figures 404, 0 bytes. Local body difference: mismatched [body]; HTTP 503 and incomplete document: not checked. BASELINE_SAME_SERVER. Delay 15000 ms, elapsed 12467, 502 no-store, “Try again”; no device configured. Only a never-public synthetic private sample, no restored link or public figure available; figuresCompared=0. [Observation](observations/S7.txt)

**S8 · fail**  Library (3 documents): Orchard — fulcrum, Winter report — laptop, Old notes — “writer not recorded (before the split)”. Despite opposite writer arguments, both saves and cross-client edited reads returned the saving client. screens/bb8746f3-cce4-4b4a-892a-b81d093c5915.png shows fulcrum and “Orchard edited across clients.” screens/legacy-edited.png and the door retain the legacy label after “Notes revised by a later client”. Duplicate laptop: exit 1, stdoutBytes=0, “already issued to an existing client”, unchanged client ID/scopes, secretShown=false. Winter report header wait failed: Timeout 18000ms exceeded (browser exit 1); post-unshare get_document returned Cloudflare HTTP 404, Error 1042 workers_dev_script_not_found, not a writer response. Orchard returned 200 fulcrum. Unshare was only on private rows; no live withdrawal or real pre-split sample. No wrong writer established. [Observation](observations/S8.txt)

**S9 · pass**  Library 50 of 54; ?writer=fulcrum and reload 50 of 52; next page 52 distinct IDs in door order, excluding Winter report and Old notes. Category research: 7; report, Draft, fulcrum, Unshared: Paging fixture 3, 2, 1. Clearing filters restored the original 50 of 54 with empty query. ?q=orchard: 2 documents (Orchard, Winter report), no Writer control or writer in hybrid_search (query orchard, limit 20, scope documents). Direct results also match. Both category variants show “Kind: research”, distinct from Category; choices-unnamed-category shows fixture/history/research over the rows, choices-with-category shows no open menu. Writerless adapter: 200, unfiltered 50 of 54, identical first-page IDs, writerLabels=0, writerControls=0, errors=0. Run laptop and fulcrum revokes exited 0; active=0, public=0. Next responses were 404 Cloudflare 1042 and 401 KEY_REVOKED respectively. [Observation](observations/S9.txt)

**S10 · blocked**  No restored rehearsal snapshot or pre-split link to monitor through the pauses. Local copies only: omitted revocation gave code 1, laptop not_in_force, side archive. Complete copy collected 8 entries, code 0, side old-system, archivePaused=true. Both doors (8791/57948) read “A new kingfisher note”, “A cormorant, second draft”, “Delivered: what the osprey survey found” and Withdrawn public=false; both returned 401 KEY_REVOKED. Archive update error=true; old updated=true. Local figure ID and bytesHash matched 214e60261296534fc24546cc7a233902ca406292353dcf79c0df76496ae23cfd. Separate Seedling measurements delivery: R2 200, dot.png 70 bytes, SHA-256 c414cd0e204de974f73753c7e28d7638e7b3691bb8b1a2bab6b25bb7fed7ce77 matched original, not traced through that return. [Observation](observations/S10.txt)

**S11 · blocked**  Local fixture interrupted after one document. Exit 0: “The old system is the truth. Checked 2 documents and 1 file, all present.” “Partial copy abandoned with 1 document and 0 files. Archive writes are paused.” Both old bodies (Original 文, Second) and 15-byte “original figure” unchanged. Upstream 503 gave 502 no-store, “This is a temporary problem. Please try again shortly.”, “Try again”, no document; missing figure 502 no-store, 0 bytes. No independent old inventory, pre-split or formerly public withdrawn link for rehearsal reads or uncached samples during and after. [Observation](observations/S11.txt)

**S12 · blocked**  Disposable Workers only. Web 4a8f5de2 entered at 0%, probe 404 marker absent, refused; 858aa4b6 stayed at 100%. Archive pending migration, DROP TABLE and 93d031d0 (HTTP 500 instead of 401 KEY_UNKNOWN) each exited 1, leaving 373d1b80 at 100%. 68b1bcfe passed 4 forward-only migrations and door checks at 10%, 50%, 100%; worker door reported 401 KEY_UNKNOWN, handshake ok, 50 tools, KEY_SCOPE_MISSING archive:write. ad8b7d95 failed at 10% with KEY_REVOKED; rolled back to 68b1bcfe at 100%. Polls were never-issued 404 controls, not document samples. No supervised window or circulating link for live continuity, successful web promotion or post-rollback service verification. [Observation](observations/S12.txt)

**S13 · blocked**  Accelerated loopback events only. After two failures each, receiver logged “holocron: PAGES” (503, 602 ms from first failure), “holocron: WRONG CONTENT” (200 without the marker, 527 ms), “holocron: DOOR” (DOOR_KEY_REFUSED KEY_REVOKED, 321 ms), each followed by “holocron: RECOVERED”. Local “holocron-monitor alive” reported 20 probes, 6 failed, 86400 s. Clock control: 48 h ALIVE exit 0; 49 h SILENT reason heartbeat exit 1. No operator supervision or external receiver to measure independent five-minute delivery and recovery. [Observation](observations/S13.txt)

**S14 · blocked**  Disposable door versions 373d1b80 and 68b1bcfe had identical last replies: 15 successes, share_document NOT_FOUND for an absent ID, 40 TOOL_RETIRED, get_research_session and search_research TOOL_MOVED to hybrid_search. retire-before and retire-after each went from HTTP 200 to 401 KEY_REVOKED (0.341 s and 0.366 s); replies named the client and gave holo clients issue with --scopes archive:read; other client 200. Version exercise only. No supervised restoration, approved before/after fixtures or successful sharing case through the normal door. [Observation](observations/S14.txt)

**S15 · blocked**  Availability only: “No completed supervised restoration to anchor a next-day observation.” “No access to the operator's Mac and phone for that event. No first-contact command was run.” No next-day post-15:00 UTC status, probe age, heartbeat age or phone message observed. [Observation](observations/S15.txt)

## Recomputed evidence

- S6 · judgment-missing S6 was skipped, so the step was never judged
- S6 · result-mismatch 
- S7 · judgment-missing S7 was skipped, so the step was never judged
- S7 · result-mismatch 
- S10 · judgment-missing S10 was skipped, so the step was never judged
- S10 · result-mismatch 
- S11 · judgment-missing S11 was skipped, so the step was never judged
- S11 · result-mismatch 
- S12 · judgment-missing S12 was skipped, so the step was never judged
- S12 · result-mismatch 
- S13 · judgment-missing S13 was skipped, so the step was never judged
- S13 · result-mismatch 
- S14 · judgment-missing S14 was skipped, so the step was never judged
- S14 · result-mismatch 
- S15 · judgment-missing S15 was skipped, so the step was never judged
- S15 · result-mismatch 
- Overall verdict changed from blocked to fail on recomputation.

## Remaining observations

The migration operator needs the original share record, known answers and approval, matching snapshot and load receipt, distinct home inventory, circulating and withdrawn links with figures, and restored and partial copies. The writer check needs a formerly public sample approved for withdrawal. The release operator needs a supervised update, incident and restore window with an approved alert receiver, its read address and before and after tool fixtures.

The operator needs to run `pnpm -C packages/monitor run status` on their own Mac the day after a successful supervised restore, after 15:00 UTC, and confirm that day’s “holocron-monitor alive” message on their phone. No qualifying restore or first-contact observation was available.

- `oc-links-open-on-cloud-archive` remains landed pending S6, S7. No open red-hat notes.
- `oc-archive-way-back` remains landed pending S10, S11. No open red-hat notes.
- `oc-updates-and-trouble` remains landed pending S12, S13, S14, S15. No open red-hat notes.
- `oc-library-names-writer` remains landed pending S8. No open red-hat notes.

The judge skipped S6, S7, S10, S11, S12, S13, S14, S15. No holdouts were selected. No previously broken promises were identified or set aside. [Rehearsal details](rehearsal.md) include [cleanup evidence](hosted/absence.json). See [all gate results](GATE-RESULTS.md).
