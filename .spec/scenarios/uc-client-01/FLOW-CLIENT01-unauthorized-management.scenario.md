---
flow_id: FLOW-CLIENT01-unauthorized-management
service: cli
feature: UC-CLIENT-01
priority: P0
type: security
tier: holdout
scope: task
---

# Ordinary clients cannot manage client rows

With the operator CLI authorized by a Cloudflare account, issue a client. Repeat the same management calls with no credential, with a read-only archive key, and with the Fulcrum key. Only the account-authorized CLI changes a client row. The other callers change none.
