---
flow_id: FLOW-HIVE04-clock-skew
service: web
feature: UC-HIVE-04
priority: P2
type: boundary
tier: holdout
scope: task
---

# The cockpit keeps the archive's time, whatever the host's clock says

Set the hive host's clock ten minutes fast, let the hive check in once, and note the receipt time of that check-in from the archive's own request record. The cockpit's last-heard-from time equals that receipt time to within a few seconds: not the host's fast time, and never in the future. The elapsed duration never reads negative. Then set the host's clock ten minutes slow and repeat. The shown time is still the archive's receipt time, not ten minutes in the past.
