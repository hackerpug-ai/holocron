---
flow_id: J-OPERATE
service: archive-worker
feature: J-OPERATE
priority: P0
type: happy_path
tier: visible
scope: journey
covers_ucs: [UC-ARCH-05]
---

# Keep a share link open through a refused update and two incidents

On throwaway Cloudflare Workers, a reader opens the canary page every ten seconds
and checks its marker. All 60 or more samples must return HTTP 200. The monitor
probes the page and the archive door on its own schedule.

1. The archive refuses an update with a blank public address. The same version
   still serves all traffic and answers an MCP client. The next scheduled probes
   of both targets succeed and the operator receives no message.
2. The page serves the wrong content with HTTP 200. The reader detects the
   missing marker only during this incident. The operator receives one
   `holocron: WRONG CONTENT` alert, then one `holocron: RECOVERED` after the
   marker returns.
3. A door-only failure leaves the page serving its marker. The operator receives
   one `holocron: DOOR` alert, then one `holocron: RECOVERED` after rollback.

Each alert reaches the receiver within five minutes of the break. Its ledger
contains exactly those four messages in order. A separate control takes the
throwaway page down for 30 seconds and confirms the reader records HTTP 503.
