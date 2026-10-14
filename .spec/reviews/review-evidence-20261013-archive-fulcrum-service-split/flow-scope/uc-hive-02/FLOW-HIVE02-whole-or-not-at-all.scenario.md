---
flow_id: FLOW-HIVE02-whole-or-not-at-all
service: archive-worker
feature: UC-HIVE-02
priority: P0
type: boundary
tier: visible
scope: task
---

# Interrupted delivery leaves nothing visible

On disposable R2 and D1, refuse after a partial upload, and separately fail the D1 batch after the upload. Poll the Library and the reader the whole time. Nothing is visible. Orphan figures stay invisible. A same-id retry then lands exactly one document, with the expected source rows and the original figure bytes.
