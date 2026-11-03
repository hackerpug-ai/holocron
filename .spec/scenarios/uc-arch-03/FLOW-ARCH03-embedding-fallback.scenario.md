---
flow_id: FLOW-ARCH03-embedding-fallback
service: archive-worker
feature: UC-ARCH-03
priority: P1
type: edge_case
tier: holdout
scope: task
---

# Saves during a provider outage never write vectors into the live index

Make the primary embedding provider return errors, then save three new documents. Each save answers with a pending embedding status, and all three are listed in the Library. The live index's vector count and its set of passage ids are unchanged from before the saves, and no vector in it comes from the fallback provider. Only then run the scripted fallback. The new index holds the whole corpus plus the three new documents, and it is promoted only after parity passes. Afterward, a meaning search for one of the three new documents finds it.
