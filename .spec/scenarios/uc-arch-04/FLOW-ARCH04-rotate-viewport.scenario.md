---
flow_id: FLOW-ARCH04-rotate-viewport
service: web
feature: UC-ARCH-04
priority: P2
type: boundary
tier: holdout
scope: task
---

# Rotation causes no sideways scroll and no overlap

Open a migrated document with figures at 390 by 844 pixels, scroll to its third heading, then switch the viewport to 844 by 390. At both sizes the page has no horizontal scroll (its scroll width is no greater than its client width), every figure is no wider than the viewport, and no figure overlaps a paragraph or another figure. Rotate back and the same checks hold.
