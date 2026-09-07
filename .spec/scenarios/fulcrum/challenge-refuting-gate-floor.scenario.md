---
flow_id: FLOW-FULCRUM-CHALLENGE-REFUTING-GATE-FLOOR
feature: UC-LIS-03
covers_ucs: [UC-LIS-03]
type: edge_case
tier: visible
scope: task
---
# CHALLENGE quality: refuting-claim gate-pass rate with a denominator floor

Measure CHALLENGE as gate-passing refuters divided by refuter attempts, with at least 10 attempts before a score is accepted. If the denominator is below 10, the result is `insufficient_n`, not 100%.
