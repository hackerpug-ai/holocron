---
feature: door-alerts
recipe: recipes/door-alerts.mjs
entry_points:
  - src/index.ts
  - src/targets.ts
  - src/door-probe.ts
  - src/incident.ts
  - src/alert.ts
use_cases:
  - UC-ARCH-05
---

# Be told when the agent door breaks

The operator gets a message that names the door, not the page, when agents can no longer use the
archive.

## Sub-features

- The door stops answering.
- The door refuses the monitor's key.
- The door breaks while the page keeps working.
- The door and the page break together.
- The door recovers.
- The monitor has no door key at all.

## How to get to it

The monitor opens a real MCP session at `DOOR_PROBE_URL` with the key in `DOOR_PROBE_KEY` and asks
for the tool list. In a local run the door is the archive Worker from the same commit, and the key is
issued with `bin/holo clients issue … --scopes archive:read --local`.

## Driving it

1. With the door healthy, fire the schedule once. Read the newest `probe_results` row for the door
   and the receiver's messages.
2. Revoke the monitor's key with `bin/holo clients revoke … --local`. Fire the schedule twice,
   reading the rows and the receiver after each firing.
3. Restart the monitor with a newly issued key, fire once, and read the receiver.
4. Stop the archive process, fire twice, and read the receiver. Start it again and fire once.
5. Break the page and the door together. Fire twice, and read every message and both targets' rows.
6. Start the monitor without a door key, fire once, and read the row and the receiver.

## Gotchas

- The checked-in `DOOR_PROBE_URL` is the production door. Replace it at launch.
- `bin/holo clients` acts on production unless it is given `--local`.
- The probe checks the server's name as well as its answer, so a simple web server cannot stand in
  for the door.
- A door that hangs takes up to the probe's time limit, which is longer for the door than for the
  page.
- The key must not appear in a message, a row or a log. Search every capture for it before keeping
  the capture.
- Several Workers run at once for this feature. On a small machine, start them one after another.
