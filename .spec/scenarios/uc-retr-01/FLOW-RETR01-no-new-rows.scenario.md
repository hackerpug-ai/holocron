---
flow_id: FLOW-RETR01-no-new-rows
service: archive-worker
feature: UC-RETR-01
priority: P1
type: boundary
tier: holdout
scope: task
---

# Retired tables exist nowhere new and grow nowhere old, while live writes still flow

In the archive's D1 database and in the hive's Postgres, no subscription, feed_items, whats_new, or shop table exists at all. On the old device database, which stays whole through the rollback window, record the row count of every subscription, feed_items, whats_new, and shop table, plus the count of its documents table, which must be readable and non-zero. Wait at least as long as the longest interval those workloads used to run on, restarting both products once in that window. Every retired table on the device has gained exactly zero rows. Control: save one document through the archive door; the archive's document count rises by exactly one, which shows writes are flowing and the counting works.
