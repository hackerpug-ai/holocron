---
flow_id: FLOW-ARCH05-broken-deploy-previous-serves
service: archive-worker
feature: UC-ARCH-05
priority: P0
type: edge_case
tier: visible
scope: task
---

# Failed archive deploy keeps the previous version serving

Deploy a deliberately broken archive version. The deploy fails or is rejected and the previous version keeps serving readers; a screenshot mid-incident shows a working share page.
