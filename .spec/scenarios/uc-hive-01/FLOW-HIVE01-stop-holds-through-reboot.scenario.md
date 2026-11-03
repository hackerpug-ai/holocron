---
flow_id: FLOW-HIVE01-stop-holds-through-reboot
service: fulcrum
feature: UC-HIVE-01
priority: P0
type: boundary
tier: holdout
scope: task
---

# A stopped hive stays stopped through a reboot

With the hive running on its host, watch the cockpit's last-heard-from time move forward, so the hive is known to be checking in. Run holo hive stop on the operator machine, then reboot the host. Once the host is back, the router answers role checks for divergent, convergent, and embed, but no hive process runs. A research request left at the door stays queued, and the cockpit's last-heard-from time does not move, turning to disconnected after the threshold. Kill the router process: it comes back by itself. Run holo hive start: the hive checks in and collects the queued request, with no other manual step.
