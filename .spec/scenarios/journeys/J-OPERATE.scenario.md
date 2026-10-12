---
flow_id: J-OPERATE
service: archive-worker
feature: J-OPERATE
priority: P0
type: happy_path
tier: visible
scope: journey
covers_ucs: [UC-ARCH-05]
---

# Update one product without breaking the other

A Fulcrum update never touches public pages. A failed archive deploy leaves the previous version serving. The monitor probes on its cadence and tells the operator within the five-minute receipt bound, including a wrong-content response and an MCP-only failure.
