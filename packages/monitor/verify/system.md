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

Run these commands from `packages/monitor` on Linux with Node 22.24, Bun, Git, tar, util-linux
`flock` and the workspace dependencies installed. The driver needs 3 GiB of available memory
before starting heavy work. Each command prints one JSON object. Exit 0 means the action completed,
1 means it failed and 3 means the driver refused it. Follow the `repair:` lines on stderr.

## Launch

```sh
verify/driver describe
commit=$(git rev-parse HEAD)
verify/driver launch --candidate "$commit"
```

The default candidate is `HEAD`. Launch exports the commit with `git archive`, checks its lockfile
against the installed one and links the installed modules. The export has its own Wrangler registry,
D1 migrations, private state and free loopback ports. The driver replaces the checked-in production
addresses before starting the page, the alert receiver and the scheduled Worker. It keeps
`global_fetch_strictly_public` enabled. The heartbeat recipe needs no archive. Other recipes start
the local archive on demand, issue a read-only key and restart the monitor on the same D1.

Runs live in `~/.local/state/holocron-verify/monitor/<checkout>/run-*/`. Set `MONITOR_VERIFY_ROOT`
to use a different lasting directory outside the repository. Keep it the same across commands.
The owner defaults to the checkout path. When sessions share a checkout or a root, each session
must set its own distinct `MONITOR_VERIFY_OWNER` and keep it for the whole run.
To take over a launch before its first doctor or attachment, use
`verify/driver launch --attach --candidate "$commit"`. A second owner cannot take over a held run.

## Doctor

```sh
verify/driver doctor --candidate "$commit"
```

Run doctor before each drive and again after a failure if the instance is still running. It checks
the commit, the exported source and settings, loopback addresses, recorded processes and their
listening sockets, the page and receiver, the archive if started, and all three monitor tables.
A failure withdraws the previous pass. A later change to HEAD does not change a standing pass.

## Drive

Use one feature per fresh launch so that probe history, incidents and messages start empty.
Repeat launch and doctor before each command below and evidence and cleanup after it.

```sh
verify/driver drive heartbeat
verify/driver drive page-alerts
verify/driver drive door-alerts
verify/driver drive status-command
```

Each firing requests `/cdn-cgi/local/scheduled?cron=…` (fallback `/__scheduled`). The driver waits
for completion and new D1 rows, then reads the receiver separately. The
[status command](features/status-command.md#how-to-get-to-it) runs with `--local`, the monitor's
`--persist-to` folder and only installed names in `--secret-names`. Allow more than two minutes for
the real probe age to cross the freshness limit.

For the fault run, start from cleanup and use the same commit. The patch applies only to the export.

```sh
verify/driver launch --candidate "$commit" --fault refused-alert-is-forgotten
verify/driver doctor --candidate "$commit"
verify/driver drive page-alerts
```

For single steps after doctor, use these commands. Page modes are `ok`, `wrong` and `down`.
Observe also accepts `page`, `status`, `console` and a running `archive`. Add `--dry-run` to
launch, drive, act or cleanup to preview the operation.

```sh
verify/driver act page down
verify/driver act receiver refuse
verify/driver act probe
verify/driver act heartbeat
verify/driver act status --since 30m
verify/driver observe receiver
verify/driver observe rows
verify/driver console
verify/driver settle --timeout 2000
```

## Evidence

`verify/driver evidence` returns the folder and index. Each action records the input, reply,
separate read-back and SHA-256 of its JSON capture. Compare the receiver's refusal and the next
firing against the incident's notification time in both page runs. Recipes collect evidence and
leave judgment to the verifier. The index lists unreachable paths and reasons, including automatic
cron delivery, the real channel, pruning two-week-old heartbeats and the deployed secret list.

## Cleanup

Run `verify/driver cleanup` even after failure. It stops only recorded process groups, removes the
scratch export including the private settings and databases, and checks the surviving index and
capture hashes. It is safe to repeat. The real-instance ownership and refusal test is
`node --test verify/driver.test.mjs`.

## Helpers

The driver imports `helpers/runtime.mjs` for launch, doctor and cleanup, and `helpers/actions.mjs`
for drive and evidence. Run them through the commands above. The two child scripts run as follows,
with paths and ports supplied by the driver.

```sh
# From the export root
node "$verify/helpers/serve.mjs" "$pagePort" "$receiverPort" "$marker"
# From the export's packages/monitor
node "$verify/helpers/worker.mjs" "$work/monitor.log" "$wrangler" dev --local \
  --persist-to "$work/monitor" --ip 127.0.0.1 --port "$monitorPort" --inspector-port 0
```

Here `verify` is this directory, `work` is the export, and `wrangler` is its
`node_modules/.bin/wrangler`. For each Worker, the driver first runs
`"$wrangler" d1 migrations apply DB --local --persist-to "$work/$name"` from the exported package.
It starts the archive with `"$wrangler" dev --local --persist-to "$work/archive" --ip 127.0.0.1 --port "$archivePort" --inspector-port 0`.
With `HOLO_ARCHIVE_PERSIST_TO="$work/archive"` it runs `bin/holo clients issue monitor --scopes archive:read --local`
and `bin/holo clients revoke monitor --local` from the export root. The driver consumes the issuance
reply privately. The monitor reads its settings from a mode-0600 `.dev.vars` file.
