---
flow_id: FLOW-RETR01-no-new-rows
service: archive-worker
feature: UC-RETR-01
priority: P1
type: boundary
tier: holdout
scope: task
---

# Retired tables grow zero rows in 72 hours

Seventy-two hours after retirement, feed_items, subscription_content, whats_new_reports, and shop_sessions have gained exactly zero rows.
