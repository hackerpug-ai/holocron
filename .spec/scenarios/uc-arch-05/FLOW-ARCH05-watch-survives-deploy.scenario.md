---
flow_id: FLOW-ARCH05-watch-survives-deploy
service: archive-worker
feature: UC-ARCH-05
priority: P1
type: boundary
tier: holdout
scope: task
---

# Archive deploys never touch the watch

Note the health watch's deployed version. Run one archive deploy that fails and one that succeeds. After each, the watch's deployed version is the same one noted at the start. Then make the public pages fail outside the deploy pipeline, without firing the watch by hand. An alert arrives inside the five-minute receipt bound after two consecutive failed probes, which shows the watch kept probing across both deploys.
