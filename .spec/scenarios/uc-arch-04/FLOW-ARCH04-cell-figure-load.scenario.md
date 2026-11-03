---
flow_id: FLOW-ARCH04-cell-figure-load
service: web
feature: UC-ARCH-04
priority: P1
type: happy_path
tier: holdout
scope: task
---

# Every figure of a many-figure document decodes over a throttled cellular link

Pick a migrated document with at least eight figures. Open it in a phone-width browser over a throttled cellular profile (about 1.5 Mbit/s and 150 ms of latency) with the home machines off. When the page has finished loading, the number of figure images equals the document's stored figure count. Each image has a non-zero natural width and was answered with 200 and a content length equal to the stored object's size. No placeholder or broken-image element is present, and no loading indicator remains.
