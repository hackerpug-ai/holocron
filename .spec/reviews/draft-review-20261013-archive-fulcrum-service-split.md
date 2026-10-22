# Red-Hat Review Report
**Report contract**: 2
**Target**: .spec/prds/archive-fulcrum-split
**Reviewed state**: review-evidence-20261013-archive-fulcrum-service-split/candidate-state.md
**Review status**: complete
**Outcome**: changes-required
**Test-reality lens**: ran (planning mode)
**Disposition log**: review-evidence-20261013-archive-fulcrum-service-split/dispositions.md

The architecture points in the requested direction, but the current roadmap does not yet guarantee the promised separation and consumer continuity. There are **19 supported findings: 11 HIGH and 8 MEDIUM**. This is a planning review of PRD v1.0.1 and all 17 roadmap sprints, not a claim that the split is implemented. Only Sprint 01 has committed scope (26 tasks, 88 points, 14 waves); the other 16 remain provisional.

The intended topology is sound: public Holocron web, archive storage/search and MCP run on Cloudflare; the web Worker replaces its home-origin tunnel hop with a service binding to the archive Worker. Fulcrum owns local research, its private data and delivery outbox, and receives a scoped contributor key. A web or MCP research request is persisted by Holocron and collected through Fulcrum's outbound claim/check-in loop. Holocron needs no inbound connection to the home hive.

The owner clarified: **“Keep useful research; make deep research the standard workflow.”** Useful scheduled and autonomous research therefore remain in scope. The current plan needs an explicit survivor inventory and scheduler startup proof. The requested private host rename from holocron to fulcrum has no assigned acceptance criterion or sprint. Public Holocron addresses should remain stable.

“Nothing changes for consumers” needs a bounded contract. Existing documented exceptions include one-time MCP address/key configuration, raw-vector embedding provenance, retired stdio transport, redirected research-history tools and named workload/tool retirement. These are visible planned changes, not newly inferred defects. Retained research inputs/results and controls still lack sufficient compatibility definition and proof.

Priority: repair the consumer cutover dependencies and research contracts first (CHG-001/002/005/018/019), then make survivor ownership and acceptance gates executable (CHG-003/004/007). Correct the cloud-origin and promotion proofs before production cutover (CHG-008/009/010), and move mobile retirement into that cutover (CHG-011). All recommendations below remain open.

## Review coverage

| Reviewer | Assigned scope | Status | Raw report |
|---|---|---|---|
| cloudflare-workers-reviewer | Cloud independence, migration, resource bindings, deployment and reader/MCP cutover | complete | review-evidence-20261013-archive-fulcrum-service-split/raw-cloudflare.md |
| mastra-reviewer | Separate Fulcrum service, local survivor set, autonomous research, leases and deliveries | complete | review-evidence-20261013-archive-fulcrum-service-split/raw-fulcrum.md |
| mcp-reviewer | Consumer tool compatibility, request/result/control mappings and transport migration | complete | review-evidence-20261013-archive-fulcrum-service-split/raw-mcp.md |
| security-reviewer | Scoped contributor identity, HTTP admission, retirement and rollback authority | complete | review-evidence-20261013-archive-fulcrum-service-split/raw-security.md |
| test-quality-reviewer | All 83 ACs, all 17 human gates, 158 UC scenarios and 13 linked journeys; oracles, real fixtures and negative paths | complete | review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md |

Logical specialist ownership was preserved. Reviewers ran in distinct fresh `default` sessions because the repository's legacy model override names were not available in the current roster. No reviewer assessed its own implementation. Each raw report is retained; the parent adjudicated material claims against source. Two original claims were refuted with counterevidence and five were consolidated as duplicates. See the disposition log and its follow-up references.

## AC assessment

**PASS means adequately specified in this planning review only.** PARTIAL means an actionable specification, sequence or verification gap remains. FAIL means the current plan contradicts or omits the stated requirement. No runtime PASS is asserted. Ordinal AC IDs preserve all 83 original checkbox texts; their source positions are retained in acceptance-criteria.json. Each row references the standing reviewer's actual setup/oracle assessment, supplemented by the adjudicated findings.

| AC ID | Requirement | PASS / FAIL / PARTIAL / UNKNOWN / N/A | Evidence and limits |
|---|---|---|---|
| UC-ARCH-01-AC-1 | Reader can open a share link sent before the split and see the same document, with its figures, at the same address, with every home machine switched off | PARTIAL | Planning assessment of T-ARCH-001 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-009. Runtime unverified. |
| UC-ARCH-01-AC-2 | Reader can see the link's preview card unchanged in a chat app before opening the link | PASS | Planning assessment of T-ARCH-002 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-01-AC-3 | Reader can see the calm withdrawn page when the operator has withdrawn the link, visually and verbally distinct from any temporary-failure page | PASS | Planning assessment of T-ARCH-003 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-01-AC-4 | Reader can see a plain temporary-failure page that says to try again shortly and names no device, no owner, and no product name when the archive itself is briefly unavailable | PASS | Planning assessment of T-ARCH-004 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-02-AC-1 | Operator can sign in, browse, search, read, share, and withdraw documents with every home machine switched off, with the archive serving every one of those reads itself | PASS | Planning assessment of T-ARCH-005 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-02-AC-2 | Operator can open the Library, a document, and Chats and see no device name, sleep state, or last-seen device time on any screen | PASS | Planning assessment of T-ARCH-006 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-02-AC-3 | Operator can see sign-in trouble, with an offer to sign in, when the browser session is refused, before any archive call | PASS | Planning assessment of T-ARCH-007 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-02-AC-4 | Operator can see one plain archive-failure state with a Retry button when the archive itself fails, including a valid browser session whose archive credential or binding is refused | PASS | Planning assessment of T-ARCH-008 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-02-AC-5 | Operator can watch a withdrawn link stop opening within the stated, checkable time bound on the new archive | PASS | Planning assessment of T-ARCH-009 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-02-AC-6 | Operator can see the empty-Library state worded without offering to start a research run when the archive holds no documents | PASS | Planning assessment of T-ARCH-010 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-03-AC-1 | Terminal agent can search, read, save, and share through the agent door with every home machine switched off, calling the same tools by the same names and getting the same shapes of result | PARTIAL | Planning assessment of T-ARCH-011 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-001, F-016. Runtime unverified. |
| UC-ARCH-03-AC-2 | Operator can point his machines at the new archive with a one-time change of address and key, after which the agent's tools work unchanged | PARTIAL | Planning assessment of T-ARCH-012 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-005, F-018. Runtime unverified. |
| UC-ARCH-03-AC-3 | Terminal agent can find a document it saved by meaning, with no home machine running, because the archive creates search vectors with a remote embedding service | PASS | Planning assessment of T-ARCH-013 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-03-AC-4 | Terminal agent can get a plain failure naming the reason when a save does not land, so a document is never lost silently | PARTIAL | Planning assessment of T-ARCH-014 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-001. Runtime unverified. |
| UC-ARCH-04-AC-1 | Operator can find a document by search in a phone browser, away from home, with home machines switched off | PASS | Planning assessment of T-ARCH-015 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-04-AC-2 | Operator can read a document with its figures at phone width in the browser | PASS | Planning assessment of T-ARCH-016 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-04-AC-3 | Operator can reach the archive from the phone browser with the phone app switched off | PASS | Planning assessment of T-ARCH-017 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-ARCH-04-AC-4 | Operator can see the plain archive-failure banner at phone width when the archive is briefly unavailable | PARTIAL | Planning assessment of T-ARCH-018 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-013. Runtime unverified. |
| UC-ARCH-05-AC-1 | Operator can update Fulcrum while a share link keeps opening during and after the update | PARTIAL | Planning assessment of T-ARCH-019 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-008. Runtime unverified. |
| UC-ARCH-05-AC-2 | Operator can see the previous version keep serving when an archive update fails | PARTIAL | Planning assessment of T-ARCH-020 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-008, F-010. Runtime unverified. |
| UC-ARCH-05-AC-3 | Operator can be told within minutes, by a health watch probing from outside, when the public pages or the agent door stop serving correctly | PARTIAL | Planning assessment of T-ARCH-021 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-012. Runtime unverified. |
| UC-ARCH-05-AC-4 | Operator can be told within minutes when the public pages serve wrong content while still answering successfully | PASS | Planning assessment of T-ARCH-022 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-CLIENT-01-AC-1 | Operator can list every authorized client with its name, what it may do, and when it was last used | PARTIAL | Planning assessment of T-CLIENT-001 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-007. Runtime unverified. |
| UC-CLIENT-01-AC-2 | Operator can issue a key scoped to a named purpose and see the secret exactly once | PARTIAL | Planning assessment of T-CLIENT-002 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-007. Runtime unverified. |
| UC-CLIENT-01-AC-3 | Operator can revoke one client's access without touching any other client | PASS | Planning assessment of T-CLIENT-003 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-CLIENT-01-AC-4 | Operator can replay a revoked key and see it refused with a refusal naming the key and a reason a human can act on, within the stated time bound | PASS | Planning assessment of T-CLIENT-004 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-CLIENT-01-AC-5 | Operator can issue Fulcrum a key scoped to push, search, and read that can never share, withdraw, or delete | PARTIAL | Planning assessment of T-CLIENT-005 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-016, F-017. Runtime unverified. |
| UC-CLIENT-02-AC-1 | Operator can see the client that wrote a document on its Library row and in the document header | PASS | Planning assessment of T-CLIENT-006 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-CLIENT-02-AC-2 | Operator can filter the Library to documents written by Fulcrum | PASS | Planning assessment of T-CLIENT-007 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-CLIENT-02-AC-3 | Operator can read "writer not recorded (before the split)" on documents written before the split, never a guess | PASS | Planning assessment of T-CLIENT-008 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-CLIENT-02-AC-4 | Terminal agent can see its own name on the document it just saved | PASS | Planning assessment of T-CLIENT-009 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-01-AC-1 | Fulcrum can complete a research run with the archive unreachable, needing the archive only for the final delivery | PARTIAL | Planning assessment of T-HIVE-001 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-003, F-007. Runtime unverified. |
| UC-HIVE-01-AC-2 | Fulcrum can initiate every exchange itself, with the archive never reaching into the owner's machines | PARTIAL | Planning assessment of T-HIVE-002 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-007. Runtime unverified. |
| UC-HIVE-01-AC-3 | Operator can start, stop, and update Fulcrum without changing anything in the archive | PARTIAL | Planning assessment of T-HIVE-003 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-003, F-007. Runtime unverified. |
| UC-HIVE-02-AC-1 | Fulcrum can push a finished research document with its sources and figures through the same client door a terminal agent uses, under its own key | PARTIAL | Planning assessment of T-HIVE-004 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-017. Runtime unverified. |
| UC-HIVE-02-AC-2 | System can land a delivery whole or not at all, so a reader never sees a document whose figures or sources are missing | PASS | Planning assessment of T-HIVE-005 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-02-AC-3 | Fulcrum can read a confirmation that names the archived document, so it can tell the operator where the result lives | PASS | Planning assessment of T-HIVE-006 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-02-AC-4 | Operator can see the delivered document in the Library with Fulcrum as its writer, findable by search | PASS | Planning assessment of T-HIVE-007 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-02-AC-5 | System can refuse an oversize or malformed delivery with a named reason at the door instead of accepting a truncated surprise | PASS | Planning assessment of T-HIVE-008 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-03-AC-1 | Fulcrum can keep a finished run on the owner's machines and retry the delivery on its own when the archive cannot be reached | PARTIAL | Planning assessment of T-HIVE-009 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-002. Runtime unverified. |
| UC-HIVE-03-AC-2 | Operator can see how many deliveries are waiting and read the reason any delivery failed | PASS | Planning assessment of T-HIVE-010 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-03-AC-3 | System can archive exactly one document when a delivery is retried after a lost confirmation, never two | PASS | Planning assessment of T-HIVE-011 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-03-AC-4 | Operator can see a delivery refused with a named reason when Fulcrum's key is revoked, while every other client keeps working | PASS | Planning assessment of T-HIVE-012 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-04-AC-1 | System can show "never connected" as the hive's state before Fulcrum has ever checked in | PASS | Planning assessment of T-HIVE-013 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-04-AC-2 | Operator can see Fulcrum's state as one of running, idle, disconnected, or never connected, worded as "last heard from" with a time | PASS | Planning assessment of T-HIVE-014 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-04-AC-3 | Operator can read how long the hive has been disconnected and how much finished work is waiting to be pushed | PASS | Planning assessment of T-HIVE-015 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-04-AC-4 | Operator can ask the command line on his own machines for the live state of the hive | PASS | Planning assessment of T-HIVE-016 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-HIVE-04-AC-5 | Operator can keep reading and sharing the archive regardless of the hive's state | PASS | Planning assessment of T-HIVE-017 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Chat-leg ownership verified at ROADMAP:988; initial TQ-007 refuted. Runtime unverified. |
| UC-RSCH-01-AC-1 | Operator can ask for deep research from the terminal or the cockpit's Chats using the research tools already known there | PARTIAL | Planning assessment of T-RSCH-001 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-005, F-018. Runtime unverified. |
| UC-RSCH-01-AC-2 | Whoever asks for research can read an immediate plain answer naming the state — accepted and by whom, hive offline, or hive busy — with no silent hang | PASS | Planning assessment of T-RSCH-002 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-RSCH-01-AC-3 | Operator can see a request show as waiting for Fulcrum, with the time the hive was last heard from, when no hive is collecting | PASS | Planning assessment of T-RSCH-003 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-RSCH-01-AC-4 | Fulcrum can collect a queued request when it checks in and run it on the owner's machines | PARTIAL | Planning assessment of T-RSCH-004 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-005, F-018. Runtime unverified. |
| UC-RSCH-01-AC-5 | System can keep a pending request across hive restarts and archive updates | PASS | Planning assessment of T-RSCH-005 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-RSCH-02-AC-1 | Operator can check a research run's progress through the same door the request was left at | PARTIAL | Planning assessment of T-RSCH-006 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-005, F-018. Runtime unverified. |
| UC-RSCH-02-AC-2 | Operator can cancel a queued or running request through that door, including while the hive is at capacity; a queued cancel is terminal immediately and a running cancel stays cancel_requested until the hive acknowledges stopping | PARTIAL | Planning assessment of T-RSCH-007 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-002, F-018. Runtime unverified. |
| UC-RSCH-02-AC-3 | Operator can read "already delivered" naming the archived document when cancelling a run that has already landed | PASS | Planning assessment of T-RSCH-008 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-RSCH-02-AC-4 | Operator can read the hive's stated reason when a research run fails | PASS | Planning assessment of T-RSCH-009 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-01-AC-1 | Operator can read a plain inventory of what will move, what is left behind on purpose, and what is still unknown, before anything moves | PASS | Planning assessment of T-MIGR-001 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-01-AC-2 | Operator can see source and destination counts side by side for each content type after the copy | PASS | Planning assessment of T-MIGR-002 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-01-AC-3 | System can hold the move as not-done while any count differs | PASS | Planning assessment of T-MIGR-003 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-01-AC-4 | Operator can run meaning searches he knows the answers to and see the known documents found on the new archive before the switch | PASS | Planning assessment of T-MIGR-004 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-01-AC-5 | System can re-create every search vector with the remote embedding service before the switch, so meaning search works from the first minute after cutover | PASS | Planning assessment of T-MIGR-005 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-02-AC-1 | Operator can open the full list of public links before the switch, so the set to check is known | PASS | Planning assessment of T-MIGR-006 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-02-AC-2 | Operator can open every circulating share link on the new archive and see its document, with its figures, at the same address | PARTIAL | Planning assessment of T-MIGR-007 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-014. Runtime unverified. |
| UC-MIGR-02-AC-3 | Operator can confirm that links withdrawn before the move still show the withdrawn page | PASS | Planning assessment of T-MIGR-008 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-02-AC-4 | Operator can open a sample of the links from a phone browser, as a stranger would | PASS | Planning assessment of T-MIGR-009 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-03-AC-1 | Operator can keep reading documents and opening share links through the whole switch, with no pause | PARTIAL | Planning assessment of T-MIGR-010 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-001, F-009. Runtime unverified. |
| UC-MIGR-03-AC-2 | Terminal agent can get a plain refusal saying the archive is moving and to try later when it saves during the switch | PARTIAL | Planning assessment of T-MIGR-011 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-001. Runtime unverified. |
| UC-MIGR-03-AC-3 | System can refuse a share or withdraw change at every door during the pause with the same plain moving message, so no share change can land in the transfer gap | PASS | Planning assessment of T-MIGR-012 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-03-AC-4 | Operator can read which side is the single truth for sharing and withdrawing at every moment of the switch | PASS | Planning assessment of T-MIGR-013 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-04-AC-1 | Operator can read the way back before switching | PASS | Planning assessment of T-MIGR-014 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-04-AC-2 | Operator can abandon the move with nothing lost when the finish line is not met | PASS | Planning assessment of T-MIGR-015 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-04-AC-3 | Operator can see a dated finish line — "migration complete", with how long the old copy is kept — when the move ends | PASS | Planning assessment of T-MIGR-016 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-MIGR-04-AC-4 | Operator can see the old system switched off on purpose and its leftovers removed after the finish line | PASS | Planning assessment of T-MIGR-017 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-RETR-01-AC-1 | Operator can see subscriptions, feeds, what's-new, morning digest, shop, toolbelt, assimilation, business-report, and audio transcripts stop running in both products | PARTIAL | Planning assessment of T-RETR-001 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-004. Runtime unverified. |
| UC-RETR-01-AC-2 | System can run no retired workload as part of Fulcrum | PASS | Planning assessment of T-RETR-002 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Deletion remains conditional on the corrected survivor inventory in F-004. Runtime unverified. |
| UC-RETR-01-AC-3 | Operator can see the retired workloads' scheduled jobs and mission templates removed, with the misbehaving janitor jobs stopped | PASS | Planning assessment of T-RETR-003 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Deletion remains conditional on the corrected survivor inventory in F-004. Runtime unverified. |
| UC-RETR-02-AC-1 | Terminal agent can still call every surviving archive tool by the same name at the archive's door | PARTIAL | Planning assessment of T-RETR-004 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-005, F-018, F-019. Runtime unverified. |
| UC-RETR-02-AC-2 | Terminal agent can get a stated answer naming where a tool went when a tool moves | PASS | Planning assessment of T-RETR-005 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Runtime unverified. |
| UC-RETR-02-AC-3 | Terminal agent can get a stated answer that a tool is retired and will not return when it is gone, never a bare unknown-tool error | PASS | Planning assessment of T-RETR-006 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Three explicitly open tool classifications must resolve before implementation acceptance. Runtime unverified. |
| UC-RETR-03-AC-1 | Operator can see the mobile sync service shut down at cutover, without an app update or an in-app retirement message | FAIL | Planning assessment of T-RETR-007 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-011. Runtime unverified. |
| UC-RETR-03-AC-2 | Operator can replay the mobile key and see it refused by name, with the deprecation date in the answer | PARTIAL | Planning assessment of T-RETR-008 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-011. Runtime unverified. |
| UC-RETR-03-AC-3 | System can serve every archive capability with the mobile sync path switched off, so nothing depends on it | FAIL | Planning assessment of T-RETR-009 in [test-quality record](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md). Gaps: F-017. Runtime unverified. |
| U-1 | Separate Holocron service on Cloudflare; Fulcrum contributes. | PARTIAL | Topology explicit; cloud/cutover proof gaps F-001, F-008–F-010, F-016. |
| U-2 | Local hive is the separate Fulcrum research service. | PARTIAL | Local state and outbound protocol explicit; F-002, F-003 and F-007 prevent full acceptance. |
| U-3 | Keep useful research; make deep research the standard workflow. | PARTIAL | Owner clarification governs; F-003, F-004 and F-005 cover startup, inventory and retained behavior. |
| U-4 | Web/MCP requests to Holocron trigger local research. | PARTIAL | Outbound pull is a valid implementation; F-018 requires the complete path before consumers move. |
| U-5 | Stable consumer experience while the tunnel is replaced by a Worker. | PARTIAL | Explicit exceptions noted above; F-001, F-005, F-018 and F-019 still threaten retained behavior. |
| U-6 | Ideally rename the private holocron host to fulcrum with continuity. | FAIL | F-006: unassigned preference, not a failed rename. No host action performed. |
| U-7 | Review the PRD and roadmap for other execution gaps. | PASS | Five independent reviews; all 83 ACs, all 17 gates and linked journeys assessed. Planning review only. |

Original AC totals: {'PARTIAL': 26, 'PASS': 55, 'FAIL': 2}. User requirements are seven additional review rows. Runtime/service acceptance remains unverified for all planned capabilities.

## Findings

- [ ] F-001: Web and MCP cutover are separate operations with an unbounded consumer gap | Severity: HIGH → CHG-001
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-cloudflare.md); ROADMAP.md:554 completes the web flip with home machines off; :648-649 defers MCP hostname and harness configuration until Sprint 08. FLOW-MIGR03-pause-bounded requires at most ten minutes and FLOW-MIGR03-retry-after-flip requires immediate successful retry. Same-day scheduling does not enforce that bound.
      Check: source trace at .spec/prds/archive-fulcrum-split/ROADMAP.md:L540; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-cloudflare.md) CFW-002

- [ ] F-002: Expired requested claims strand finished results and stopped acknowledgements | Severity: HIGH → CHG-002
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-fulcrum.md); API:22 burns an expired generation; :24-25 rejects its report/delivery. Planning defaults:22 sets a 60-second lease, while T-HIVE-009 requires outage completion followed by automatic delivery. No reacquisition, artifact rebinding or superseded-result transition is defined. Committed-result idempotency does not repair an uncommitted expired claim.
      Check: source trace at .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L22; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-fulcrum.md) FUL-001

- [ ] F-003: Standalone Fulcrum can pass while its autonomous research loop never starts | Severity: HIGH → CHG-003
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-fulcrum.md); Current scheduler-worker.ts:791-796 requires HOLO_SCHEDULER_FULCRUM=1 and a mission registration. The split excludes cadence behavior in scope:79 but provides only one-run/start-stop and delivery proofs. No split gate requires unattended cycles after startup or restart; a localRunId delivery alone proves no scheduler wiring.
      Check: source trace at .spec/prds/archive-fulcrum-split/06-uc-hive.md:L18; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-fulcrum.md) FUL-002

- [ ] F-004: Useful-workflow preservation is not decided before blanket retirement | Severity: HIGH → CHG-004
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-fulcrum.md); Scope:76-79 and RETR-01 retire workload families while deferring Fulcrum mission behavior. ensure-system.ts registers seven templates and references a separately registered fire drill; kickoff.ts supports quick/depth/breadth. The current owner explicitly requires useful research to remain and deep research to be standard. No complete callable-workflow disposition inventory exists.
      Check: source trace at .spec/prds/archive-fulcrum-split/01-scope.md:L74; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-fulcrum.md) FUL-003

- [ ] F-005: The unchanged-research-tools promise lacks complete field mapping and behavioral proof | Severity: HIGH → CHG-005
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md); API:19-24 promises the same shapes and retained steering, but research.ts:82-178 requires original kickoff/result/control fields and supports includeFindings, waitMs, focus, budget policy and conversation identity. executor.ts:569-666 returns findings, iteration and gate data. Schema:26 stores progress while :43 keeps the trail local; no allowed result projection or internal-to-public status mapping reconciles these promises. T-RSCH-001 through T-RSCH-009 do not discriminate retained input effects or these result fields.
      Check: source trace at .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L19; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md) TQ-003; [MCP field trace](review-evidence-20261013-archive-fulcrum-service-split/raw-mcp.md) MCP-001

- [ ] F-006: The requested holocron-to-fulcrum host rename is absent from scope | Severity: MEDIUM → CHG-006
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-fulcrum.md); Overview:19-21 keeps the holocron device label. No scoped requirement, scenario or roadmap gate owns private hostname identity or dependent SSH, Tailscale, deploy, supervisor, backup and fleet references. All 17 sprints could pass with the requested rename unaddressed.
      Check: source trace at .spec/prds/archive-fulcrum-split/01-scope.md:L17; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-fulcrum.md) FUL-005

- [ ] F-007: Mandatory reference flows create acceptance cycles in the sprint sequence | Severity: HIGH → CHG-007
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md); The constitution:56-65 makes CLI acceptance depend on hybrid-search/retired-tool door flow added only in Sprint 02, after Sprint 01 CLI closure. It also requires claim-run-deliver before any Fulcrum AC closes, although Sprint 03 claims HIVE-01 and depends indirectly on later Sprint 11 delivery and Sprint 13 claim-loop work. FUL-006 corroborates that cycle.
      Check: source trace at .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md:L51; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md) TQ-006

- [ ] F-008: The independent-update gate watches a reader that still bypasses the cloud archive | Severity: HIGH → CHG-008
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-cloudflare.md); Sprint 06:494-517 polls the production share URL during an archive update but depends only on Sprints 01/03. Sprint 07:554-556 owns the first production reader ARCHIVE binding; Sprint 05 owns the archive-bound staging reader. Sprint 06 can stay green solely because the old device origin works. Stop/start also substitutes for the promised version update.
      Check: source trace at .spec/prds/archive-fulcrum-split/ROADMAP.md:L480; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-cloudflare.md) CFW-001

- [ ] F-009: The named cutover poller cannot verify document identity or cold cloud reads | Severity: HIGH → CHG-009
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md); ROADMAP:554-555 promises the expected heading in every sample using packages/web/scripts/poll-circulating-token.sh. Its :26-32 discards the body with curl -o /dev/null and logs only status. The gate has no explicit post-shutdown duration beyond the documented 60-second edge cache or cold-origin check.
      Check: source trace at .spec/prds/archive-fulcrum-split/ROADMAP.md:L552; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md) TQ-001

- [ ] F-010: Preview-resource testing and production promotion lack an explicit binding handoff | Severity: HIGH → CHG-010
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-cloudflare.md); ROADMAP:511 places preview D1/R2 bindings on the candidate; :536 and CAP-DEPL-01:97-100 promote after testing its version URL. The door suite includes store_document. Cloudflare version URLs use the uploaded version resources; they do not isolate data. The plan has no exact production-bound version/manifest verification step.
      Check: source trace at .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md:L93; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-cloudflare.md) CFW-003

- [ ] F-011: Mobile shutdown is scheduled after the cutover that requires it | Severity: HIGH → CHG-011
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md); UC-RETR-03 AC-1 and T-RETR-007 require sync shutdown at cutover. Sprint 14:1023-1041 owns shutdown but depends on Sprint 07 and Sprint 11. Its final-state gate cannot establish that shutdown occurred at the earlier authority flip.
      Check: source trace at .spec/prds/archive-fulcrum-split/ROADMAP.md:L1009; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md) TQ-005

- [ ] F-012: Door monitoring can pass when MCP tool execution is broken | Severity: MEDIUM → CHG-012
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-cloudflare.md); The monitor row checks initialize/tools/list plus direct D1 sanity. Those can all succeed while tools/call dispatch or a get_document/search mapper fails. T-ARCH-021 and its scenario do not require this narrower failure, despite the agent-door availability promise.
      Check: source trace at .spec/prds/archive-fulcrum-split/11-technical-requirements/02-system-components.md:L25; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-cloudflare.md) CFW-004

- [ ] F-013: The phone cockpit failure test opens the public reader | Severity: MEDIUM → CHG-013
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md); T-ARCH-018 opens the reader at phone width, while UC-ARCH-04 AC-4 requires the operator archive-failure banner. The public token failure shell can work while the authenticated cockpit banner is broken or misclassifies a web-key refusal.
      Check: source trace at .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md:L49; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md) TQ-008

- [ ] F-014: The figure-integrity scenario permits equal-length wrong images | Severity: MEDIUM → CHG-014
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md); FLOW-MIGR02-figures-by-content:13 permits checksum or content-length while claiming substituted figures fail. Equal-length different bytes satisfy the latter. The stronger full-object SHA-256 constitution does not remove this contradictory scenario oracle.
      Check: source trace at .spec/scenarios/uc-migr-02/FLOW-MIGR02-figures-by-content.scenario.md:L13; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md) TQ-009

- [ ] F-015: A scenario requires disabling the tailnet despite the continuity rule | Severity: MEDIUM → CHG-015
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md); FLOW-ARCH02-deep-night-session:13 requires the tailnet itself disabled. Project AGENTS.md:22-24 prohibits network changes without explicit one-off authorization. The candidate supplies neither a bounded safe isolation method nor that human prerequisite.
      Check: source trace at .spec/scenarios/uc-arch-02/FLOW-ARCH02-deep-night-session.scenario.md:L13; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-test-quality.md) TQ-010

- [ ] F-016: The contributor boundary lacks the required HTTP route-and-credential table | Severity: MEDIUM → CHG-016
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-security.md); API:47-52 requires a method/path/tool allow table. Components:16-19 rehosts origin /article/:token, /api/* and Mastra beside MCP, but routing:18-27 only labels browser routes. The direct-route scenario tests an unauthenticated caller, not valid but insufficient Fulcrum/read-only credentials. Current scoped-key.ts:70-111 distinguishes web assets and broad RN paths, so this boundary needs an explicit porting decision.
      Check: source trace at .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L47; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-security.md) SEC-001

- [ ] F-017: Sprint 14 asks a terminal credential to pass a Fulcrum-only delivery gate | Severity: MEDIUM → CHG-017
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-security.md); ROADMAP:1023-1024 requires a Fulcrum delivery using a terminal-agent key. API:32-34 gives research:operate only to Fulcrum, and CAP-DELIV-01:18-24 enforces that scope. Correct admission refuses this gate; widening terminal authority to pass it breaks the contributor boundary.
      Check: source trace at .spec/prds/archive-fulcrum-split/ROADMAP.md:L1023; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-security.md) SEC-003

- [ ] F-018: Production consumers move before retained research execution and control are ready | Severity: HIGH → CHG-018
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-mcp.md); Sprint 08:634-654 repoints operator agents and revokes the shared key, depending only on Sprints 02/07. Real collection and completion arrive in Sprint 13:955-976; progress/cancel in Sprint 16:1129-1147. No compatibility path or readiness prerequisite covers those retained tools at the consumer switch. An early queued acceptance in Sprint 02 is valid as a bounded capability; it does not prove continuity at Sprint 08.
      Check: source trace at .spec/prds/archive-fulcrum-split/ROADMAP.md:L634; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-mcp.md) MCP-002

- [ ] F-019: Retained steering has no durable application and replay contract across the service boundary | Severity: MEDIUM → CHG-019
      Validation: source-traced
      Confidence: HIGH — the cited contracts, gate sequence or current source establish the planning gap
      Evidence: [original review](review-evidence-20261013-archive-fulcrum-service-split/raw-mcp.md); API:21-24 returns pending steering through check-in but defines only stopped acknowledgement. research.ts:160-178 preserves note, add/drop questions, stop, extendBudget, controlRequestKey, accepted, replay and appliesAtRound. Schema:26 has no durable control record or acknowledgement contract; CAP-CTRL-01 and Sprint 16 prove cancellation only. Lost responses and a claim-generation change therefore have no defined once-only application rule.
      Check: source trace at .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L21; supporting locations are recorded above and in the linked raw review; runtime not claimed
      Source: [independent review](review-evidence-20261013-archive-fulcrum-service-split/raw-mcp.md) MCP-003

## RECOMMENDED CHANGES (the change set)

These targets identify the primary owning artifact. Reconcile its linked roadmap, technical contract, criterion and scenario references without renumbering existing IDs or changing historical review evidence. Verify fields describe future discriminating acceptance checks; they were not run during this planning review.

### CHG-001 — Web and MCP cutover are separate operations with an unbounded consumer gap · HIGH · effort M
- **Closes**: F-001
- **Target**: `.spec/prds/archive-fulcrum-split/ROADMAP.md:L540`
- **Now**: ROADMAP.md:554 completes the web flip with home machines off; :648-649 defers MCP hostname and harness configuration until Sprint 08. FLOW-MIGR03-pause-bounded requires at most ten minutes and FLOW-MIGR03-retry-after-flip requires immediate successful retry. Same-day scheduling does not enforce that bound.
- **Change to**: Prepare MCP routing, per-harness settings, old-address behavior and monitor retarget before the pause. Activate and verify them inside the same cutover state machine as the web origin. Define flip-complete only after the configured clients work; retain later extended acceptance without deferring first availability.
- **Verify**: On a real rehearsal stack, continuously read and retry one idempotent save through the configured client across the flip. Require no stale post-flip data, refusal span at most ten minutes, exactly one saved document and immediate success after declared completion.

### CHG-002 — Expired requested claims strand finished results and stopped acknowledgements · HIGH · effort M
- **Closes**: F-002
- **Target**: `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L22`
- **Now**: API:22 burns an expired generation; :24-25 rejects its report/delivery. Planning defaults:22 sets a 60-second lease, while T-HIVE-009 requires outage completion followed by automatic delivery. No reacquisition, artifact rebinding or superseded-result transition is defined. Committed-result idempotency does not repair an uncommitted expired claim.
- **Change to**: Define authoritative expired-claim reconciliation, including safe reuse of an already finished artifact after reacquisition, a retained superseded result if another generation won, and cancellation acknowledgement recovery. Preserve generation fencing and cancellation precedence. Assign the transitions and scenarios to requested-run/control implementation.
- **Verify**: Run real requested research, make only its disposable archive endpoint unavailable for over 60 seconds, finish locally and reconnect. Require one safely reconciled result with retained evidence. Repeat with a newer claimant and pending cancellation; stale reports must never win or duplicate terminal outcomes.

### CHG-003 — Standalone Fulcrum can pass while its autonomous research loop never starts · HIGH · effort M
- **Closes**: F-003
- **Target**: `.spec/prds/archive-fulcrum-split/06-uc-hive.md:L18`
- **Now**: Current scheduler-worker.ts:791-796 requires HOLO_SCHEDULER_FULCRUM=1 and a mission registration. The split excludes cadence behavior in scope:79 but provides only one-run/start-stop and delivery proofs. No split gate requires unattended cycles after startup or restart; a localRunId delivery alone proves no scheduler wiring.
- **Change to**: Add split-owned startup and restart preservation criteria for registered autonomous missions, scheduler composition, durable budgets/leases and supervision. Keep cadence algorithms owned by the existing Fulcrum PRD. Name the service entrypoint and operational owner in Sprint 03.
- **Verify**: Start the standalone service once without a manual run or web/MCP request. Observe two real scheduled research cycles and their local artifacts/outbox, restart the service and observe the next cycle; an omitted scheduler registration or flag must fail. Verify a real budget stop remains visible.

### CHG-004 — Useful-workflow preservation is not decided before blanket retirement · HIGH · effort M
- **Closes**: F-004
- **Target**: `.spec/prds/archive-fulcrum-split/01-scope.md:L74`
- **Now**: Scope:76-79 and RETR-01 retire workload families while deferring Fulcrum mission behavior. ensure-system.ts registers seven templates and references a separately registered fire drill; kickoff.ts supports quick/depth/breadth. The current owner explicitly requires useful research to remain and deep research to be standard. No complete callable-workflow disposition inventory exists.
- **Change to**: Inventory actual mission registrations, research modes, autonomous schedules, manual tools and operational workflows. Record user job, current entrypoint, preserve/retire/replace decision, destination, dependencies and an acceptance proof for each. Define deep research as the standard workflow and block deletions until all useful survivors have explicit dispositions. Reconcile retirement ACs without renumbering existing evidence.
- **Verify**: Compare the inventory with current registries, separate registrations and CLI/MCP entrypoints. An unclassified workflow blocks retirement. Execute every retained path against its real dependencies and require its expected research or operational artifact.

### CHG-005 — The unchanged-research-tools promise lacks complete field mapping and behavioral proof · HIGH · effort M
- **Closes**: F-005
- **Target**: `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L19`
- **Now**: API:19-24 promises the same shapes and retained steering, but research.ts:82-178 requires original kickoff/result/control fields and supports includeFindings, waitMs, focus, budget policy and conversation identity. executor.ts:569-666 returns findings, iteration and gate data. Schema:26 stores progress while :43 keeps the trail local; no allowed result projection or internal-to-public status mapping reconciles these promises. T-RSCH-001 through T-RSCH-009 do not discriminate retained input effects or these result fields.
- **Change to**: Define field-by-field input persistence, claim payload and public result projections, including internal/public state mappings. Reconcile permitted snapshots with the local-only research trail. Preserve each existing behavior or name an explicit migration exception; add behavioral criteria for mode, focus, budget, conversation identity, waiting and findings. Assign durable steering transport separately under CHG-019.
- **Verify**: Capture actual pre-split kickoff/result outputs, including nondefault options and includeFindings. Run the same client through the real Worker and Fulcrum loop; compare retained fields and prove options affect execution. A dropped option, unavailable findings projection or silent status change must fail. Explicit approved exceptions must produce their specified migration response.

### CHG-006 — The requested holocron-to-fulcrum host rename is absent from scope · MEDIUM · effort M
- **Closes**: F-006
- **Target**: `.spec/prds/archive-fulcrum-split/01-scope.md:L17`
- **Now**: Overview:19-21 keeps the holocron device label. No scoped requirement, scenario or roadmap gate owns private hostname identity or dependent SSH, Tailscale, deploy, supervisor, backup and fleet references. All 17 sprints could pass with the requested rename unaddressed.
- **Change to**: Add an explicit adopt/defer decision and owned operational identity inventory. If adopted, plan a staged private-host rename with aliases, access continuity and rollback, preserving public Holocron URLs. Inventory actual references rather than assuming that one OS name change updates every service.
- **Verify**: From the actual operator machine, resolve/connect through each approved private identity, start/status/restart Fulcrum, reach the local fleet and verify backup/monitor targets. Stale references without an explicit transition disposition fail; public archive URLs remain unchanged.

### CHG-007 — Mandatory reference flows create acceptance cycles in the sprint sequence · HIGH · effort M
- **Closes**: F-007
- **Target**: `.spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md:L51`
- **Now**: The constitution:56-65 makes CLI acceptance depend on hybrid-search/retired-tool door flow added only in Sprint 02, after Sprint 01 CLI closure. It also requires claim-run-deliver before any Fulcrum AC closes, although Sprint 03 claims HIVE-01 and depends indirectly on later Sprint 11 delivery and Sprint 13 claim-loop work. FUL-006 corroborates that cycle.
- **Change to**: Align the constitution and roadmap around explicit capability boundaries. Either deliver a minimal real integrated slice before dependent acceptance, or label early minimal-door and standalone-survivor proofs as bounded and retain the full integrated criteria until their real flows exist. Do not waive real dependencies or silently call a partial proof complete.
- **Verify**: Validate that every acceptance prerequisite has an owner available no later than its consumer and reject circular closure dependencies. Execute each real stage-specific flow on its assigned candidate; integrated claim/run/deliver acceptance remains pending until that full flow runs.

### CHG-008 — The independent-update gate watches a reader that still bypasses the cloud archive · HIGH · effort M
- **Closes**: F-008
- **Target**: `.spec/prds/archive-fulcrum-split/ROADMAP.md:L480`
- **Now**: Sprint 06:494-517 polls the production share URL during an archive update but depends only on Sprints 01/03. Sprint 07:554-556 owns the first production reader ARCHIVE binding; Sprint 05 owns the archive-bound staging reader. Sprint 06 can stay green solely because the old device origin works. Stop/start also substitutes for the promised version update.
- **Change to**: Give Sprint 06 an explicit dependency on an archive-bound rehearsal reader and assert its version/origin identity during the update drill. Keep production monitoring before cutover. Perform an actual Fulcrum version change, then repeat independence proof on the production reader at cutover. Correct the stale prose claiming Sprint 06 follows Sprint 07.
- **Verify**: With the old device origin healthy, make only the disposable archive origin fail and require this reader gate to fail. Then reject a broken candidate and prove the recorded previous archive version serves document/figure bytes throughout a real Fulcrum update.

### CHG-009 — The named cutover poller cannot verify document identity or cold cloud reads · HIGH · effort M
- **Closes**: F-009
- **Target**: `.spec/prds/archive-fulcrum-split/ROADMAP.md:L552`
- **Now**: ROADMAP:554-555 promises the expected heading in every sample using packages/web/scripts/poll-circulating-token.sh. Its :26-32 discards the body with curl -o /dev/null and logs only status. The gate has no explicit post-shutdown duration beyond the documented 60-second edge cache or cold-origin check.
- **Change to**: Assign the poller extension and gate changes: assert expected content identity per sample, archive version/origin attribution, and a post-shutdown interval beyond the actual cache lifetime. Include a cold token/asset read so warm edge data cannot satisfy cloud-independence acceptance.
- **Verify**: A real endpoint returning HTTP 200 with the wrong heading must fail. An old-origin-dependent reader with a warm cache must fail after the old service becomes unavailable and cache expires. The repaired archive-bound candidate must return the correct document and figure bytes.

### CHG-010 — Preview-resource testing and production promotion lack an explicit binding handoff · HIGH · effort M
- **Closes**: F-010
- **Target**: `.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md:L93`
- **Now**: ROADMAP:511 places preview D1/R2 bindings on the candidate; :536 and CAP-DEPL-01:97-100 promote after testing its version URL. The door suite includes store_document. Cloudflare version URLs use the uploaded version resources; they do not isolate data. The plan has no exact production-bound version/manifest verification step.
- **Change to**: Define separate preview and production resource contexts. Run write-bearing tests on isolated preview resources, record the code digest, create the production-bound candidate, then verify its exact version and D1/R2/Vectorize/service-binding identities with non-destructive probes before promotion. Explicitly control any production canary writes.
- **Verify**: Place distinct marker documents in disposable preview and production resources. Run the release pipeline and prove tests never write production and the promoted URL reads only the intended production marker. Substituting a preview database/bucket identity must block promotion.

### CHG-011 — Mobile shutdown is scheduled after the cutover that requires it · HIGH · effort M
- **Closes**: F-011
- **Target**: `.spec/prds/archive-fulcrum-split/ROADMAP.md:L1009`
- **Now**: UC-RETR-03 AC-1 and T-RETR-007 require sync shutdown at cutover. Sprint 14:1023-1041 owns shutdown but depends on Sprint 07 and Sprint 11. Its final-state gate cannot establish that shutdown occurred at the earlier authority flip.
- **Change to**: Hoist sync-service shutdown, retired mobile-key authority and timestamped evidence into the cutover operation. Keep any later full-capability independence proof in Sprint 14, consuming immutable cutover evidence and checking that sync never resumed.
- **Verify**: Observe a real sync attempt and service/route state immediately before and after the rehearsal authority flip. Delayed shutdown must block flip completion; later evidence must show no resumed sync while every archive capability still works.

### CHG-012 — Door monitoring can pass when MCP tool execution is broken · MEDIUM · effort M
- **Closes**: F-012
- **Target**: `.spec/prds/archive-fulcrum-split/11-technical-requirements/02-system-components.md:L25`
- **Now**: The monitor row checks initialize/tools/list plus direct D1 sanity. Those can all succeed while tools/call dispatch or a get_document/search mapper fails. T-ARCH-021 and its scenario do not require this narrower failure, despite the agent-door availability promise.
- **Change to**: Add a read-only MCP canary call through the actual scoped monitor key, asserting its document identity/content. Add an enumeration-healthy but execution-broken negative control to the monitor criterion, scenario and gate.
- **Verify**: Keep initialize/tools/list, D1 sanity and the public page healthy while breaking only the MCP read tool or returning the wrong document on a disposable deployment. Scheduled monitoring must deliver one DOOR alert inside five minutes.

### CHG-013 — The phone cockpit failure test opens the public reader · MEDIUM · effort S
- **Closes**: F-013
- **Target**: `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md:L49`
- **Now**: T-ARCH-018 opens the reader at phone width, while UC-ARCH-04 AC-4 requires the operator archive-failure banner. The public token failure shell can work while the authenticated cockpit banner is broken or misclassifies a web-key refusal.
- **Change to**: Name signed-in cockpit Library and document routes at phone width, real archive/binding/key failure, session retention, Retry and recovery. Keep public-reader failure testing under its separate criterion.
- **Verify**: Break only the cockpit archive binding on a disposable deployment and require the correct phone banner, retained session and successful Retry after restoration. A correct public failure page cannot satisfy this test.

### CHG-014 — The figure-integrity scenario permits equal-length wrong images · MEDIUM · effort S
- **Closes**: F-014
- **Target**: `.spec/scenarios/uc-migr-02/FLOW-MIGR02-figures-by-content.scenario.md:L13`
- **Now**: FLOW-MIGR02-figures-by-content:13 permits checksum or content-length while claiming substituted figures fail. Equal-length different bytes satisfy the latter. The stronger full-object SHA-256 constitution does not remove this contradictory scenario oracle.
- **Change to**: Require cryptographic content equality for each migrated figure and align the link-verifier acceptance with that rule. Retain rendering/format checks as separate observations, not substitutes for byte identity.
- **Verify**: Substitute different valid image bytes with the same content length. The real link verification must fail that asset; original source bytes must pass.

### CHG-015 — A scenario requires disabling the tailnet despite the continuity rule · MEDIUM · effort S
- **Closes**: F-015
- **Target**: `.spec/scenarios/uc-arch-02/FLOW-ARCH02-deep-night-session.scenario.md:L13`
- **Now**: FLOW-ARCH02-deep-night-session:13 requires the tailnet itself disabled. Project AGENTS.md:22-24 prohibits network changes without explicit one-off authorization. The candidate supplies neither a bounded safe isolation method nor that human prerequisite.
- **Change to**: Use owned disposable service endpoints or an isolated client/deployment to prove the archive has no home dependency while host/device internet remains available. If a physical shutdown is essential, specify it as a separately authorized human action with exact target and recovery.
- **Verify**: The approved method must make an old-origin-dependent candidate fail and a cloud-origin candidate pass while preserving host and device internet connectivity. No network mutation is part of this review.

### CHG-016 — The contributor boundary lacks the required HTTP route-and-credential table · MEDIUM · effort M
- **Closes**: F-016
- **Target**: `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L47`
- **Now**: API:47-52 requires a method/path/tool allow table. Components:16-19 rehosts origin /article/:token, /api/* and Mastra beside MCP, but routing:18-27 only labels browser routes. The direct-route scenario tests an unauthenticated caller, not valid but insufficient Fulcrum/read-only credentials. Current scoped-key.ts:70-111 distinguishes web assets and broad RN paths, so this boundary needs an explicit porting decision.
- **Change to**: Define one canonical admission matrix for method, path/tool, credential, service-binding context and browser session. Include token reads, private assets, chat/Mastra internals and retired legacy routes. Assign coverage across the cutover and chat sprints, including valid insufficient keys through every alias.
- **Verify**: Against real disposable Workers and D1/R2, run each declared route through public and service-binding entrypoints with anonymous, read-only, Fulcrum, web and revoked credentials. Forbidden reads/mutations must leave no content access or state change; permitted authenticated figures must still load.

### CHG-017 — Sprint 14 asks a terminal credential to pass a Fulcrum-only delivery gate · MEDIUM · effort S
- **Closes**: F-017
- **Target**: `.spec/prds/archive-fulcrum-split/ROADMAP.md:L1023`
- **Now**: ROADMAP:1023-1024 requires a Fulcrum delivery using a terminal-agent key. API:32-34 gives research:operate only to Fulcrum, and CAP-DELIV-01:18-24 enforces that scope. Correct admission refuses this gate; widening terminal authority to pass it breaks the contributor boundary.
- **Change to**: Use a terminal key for archive operations and the separately issued Fulcrum key for research_deliver. Include both in the gate entrypoint. Add a negative terminal-key delivery attempt with no document, receipt or request transition, followed by successful Fulcrum delivery and writer attribution.
- **Verify**: Send the same real delivery with each credential. The terminal call must return KEY_SCOPE_MISSING without state changes; the Fulcrum call must commit once with immutable Fulcrum writer identity. Retrying either path must preserve these results.

### CHG-018 — Production consumers move before retained research execution and control are ready · HIGH · effort M
- **Closes**: F-018
- **Target**: `.spec/prds/archive-fulcrum-split/ROADMAP.md:L634`
- **Now**: Sprint 08:634-654 repoints operator agents and revokes the shared key, depending only on Sprints 02/07. Real collection and completion arrive in Sprint 13:955-976; progress/cancel in Sprint 16:1129-1147. No compatibility path or readiness prerequisite covers those retained tools at the consumer switch. An early queued acceptance in Sprint 02 is valid as a bounded capability; it does not prove continuity at Sprint 08.
- **Change to**: Make production consumer migration depend on a minimal complete retained-research path: request, claim, real execution, progress, steering/cancel, delivery and result retrieval. Keep early catalog/queue milestones explicitly bounded. Reorder the minimum required work or retain an explicit tested compatibility path until ready; any temporary consumer regression needs an explicit owner decision.
- **Verify**: Before production migration, use the real existing MCP client and web entrypoint to run research through the actual fleet to an archived result, then steer and cancel another run. A catalog-only or permanently queued implementation must block migration.

### CHG-019 — Retained steering has no durable application and replay contract across the service boundary · MEDIUM · effort M
- **Closes**: F-019
- **Target**: `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:L21`
- **Now**: API:21-24 returns pending steering through check-in but defines only stopped acknowledgement. research.ts:160-178 preserves note, add/drop questions, stop, extendBudget, controlRequestKey, accepted, replay and appliesAtRound. Schema:26 has no durable control record or acknowledgement contract; CAP-CTRL-01 and Sprint 16 prove cancellation only. Lost responses and a claim-generation change therefore have no defined once-only application rule.
- **Change to**: Specify durable control identity, ordering, per-request/generation delivery, applied/rejected acknowledgements and local idempotent application. Define receipt versus application semantics for accepted/replay/appliesAtRound and handling of outstanding controls when claims expire. Assign steering persistence, replay and real-run tests to the control sprint.
- **Verify**: Apply a budget extension and question change to a real run, lose only an owned endpoint response, repeat the control key and restart Fulcrum. Require exactly one intended change, truthful replay/application-round output, and rejection of stale-generation acknowledgements without host network disruption.

### Not fixable in this artifact

None of the retained findings lacks a justified planning edit. Real deployed services, fleet/provider execution, the operator's final workflow dispositions and any host rename are later implementation or owner decisions; this report does not perform or claim them.

## Limits

- The review covers 29 PRD files, 158 use-case scenarios and 13 linked journey files, with selective existing-source traces. It is not a whole-repository implementation or infrastructure audit. Candidate identity and final hash verification are in the evidence directory.
- The installed flow-coverage checker ran on an isolated scenario copy and exited 0: 20 use cases, 158 flows, no structural findings. See [command and exit](review-evidence-20261013-archive-fulcrum-service-split/flow-check-run.txt) and [result](review-evidence-20261013-archive-fulcrum-service-split/flow-check.json). This does not prove any integration works.
- No proposed Worker, real provider, fleet execution, iMessage, deployed migration, live DNS/tunnel, rollback or host rename was exercised. No stubbed substitutes were used. Existing dirty work and candidate files were preserved; only review artifacts were written.
- Provisional Sprints 02–17 deliberately defer detailed task/test steps. That commit horizon is not itself a defect. The findings concern contradictions and missing ownership already necessary to make the current acceptance promises coherent.
- Blob-byte discovery, real Cloudflare/provider limits, three creator/transcript tool classifications and the archive-Mastra versus web-client chat ownership decision remain explicitly open prerequisites. Their resolution and real-service evidence are still required before the relevant implementation/promotion gate.
- Cloudflare resource semantics were checked against the official [version URL documentation](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) and [deployment documentation](https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/). Version URLs use their uploaded version's bound resources; they do not create an isolated database or bucket. This supports F-010.
- Publication checker exit 0 validates this report's structure and references only. The outcome remains changes-required; no release, implementation or runtime acceptance is granted.
