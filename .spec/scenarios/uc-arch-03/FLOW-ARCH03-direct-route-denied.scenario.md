---
flow_id: FLOW-ARCH03-direct-route-denied
service: archive-worker
feature: UC-ARCH-03
priority: P1
type: security
tier: holdout
scope: task
---

# Private routes refuse anonymous callers but serve a signed-in one

Pick one private figure asset path and one Mastra path on the public host. Request each with no cookie and no key. Both are refused. Neither response contains document text or any figure bytes, and the archive's request records show no document or file read for either request. Control: request the same figure asset path with a valid signed-in browser session. It returns the exact stored figure bytes, which shows the anonymous refusal is a deliberate denial and not an outage.
