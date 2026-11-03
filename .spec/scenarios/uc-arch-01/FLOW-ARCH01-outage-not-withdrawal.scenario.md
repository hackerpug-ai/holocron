---
flow_id: FLOW-ARCH01-outage-not-withdrawal
service: web
feature: UC-ARCH-01
priority: P1
type: error_handling
tier: holdout
scope: task
---

# An outage never reads as withdrawn and never sticks

First open one live link and confirm its document loads, so the reader is known to work. Save the body of a link withdrawn earlier, for comparison. Pick a different live link nobody has opened in the last five minutes. Make the archive briefly unavailable to the public reader, then open that link in a fresh private browser window. The page says to try again shortly. Its text contains no device hostname, no owner name, and no product name, and its body is not the withdrawn page's body. Restore the archive and open the exact same URL, with no query string added. The full document loads with every figure on the first try: the failure page was not kept as the link's answer.
