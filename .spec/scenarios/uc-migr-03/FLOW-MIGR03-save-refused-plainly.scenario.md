---
flow_id: FLOW-MIGR03-save-refused-plainly
service: mcp-door
feature: UC-MIGR-03
priority: P0
type: error_handling
tier: visible
scope: task
---

# A save during the switch gets the plain moving refusal

A terminal agent saves mid-switch. It receives a plain refusal saying the archive is moving and to try later — an explicit no, so the document is never lost to a silent timeout.
