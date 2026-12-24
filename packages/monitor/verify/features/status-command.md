---
feature: status-command
recipe: recipes/status-command.mjs
entry_points:
  - scripts/status.mjs
  - package.json
use_cases:
  - UC-ARCH-05
---

# Ask whether the monitor is alive

The operator runs one command and learns whether the watch is working, silent, or not set up.

## Sub-features

- The state of the page and the door at the last probe.
- The time of the last probe and the last heartbeat.
- The verdict line and the command's exit code.
- A count of probes over a chosen period (`--since`).
- The names of settings that are missing.
- An unknown option, or a period it cannot read.

## How to get to it

From `packages/monitor`, point the command at the same state folder used for the local migration
and the monitor. For a run with all three secrets installed, use

```sh
node scripts/status.mjs --local --persist-to "$state" \
  --secret-names ALERT_WEBHOOK_URL,CANARY_URL,DOOR_PROBE_KEY
```

Pass only the names installed for this run. Omit any missing name and never pass values.
If none is installed, pass `,`.
`--local` requires both options and skips the deployed Worker's secret list. Use `--since 30m`
for a window count. `--database` selects the D1 database and `--worker` selects a deployed Worker.

## Driving it

1. Launch the monitor and run the command before anything has been probed.
2. Fire the probe schedule and run the command again. Capture its output and exit code.
3. Break the page, fire the schedule, and run the command with `--since`.
4. Leave the monitor idle until its last probe is older than the script's freshness limit, watching
   the age the command itself reports. Then run it again.
5. Launch a monitor with the page address missing, fire the schedule, and run the command.
6. Compare each output with the rows read directly from the local database.

## Gotchas

- Run as it is, the command contacts Cloudflare and reads the production monitor. The driver must
  never start it without the local option.
- A failure to read the database is printed as a silent monitor. Capture the error output too, or a
  broken read looks like a stopped watch.
- A monitor without a door key can still be a working monitor, because it still watches the page.
  The door line shows the gap.
- The age of the last probe comes from this machine's clock.
