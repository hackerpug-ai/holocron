---
flow_id: FLOW-RETR03-frozen-app-cannot-write
service: mcp-door
feature: UC-RETR-03
priority: P1
type: security
tier: holdout
scope: task
---

# The deprecated mobile key cannot write, and the app changes nothing

Snapshot the archive: document count, file count, share tokens, and a checksum of one chosen document. After cutover, send the retired mobile key to the archive door with store_document for a new uniquely titled note, with update_document on the chosen document, and with hybrid_search. Each is refused with KEY_UNKNOWN, naming the mobile key and its deprecation date; none times out or succeeds. Then, on a phone with the old app still installed, try to save a note in the app. Whatever the app shows, it is not expected to show a retirement message. The snapshot afterward is identical, and the note's title is not findable. Control, after that comparison: a save and an edit from the browser cockpit still succeed.
