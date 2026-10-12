---
stability: TEST_SPEC
last_validated: 2026-10-12
prd_version: 1.0.0
---

# E2E / Human Testing Criteria — Holocron Archive / Fulcrum Split

Version 1.0.0 · 2026-10-12 · criteria across 20 use cases · AC coverage 83/83.

## ARCH: Cloud Archive Availability

### UC-ARCH-01: Open a circulating share link

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-ARCH-001 | Reader opens a pre-split share link and sees the same document with its figures at the same address with every home machine switched off. | UC-ARCH-01 AC-1 | [e2e-automated] | Migrated archive live; one of the 67 real tokens; tailnet machines shut down; Playwright opens /d/<token> on docs.holocrnlib.com. | PASS: document body renders and every figure image returns real bytes (200, nonzero length) at the exact pre-split URL; FAIL: any 404/placeholder/figure missing. |
| T-ARCH-002 | The link's preview card is unchanged in a chat app before the link is opened. | UC-ARCH-01 AC-2 | [api-contract] | Live archive; fetch the OpenGraph/preview metadata for a live token; compare against a pre-split capture of the same token. | PASS: title, description, and image URL match the capture and the image URL serves image bytes; FAIL: any field differs or image broken. |
| T-ARCH-003 | Reader sees the calm withdrawn page, visually and verbally distinct from any temporary-failure page, on a withdrawn link. | UC-ARCH-01 AC-3 | [e2e-automated] | Withdraw a live token in the cockpit; open the public URL in a fresh browser session. | PASS: withdrawn wording shown, zero document content, and wording/layout differ from the failure page; FAIL: document still visible or pages confusable. |
| T-ARCH-004 | Reader sees a plain temporary-failure page saying to try again shortly that names no device, no owner, and no product name when the archive is briefly unavailable. | UC-ARCH-01 AC-4 | [e2e-automated] | Archive failing (broken version staged or forced error route); open a live link. | PASS: page says try again shortly and a string scan finds no device name, owner name, or product name; FAIL: any forbidden string or a raw error shown. |

### UC-ARCH-02: Work the cockpit with every home machine off

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-ARCH-005 | Operator signs in, browses, searches, reads, shares, and withdraws with every home machine switched off, all served by the archive. | UC-ARCH-02 AC-1 | [human-gate] | Signed-in cockpit on the live archive; home machines off; operator drives all five actions with per-step screenshots. | PASS: all five actions succeed end to end; FAIL: any action errors or routes to a home machine. |
| T-ARCH-006 | Library, a document view, and Chats show no device name, sleep state, or last-seen device time on any screen. | UC-ARCH-02 AC-2 | [e2e-automated] | Cockpit with migrated data; capture text of the three screens in Playwright. | PASS: zero occurrences of the device hostname, sleep/asleep wording, or last-seen device time; FAIL: any occurrence. |
| T-ARCH-007 | Operator sees sign-in trouble described as sign-in trouble when the archive refuses the browser's credentials. | UC-ARCH-02 AC-3 | [e2e-automated] | Expired or invalidated session cookie; load the cockpit. | PASS: message names sign-in and offers signing in again; FAIL: any device/origin/unreachable wording. |
| T-ARCH-008 | Operator sees one plain archive-failure state with a Retry button when the archive itself fails. | UC-ARCH-02 AC-4 | [e2e-automated] | Forced archive error mid-session; then recover the archive. | PASS: exactly one failure state shown, Retry present, and clicking Retry after recovery reloads the view successfully; FAIL: multiple states, dead button, or raw error. |
| T-ARCH-009 | Operator watches a withdrawn link stop opening within the stated, checkable time bound on the new archive. | UC-ARCH-02 AC-5 | [e2e-automated] | Withdraw a token; poll its public URL every 30 seconds as a stranger for 5 minutes. | PASS: withdrawn page served within 60 seconds and on every later poll; FAIL: live content served beyond the bound. |
| T-ARCH-010 | Operator sees the empty-Library state worded without offering to start a research run when the archive holds no documents. | UC-ARCH-02 AC-6 | [human-gate] | Test archive with zero documents; operator reads the empty Library state. | PASS: copy speaks only about no documents, no research-run offer, no hive mention; FAIL: any offer to start research. |

### UC-ARCH-03: Work through the agent door with no home machine

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-ARCH-011 | Terminal agent searches, reads, saves, and shares through the agent door with home machines off, same tool names, same result shapes. | UC-ARCH-03 AC-1 | [api-contract] | Real MCP door, valid agent key, home machines off; run the four tool calls and diff results against a pre-split capture. | PASS: all four succeed, names identical, result shapes identical; FAIL: any rename, reshape, or failure. |
| T-ARCH-012 | Operator repoints his machines with a one-time change of address and key, after which existing agent tools work unchanged. | UC-ARCH-03 AC-2 | [integration-test] | Machine config updated once with new door address and key; run a pre-existing agent script with zero code changes. | PASS: script completes end to end unmodified; FAIL: any code edit or silent tool breakage required. |
| T-ARCH-013 | Terminal agent finds a document it saved by meaning, with no home machine running, via remote-service vectors. | UC-ARCH-03 AC-3 | [integration-test] | Agent saves a new document on the live archive; wait the stated freshness bound; meaning-search a paraphrase of its topic. | PASS: saved document returned by meaning search and embedding telemetry shows the remote provider with zero local-fleet calls; FAIL: not found or local embedding used. |
| T-ARCH-014 | Terminal agent gets a plain failure naming the reason when a save does not land, so a document is never lost silently. | UC-ARCH-03 AC-4 | [api-contract] | Force a save failure (read-only key or invalid payload); call save through the door. | PASS: refusal names the reason in plain words and document count is unchanged; FAIL: silent timeout, empty success, or unnamed error. |

### UC-ARCH-04: Read the archive on a phone browser

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-ARCH-015 | Operator finds a document by search in a phone browser, away from home, with home machines switched off. | UC-ARCH-04 AC-1 | [human-gate] | Phone on cell data, home machines off; operator searches a known phrase and opens the result. | PASS: known document found and opened; screenshot captured on the phone; FAIL: search fails or doc unreachable. |
| T-ARCH-016 | Operator reads a document with its figures at phone width in the browser. | UC-ARCH-04 AC-2 | [human-gate] | Same phone session; open a figure-heavy migrated document. | PASS: every figure renders as a real image at phone width with no horizontal scrolling; FAIL: any broken figure or desktop-zoom layout. |
| T-ARCH-017 | Operator reaches the archive from the phone browser with the phone app switched off. | UC-ARCH-04 AC-3 | [human-gate] | Phone app force-quit (or uninstalled); open the archive in the phone browser. | PASS: archive loads and is readable with no prompt to open the app; FAIL: blocked or redirected to the app. |
| T-ARCH-018 | Operator sees the plain archive-failure banner at phone width when the archive is briefly unavailable. | UC-ARCH-04 AC-4 | [e2e-automated] | Archive failing; phone-viewport Playwright opens the reader. | PASS: banner shows the same plain words as desktop with no device wording and no horizontal overflow; FAIL: desktop-width layout, device wording, or raw error. |

### UC-ARCH-05: Update one product without breaking the other, and hear about it fast

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-ARCH-019 | Operator updates Fulcrum while a share link keeps opening during and after the update. | UC-ARCH-05 AC-1 | [integration-test] | Poll loop opening a live share link every 10s; update Fulcrum on the machines during the run. | PASS: zero failed opens and content unchanged during and after the update; FAIL: any failed open. |
| T-ARCH-020 | Operator sees the previous version keep serving when an archive update fails. | UC-ARCH-05 AC-2 | [build-gate] | Stage a deliberately broken archive deploy against the live deployment pipeline. | PASS: deploy fails or is rejected and the previous version keeps serving readers (screenshot of a working share page mid-incident); FAIL: readers see errors or the broken version. |
| T-ARCH-021 | Operator is told within minutes, by an external health watch, when the public pages or the agent door stop serving correctly. | UC-ARCH-05 AC-3 | [integration-test] | Health watch live and probing; stop the public pages from serving correctly. | PASS: operator alert received within 5 minutes naming the public pages; FAIL: no alert or later than 5 minutes. |
| T-ARCH-022 | Operator is told within minutes when the public pages serve wrong content while still answering successfully. | UC-ARCH-05 AC-4 | [integration-test] | Serve placeholder/wrong content with HTTP 200 on the public hostname. | PASS: wrong-content alert within 5 minutes, distinguishable from a down alert; FAIL: 200s accepted as healthy. |

## CLIENT: Client Identity and Writer Attribution

### UC-CLIENT-01: Manage client access: list, issue, revoke

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-CLIENT-001 | Operator lists every authorized client with its name, what it may do, and when it was last used. | UC-CLIENT-01 AC-1 | [api-contract] | Several clients exist (Fulcrum, at least one agent, one issued test key); run the list command. | PASS: every client appears with name, plain-word scopes, and last-used time; FAIL: any client missing or scope/last-used blank. |
| T-CLIENT-002 | Operator issues a key scoped to a named purpose and sees the secret exactly once. | UC-CLIENT-01 AC-2 | [api-contract] | Issue a key for a named purpose (e.g. tablet-reader, read-only) via the CLI. | PASS: secret appears exactly once in output and later list calls show a masked hint only; FAIL: secret ever redisplayed or scope unrecorded. |
| T-CLIENT-003 | Operator revokes one client's access without touching any other client. | UC-CLIENT-01 AC-3 | [api-contract] | Two clients A and B with working keys; revoke A; immediately call the door with both keys. | PASS: A refused, B succeeds within the same minute; FAIL: B affected or A still working. |
| T-CLIENT-004 | Operator replays a revoked key and sees it refused with a refusal naming the key and an actionable reason within the stated time bound. | UC-CLIENT-01 AC-4 | [integration-test] | Revoke a key; replay it at the door within 60 seconds. | PASS: refusal names the key and says it was revoked (actionable) within the bound; FAIL: generic 401, hang, or still valid past 60s. |
| T-CLIENT-005 | Operator issues Fulcrum a key scoped to push, search, and read that can never share, withdraw, or delete. | UC-CLIENT-01 AC-5 | [api-contract] | Fulcrum key in hand; attempt push, search, read, then share, withdraw, delete on a test document. | PASS: first three succeed; last three refused naming the missing scope; target document byte-identical after; FAIL: any excluded verb succeeding. |

### UC-CLIENT-02: See which client wrote each document

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-CLIENT-006 | Operator sees the writing client on a document's Library row and in the document header. | UC-CLIENT-02 AC-1 | [e2e-automated] | Document saved by a named client exists; open Library and the document in the cockpit. | PASS: the client name appears in both places; FAIL: either surface blank or wrong. |
| T-CLIENT-007 | Operator filters the Library to documents written by Fulcrum. | UC-CLIENT-02 AC-2 | [e2e-automated] | N Fulcrum deliveries exist alongside other writers; apply the writer filter. | PASS: exactly the N Fulcrum documents listed and no others; FAIL: wrong count or foreign documents shown. |
| T-CLIENT-008 | Operator reads 'writer not recorded (before the split)' on pre-split documents, never a guess. | UC-CLIENT-02 AC-3 | [e2e-automated] | Open a document created before the split. | PASS: exact wording shown; FAIL: any guessed name (operator, agent) or blank. |
| T-CLIENT-009 | Terminal agent sees its own name on the document it just saved. | UC-CLIENT-02 AC-4 | [api-contract] | Agent saves a document and reads it back through the door. | PASS: the agent's client name is recorded on the returned document; FAIL: missing or wrong attribution. |

## HIVE: Fulcrum Split-Out and Delivery

### UC-HIVE-01: Fulcrum runs on the owner's machines, on its own

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-HIVE-001 | Fulcrum completes a research run with the archive unreachable, needing it only for final delivery. | UC-HIVE-01 AC-1 | [integration-test] | Block network access to the archive; run research on a known topic on the machines. | PASS: finished document, sources, and figures produced locally; only delivery deferred; FAIL: run stalls or requires the archive mid-run. |
| T-HIVE-002 | Fulcrum initiates every exchange itself, with the archive never reaching into the owner's machines. | UC-HIVE-01 AC-2 | [integration-test] | Connection logging (or firewall observation) active during a full run with collection and delivery. | PASS: zero inbound connections from archive addresses for the whole run; FAIL: any archive-initiated connection. |
| T-HIVE-003 | Operator starts, stops, and updates Fulcrum without changing anything in the archive. | UC-HIVE-01 AC-3 | [human-gate] | Operator stops, updates to a new version, and starts Fulcrum; archive state recorded before and after. | PASS: no archive deploy, config, or key change needed; a share link stayed open throughout; FAIL: any archive-side change required. |

### UC-HIVE-02: Deliver finished research whole

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-HIVE-004 | Fulcrum pushes a finished document with sources and figures through the same client door a terminal agent uses, under its own key. | UC-HIVE-02 AC-1 | [api-contract] | Finished run with 3 sources and 2 figures; Fulcrum delivers via the client door. | PASS: delivery succeeds on the same door an agent uses, under the Fulcrum key; FAIL: separate door, wrong key, or refusal. |
| T-HIVE-005 | System lands a delivery whole or not at all, so a reader never sees a document with missing figures or sources. | UC-HIVE-02 AC-2 | [integration-test] | Kill the delivery connection mid-transfer; then retry. | PASS: no document row visible while partial; retry lands whole with all figures and sources; FAIL: partial document ever visible. |
| T-HIVE-006 | Fulcrum reads a confirmation that names the archived document. | UC-HIVE-02 AC-3 | [api-contract] | Successful delivery; inspect the confirmation returned to Fulcrum. | PASS: confirmation contains the archived document's id (resolvable to a URL); FAIL: bare success with no identity. |
| T-HIVE-007 | Operator sees the delivered document in the Library with Fulcrum as its writer, findable by search. | UC-HIVE-02 AC-4 | [e2e-automated] | Cockpit after a delivery; run Library check and a meaning search for the topic. | PASS: row present with writer Fulcrum and meaning search returns it; FAIL: missing row, wrong writer, or unfindable. |
| T-HIVE-008 | System refuses an oversize or malformed delivery with a named reason at the door instead of accepting a truncated surprise. | UC-HIVE-02 AC-5 | [api-contract] | Push one delivery above the size limit and one whose manifest references an absent figure. | PASS: both refused before storing anything, each naming the reason (size limit / missing element); FAIL: anything stored or unnamed refusal. |

### UC-HIVE-03: Retry, wait, never duplicate, never lose

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-HIVE-009 | Fulcrum keeps a finished run on the machines and retries the delivery on its own when the archive cannot be reached. | UC-HIVE-03 AC-1 | [integration-test] | Finish a run with the archive unreachable; then restore reachability with no operator action. | PASS: delivery retried and landed without operator intervention; FAIL: manual retry required or run lost. |
| T-HIVE-010 | Operator sees how many deliveries are waiting and reads the reason any delivery failed. | UC-HIVE-03 AC-2 | [human-gate] | 2 finished runs waiting, 1 of which failed for a known reason (revoked target scope); read the CLI queue view. | PASS: count 2 shown and the failure's plain-word reason readable; FAIL: count wrong or reason missing. |
| T-HIVE-011 | System archives exactly one document when a delivery is retried after a lost confirmation, never two. | UC-HIVE-03 AC-3 | [integration-test] | Land a delivery but drop the confirmation response; allow Fulcrum's retry. | PASS: archive holds exactly one document and returns the original confirmation; FAIL: two documents or a second id. |
| T-HIVE-012 | Operator sees a delivery refused with a named reason when Fulcrum's key is revoked, while every other client keeps working. | UC-HIVE-03 AC-4 | [integration-test] | Revoke Fulcrum's key with a delivery waiting; retry; then save with a terminal agent key. | PASS: retry refused naming the reason and agent save succeeds in the same minute; FAIL: unnamed refusal or other clients broken. |

### UC-HIVE-04: See the hive's state at a glance

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-HIVE-013 | System shows 'never connected' as the hive's state before Fulcrum has ever checked in. | UC-HIVE-04 AC-1 | [e2e-automated] | Fresh archive with no Fulcrum check-in; open the hive status panel. | PASS: panel reads exactly 'never connected'; FAIL: blank, error, or a claimed running state. |
| T-HIVE-014 | Operator sees Fulcrum's state as one of running, idle, disconnected, or never connected, worded as 'last heard from' with a time. | UC-HIVE-04 AC-2 | [human-gate] | Let Fulcrum check in, then stop it; read the cockpit panel across the states. | PASS: each observed state matches one of the four, worded as last heard from with a time; FAIL: live-truth claim wording (e.g. 'is running' with no qualifier). |
| T-HIVE-015 | Operator reads how long the hive has been disconnected and how much finished work is waiting. | UC-HIVE-04 AC-3 | [e2e-automated] | Hive offline 3 hours holding 2 finished runs; open the panel. | PASS: disconnect duration (about 3 hours) and waiting count 2 shown; FAIL: either value missing or wrong. |
| T-HIVE-016 | Operator asks the command line on his machines for the live state of the hive. | UC-HIVE-04 AC-4 | [human-gate] | Run the hive status CLI on the machines while the cockpit shows disconnected. | PASS: CLI reports the live state (current run, waiting count) from local truth; FAIL: CLI mirrors the archive or errors. |
| T-HIVE-017 | Operator keeps reading and sharing the archive regardless of the hive's state. | UC-HIVE-04 AC-5 | [e2e-automated] | Hive shown disconnected; in one cockpit session read, search, chat, save, and share. | PASS: all five succeed; FAIL: any capability disabled by hive state. |

## RSCH: Research Request Routing

### UC-RSCH-01: Leave a research request at the archive's door

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-RSCH-001 | Operator asks for deep research from the terminal or the cockpit's Chats using the research tools already known there. | UC-RSCH-01 AC-1 | [api-contract] | Call deep_research at the archive door (and once from the cockpit Chats surface) with a concrete topic. | PASS: tool name unchanged and the request is accepted at both entry paths; FAIL: renamed tool or either path failing. |
| T-RSCH-002 | Whoever asks reads an immediate plain answer naming the state — accepted and by whom, hive offline, or hive busy — with no silent hang. | UC-RSCH-01 AC-2 | [api-contract] | Make three requests: hive idle, hive offline, hive busy; time the responses. | PASS: each returns within the stated bound (10s) naming its state; FAIL: any hang, timeout, or stateless success. |
| T-RSCH-003 | Operator sees a request show as waiting for Fulcrum, with the time the hive was last heard from, when no hive is collecting. | UC-RSCH-01 AC-3 | [e2e-automated] | Leave a request with home machines off; read the request status. | PASS: status reads waiting for Fulcrum plus a last-heard-from time; FAIL: missing status or no time. |
| T-RSCH-004 | Fulcrum collects a queued request when it checks in and runs it on the owner's machines. | UC-RSCH-01 AC-4 | [integration-test] | Queued request exists; start Fulcrum; watch check-in and run start. | PASS: request collected on check-in and the research run executes on the machines; FAIL: request stranded or run attempted in the cloud. |
| T-RSCH-005 | System keeps a pending request across hive restarts and archive updates. | UC-RSCH-01 AC-5 | [integration-test] | Queue a request; restart Fulcrum; deploy a new archive version; check status. | PASS: request still listed waiting and still collectable; FAIL: dropped by either event. |

### UC-RSCH-02: Check a run's progress and cancel it

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-RSCH-006 | Operator checks a research run's progress through the same door the request was left at. | UC-RSCH-02 AC-1 | [api-contract] | Running request; call the status/result tool at the same door. | PASS: plain-word progress returned for the running run; FAIL: wrong door requirement, error, or no progress. |
| T-RSCH-007 | Operator cancels a queued or running request through that door. | UC-RSCH-02 AC-2 | [api-contract] | One queued and one running request; cancel both via the control tool. | PASS: both confirmed cancelled and the running research actually stops on the machines; FAIL: cancelled in name only. |
| T-RSCH-008 | Operator reads 'already delivered' naming the archived document when cancelling a run that has already landed. | UC-RSCH-02 AC-3 | [api-contract] | Cancel a run whose document already landed; inspect answer and the document. | PASS: answer reads already delivered and names the archived document, which still exists; FAIL: silent cancel or document deleted. |
| T-RSCH-009 | Operator reads the hive's stated reason when a research run fails. | UC-RSCH-02 AC-4 | [api-contract] | Induce a failure (e.g. sources unreachable); read the failed run's status at the door. | PASS: the hive's stated plain-word reason is returned; FAIL: bare error code or no reason. |

## MIGR: Data Migration and Cutover

### UC-MIGR-01: Watch the move and know it worked

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-MIGR-001 | Operator reads a plain inventory of what will move, what is left behind on purpose, and what is still unknown, before anything moves. | UC-MIGR-01 AC-1 | [human-gate] | Pre-copy state; operator reads the generated inventory. | PASS: inventory names moves (documents 1,825; file objects 1,155 / 480 MB; 67 share tokens; chat history), stays (about 79 GB queue bookkeeping), and unknowns, in plain words; FAIL: missing bucket or jargon-only output. |
| T-MIGR-002 | Operator sees source and destination counts side by side for each content type after the copy. | UC-MIGR-01 AC-2 | [integration-test] | Run the post-copy verification on the rehearsal data set. | PASS: per-type source and destination counts displayed together and all equal; FAIL: any type missing from the report. |
| T-MIGR-003 | System holds the move as not-done while any count differs. | UC-MIGR-01 AC-3 | [integration-test] | Deliberately drop one file from the destination; run verification; restore it; rerun. | PASS: not-done with the differing type and count named, then done after restore; FAIL: done reported despite mismatch. |
| T-MIGR-004 | Operator runs meaning searches he knows the answers to and sees the known documents found on the new archive before the switch. | UC-MIGR-01 AC-4 | [human-gate] | Rehearsal archive with re-created vectors; operator runs his known-answer searches. | PASS: every known-answer search finds its known document; FAIL: any known answer missing. |
| T-MIGR-005 | System re-creates every search vector with the remote embedding service before the switch, so meaning search works from the first minute after cutover. | UC-MIGR-01 AC-5 | [integration-test] | Pre-switch verification on the rehearsal: count vectors and check embedding telemetry. | PASS: vector count equals 11,522 passages, telemetry shows remote provider only, and completion predates the switch window; FAIL: shortfall, local calls, or vectors made after cutover. |

### UC-MIGR-02: Every share link checked on the new archive

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-MIGR-006 | Operator opens the full list of public links before the switch, so the set to check is known. | UC-MIGR-02 AC-1 | [human-gate] | Export the link list from the rehearsal archive. | PASS: all 67 tokens listed with title and live/withdrawn status; FAIL: count differs from 67 or status missing. |
| T-MIGR-007 | Operator opens every circulating share link on the new archive and sees its document, with its figures, at the same address. | UC-MIGR-02 AC-2 | [e2e-automated] | Automated sweep opens all 67 links on the new archive, verifying figure assets by content, not just status. | PASS: every live link serves its document and figure assets at the identical URL; report all-green; FAIL: any failure in the report. |
| T-MIGR-008 | Operator confirms that links withdrawn before the move still show the withdrawn page. | UC-MIGR-02 AC-3 | [e2e-automated] | Sweep the withdrawn subset on the new archive. | PASS: every withdrawn link shows the withdrawn page; FAIL: any revived link. |
| T-MIGR-009 | Operator opens a sample of the links from a phone browser, as a stranger would. | UC-MIGR-02 AC-4 | [human-gate] | 5 links (mixed figure-heavy and plain) in a phone browser private window. | PASS: all 5 render fully with figures, no sign-in; FAIL: any sample broken. |

### UC-MIGR-03: The switch: reading never pauses

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-MIGR-010 | Operator keeps reading documents and opening share links through the whole switch, with no pause. | UC-MIGR-03 AC-1 | [integration-test] | Poll loop opens a live share link and a document every few seconds during the full cutover run. | PASS: zero failed reads for the whole switch; FAIL: any failed or altered read. |
| T-MIGR-011 | Terminal agent gets a plain refusal saying the archive is moving and to try later when it saves during the switch. | UC-MIGR-03 AC-2 | [api-contract] | Agent save fired during the pause window. | PASS: explicit refusal with the moving message received (not a timeout); FAIL: silent failure or a save landing mid-switch. |
| T-MIGR-012 | System refuses a share or withdraw change at every door during the pause with the same plain moving message, so no share change lands in the transfer gap. | UC-MIGR-03 AC-3 | [api-contract] | Attempt share and withdraw on both the old system and the new archive during the pause. | PASS: all four attempts refused with the same moving message; FAIL: any change landing or divergent messages. |
| T-MIGR-013 | Operator reads which side is the single truth for sharing and withdrawing at every moment of the switch. | UC-MIGR-03 AC-4 | [human-gate] | Staged cutover run printing phase truth live; operator reads it before, during, and after the flip. | PASS: old system named as truth before the pause, new archive after the flip, readable at each moment; FAIL: any moment with unnamed or dual truth. |

### UC-MIGR-04: The way back, and a dated finish line

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-MIGR-014 | Operator reads the way back before switching. | UC-MIGR-04 AC-1 | [human-gate] | Pre-switch; operator reads the rollback document. | PASS: trigger, steps, and reader experience during rollback are all readable in plain words; FAIL: missing or unintelligible. |
| T-MIGR-015 | Operator abandons the move with nothing lost when the finish line is not met. | UC-MIGR-04 AC-2 | [integration-test] | Rehearsed abandonment partway through the move on the rehearsal copy. | PASS: old system still the truth, every document still there, partial new copy discarded or marked; FAIL: any loss or ambiguity about truth. |
| T-MIGR-016 | Operator sees a dated finish line — 'migration complete', with how long the old copy is kept — when the move ends. | UC-MIGR-04 AC-3 | [human-gate] | Completed move; read the finish-line output. | PASS: 'migration complete' shown with an explicit keep-until date; FAIL: missing date or no completion statement. |
| T-MIGR-017 | Operator sees the old system switched off on purpose and its leftovers removed after the finish line. | UC-MIGR-04 AC-4 | [integration-test] | After the finish line date passes; sweep the old device system. | PASS: old services stopped and leftovers removed, with the shutdown recorded as deliberate; FAIL: anything still running or lingering silently. |

## RETR: Retirement and Decommission

### UC-RETR-01: Dead workloads retired, not ported

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-RETR-001 | Operator sees the nine dead workloads stop running in both products. | UC-RETR-01 AC-1 | [integration-test] | 24-hour observation window after retirement lands, reading job/run logs in both products. | PASS: zero executions of any of the nine workloads in 24 hours; FAIL: any execution. |
| T-RETR-002 | System runs no retired workload as part of Fulcrum. | UC-RETR-01 AC-2 | [build-gate] | Inspect Fulcrum's workload registry and mission-template list post-split. | PASS: none of the nine present in code or registry; FAIL: any reference that could execute. |
| T-RETR-003 | Operator sees the retired workloads' scheduled jobs and mission templates removed, with the misbehaving janitor jobs stopped. | UC-RETR-01 AC-3 | [integration-test] | Post-retirement job audit: schedule registry, mission templates, and the janitor job-run rate (8,400/hour since 2026-10-11). | PASS: no retired job names scheduled, templates removed, and janitor rate back to the sane baseline; FAIL: orphan schedule or runaway rate continues. |

### UC-RETR-02: No tool disappears silently

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-RETR-004 | Terminal agent still calls every surviving archive tool by the same name at the archive's door. | UC-RETR-02 AC-1 | [api-contract] | Post-split, call each surviving tool; diff name and result shape against a pre-split capture. | PASS: names identical and result shapes identical for every surviving tool; FAIL: any rename or reshape. |
| T-RETR-005 | Terminal agent gets a stated answer naming where a tool went when a tool moves. | UC-RETR-02 AC-2 | [api-contract] | Call a tool classified as moved. | PASS: stated where-it-went answer naming the destination; FAIL: bare error or silence. |
| T-RETR-006 | Terminal agent gets a stated answer that a tool is retired and will not return, never a bare unknown-tool error. | UC-RETR-02 AC-3 | [api-contract] | Call the retired tools (subscribe and shop among them). | PASS: each returns a stated retired-and-will-not-return answer; FAIL: any bare unknown-tool error. |

### UC-RETR-03: The mobile freeze is real

| # | Criterion | AC Ref | Type | Setup | Pass/Fail |
|---|-----------|--------|------|-------|-----------|
| T-RETR-007 | Operator sees the phone app stop syncing on purpose at cutover. | UC-RETR-03 AC-1 | [human-gate] | At cutover, watch the app's final sync attempt and read its answer. | PASS: sync stops with the stated retirement answer, on purpose (recorded in the cutover checklist); FAIL: cryptic failure loop. |
| T-RETR-008 | Operator replays the mobile key and sees it refused by name, with the freeze date in the answer. | UC-RETR-03 AC-2 | [api-contract] | After cutover, replay HOLO_KEY_RN at the door. | PASS: refusal names the mobile key and includes the freeze date; FAIL: generic refusal with no name or date. |
| T-RETR-009 | System serves every archive capability with the mobile sync path switched off, so nothing depends on it. | UC-RETR-03 AC-3 | [integration-test] | zero-cache and the zero_pub path disabled; exercise read, search, share, agent door, and Fulcrum delivery. | PASS: all five capabilities pass with the sync path off; FAIL: any capability requiring it. |

## Summary Statistics

| Type | Count |
|------|-------|
| [api-contract] | 23 |
| [integration-test] | 23 |
| [e2e-automated] | 18 |
| [human-gate] | 17 |
| [build-gate] | 2 |
| **Total** | **83** |

## Maintenance

Keep IDs stable per group prefix (T-{PREFIX}-{NNN}); every new AC needs at least one criterion; criteria changes regenerate the affected scenario tiers via `/kb-prd-plan --update "regenerate e2e-testing-criteria for affected UCs"`.
