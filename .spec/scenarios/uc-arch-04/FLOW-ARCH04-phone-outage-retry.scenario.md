---
flow_id: FLOW-ARCH04-phone-outage-retry
service: web
feature: UC-ARCH-04
priority: P1
type: error_handling
tier: holdout
scope: task
---

# An outage on the phone is one banner and a working Retry

In a 390-pixel-wide phone browser, signed into the cockpit with the Library loaded, make the archive briefly unavailable and tap a document in the list. The plain archive-failure banner appears with a Retry control. The page's scroll width is no greater than its client width, the banner names no device, and nothing offers to open the app. The operator is still signed in. Restore the archive and tap Retry: the document opens with its figures, with no new sign-in.
