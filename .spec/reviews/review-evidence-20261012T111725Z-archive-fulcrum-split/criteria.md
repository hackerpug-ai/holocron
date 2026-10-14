# Acceptance criteria

Original checkbox text is preserved. The source has no per-criterion IDs; UC-ID/ACn identifies its original ordinal without modifying the candidate.

| AC ID | Original criterion | Source |
|---|---|---|
| UC-ARCH-01/AC1 | Reader can open a share link sent before the split and see the same document, with its figures, at the same address, with every home machine switched off | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L26 |
| UC-ARCH-01/AC2 | Reader can see the link's preview card unchanged in a chat app before opening the link | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L27 |
| UC-ARCH-01/AC3 | Reader can see the calm withdrawn page when the operator has withdrawn the link, visually and verbally distinct from any temporary-failure page | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L28 |
| UC-ARCH-01/AC4 | Reader can see a plain temporary-failure page that says to try again shortly and names no device, no owner, and no product name when the archive itself is briefly unavailable | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L29 |
| UC-ARCH-02/AC1 | Operator can sign in, browse, search, read, share, and withdraw documents with every home machine switched off, with the archive serving every one of those reads itself | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L39 |
| UC-ARCH-02/AC2 | Operator can open the Library, a document, and Chats and see no device name, sleep state, or last-seen device time on any screen | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L40 |
| UC-ARCH-02/AC3 | Operator can see sign-in trouble described as sign-in trouble when the archive refuses the browser's credentials | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L41 |
| UC-ARCH-02/AC4 | Operator can see one plain archive-failure state with a Retry button when the archive itself fails | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L42 |
| UC-ARCH-02/AC5 | Operator can watch a withdrawn link stop opening within the stated, checkable time bound on the new archive | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L43 |
| UC-ARCH-02/AC6 | Operator can see the empty-Library state worded without offering to start a research run when the archive holds no documents | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L44 |
| UC-ARCH-03/AC1 | Terminal agent can search, read, save, and share through the agent door with every home machine switched off, calling the same tools by the same names and getting the same shapes of result | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L54 |
| UC-ARCH-03/AC2 | Operator can point his machines at the new archive with a one-time change of address and key, after which the agent's tools work unchanged | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L55 |
| UC-ARCH-03/AC3 | Terminal agent can find a document it saved by meaning, with no home machine running, because the archive creates search vectors with a remote embedding service | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L56 |
| UC-ARCH-03/AC4 | Terminal agent can get a plain failure naming the reason when a save does not land, so a document is never lost silently | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L57 |
| UC-ARCH-04/AC1 | Operator can find a document by search in a phone browser, away from home, with home machines switched off | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L67 |
| UC-ARCH-04/AC2 | Operator can read a document with its figures at phone width in the browser | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L68 |
| UC-ARCH-04/AC3 | Operator can reach the archive from the phone browser with the phone app switched off | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L69 |
| UC-ARCH-04/AC4 | Operator can see the plain archive-failure banner at phone width when the archive is briefly unavailable | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L70 |
| UC-ARCH-05/AC1 | Operator can update Fulcrum while a share link keeps opening during and after the update | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L80 |
| UC-ARCH-05/AC2 | Operator can see the previous version keep serving when an archive update fails | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L81 |
| UC-ARCH-05/AC3 | Operator can be told within minutes, by a health watch probing from outside, when the public pages or the agent door stop serving correctly | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L82 |
| UC-ARCH-05/AC4 | Operator can be told within minutes when the public pages serve wrong content while still answering successfully | .spec/prds/archive-fulcrum-split/04-uc-arch.md:L83 |
| UC-CLIENT-01/AC1 | Operator can list every authorized client with its name, what it may do, and when it was last used | .spec/prds/archive-fulcrum-split/05-uc-client.md:L23 |
| UC-CLIENT-01/AC2 | Operator can issue a key scoped to a named purpose and see the secret exactly once | .spec/prds/archive-fulcrum-split/05-uc-client.md:L24 |
| UC-CLIENT-01/AC3 | Operator can revoke one client's access without touching any other client | .spec/prds/archive-fulcrum-split/05-uc-client.md:L25 |
| UC-CLIENT-01/AC4 | Operator can replay a revoked key and see it refused with a refusal naming the key and a reason a human can act on, within the stated time bound | .spec/prds/archive-fulcrum-split/05-uc-client.md:L26 |
| UC-CLIENT-01/AC5 | Operator can issue Fulcrum a key scoped to push, search, and read that can never share, withdraw, or delete | .spec/prds/archive-fulcrum-split/05-uc-client.md:L27 |
| UC-CLIENT-02/AC1 | Operator can see the client that wrote a document on its Library row and in the document header | .spec/prds/archive-fulcrum-split/05-uc-client.md:L37 |
| UC-CLIENT-02/AC2 | Operator can filter the Library to documents written by Fulcrum | .spec/prds/archive-fulcrum-split/05-uc-client.md:L38 |
| UC-CLIENT-02/AC3 | Operator can read "writer not recorded (before the split)" on documents written before the split, never a guess | .spec/prds/archive-fulcrum-split/05-uc-client.md:L39 |
| UC-CLIENT-02/AC4 | Terminal agent can see its own name on the document it just saved | .spec/prds/archive-fulcrum-split/05-uc-client.md:L40 |
| UC-HIVE-01/AC1 | Fulcrum can complete a research run with the archive unreachable, needing the archive only for the final delivery | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L25 |
| UC-HIVE-01/AC2 | Fulcrum can initiate every exchange itself, with the archive never reaching into the owner's machines | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L26 |
| UC-HIVE-01/AC3 | Operator can start, stop, and update Fulcrum without changing anything in the archive | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L27 |
| UC-HIVE-02/AC1 | Fulcrum can push a finished research document with its sources and figures through the same client door a terminal agent uses, under its own key | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L37 |
| UC-HIVE-02/AC2 | System can land a delivery whole or not at all, so a reader never sees a document whose figures or sources are missing | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L38 |
| UC-HIVE-02/AC3 | Fulcrum can read a confirmation that names the archived document, so it can tell the operator where the result lives | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L39 |
| UC-HIVE-02/AC4 | Operator can see the delivered document in the Library with Fulcrum as its writer, findable by search | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L40 |
| UC-HIVE-02/AC5 | System can refuse an oversize or malformed delivery with a named reason at the door instead of accepting a truncated surprise | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L41 |
| UC-HIVE-03/AC1 | Fulcrum can keep a finished run on the owner's machines and retry the delivery on its own when the archive cannot be reached | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L51 |
| UC-HIVE-03/AC2 | Operator can see how many deliveries are waiting and read the reason any delivery failed | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L52 |
| UC-HIVE-03/AC3 | System can archive exactly one document when a delivery is retried after a lost confirmation, never two | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L53 |
| UC-HIVE-03/AC4 | Operator can see a delivery refused with a named reason when Fulcrum's key is revoked, while every other client keeps working | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L54 |
| UC-HIVE-04/AC1 | System can show "never connected" as the hive's state before Fulcrum has ever checked in | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L64 |
| UC-HIVE-04/AC2 | Operator can see Fulcrum's state as one of running, idle, disconnected, or never connected, worded as "last heard from" with a time | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L65 |
| UC-HIVE-04/AC3 | Operator can read how long the hive has been disconnected and how much finished work is waiting to be pushed | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L66 |
| UC-HIVE-04/AC4 | Operator can ask the command line on his own machines for the live state of the hive | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L67 |
| UC-HIVE-04/AC5 | Operator can keep reading and sharing the archive regardless of the hive's state | .spec/prds/archive-fulcrum-split/06-uc-hive.md:L68 |
| UC-RSCH-01/AC1 | Operator can ask for deep research from the terminal or the cockpit's Chats using the research tools already known there | .spec/prds/archive-fulcrum-split/07-uc-rsch.md:L23 |
| UC-RSCH-01/AC2 | Whoever asks for research can read an immediate plain answer naming the state — accepted and by whom, hive offline, or hive busy — with no silent hang | .spec/prds/archive-fulcrum-split/07-uc-rsch.md:L24 |
| UC-RSCH-01/AC3 | Operator can see a request show as waiting for Fulcrum, with the time the hive was last heard from, when no hive is collecting | .spec/prds/archive-fulcrum-split/07-uc-rsch.md:L25 |
| UC-RSCH-01/AC4 | Fulcrum can collect a queued request when it checks in and run it on the owner's machines | .spec/prds/archive-fulcrum-split/07-uc-rsch.md:L26 |
| UC-RSCH-01/AC5 | System can keep a pending request across hive restarts and archive updates | .spec/prds/archive-fulcrum-split/07-uc-rsch.md:L27 |
| UC-RSCH-02/AC1 | Operator can check a research run's progress through the same door the request was left at | .spec/prds/archive-fulcrum-split/07-uc-rsch.md:L37 |
| UC-RSCH-02/AC2 | Operator can cancel a queued or running request through that door | .spec/prds/archive-fulcrum-split/07-uc-rsch.md:L38 |
| UC-RSCH-02/AC3 | Operator can read "already delivered" naming the archived document when cancelling a run that has already landed | .spec/prds/archive-fulcrum-split/07-uc-rsch.md:L39 |
| UC-RSCH-02/AC4 | Operator can read the hive's stated reason when a research run fails | .spec/prds/archive-fulcrum-split/07-uc-rsch.md:L40 |
| UC-MIGR-01/AC1 | Operator can read a plain inventory of what will move, what is left behind on purpose, and what is still unknown, before anything moves | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L25 |
| UC-MIGR-01/AC2 | Operator can see source and destination counts side by side for each content type after the copy | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L26 |
| UC-MIGR-01/AC3 | System can hold the move as not-done while any count differs | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L27 |
| UC-MIGR-01/AC4 | Operator can run meaning searches he knows the answers to and see the known documents found on the new archive before the switch | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L28 |
| UC-MIGR-01/AC5 | System can re-create every search vector with the remote embedding service before the switch, so meaning search works from the first minute after cutover | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L29 |
| UC-MIGR-02/AC1 | Operator can open the full list of public links before the switch, so the set to check is known | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L39 |
| UC-MIGR-02/AC2 | Operator can open every circulating share link on the new archive and see its document, with its figures, at the same address | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L40 |
| UC-MIGR-02/AC3 | Operator can confirm that links withdrawn before the move still show the withdrawn page | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L41 |
| UC-MIGR-02/AC4 | Operator can open a sample of the links from a phone browser, as a stranger would | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L42 |
| UC-MIGR-03/AC1 | Operator can keep reading documents and opening share links through the whole switch, with no pause | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L52 |
| UC-MIGR-03/AC2 | Terminal agent can get a plain refusal saying the archive is moving and to try later when it saves during the switch | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L53 |
| UC-MIGR-03/AC3 | System can refuse a share or withdraw change at every door during the pause with the same plain moving message, so no share change can land in the transfer gap | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L54 |
| UC-MIGR-03/AC4 | Operator can read which side is the single truth for sharing and withdrawing at every moment of the switch | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L55 |
| UC-MIGR-04/AC1 | Operator can read the way back before switching | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L65 |
| UC-MIGR-04/AC2 | Operator can abandon the move with nothing lost when the finish line is not met | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L66 |
| UC-MIGR-04/AC3 | Operator can see a dated finish line — "migration complete", with how long the old copy is kept — when the move ends | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L67 |
| UC-MIGR-04/AC4 | Operator can see the old system switched off on purpose and its leftovers removed after the finish line | .spec/prds/archive-fulcrum-split/08-uc-migr.md:L68 |
| UC-RETR-01/AC1 | Operator can see subscriptions, feeds, what's-new, morning digest, shop, toolbelt, assimilation, business-report, and audio transcripts stop running in both products | .spec/prds/archive-fulcrum-split/09-uc-retr.md:L24 |
| UC-RETR-01/AC2 | System can run no retired workload as part of Fulcrum | .spec/prds/archive-fulcrum-split/09-uc-retr.md:L25 |
| UC-RETR-01/AC3 | Operator can see the retired workloads' scheduled jobs and mission templates removed, with the misbehaving janitor jobs stopped | .spec/prds/archive-fulcrum-split/09-uc-retr.md:L26 |
| UC-RETR-02/AC1 | Terminal agent can still call every surviving archive tool by the same name at the archive's door | .spec/prds/archive-fulcrum-split/09-uc-retr.md:L36 |
| UC-RETR-02/AC2 | Terminal agent can get a stated answer naming where a tool went when a tool moves | .spec/prds/archive-fulcrum-split/09-uc-retr.md:L37 |
| UC-RETR-02/AC3 | Terminal agent can get a stated answer that a tool is retired and will not return when it is gone, never a bare unknown-tool error | .spec/prds/archive-fulcrum-split/09-uc-retr.md:L38 |
| UC-RETR-03/AC1 | Operator can see the phone app stop syncing on purpose at cutover | .spec/prds/archive-fulcrum-split/09-uc-retr.md:L48 |
| UC-RETR-03/AC2 | Operator can replay the mobile key and see it refused by name, with the freeze date in the answer | .spec/prds/archive-fulcrum-split/09-uc-retr.md:L49 |
| UC-RETR-03/AC3 | System can serve every archive capability with the mobile sync path switched off, so nothing depends on it | .spec/prds/archive-fulcrum-split/09-uc-retr.md:L50 |
