---
flow_id: FLOW-MIGR01-share-links-carried
service: migration
feature: UC-MIGR-01
priority: P0
type: happy_path
tier: visible
scope: task
---

# Share links keep their identity through the copy

After the rehearsal copy, parity compares each source and destination link by token, document ID, and live state. All five fixture links match, including the four live links.

On the rehearsal archive, change a token, turn a live link private, point a token at another document, remove a link, or add a destination-only token. Parity identifies each difference by document ID and change type, shows only a shortened token, and holds the move as not done. Restoring the destination links makes all five match again.
