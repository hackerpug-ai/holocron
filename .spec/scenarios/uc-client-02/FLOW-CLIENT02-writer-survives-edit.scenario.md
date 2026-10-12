---
flow_id: FLOW-CLIENT02-writer-survives-edit
service: web
feature: UC-CLIENT-02
priority: P2
type: boundary
tier: holdout
scope: task
---

# Editing does not rewrite history

Client A wrote the document; client B edits it afterwards. The writer still reads A — the writer records creation, not last touch, and the rule is visible in the UI wording.
