---
flow_id: FLOW-ARCH05-slow-degrade-named
service: archive-worker
feature: UC-ARCH-05
priority: P2
type: boundary
tier: holdout
scope: task
---

# A page that hangs counts as down

Right after a successful scheduled probe, make the public share page accept connections but never send a response, while the agent door stays healthy. Do not fire the cron by hand. After two consecutive failed probes, the watch sends a pages alert inside the five-minute receipt bound, and that alert does not blame the agent door. Restore the page. The next probes succeed, and no further alert follows.
