---
flow_id: FLOW-CLIENT01-issue-secret-once
service: cli
feature: UC-CLIENT-01
priority: P0
type: happy_path
tier: visible
scope: task
---

# Issued secret shown exactly once

Issue a key named for a purpose (e.g. tablet-reader, read-only). The secret appears once in the command output; listing clients afterwards shows the name and a masked hint, never the secret again.
