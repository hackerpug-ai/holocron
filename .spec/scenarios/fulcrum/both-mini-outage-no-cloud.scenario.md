---
flow_id: FLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD
feature: UC-LIS-05
covers_ucs: [UC-LIS-05]
type: error_handling
tier: visible
scope: journey
---
# Both minis down, cloud fallback disabled: explicit reduced/skipped state, zero cloud requests

Stop oMLX on both minis while cloud fallback is disabled, allow one cycle, then restore both.
The brief reports an explicit reduced or skipped state and the literal `Cloud fallback: disabled`,
with zero cloud requests and no cross-role substitution in captured traffic. No network-setting
changes of any kind.
