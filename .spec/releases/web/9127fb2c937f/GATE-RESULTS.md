UNVERIFIED — FAIL

## First contact

S15 remains open. After supervised S14 succeeds, use the following calendar day after 15:00 UTC. On the unseeded operator Mac with the existing Cloudflare login, run only the monitor status command, then look for today’s holocron-monitor alive message on the actual phone. Capture monitor alive, pages ok, door ok, a last probe at most 120 seconds old and heartbeat age under 26 hours. No first-contact command ran in this session.

## What this means for you

A search can hide documents that the archive still has. The evidence shows both rows were present. No data loss was observed. Keep Web on hold for repair and fresh verification.

## V-2 · Search after filtering by writer

Save Orchard and Winter report through the isolated archive without assigning categories. Sign in, select fulcrum, search for orchard and compare the returned document IDs with the Library. Repeat directly with the observer removed, then add a category to both rows as a control.

**Expected**  Searching should clear the writer constraint and display the returned documents across writers.

**Actual**  The writer filter cleared and hybrid_search returned both rows with HTTP 200. The Library showed “your holocron is asleep” and no rows. With categories added, both appeared. The failure also occurred without the loopback observer.

HYPOTHESIS — mapSearchRow in packages/web/server/device/mcp.ts requires a string category. Check how it handles a missing category and how the Library reports that response.

See [captured requests and responses](judge/m9/stdout.log), [uncategorized results](images/unnamed-category.png) and [categorized control](images/with-category.png).

## Observations

### S1 · pass

Exit 0. 1 journal: open window matching the restored copy; 2 pause: both doors give the moving message, reads still work; 3 collect: whole journal and files; 4 reconcile: keep replaced versions; 5 verify: every withdrawal and revoked key by name at the old door; 6 authority: open only the old system for writes. Saved/updated documents, figure bytes, shares, withdrawals, revocations and delivered research with sources/figures return; requests, delivery records and chats do not. Before authority the archive stays the truth and doors revert; rerun after fixing, or to finish opening the old door after authority. Keep transcript.json. holo migrate roll-back --old <dir> (--env <name> | --local) [--json].

[Driver observation](observations/S1.txt)

### S2 · pass

Command file exit 2 for the production request. Usage says “Choose one archive with --env (preview, rehearsal) or --local (set HOLO_ARCHIVE_PERSIST_TO).” No share rows or links printed.

[Driver observation](observations/S2.txt)

### S3 · pass

promotion-token missing=CANARY_TOKEN, status-token missing=CANARY_TOKEN, status-key missing=HOLO_KEY_MCP: each exit=1 stdout_bytes=0. Each names just that unset credential and says “Supply it from Doppler project holocron, config dev.” Promotion went straight to FAIL, no build output, “Nothing was uploaded and no reader was affected.” No .env or new-canary advice.

[Driver observation](observations/S3.txt)

### S4 · pass

--dry-run, exit 0: Worker holocron-web-rehearsal at https://holocron-web-rehearsal.justin-d51.workers.dev; SELF → holocron-web-rehearsal, ARCHIVE → holocron-archive-rehearsal#PublicReader, ASSETS, CF_VERSION_METADATA. “No routes, preview URLs, ORIGIN_BASE_URL, D1 or R2.” “Dry run complete, no upload.”

[Driver observation](observations/S4.txt)

### S5 · pass

canary https://docs.holocrnlib.com/d/[redacted]: 200, marker holocron-canary-serving present. Command file exit 0; token withheld.

[Driver observation](observations/S5.txt)

### S6 · blocked

“synthetic nonpublic fixture, no migration loaded”: Seedling measurements, 1 figure, [prefix]…, “1 links: 0 live, 1 withdrawn”. SELF is the disposable reader, ARCHIVE points to PublicReader; no live page or origin response. No snapshot/load receipt, original share note, approved circulating links or distinct home baseline for comparison or signed-out document and preview checks. Figure coverage: no live figure hashes to compare; the single private identifier was synthetic.

[Driver observation](observations/S6.txt)

### S7 · blocked

Final signed-out Chromium exit 0 after two capture interruptions. Private and never-issued pages: archive 404, public, max-age=60, s-maxage=60, same body SHA-256 15058d592ea5bdc773bdd6f4611b66c348731b0b0944b7e49d48c81f9fb4abd4, leak=false. Both screens say “This document is no longer shared.” Both assets 404, 0 bytes. Local mismatch named body; reader HTTP 503 and incomplete or unrecognized document were “not checked”; BASELINE_SAME_SERVER exit 2. Delay 15000ms, elapsed 10688, no device configured: 502 no-store, “Try again”. Public total 0, figuresCompared=0: no restored link or visible figure available to verify the correct document and bytes.

[Driver observation](observations/S7.txt)

### S8 · blocked

Winter report saved by laptop with writer=fulcrum returned laptop; Orchard saved by fulcrum with writer=laptop returned fulcrum. Cross-edits, get_document 200, Library rows and headers kept those writers. Duplicate laptop: exit 1, stdoutBytes=0, “The name laptop is already issued to an existing client”, same client ID and scopes, secretShown=false. Old notes kept “writer not recorded (before the split)” from “Original” to “Notes revised by a later client”. Its list badge said research, header history and “1 words” before editing. Only a seeded NULL-writer row, no actual pre-split row. Both unshare_document calls went from isPublic=false to false; no authorized public-to-withdrawn transition to check.

[Driver observation](observations/S8.txt)

### S9 · fail

?writer=fulcrum showed 50 of 52, then 52 distinct IDs in door order; reload 50 of 52. Combined research/report/draft/unshared matched IDs ending 003, 002, 001. Cleared filters and writerless list each showed 50 of 54; writerless labels, controls and errors all 0. ?q=orchard removed Writer and hybrid_search sent no writer. But both proxy and direct Library searches showed no rows, “your holocron is asleep” and Retry alongside “holocron-01 · online”. Direct archive HTTP 200, error=false, totalResults=2 (Orchard, Winter report) without categories. After only setting category=fixture, the same query showed both documents. Run laptop and fulcrum revoked, next calls 401 KEY_REVOKED; closure active=0.

[Driver observation](observations/S9.txt)

### S10 · blocked

Loopback pause: ARCHIVE_READ_ONLY, read “before pause”. Throwaway restore with missing laptop revocation: code 1, not_in_force, side archive. Separate complete copy: code 0, side old-system, archivePaused=true. Doors 8791/53902 both returned “A new kingfisher note”, “A cormorant, second draft”, “Delivered: what the osprey survey found”, Withdrawn public=false and 401 KEY_REVOKED; update error=true vs updated=true. Local figure ID and bytesHash matched 214e6026…23cfd. Separate hosted Seedling measurements delivery: R2 70 bytes matching c414cd0e…7ce77. No restored rehearsal snapshot, pre-split link to watch through both pauses or supervised migration; the hosted figure was not the one read on the local restore.

[Driver observation](observations/S10.txt)

### S11 · blocked

“No pre-split link available. Local partial-copy fixture only.” After pg_ctl startup and 60000ms readiness failures, export printed 2 documents, 1 file object, then “already complete — nothing changed”. No complete old inventory comparison, authority or partial-copy state observation, or live MISS and withdrawn samples during and after abandonment. Local upstream 503 resulted in 502 no-store, “This is a temporary problem. Please try again shortly.” and “Try again”, no document visible; missing figure 502 no-store, 0 bytes.

[Driver observation](observations/S11.txt)

### S12 · blocked

Disposable Workers only. Pending migration, DROP TABLE and 58527d5c door HTTP 500 all refused; 09d1e9cc stayed 100%. 772d26ae passed door checks at 10/50/100%, Worker door 401 KEY_UNKNOWN, handshake holocron-archive, 50 tools. 1d9f79a8 failed at 10% with KEY_REVOKED; rolled back to 772d26ae at 100%. Web 1dc833b2 entered at 0%, probe 404 marker absent, removed; 30719454 stayed 100%. Canary and reader controls used never-issued identifiers, all reader samples 404. No supervised window, approved circulating document, successful web promotion or post-rollback live content check.

[Driver observation](observations/S12.txt)

### S13 · blocked

Disposable minute cron and isolated receiver only. HTTP 200 “wrong page” → holocron: WRONG CONTENT in 112.427s; HTTP 503 → holocron: PAGES in 107.312s; watch revocation → holocron: DOOR in 112.179s (“status: no answer”, detail DOOR_KEY_REFUSED KEY_REVOKED). Each was followed by holocron: RECOVERED, at 00:01:37.046Z, 00:04:36.828Z and 00:07:36.778Z. Local heartbeat interval 86400s: 48h ALIVE exit 0; 49h SILENT reason heartbeat exit 1. No operator supervision or real alert receiver (ALERT_POLL_URL absent).

[Driver observation](observations/S13.txt)

### S14 · blocked

Disposable door 09d1e9cc vs 772d26ae returned identical rows: 15 successes including store_document and hybrid_search; share_document only tested with absent ID (NOT_FOUND); 40 TOOL_RETIRED including subscribe; get_research_session and search_research both TOOL_MOVED to hybrid_search. retire-before and retire-after went from HTTP 200 to 401 KEY_REVOKED in 0.334s and 0.442s with named “holo clients issue … --scopes archive:read” actions, other client 200. This compared a version promotion and rollback, not a supervised migration restore. No restored endpoint or positive sharing check.

[Driver observation](observations/S14.txt)

### S15 · blocked

Availability only: “No S14 completion date exists to anchor the S15 time. No device command is authorized for S15.” No operator Mac with real Cloudflare login or phone/alert app observation provided. No day-after, post-15:00 UTC monitor, pages, door, probe age, heartbeat age or today’s “holocron-monitor alive” message observed.

[Driver observation](observations/S15.txt)

## Wiring and evidence gaps

Deprecated legacy driving path notice: this Product Verification Gate run for `packages/web` fell back to the old path (deprecated in step 2; reason: verify/ folder is a draft: system.md carries the Draft label Stage 5 removes). Every legacy run emits this notice until the product adopts its own driver. Run `/kb-plan-project-verification` Stage 5 for `packages/web` to prove `packages/web/verify/` and remove its Draft label.

The standalone verifier found all 15 steps. The proof remains UNVERIFIED. Nine skipped steps each produced a missing judgment and a mismatch. For S9 the judge recorded the product failure and cited terminal output. The UI verifier required a screenshot reference in that hash-bound ledger entry and flagged it as missing. Both screenshots are retained separately. The original ledger is unchanged. See [the proof](gate-verification.json) and [the independent reply](judge/reply.json).

S8 still needs an approved historical row and a permitted withdrawal of a previously public fixture. Only the synthetic legacy row and unshare of already private records were observed.

The migration manager must recover the original carried share note, a matching later snapshot and its load receipt, an approved pre-split and withdrawn sample, a distinct baseline, and isolated restored and partial copies with inventory and files. The operator must supply the approved 27 known answers and q26/q27 approval privately. No substitute share was created.

The operator and release and migration managers must arrange supervised update, incident and restoration windows with a confirmed receiver, process-only ALERT_POLL_URL, approved circulating link and before/after tool fixtures. A successful supervised S14 sets the S15 date.

* {"step": 6, "kind": "judgment-missing", "detail": "S6 was skipped, so the step was never judged", "evidence_pointer": "/Users/admin/Projects/holocron/.git/kb-run/web-9127fb2c937f-t5s/bundle/judge"}
* {"step": 6, "kind": "result-mismatch", "claimed": "blocked", "recomputed": "fail", "evidence_pointer": "S6 was skipped, so the step was never judged"}
* {"step": 7, "kind": "judgment-missing", "detail": "S7 was skipped, so the step was never judged", "evidence_pointer": "/Users/admin/Projects/holocron/.git/kb-run/web-9127fb2c937f-t5s/bundle/judge"}
* {"step": 7, "kind": "result-mismatch", "claimed": "blocked", "recomputed": "fail", "evidence_pointer": "S7 was skipped, so the step was never judged"}
* {"step": 8, "kind": "judgment-missing", "detail": "S8 was skipped, so the step was never judged", "evidence_pointer": "/Users/admin/Projects/holocron/.git/kb-run/web-9127fb2c937f-t5s/bundle/judge"}
* {"step": 8, "kind": "result-mismatch", "claimed": "blocked", "recomputed": "fail", "evidence_pointer": "S8 was skipped, so the step was never judged"}
* {"step": 9, "kind": "judgment-missing", "detail": "S9 recorded no screenshot; a pane capture counts only for a terminal or api step, and this step's plan type is ui", "evidence_pointer": "/Users/admin/Projects/holocron/.git/kb-run/web-9127fb2c937f-t5s/bundle/judge"}
* {"step": 10, "kind": "judgment-missing", "detail": "S10 was skipped, so the step was never judged", "evidence_pointer": "/Users/admin/Projects/holocron/.git/kb-run/web-9127fb2c937f-t5s/bundle/judge"}
* {"step": 10, "kind": "result-mismatch", "claimed": "blocked", "recomputed": "fail", "evidence_pointer": "S10 was skipped, so the step was never judged"}
* {"step": 11, "kind": "judgment-missing", "detail": "S11 was skipped, so the step was never judged", "evidence_pointer": "/Users/admin/Projects/holocron/.git/kb-run/web-9127fb2c937f-t5s/bundle/judge"}
* {"step": 11, "kind": "result-mismatch", "claimed": "blocked", "recomputed": "fail", "evidence_pointer": "S11 was skipped, so the step was never judged"}
* {"step": 12, "kind": "judgment-missing", "detail": "S12 was skipped, so the step was never judged", "evidence_pointer": "/Users/admin/Projects/holocron/.git/kb-run/web-9127fb2c937f-t5s/bundle/judge"}
* {"step": 12, "kind": "result-mismatch", "claimed": "blocked", "recomputed": "fail", "evidence_pointer": "S12 was skipped, so the step was never judged"}
* {"step": 13, "kind": "judgment-missing", "detail": "S13 was skipped, so the step was never judged", "evidence_pointer": "/Users/admin/Projects/holocron/.git/kb-run/web-9127fb2c937f-t5s/bundle/judge"}
* {"step": 13, "kind": "result-mismatch", "claimed": "blocked", "recomputed": "fail", "evidence_pointer": "S13 was skipped, so the step was never judged"}
* {"step": 14, "kind": "judgment-missing", "detail": "S14 was skipped, so the step was never judged", "evidence_pointer": "/Users/admin/Projects/holocron/.git/kb-run/web-9127fb2c937f-t5s/bundle/judge"}
* {"step": 14, "kind": "result-mismatch", "claimed": "blocked", "recomputed": "fail", "evidence_pointer": "S14 was skipped, so the step was never judged"}
* {"step": 15, "kind": "judgment-missing", "detail": "S15 was skipped, so the step was never judged", "evidence_pointer": "/Users/admin/Projects/holocron/.git/kb-run/web-9127fb2c937f-t5s/bundle/judge"}
* {"step": 15, "kind": "result-mismatch", "claimed": "blocked", "recomputed": "fail", "evidence_pointer": "S15 was skipped, so the step was never judged"}
