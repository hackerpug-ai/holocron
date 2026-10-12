---
flow_id: J-RESEARCH-START
service: mcp-door
feature: J-RESEARCH-START
priority: P0
type: happy_path
tier: visible
scope: journey
covers_ucs: [UC-RSCH-01, UC-RSCH-02]
---

# Start a research run

deep_research returns immediately with the hive state. Progress and cancel travel the same door. A queued cancel is terminal immediately. A running cancel stays cancel_requested until the hive acknowledges stopping. Delivered results land in the Library. The hive run that collects the request completes on the real fleet.
