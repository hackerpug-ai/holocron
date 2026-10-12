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

A Fulcrum update never touches public pages; a failed archive deploy leaves the previous version serving; the monitor tells the operator within minutes.
