---
feature: heartbeat
recipe: recipes/heartbeat.mjs
entry_points:
  - src/index.ts
  - src/heartbeat.ts
  - src/alert.ts
  - migrations
use_cases:
  - UC-ARCH-05
---

# Get a daily sign of life

Once a day the monitor writes down that it ran, and tells the operator so. A day without that message
is itself a warning.

## Sub-features

- The daily message on the alert channel.
- The stored heartbeat, with its counts for the last day and the interval it promises.
- A heartbeat while the alert channel refuses messages.
- Removal of old heartbeats.

## How to get to it

The heartbeat runs when the schedule named in `HEARTBEAT_CRON` fires. The message goes to the same
channel as the alerts. The stored heartbeat is a row in the `heartbeats` table.

## Driving it

1. Fire the probe schedule a few times, with the page serving in some and broken in others, so there
   is something to count.
2. Fire the heartbeat schedule once, using the exact text of `HEARTBEAT_CRON`.
3. Read the message from the receiver.
4. In a separate call, read the newest `heartbeats` row from the local database. Compare its counts
   and interval with the message, and with a count of the `probe_results` rows.
5. Make the receiver refuse the next message, fire the heartbeat again, and read both again.

## Gotchas

- The Worker compares the fired schedule with `HEARTBEAT_CRON` as text. Any difference, even in
  spacing, does nothing except write a log line.
- The heartbeat interval is stored in seconds and configured in minutes.
- Removal of old heartbeats needs rows two weeks old. A local run cannot make them through the
  product, and the driver must not insert them. Record that case as not reached.
- Firing the schedule by hand proves what the monitor does when it fires. It does not prove that
  Cloudflare fires it every day.
