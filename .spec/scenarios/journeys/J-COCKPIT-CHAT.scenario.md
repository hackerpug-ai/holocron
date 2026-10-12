---
flow_id: J-COCKPIT-CHAT
service: web
feature: J-COCKPIT-CHAT
priority: P0
type: happy_path
tier: visible
scope: journey
covers_ucs: [UC-RSCH-01]
---

# Ask the cockpit's agent about the archive

Archive chat uses the Anthropic provider and dispatches the real tool. A canned reply does not pass. A research request enqueues for the hive and shows waiting-for-Fulcrum with the last receipt time when home is off.
