UNVERIFIED — FAIL

## First contact

After a successful supervised S14 restore, the operator must run `pnpm -C packages/monitor run status` on their own unseeded Mac the next calendar day after 15:00 UTC and check their phone for that day’s “holocron-monitor alive” message. No qualifying restore time was supplied. No first-contact command ran.

## What this means for you

The Worker build passed. Five steps passed, S9 failed and nine steps remain incomplete. Web stays at 005539951e36. The release request remains pending.

The search fix in 9314b4159662 showed both uncategorized documents without the sleeping-device error. The first 50 and all 52 filtered IDs matched the archive. The [ID comparison](comparison.json) also covers reload, combined filters, clearing and a writerless backend. The judge found a separate problem with the research badge.

## V-3 · Library result badges

The Library displays a “research” badge on documents the Category filter excludes from research.

Save Orchard as Fulcrum and Winter report as laptop on a disposable archive, with no category. In the signed-in Library, select Fulcrum and then Category → research. Clear the filters, select Fulcrum and search for orchard. Compare the badges with the archive results. Set both categories to fixture and repeat the search.

**Expected**  The writer filter must clear on search and the visible results must not mislead the reader. The judge read the research badge as a category.

**Observed**  Both documents appeared with “research” before and after assigning fixture. The research category filter excluded Orchard. Both search responses matched the displayed IDs and the search request omitted writer.

See the [uncategorized search](images/unnamed-category.png), [categorized control](images/with-category.png) and [requests and responses](judge/m9/stdout.log).

The judge classified this as a product bug. The verification session assigns the likely cause to the check and preserves the failed verdict. HYPOTHESIS — The check conflates the three document kinds with the category facet. LIB10-005 specifies categoryToKind for the row and verbatim category values for the filter. Both the deployed baseline and this candidate map missing and unrecognized categories to the research kind. A reader can still mistake that badge for a filter value. See `packages/web/components/library/LibraryData.tsx` lines 44–54 and `components/organisms/LibraryRow.tsx` line 101 in the web package. The implementation driver should review the distinction before changing behavior.

**Next verification**  Compare the IDs and requests for both uncategorized and categorized results. Distinguish the three document kinds from stored category values. Check for misleading writer attribution or filtering independently of the kind badge. Retain both direct screenshots.

Deprecated legacy driving path notice: this Product Verification Gate run for `packages/web` fell back to the old path (deprecated in step 2; reason: verify/ folder is a draft: system.md carries the Draft label Stage 5 removes). Every legacy run emits this notice until the product adopts its own driver. Run `/kb-plan-project-verification` Stage 5 for `packages/web` to prove `packages/web/verify/` and remove its Draft label.

## Steps

**S1 · pass**  Exit 0. 1 journal (archive is the truth, matching open window), 2 pause (both doors, reads still work), 3 collect (whole journal and files), 4 reconcile (keep replaced versions), 5 verify (every withdrawal and revoked key by name at the old door), 6 authority (only old writes open). Documents, figure bytes, shares, withdrawals, revocations and delivered research with sources return; requests, delivery records and chats do not. Before switch restore both doors and retry; after switch rerun to open the old door. Keep transcript.json. holo migrate roll-back --old <dir> (--env <name> | --local) [--json]. [Observation](observations/S1.txt)

**S2 · pass**  Command file exit 2. Usage: “Choose one archive with --env (preview, rehearsal) or --local (set HOLO_ARCHIVE_PERSIST_TO).” No share records printed. [Observation](observations/S2.txt)

**S3 · pass**  promotion-token missing=CANARY_TOKEN, status-token missing=CANARY_TOKEN and status-key missing=HOLO_KEY_MCP each showed exit=1 stdout_bytes=0. Each named only its missing input and said “Supply it from Doppler project holocron, config dev.” Promotion showed no build output and said “Nothing was uploaded and no reader was affected.” No new-canary or .env advice. [Observation](observations/S3.txt)

**S4 · pass**  Worker holocron-web-rehearsal at https://holocron-web-rehearsal.justin-d51.workers.dev; SELF → holocron-web-rehearsal, ARCHIVE → holocron-archive-rehearsal#PublicReader, ASSETS, CF_VERSION_METADATA. “No routes, preview URLs, ORIGIN_BASE_URL, D1 or R2.” “Dry run complete, no upload.” Exit 0. [Observation](observations/S4.txt)

**S5 · pass**  canary https://docs.holocrnlib.com/d/[redacted]: 200, marker holocron-canary-serving present. Command file exit 0. [Observation](observations/S5.txt)

**S6 · blocked**  “synthetic nonpublic fixture, no migration loaded”: Seedling measurements, withdrawn, 1 figure, [prefix]…; “1 links: 0 live, 1 withdrawn”. SELF and ARCHIVE#PublicReader bindings only establish routing. No original share record, matching snapshot/load receipt or home baseline inventory. No circulating link or signed-out live document/preview to compare for title, body, origin or writer. Figure coverage: no public figure bytes or hashes compared. [Observation](observations/S6.txt)

**S7 · blocked**  Signed-out private and never-issued pages both showed “This document is no longer shared. The author has withdrawn it from public sharing.” screens/private.png and screens/missing.png are identical. Both archive responses: 404, public, max-age=60, s-maxage=60, same body SHA-256 bf052ee2…d3db42, leak=false. Both figures: 404, 0 bytes. Local body difference: mismatched; HTTP 503 and incomplete document: not checked; BASELINE_SAME_SERVER refused. 15000 ms delayed archive, elapsed 11796 ms with no device configured: 502 no-store, “Try again”. Synthetic token was never public; no restored link or successful visible figure read, figuresCompared=0. [Observation](observations/S7.txt)

**S8 · blocked**  Preview Library: 3 documents, 0 public. Despite opposite writer inputs, Winter report → laptop and Orchard → fulcrum on save, after cross-client edits, in 200 door reads, rows and headers. Synthetic Old notes showed “writer not recorded (before the split)” for “Original” and “Notes revised by a later client” (screens/legacy-edited.png); list badge “research”, header “history”. Duplicate laptop: exit 1, stdoutBytes=0, “already issued to an existing client”, same client ID and scopes, secretShown=false. No permitted historical row or actual withdrawal: both unshare_document calls started with isPublic=false. [Observation](observations/S8.txt)

**S9 · fail**  Misleading result badges: Orchard and Winter report both show “research” in screens/writerless.png and search. Direct hybrid_search for orchard returned those IDs first without a category, then with category=fixture on both. screens/unnamed-category.png and screens/with-category.png are identical and both still say “research”. Even Orchard, labelled fulcrum and research, disappears from the 7 fulcrum + research results. This also occurs without the proxy. Writer selection itself matched the door: 50 of 54 → 50 of 52 on selection/reload → 52 distinct, combined filters 3, clear 50 of 54. ?q=orchard had no writer control or request filter; writerless list had 0 labels, controls and errors. Run clients laptop and fulcrum returned 401 KEY_REVOKED; active=0. [Observation](observations/S9.txt)

**S10 · blocked**  Throwaway local copies only. Both doors reported “Writes are paused”. Omitting laptop revocation gave exit 1, not_in_force, side archive; complete 8-entry collection gave exit 0, side old-system, archivePaused=true. Ports 8791 and 53016 returned “A new kingfisher note”, “A cormorant, second draft”, “Delivered: what the osprey survey found”, Withdrawn public=false and 401 KEY_REVOKED. Update: archive error=true, old updated=true. Local figure ID and bytes matched 214e6026…23cfd. Separate private dot.png delivery: 70 bytes, R2 SHA-256 c414cd0e…7ce77 matched. No matching rehearsal snapshot, pre-split read watch during pauses or return of that actual delivery through both doors. [Observation](observations/S10.txt)

**S11 · blocked**  Local interruption after 1 document: “The old system is the truth. Checked 2 documents and 1 file, all present.” Copied / Original 文, Still waiting / Second and the 15-byte “original figure” unchanged; partial copy 1 document, 0 files, archive writes paused. Upstream 503 → 502 no-store, “This is a temporary problem. Please try again shortly.” and “Try again”; missing figure 502, 0 bytes. No pre-split or formerly public withdrawn link, complete old snapshot inventory or uncached samples during and after abandonment. [Observation](observations/S11.txt)

**S12 · blocked**  Disposable Workers only. Web 9b868fb0 at 0% saw 404, marker absent; bfff12dc stayed at 100%. Pending migration, DROP TABLE and archive 891c44d8 (door HTTP 500) refused; 59155fb7 stayed at 100%. Archive a4c46df1 passed 10%, 50%, 100% and Worker door (401 KEY_UNKNOWN, handshake ok, 50 tools, KEY_SCOPE_MISSING). At 10% for 18d5c4c0, KEY_REVOKED triggered rollback to a4c46df1 at 100%. All 12 controls used never-issued identifiers and returned 404. No supervised update window, live canary and circulating document watch, or successful web promotion and rollback observation. [Observation](observations/S12.txt)

**S13 · blocked**  Accelerated local receiver: after two failures each, “holocron: PAGES” for 503, “holocron: WRONG CONTENT” for HTTP 200 without the marker, “holocron: DOOR” for DOOR_KEY_REFUSED KEY_REVOKED, each followed by “holocron: RECOVERED”. Local “holocron-monitor alive”: 20 probes, 6 failed. Clock control: 48 h ALIVE, 49 h SILENT reason heartbeat, exit 1. No operator, confirmed external receiver or independent real-time five-minute delivery observation; ALERT_POLL_URL absent. [Observation](observations/S13.txt)

**S14 · blocked**  Disposable version change, not restoration. Identical before/after replies: 15 successes, 40 TOOL_RETIRED, get_research_session and search_research TOOL_MOVED to hybrid_search; share_document only on an absent ID returned NOT_FOUND. retire-before and retire-after went from 200 to 401 KEY_REVOKED in 0.327 s and 0.364 s, respectively, naming each client with a holo clients issue action; other client 200. No supervised restore, original approved tool fixtures or normal-door before/after comparison. [Observation](observations/S14.txt)

**S15 · blocked**  Availability only: “No completed supervised restore to anchor the next day's observation. No first-contact action taken.” No operator phone or confirmed receiver. No next-day after-15:00 UTC status on the operator’s Mac, probe or heartbeat age, or phone confirmation of today’s “holocron-monitor alive”. [Observation](observations/S15.txt)

## Recomputed evidence

- S6 · judgment-missing S6 was skipped, so the step was never judged
- S6 · result-mismatch 
- S7 · judgment-missing S7 was skipped, so the step was never judged
- S7 · result-mismatch 
- S8 · judgment-missing S8 was skipped, so the step was never judged
- S8 · result-mismatch 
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

## Open work

The migration manager must recover the original ~/holocron-move-share.json, matching later snapshot and load receipt, distinct baseline, approved pre-split and withdrawn samples, restored and partial copies with inventories and files. The operator must supply ~/known-answers.json and ~/known-answers-approval.txt privately for the migration. S8 needs an authorized withdrawal of a formerly public sample. The release and migration operators need supervised update, incident and restoration windows with an approved circulating link, confirmed receiver, process-only ALERT_POLL_URL and before/after tool fixtures.

After a successful supervised S14 restore, the operator must run `pnpm -C packages/monitor run status` on their own unseeded Mac the next calendar day after 15:00 UTC and check their phone for that day’s “holocron-monitor alive” message. No qualifying restore time was supplied. No first-contact command ran.

- `oc-links-open-on-cloud-archive` remains landed pending S6, S7. Open red-hat notes — none.
- `oc-archive-way-back` remains landed pending S10, S11. Open red-hat notes — none.
- `oc-updates-and-trouble` remains landed pending S12, S13, S14, S15. Open red-hat notes — none.
- `oc-library-names-writer` remains landed pending S8, S9. Open red-hat notes — none.

No selected holdouts, earlier broken promises or exclusions in the promise list. [The isolated rehearsal](rehearsal.md) left [zero cloud resources](hosted/absence.json). The independent judge skipped S6, S7, S8, S10, S11, S12, S13, S14, S15. Each skipped step produced a missing judgment and a mismatch in [recomputation](gate-verification.json). The S9 screenshot and ledger were accepted as evidence of the failure. See [all gate results](GATE-RESULTS.md).
