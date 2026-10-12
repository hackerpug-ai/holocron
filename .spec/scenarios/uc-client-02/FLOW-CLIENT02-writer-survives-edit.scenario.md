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

Client A creates the document. The payload names a different writer. Client B then edits, shares, and withdraws. Read, list, and the writer filter still show A. The forged creation identity is ignored. Sharing and withdrawal do not replace A.
