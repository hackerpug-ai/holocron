---
system: monitor
scope: packages/monitor/**
surface: terminal and HTTP
launched_from: packages/monitor
---

# Monitor verification system

**Draft — Stage 5 removes this label.**

The monitor is a small Cloudflare Worker with no address of its own. Each minute it probes the
public page and the archive's door, and it posts to an alert channel when one of them breaks. Once a
day it posts a sign of life. The operator sees it in two places: the alerts, and the status command.
This system drives both.

Draft, pending Stage 4: `verify/driver` does not exist, so none of the verbs below can be run yet.
Each section says what the verb will do once the driver lands.

**One part cannot be driven today.** The status command reads only the deployed monitor on
Cloudflare. It has no way to read a local one. Until the owner approves a local option for it, the
driver must record the status command as not reached. The proposal is in the Stage 4 brief.

## Launch

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver launch`.

It will:

- export the candidate commit to a scratch folder;
- create a private state folder and apply the monitor's D1 migration to it, locally;
- start a page the driver can break, and a receiver that keeps every alert it is sent, both on
  loopback;
- start the archive Worker from the same commit, locally, as the door to be probed, and issue it a
  read-only key;
- start the monitor under local `wrangler dev` on a free port, with the page address, alert address
  and door key supplied from a private file, and `DOOR_PROBE_URL` set to the local door;
- record every process it starts, and refuse to join an instance it did not start unless given
  `--attach`.

The checked-in `DOOR_PROBE_URL` names the production door. A launch that does not replace it is a
failed launch.

## Doctor

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver doctor`.

It will check, without changing anything, that the recorded processes are the ones answering, that
the running build came from the candidate commit, that the page, the receiver and the door all
answer, that the monitor's tables exist, and that every configured address is on loopback. Each
failed check prints a `repair:` line.

## Drive

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver drive`, followed by a feature id from [`features/README.md`](features/README.md).

It will change the condition of the page or the door, then ask the local runtime to fire the
monitor's own schedule once. Local `wrangler dev` does not fire schedules by itself; it offers a
path that delivers a scheduled event to the Worker's real handler. Each firing stands for one
minute. The driver waits for the new probe rows, never for a fixed time.

## Evidence

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver evidence`.

It will return the evidence folder and its index. For each action the index holds the condition that
was set and the schedule that was fired, the messages the receiver kept, the rows read back from the
local database, and the SHA-256 of each capture. Paths that could not be reached are listed with the
reason. Two always are in a local run: Cloudflare firing the schedule by itself, and delivery to the
owner's real alert channel.

## Cleanup

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver cleanup`.

It will stop only the processes `launch` recorded, remove the private state and settings files,
leave the evidence folder in place, and check that every capture still matches its recorded hash. It
runs after a failure too.

## Helpers

No helpers exist yet. Stage 4 is expected to add the breakable page and the alert receiver.
