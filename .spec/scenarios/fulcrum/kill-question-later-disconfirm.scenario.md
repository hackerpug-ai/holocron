---
flow_id: FLOW-FULCRUM-KILL-QUESTION-LATER-DISCONFIRM
feature: UC-LIS-03
covers_ucs: [UC-LIS-03]
type: boundary
tier: visible
scope: task
---
# Kill-question later yields an admitted disconfirm

Queue a kill-question during one cycle, then run a later cycle that retrieves against it and admits the disconfirming claim. The reported rate uses the same denominator floor as CHALLENGE gate-pass, and the later signal stays tied to the queued question.
