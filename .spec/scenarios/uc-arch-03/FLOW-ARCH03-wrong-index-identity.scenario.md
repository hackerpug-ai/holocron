---
flow_id: FLOW-ARCH03-wrong-index-identity
service: archive-worker
feature: UC-ARCH-03
priority: P0
type: boundary
tier: holdout
scope: task
---

# Right vector count, wrong passage ids: rejected

Build a test index over a ten-document corpus with exactly the right number of vectors, but give three passages ids that the corpus does not expect. The totals match exactly. The completeness check fails this index, and a known-answer meaning search for a document whose ids were swapped does not return it from this index. Control: the correctly built index over the same corpus passes completeness and returns that document.
