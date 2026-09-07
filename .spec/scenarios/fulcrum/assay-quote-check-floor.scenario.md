---
flow_id: FLOW-FULCRUM-ASSAY-QUOTE-CHECK-FLOOR
feature: UC-LIS-03
covers_ucs: [UC-LIS-03]
type: edge_case
tier: visible
scope: task
---
# ASSAY quality: quote-check pass rate with a denominator floor

Measure ASSAY as verified-quote claims divided by extracted claims over a held-out source pack with at least 5 distinct sources and at least 20 claim attempts. If the denominator is below 20, the result is `insufficient_n`, not a pass rate.
