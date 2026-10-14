# Source passages for adjudication

These are direct candidate passages, not runtime observations. Candidate snapshots and hashes identify original bytes.

## 11-technical-requirements/01-architecture-posture.md

L45: `deep_research` / `quick_research` keep their names and enqueue a `research_requests` row; Fulcrum
L46: claims (with lease), reports, and delivers via `research_deliver`. Offline hive = immediate named
L47: "queued, hive not connected since <time>" — never a hang. The archive holds pending requests
L58: 
L59: No embedding crosses the migration. All 11,522 passages re-embed through the remote provider
L60: (Workers AI `bge-large-en-v1.5` 1024-d primary; OpenAI `text-embedding-3-small` 1536-d scripted
L61: fallback) into a Vectorize index whose dimensions are fixed at creation — the provider is pinned
L62: before the index exists, and a parity gate (~25 known queries, ≥80% top-document agreement, no
L68: are refused at every door (old and new) with a plain "the archive is moving" message. One side is
L69: the single truth for share changes at every moment. Rollback is readable before the switch; the old
L70: device system stays read-only for a 30-day window, then is decommissioned and shrunk to Fulcrum's
L71: ledger.
L74: 
L75: Deploys are `wrangler deploy` versioned artifacts with one-command rollback and a CI promotion gate
L76: (the hand-run release-tree procedure retires). `holocron-monitor` is a separate cron Worker probing
L77: the public page and the agent door every 5 minutes, alerting on two consecutive failures, with a
L78: daily heartbeat so a dead monitor is also detectable. Wrong-content-while-200 is probed explicitly.

## 11-technical-requirements/03-data-schema.md

L21: | `file_objects` | ported | 1,155 rows / 480 MB as metadata + `r2_key`. Byte location on device must be inventoried first (migration precondition). |
L22: | `conversations` + `chat_messages` | ported | 137 + 1,171 rows, read-only cockpit history. New chats go through Mastra Memory (D1Store threads/messages). |
L23: | `client_keys` | new | `clientId, name, scopes, key_hash, created_at, last_used_at, revoked_at`. Bearer auth resolves the client per request; `last_used_at` is the hive's heartbeat. Seeded from the four existing keys as named clients. |
L24: | `fulcrum_deliveries` | new | Delivery records; unique index on `deliveryId` so a retry never duplicates; status delivered/failed + named reason. |
L25: | `research_requests` | new | Pending request rows Fulcrum polls; status queued/claimed/delivered/cancelled/failed + hive-reported progress + lease expiry. |
L26: | FTS5 virtual tables | new | Over passages (external-content pattern), created AFTER bulk import; tokenizer parity-tested against Postgres english tsvector. |
L31: 
L32: ## Fulcrum (local Postgres, shrunk in place after the rollback window)
L33: 
L38: | Local queue tables | kept | pg-boss for local Fulcrum runs; the 79 GB of stale bookkeeping dropped first. |
L39: | Delivery outbox | new | Finished runs awaiting push, with retry state and reasons. |
L40: 

## 11-technical-requirements/04-api-design.md

L21: | `deep_research_control` | Marks cancelled in D1; if already delivered, answers "already delivered: <documentId>" instead of pretending. | Same. |
L22: | `research_requests_claim` | NEW (Fulcrum, `research:operate`): claims up to N queued requests under a lease (expiry returns them to queued); response carries cancellation flags. Every authenticated Fulcrum call updates `last_heard_from` — the poll is the heartbeat. | New. |
L23: | `research_requests_report` | NEW (Fulcrum): `{requestId, status, progress, note}` per in-flight run. The archive stores what the hive says and serves it to askers. | New. |
L24: | `research_deliver` | NEW (Fulcrum; the only way Fulcrum creates documents): `{deliveryId (hive UUID), document, sources[], figures[] (base64)}`. Figures → R2 keyed by deliveryId; document+sources+delivery record commit in one D1 batch; visible only after commit. Success: `{deliveryId, documentId, status: 'delivered', deliveredAt}`. Per-figure and total size limits stated in the contract. | New. |
L25: 
L46: `SCHEMA_REJECTED` (names the field). Idempotency: retry with the same `deliveryId` returns the
L47: stored original confirmation; a lease-expiry double-run delivers under distinct deliveryIds and the
L48: second gets a named "already delivered" refusal.

## 11-technical-requirements/09-capability-chains.md

L17: - **Trigger:** a research run finishes on the hive.
L18: - **Hops:** run finishes → outbox row (deliveryId) → `research_deliver` over the door (fulcrum key)
L19:   → figures→R2 keyed by deliveryId → document+sources+delivery record commit in ONE D1 batch →
L25:   different payload → `DELIVERY_ID_CONFLICT` · revoked key → `KEY_REVOKED` naming the date, other
L26:   clients unaffected · lease-expiry double-run → second delivery refused "already delivered" ·
L27:   orphaned R2 objects from a failed commit → invisible, swept by a janitor.
L37: - **Hops:** issue (secret shown once, hash stored, no deploy) → every authenticated call resolves
L38:   the client row + stamps `last_used_at` (the hive heartbeat) → every write stamps
L39:   `writer_client_id` → revoke sets `revoked_at` → next request `401 KEY_REVOKED` with date + action.
L44:   checklist revocation and a checkable end state.
L45: - **Proof:** the CLI reference flow (issue → use → revoke → replay → list with last_used_at).
L46: - **Owner:** mcp-implementer; review security-reviewer (trust boundary).
L61:   kill) · oversize body → R2 + D1 pointer, named in the report · partial embed → completeness gate
L62:   holds the move as not-done · parity failure → provider swap + scripted rebuild.
L63: - **Proof:** nightly fixture rehearsal + pre-cutover snapshot rehearsal, twice green.
L67: 
L68: - **Promise:** reading never pauses; no change lands in the transfer gap; rollback is one flip.
L69: - **Trigger:** all CAP-MIGR-01 gates green on the snapshot rehearsal.
L72:   archive service binding → verify (counts, sample links, door probe) → tunnel stays warm as
L73:   fallback → 30-day read-only window → decommission + shrink the device db to Fulcrum's ledger.
L74: - **Boundary contracts:** one side is the single truth for share changes at every moment;
L77:   met → abandon with nothing lost.
L78: - **Proof:** the pre-cutover lane's write-block drill + rollback drill.
L79: - **Owner:** devops-engineer; review cloudflare-workers-reviewer.
L82: 
L83: - **Promise:** atomic deploys, one-command rollback, promotion gated, detection in minutes.
L84: - **Trigger:** `wrangler deploy` from CI (the hand-run release-tree procedure retires).
L85: - **Hops:** per-PR gates → `wrangler versions upload` (preview URL) → door contract suite + monitor
L86:   probe against the version URL → gradual promotion → any regression → `wrangler rollback`.
L87: - **Boundary contracts:** schema changes forward-only (expand-then-contract) so code rollback never
L88:   needs schema rollback; monitor is a separate Worker no archive deploy can kill.
L89: - **Failure modes:** wrong content while answering 200 → monitor probes a content marker, not just
L112:   first minute after cutover.
L113: - **Trigger:** `store_document` / `research_deliver` / backfill.
L114: - **Hops:** write acks from the D1 batch → embedding call + Vectorize upsert via `ctx.waitUntil`
L115:   (30 s post-response budget) → `embeddingStatus` surfaces in the tool result → dim guard rejects
L116:   foreign-dim client vectors (`EMBEDDING_DIMENSION_MISMATCH`).
L117: - **Boundary contracts:** provider pinned before the index exists (dims immutable); dim+metric from
L118:   one shared constant next to the provider decision.
L119: - **Failure modes:** provider degradation → engine lane unaffected (fixed vectors), parity lane
L120:   threshold fails → scripted provider swap + rebuild.
L121: - **Proof:** nightly parity lane (≥80% top-doc agreement on the ~25 saved queries).

## 11-technical-requirements/11-e2e-testing.md

L26: 
L27: - **Archive chat agent (Mastra):** the model-provider boundary inside the Worker — CI points the
L28:   model client at a deterministic fixture provider (recorded responses keyed by (agent, turn), or
L29:   a pinned echo provider via base-URL override). The agent loop, tools, D1Store memory, and route
L30:   handlers all run real. Assert **engine outcomes only**: memory rows, which tools ran with which
L33:   serving recorded responses per fleet role. Process, Postgres, queue, workflows, outbox, and MCP
L34:   delivery client all real. Assert claim/lease/report/deliver transitions, lease-expiry re-queue,
L35:   outbox retry with the same deliveryId, idempotency — never generated prose.
L37:   roundtrip, dim-mismatch refusal) — deterministic, no model calls. Parity lane: the real remote
L38:   provider, nightly, asserting thresholds only (≥80% top-document agreement, no empty-that-wasn't).
L39: - **Web + door + CLI:** no model involved; real seeded D1/R2 state over real transports; the
L54: 4. **CLI:** `holo clients issue fulcrum` → use the key once → `revoke` → replay (`KEY_REVOKED`
L55:    naming the date) → `list` shows `last_used_at`. Gate: green once `clients` exists (blocked-by
L56:    the door flow).
L91: - **nightly:** live-Postgres Fulcrum lane; live-fleet smoke (probe-gated); embedding parity lane
L92:   (threshold failure blocks provider sign-off, not the merge); preview-URL contract drift replay;
L93:   monitor end-to-end (webhook test sink + heartbeat); migration rehearsal on the fixture dataset
L97:   render); one real MCP search+save from a terminal agent; write-block drill (`ARCHIVE_READ_ONLY`
L98:   during pause, reads unaffected); rollback drill (flip back, reader still serves).
L99: 

## 12-e2e-testing-criteria.md

L16: |---|-----------|--------|------|-------|-----------|
L17: | T-ARCH-001 | Reader opens a pre-split share link and sees the same document with its figures at the same address with every home machine switched off. | UC-ARCH-01 AC-1 | [e2e-automated] | Migrated archive live; one of the 67 real tokens; tailnet machines shut down; Playwright opens /d/<token> on docs.holocrnlib.com. | PASS: document body renders and every figure image returns real bytes (200, nonzero length) at the exact pre-split URL; FAIL: any 404/placeholder/figure missing. |
L18: | T-ARCH-002 | The link's preview card is unchanged in a chat app before the link is opened. | UC-ARCH-01 AC-2 | [api-contract] | Live archive; fetch the OpenGraph/preview metadata for a live token; compare against a pre-split capture of the same token. | PASS: title, description, and image URL match the capture and the image URL serves image bytes; FAIL: any field differs or image broken. |
L25: |---|-----------|--------|------|-------|-----------|
L26: | T-ARCH-005 | Operator signs in, browses, searches, reads, shares, and withdraws with every home machine switched off, all served by the archive. | UC-ARCH-02 AC-1 | [human-gate] | Signed-in cockpit on the live archive; home machines off; operator drives all five actions with per-step screenshots. | PASS: all five actions succeed end to end; FAIL: any action errors or routes to a home machine. |
L27: | T-ARCH-006 | Library, a document view, and Chats show no device name, sleep state, or last-seen device time on any screen. | UC-ARCH-02 AC-2 | [e2e-automated] | Cockpit with migrated data; capture text of the three screens in Playwright. | PASS: zero occurrences of the device hostname, sleep/asleep wording, or last-seen device time; FAIL: any occurrence. |
L30: | T-ARCH-009 | Operator watches a withdrawn link stop opening within the stated, checkable time bound on the new archive. | UC-ARCH-02 AC-5 | [e2e-automated] | Withdraw a token; poll its public URL every 30 seconds as a stranger for 5 minutes. | PASS: withdrawn page served within 60 seconds and on every later poll; FAIL: live content served beyond the bound. |
L31: | T-ARCH-010 | Operator sees the empty-Library state worded without offering to start a research run when the archive holds no documents. | UC-ARCH-02 AC-6 | [human-gate] | Test archive with zero documents; operator reads the empty Library state. | PASS: copy speaks only about no documents, no research-run offer, no hive mention; FAIL: any offer to start research. |
L32: 
L38: | T-ARCH-012 | Operator repoints his machines with a one-time change of address and key, after which existing agent tools work unchanged. | UC-ARCH-03 AC-2 | [integration-test] | Machine config updated once with new door address and key; run a pre-existing agent script with zero code changes. | PASS: script completes end to end unmodified; FAIL: any code edit or silent tool breakage required. |
L39: | T-ARCH-013 | Terminal agent finds a document it saved by meaning, with no home machine running, via remote-service vectors. | UC-ARCH-03 AC-3 | [integration-test] | Agent saves a new document on the live archive; wait the stated freshness bound; meaning-search a paraphrase of its topic. | PASS: saved document returned by meaning search and embedding telemetry shows the remote provider with zero local-fleet calls; FAIL: not found or local embedding used. |
L40: | T-ARCH-014 | Terminal agent gets a plain failure naming the reason when a save does not land, so a document is never lost silently. | UC-ARCH-03 AC-4 | [api-contract] | Force a save failure (read-only key or invalid payload); call save through the door. | PASS: refusal names the reason in plain words and document count is unchanged; FAIL: silent timeout, empty success, or unnamed error. |
L41: 
L45: |---|-----------|--------|------|-------|-----------|
L46: | T-ARCH-015 | Operator finds a document by search in a phone browser, away from home, with home machines switched off. | UC-ARCH-04 AC-1 | [human-gate] | Phone on cell data, home machines off; operator searches a known phrase and opens the result. | PASS: known document found and opened; screenshot captured on the phone; FAIL: search fails or doc unreachable. |
L47: | T-ARCH-016 | Operator reads a document with its figures at phone width in the browser. | UC-ARCH-04 AC-2 | [human-gate] | Same phone session; open a figure-heavy migrated document. | PASS: every figure renders as a real image at phone width with no horizontal scrolling; FAIL: any broken figure or desktop-zoom layout. |
L48: | T-ARCH-017 | Operator reaches the archive from the phone browser with the phone app switched off. | UC-ARCH-04 AC-3 | [human-gate] | Phone app force-quit (or uninstalled); open the archive in the phone browser. | PASS: archive loads and is readable with no prompt to open the app; FAIL: blocked or redirected to the app. |
L49: | T-ARCH-018 | Operator sees the plain archive-failure banner at phone width when the archive is briefly unavailable. | UC-ARCH-04 AC-4 | [e2e-automated] | Archive failing; phone-viewport Playwright opens the reader. | PASS: banner shows the same plain words as desktop with no device wording and no horizontal overflow; FAIL: desktop-width layout, device wording, or raw error. |
L54: |---|-----------|--------|------|-------|-----------|
L55: | T-ARCH-019 | Operator updates Fulcrum while a share link keeps opening during and after the update. | UC-ARCH-05 AC-1 | [integration-test] | Poll loop opening a live share link every 10s; update Fulcrum on the machines during the run. | PASS: zero failed opens and content unchanged during and after the update; FAIL: any failed open. |
L56: | T-ARCH-020 | Operator sees the previous version keep serving when an archive update fails. | UC-ARCH-05 AC-2 | [build-gate] | Stage a deliberately broken archive deploy against the live deployment pipeline. | PASS: deploy fails or is rejected and the previous version keeps serving readers (screenshot of a working share page mid-incident); FAIL: readers see errors or the broken version. |
L57: | T-ARCH-021 | Operator is told within minutes, by an external health watch, when the public pages or the agent door stop serving correctly. | UC-ARCH-05 AC-3 | [integration-test] | Health watch live and probing; stop the public pages from serving correctly. | PASS: operator alert received within 5 minutes naming the public pages; FAIL: no alert or later than 5 minutes. |
L58: | T-ARCH-022 | Operator is told within minutes when the public pages serve wrong content while still answering successfully. | UC-ARCH-05 AC-4 | [integration-test] | Serve placeholder/wrong content with HTTP 200 on the public hostname. | PASS: wrong-content alert within 5 minutes, distinguishable from a down alert; FAIL: 200s accepted as healthy. |
L59: 
L66: | T-CLIENT-001 | Operator lists every authorized client with its name, what it may do, and when it was last used. | UC-CLIENT-01 AC-1 | [api-contract] | Several clients exist (Fulcrum, at least one agent, one issued test key); run the list command. | PASS: every client appears with name, plain-word scopes, and last-used time; FAIL: any client missing or scope/last-used blank. |
L67: | T-CLIENT-002 | Operator issues a key scoped to a named purpose and sees the secret exactly once. | UC-CLIENT-01 AC-2 | [api-contract] | Issue a key for a named purpose (e.g. tablet-reader, read-only) via the CLI. | PASS: secret appears exactly once in output and later list calls show a masked hint only; FAIL: secret ever redisplayed or scope unrecorded. |
L68: | T-CLIENT-003 | Operator revokes one client's access without touching any other client. | UC-CLIENT-01 AC-3 | [api-contract] | Two clients A and B with working keys; revoke A; immediately call the door with both keys. | PASS: A refused, B succeeds within the same minute; FAIL: B affected or A still working. |
L86: |---|-----------|--------|------|-------|-----------|
L87: | T-HIVE-001 | Fulcrum completes a research run with the archive unreachable, needing it only for final delivery. | UC-HIVE-01 AC-1 | [integration-test] | Block network access to the archive; run research on a known topic on the machines. | PASS: finished document, sources, and figures produced locally; only delivery deferred; FAIL: run stalls or requires the archive mid-run. |
L88: | T-HIVE-002 | Fulcrum initiates every exchange itself, with the archive never reaching into the owner's machines. | UC-HIVE-01 AC-2 | [integration-test] | Connection logging (or firewall observation) active during a full run with collection and delivery. | PASS: zero inbound connections from archive addresses for the whole run; FAIL: any archive-initiated connection. |
L89: | T-HIVE-003 | Operator starts, stops, and updates Fulcrum without changing anything in the archive. | UC-HIVE-01 AC-3 | [human-gate] | Operator stops, updates to a new version, and starts Fulcrum; archive state recorded before and after. | PASS: no archive deploy, config, or key change needed; a share link stayed open throughout; FAIL: any archive-side change required. |
L90: 
L105: | T-HIVE-009 | Fulcrum keeps a finished run on the machines and retries the delivery on its own when the archive cannot be reached. | UC-HIVE-03 AC-1 | [integration-test] | Finish a run with the archive unreachable; then restore reachability with no operator action. | PASS: delivery retried and landed without operator intervention; FAIL: manual retry required or run lost. |
L106: | T-HIVE-010 | Operator sees how many deliveries are waiting and reads the reason any delivery failed. | UC-HIVE-03 AC-2 | [human-gate] | 2 finished runs waiting, 1 of which failed for a known reason (revoked target scope); read the CLI queue view. | PASS: count 2 shown and the failure's plain-word reason readable; FAIL: count wrong or reason missing. |
L107: | T-HIVE-011 | System archives exactly one document when a delivery is retried after a lost confirmation, never two. | UC-HIVE-03 AC-3 | [integration-test] | Land a delivery but drop the confirmation response; allow Fulcrum's retry. | PASS: archive holds exactly one document and returns the original confirmation; FAIL: two documents or a second id. |
L108: | T-HIVE-012 | Operator sees a delivery refused with a named reason when Fulcrum's key is revoked, while every other client keeps working. | UC-HIVE-03 AC-4 | [integration-test] | Revoke Fulcrum's key with a delivery waiting; retry; then save with a terminal agent key. | PASS: retry refused naming the reason and agent save succeeds in the same minute; FAIL: unnamed refusal or other clients broken. |
L109: 
L114: | T-HIVE-013 | System shows 'never connected' as the hive's state before Fulcrum has ever checked in. | UC-HIVE-04 AC-1 | [e2e-automated] | Fresh archive with no Fulcrum check-in; open the hive status panel. | PASS: panel reads exactly 'never connected'; FAIL: blank, error, or a claimed running state. |
L115: | T-HIVE-014 | Operator sees Fulcrum's state as one of running, idle, disconnected, or never connected, worded as 'last heard from' with a time. | UC-HIVE-04 AC-2 | [human-gate] | Let Fulcrum check in, then stop it; read the cockpit panel across the states. | PASS: each observed state matches one of the four, worded as last heard from with a time; FAIL: live-truth claim wording (e.g. 'is running' with no qualifier). |
L116: | T-HIVE-015 | Operator reads how long the hive has been disconnected and how much finished work is waiting. | UC-HIVE-04 AC-3 | [e2e-automated] | Hive offline 3 hours holding 2 finished runs; open the panel. | PASS: disconnect duration (about 3 hours) and waiting count 2 shown; FAIL: either value missing or wrong. |
L117: | T-HIVE-016 | Operator asks the command line on his machines for the live state of the hive. | UC-HIVE-04 AC-4 | [human-gate] | Run the hive status CLI on the machines while the cockpit shows disconnected. | PASS: CLI reports the live state (current run, waiting count) from local truth; FAIL: CLI mirrors the archive or errors. |
L118: | T-HIVE-017 | Operator keeps reading and sharing the archive regardless of the hive's state. | UC-HIVE-04 AC-5 | [e2e-automated] | Hive shown disconnected; in one cockpit session read, search, chat, save, and share. | PASS: all five succeed; FAIL: any capability disabled by hive state. |
L126: | T-RSCH-001 | Operator asks for deep research from the terminal or the cockpit's Chats using the research tools already known there. | UC-RSCH-01 AC-1 | [api-contract] | Call deep_research at the archive door (and once from the cockpit Chats surface) with a concrete topic. | PASS: tool name unchanged and the request is accepted at both entry paths; FAIL: renamed tool or either path failing. |
L127: | T-RSCH-002 | Whoever asks reads an immediate plain answer naming the state — accepted and by whom, hive offline, or hive busy — with no silent hang. | UC-RSCH-01 AC-2 | [api-contract] | Make three requests: hive idle, hive offline, hive busy; time the responses. | PASS: each returns within the stated bound (10s) naming its state; FAIL: any hang, timeout, or stateless success. |
L128: | T-RSCH-003 | Operator sees a request show as waiting for Fulcrum, with the time the hive was last heard from, when no hive is collecting. | UC-RSCH-01 AC-3 | [e2e-automated] | Leave a request with home machines off; read the request status. | PASS: status reads waiting for Fulcrum plus a last-heard-from time; FAIL: missing status or no time. |
L129: | T-RSCH-004 | Fulcrum collects a queued request when it checks in and runs it on the owner's machines. | UC-RSCH-01 AC-4 | [integration-test] | Queued request exists; start Fulcrum; watch check-in and run start. | PASS: request collected on check-in and the research run executes on the machines; FAIL: request stranded or run attempted in the cloud. |
L130: | T-RSCH-005 | System keeps a pending request across hive restarts and archive updates. | UC-RSCH-01 AC-5 | [integration-test] | Queue a request; restart Fulcrum; deploy a new archive version; check status. | PASS: request still listed waiting and still collectable; FAIL: dropped by either event. |
L131: 
L146: |---|-----------|--------|------|-------|-----------|
L147: | T-MIGR-001 | Operator reads a plain inventory of what will move, what is left behind on purpose, and what is still unknown, before anything moves. | UC-MIGR-01 AC-1 | [human-gate] | Pre-copy state; operator reads the generated inventory. | PASS: inventory names moves (documents 1,825; file objects 1,155 / 480 MB; 67 share tokens; chat history), stays (about 79 GB queue bookkeeping), and unknowns, in plain words; FAIL: missing bucket or jargon-only output. |
L148: | T-MIGR-002 | Operator sees source and destination counts side by side for each content type after the copy. | UC-MIGR-01 AC-2 | [integration-test] | Run the post-copy verification on the rehearsal data set. | PASS: per-type source and destination counts displayed together and all equal; FAIL: any type missing from the report. |
L149: | T-MIGR-003 | System holds the move as not-done while any count differs. | UC-MIGR-01 AC-3 | [integration-test] | Deliberately drop one file from the destination; run verification; restore it; rerun. | PASS: not-done with the differing type and count named, then done after restore; FAIL: done reported despite mismatch. |
L150: | T-MIGR-004 | Operator runs meaning searches he knows the answers to and sees the known documents found on the new archive before the switch. | UC-MIGR-01 AC-4 | [human-gate] | Rehearsal archive with re-created vectors; operator runs his known-answer searches. | PASS: every known-answer search finds its known document; FAIL: any known answer missing. |
L151: | T-MIGR-005 | System re-creates every search vector with the remote embedding service before the switch, so meaning search works from the first minute after cutover. | UC-MIGR-01 AC-5 | [integration-test] | Pre-switch verification on the rehearsal: count vectors and check embedding telemetry. | PASS: vector count equals 11,522 passages, telemetry shows remote provider only, and completion predates the switch window; FAIL: shortfall, local calls, or vectors made after cutover. |
L152: 
L156: |---|-----------|--------|------|-------|-----------|
L157: | T-MIGR-006 | Operator opens the full list of public links before the switch, so the set to check is known. | UC-MIGR-02 AC-1 | [human-gate] | Export the link list from the rehearsal archive. | PASS: all 67 tokens listed with title and live/withdrawn status; FAIL: count differs from 67 or status missing. |
L158: | T-MIGR-007 | Operator opens every circulating share link on the new archive and sees its document, with its figures, at the same address. | UC-MIGR-02 AC-2 | [e2e-automated] | Automated sweep opens all 67 links on the new archive, verifying figure assets by content, not just status. | PASS: every live link serves its document and figure assets at the identical URL; report all-green; FAIL: any failure in the report. |
L159: | T-MIGR-008 | Operator confirms that links withdrawn before the move still show the withdrawn page. | UC-MIGR-02 AC-3 | [e2e-automated] | Sweep the withdrawn subset on the new archive. | PASS: every withdrawn link shows the withdrawn page; FAIL: any revived link. |
L160: | T-MIGR-009 | Operator opens a sample of the links from a phone browser, as a stranger would. | UC-MIGR-02 AC-4 | [human-gate] | 5 links (mixed figure-heavy and plain) in a phone browser private window. | PASS: all 5 render fully with figures, no sign-in; FAIL: any sample broken. |
L161: 
L168: | T-MIGR-012 | System refuses a share or withdraw change at every door during the pause with the same plain moving message, so no share change lands in the transfer gap. | UC-MIGR-03 AC-3 | [api-contract] | Attempt share and withdraw on both the old system and the new archive during the pause. | PASS: all four attempts refused with the same moving message; FAIL: any change landing or divergent messages. |
L169: | T-MIGR-013 | Operator reads which side is the single truth for sharing and withdrawing at every moment of the switch. | UC-MIGR-03 AC-4 | [human-gate] | Staged cutover run printing phase truth live; operator reads it before, during, and after the flip. | PASS: old system named as truth before the pause, new archive after the flip, readable at each moment; FAIL: any moment with unnamed or dual truth. |
L170: 
L174: |---|-----------|--------|------|-------|-----------|
L175: | T-MIGR-014 | Operator reads the way back before switching. | UC-MIGR-04 AC-1 | [human-gate] | Pre-switch; operator reads the rollback document. | PASS: trigger, steps, and reader experience during rollback are all readable in plain words; FAIL: missing or unintelligible. |
L176: | T-MIGR-015 | Operator abandons the move with nothing lost when the finish line is not met. | UC-MIGR-04 AC-2 | [integration-test] | Rehearsed abandonment partway through the move on the rehearsal copy. | PASS: old system still the truth, every document still there, partial new copy discarded or marked; FAIL: any loss or ambiguity about truth. |
L177: | T-MIGR-016 | Operator sees a dated finish line — 'migration complete', with how long the old copy is kept — when the move ends. | UC-MIGR-04 AC-3 | [human-gate] | Completed move; read the finish-line output. | PASS: 'migration complete' shown with an explicit keep-until date; FAIL: missing date or no completion statement. |
L178: | T-MIGR-017 | Operator sees the old system switched off on purpose and its leftovers removed after the finish line. | UC-MIGR-04 AC-4 | [integration-test] | After the finish line date passes; sweep the old device system. | PASS: old services stopped and leftovers removed, with the shutdown recorded as deliberate; FAIL: anything still running or lingering silently. |
L201: |---|-----------|--------|------|-------|-----------|
L202: | T-RETR-007 | Operator sees the phone app stop syncing on purpose at cutover. | UC-RETR-03 AC-1 | [human-gate] | At cutover, watch the app's final sync attempt and read its answer. | PASS: sync stops with the stated retirement answer, on purpose (recorded in the cutover checklist); FAIL: cryptic failure loop. |
L203: | T-RETR-008 | Operator replays the mobile key and sees it refused by name, with the freeze date in the answer. | UC-RETR-03 AC-2 | [api-contract] | After cutover, replay HOLO_KEY_RN at the door. | PASS: refusal names the mobile key and includes the freeze date; FAIL: generic refusal with no name or date. |
L212: | [e2e-automated] | 18 |
L213: | [human-gate] | 17 |
L214: | [build-gate] | 2 |

