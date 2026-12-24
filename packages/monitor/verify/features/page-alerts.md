---
feature: page-alerts
recipe: recipes/page-alerts.mjs
entry_points:
  - src/index.ts
  - src/targets.ts
  - src/probe.ts
  - src/incident.ts
  - src/alert.ts
use_cases:
  - UC-ARCH-05
---

# Be told when the public page breaks

The operator gets a message when the public page stops serving or serves the wrong thing, and
another when it works again.

## Sub-features

- The page stops answering properly.
- The page answers normally with the wrong content.
- The page fails once and then recovers.
- The page stays broken over many probes.
- The page recovers after an alert.
- The alert channel refuses a message.

## How to get to it

The monitor probes the address in `CANARY_URL` and looks for the text in `CANARY_MARKER`. Alerts go
to the address in `ALERT_WEBHOOK_URL`. In a local run, both addresses belong to the driver's own page
and receiver. A probe happens when the schedule `* * * * *` is fired.

## Driving it

1. With the page serving, fire the schedule once. Read the receiver's messages and the newest
   `probe_results` rows.
2. Break the page. Fire the schedule once and read both again. Fire it a second time and read both
   again.
3. Fire it several more times with the page still broken, and read the receiver.
4. Repair the page, fire once, and read the receiver and the `incidents` row.
5. Repeat steps 1 to 4 with a page that answers normally but lacks the marker text.
6. Break the page for one firing only, then repair it and fire again.
7. Break the page while the receiver refuses its next message. Keep firing, and read the receiver's
   record of refused and accepted messages next to the `incidents` row.

Read the messages from the receiver and the rows from the database as two separate calls. The
monitor's own log line is not a read-back.

## Gotchas

- The failure count lives in the database, not in memory. A state folder left over from another run
  changes when an alert is sent.
- One firing probes both the page and the door. Leave the door healthy here, or its alerts mix with
  the page's.
- The page and the receiver must be separate addresses, so that breaking one does not break the
  other.
- The page address is treated as a secret. It should not appear in a message; the host name does.
- The monitor sets the `global_fetch_strictly_public` flag. Whether local workerd still reaches a
  loopback address with that flag must be checked first in Stage 4.
- A firing returns before its work is finished. Wait for the new rows.
