---
flow_id: FLOW-FULCRUM-SINGLE-MINI-OUTAGE
feature: UC-LIS-04
covers_ucs: [UC-LIS-04]
type: boundary
tier: visible
scope: journey
---
# One-mini outage: roles unchanged, router-truthful backend, restore returns health

Stop oMLX on inference1 only, allow one cycle, then restore it. The brief keeps every requested
role unchanged, names inference2 as serving backend from router-truthful headers, and later
records inference1 healthy after restore. No Wi-Fi/interface/host network changes.
