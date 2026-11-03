---
flow_id: FLOW-MIGR01-dimension-pinned
service: migration
feature: UC-MIGR-01
priority: P0
type: boundary
tier: holdout
scope: task
---

# The pin predates the index, and every live vector matches it

Read the provider pin record and the vector index's creation record: the pin was recorded before the index was created. Sample two hundred vectors from the live index by random passage id. Every one has the pinned length and the pinned embedding space. The index's total vector count equals the passage count. Attempt to write one vector of a different length into the live index: it is refused, and the total vector count is unchanged.
