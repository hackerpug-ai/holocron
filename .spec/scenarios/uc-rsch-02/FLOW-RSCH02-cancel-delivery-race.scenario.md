---
flow_id: FLOW-RSCH02-cancel-delivery-race
service: mcp-door
feature: UC-RSCH-02
priority: P1
type: boundary
tier: holdout
scope: task
---

# Cancel racing the delivery lands on exactly one outcome

Issue the cancel in the same second the run finishes delivering. Document visibility, the delivery confirmation, and the request's terminal transition commit together. The outcome is exactly one of cancelled-before-delivery (nothing landed) or already-delivered naming the document. Never both, and never neither.
