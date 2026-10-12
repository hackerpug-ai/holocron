---
flow_id: FLOW-ARCH01-preview-card
service: web
feature: UC-ARCH-01
priority: P1
type: happy_path
tier: visible
scope: task
---

# Preview card unchanged before opening

In a fresh iMessage conversation, paste the migrated link and look at the card before opening it. Compare that card with the pre-migration card for the same token. Title, description, and preview image bytes match. Fetching metadata is not a substitute. A changed image at the same URL fails this check.
