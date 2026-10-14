---
flow_id: FLOW-ARCH02-stale-tab-across-deploy
service: web
feature: UC-ARCH-02
priority: P2
type: edge_case
tier: holdout
scope: task
---

# Tab left open across a deploy never shows device states

Leave a cockpit tab open across an archive deploy, then interact with it. It either keeps working or shows the one plain archive-failure state — never a tunnel error, device-sleep page, or raw stack.
