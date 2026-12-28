---
sprint_id: oc-updates-and-trouble
source_outcome: oc-updates-and-trouble
source_state: .spec/state.json
planned_from_source_sha: 7edfb382138fd88487f868f4868adb9fc42c1275e9ed9872e5309e281f694f6b
source_revision: 3161
planned_at: 2026-12-27T06:59:03Z
base_branch: main
x-implementation-protocol: kb-implementation/v1
---

# Sprint: Ship updates without readers noticing, and hear about trouble

> Rendered from this outcome's task records by `outcome_state.py export-sprint`. Do not edit by hand: change the
> plan with `/kb-outcome-tasks-plan` and render again.

## Overview

**Question:** Can the operator ship an update to the agent door or the public pages without a reader's link failing once, and be told within five minutes when the public pages or the agent door break?

### Outcome Acceptance Criteria (`UC-ARCH-05`)

Each product updates on its own with the previous version kept serving, and a health watch probes from outside so trouble is minutes old, not days. Covers FR-30 and FR-31.

- **AC-2:** Operator can see the previous version keep serving when an archive update fails
- **AC-3:** Operator can be told within minutes, by a health watch probing from outside, when the public pages or the agent door stop serving correctly
- **AC-4:** Operator can be told within minutes when the public pages serve wrong content while still answering successfully

### In Scope

- The promotion gates for the archive Worker and the website Worker: a candidate judged on its own address by a real MCP client before it takes traffic, gradual promotion with the door contract checked after each step, one-command rollback, and forward-only migrations
- The content-aware share-link poller at a chosen interval and the production canary page with its content marker, removable and restorable
- holocron-monitor as its own Worker with its own database and crons: per-minute page and door probes, wrong-content and door-only alerts inside the five-minute receipt bound, a daily sign of life, and a run-scoped real-Worker stack for drills

### Out of Scope

- Proving the pages-down alert by stopping the production origin — Proven on a throwaway copy of the pages with a real monitor, cron and receiver; production is only broken in ways that harm no reader (the owner's choice recorded in the sprint).
- UC-ARCH-05 AC-1, "Operator can update Fulcrum while a share link keeps opening during and after the update": the drill's Fulcrum legs — `holo hive stop`, `scripts/hive-release.sh` and `holo hive start` on `inference1` while the share link is polled, the check that they create no deployment of the archive or public pages' Worker, and the same leg in the J-OPERATE rehearsal. — The owner removed Fulcrum work from the open outcomes on 2026-12-09 and answered for this outcome "Cut hive steps, keep it"; its hive dependency, oc-hive-on-inference1, is parked. HUPD-001's landed code stays as history; no open gate exercises it until Fulcrum returns.

## Tasks

| ID | Title | Agent | Points | Wave |
|---|---|---|---|---|
| RDR-004 | [Point the website promotion and canary commands at Doppler, and stop their proofs reading .env](TASK-RDR-004.md) | nextjs-implementer | 2 | A |
| MST-001 | [Report the monitor as silent when its daily sign of life has never come](TASK-MST-001.md) | cloudflare-workers-implementer | 2 | A |
| DPL-001 | [Take the promotion keys from Doppler and leave no ungated deploy command in the archive package](TASK-DPL-001.md) | cloudflare-workers-implementer | 3 | B |
| DRL-001 | [Rehearse the whole update-and-trouble drill on throwaway Workers with no Fulcrum host in it](TASK-DRL-001.md) | cloudflare-workers-implementer | 3 | C |

## Dependencies

- **RDR-004** depends on: none
- **MST-001** depends on: none
- **DPL-001** depends on: RDR-004, MST-001
- **DRL-001** depends on: DPL-001, MST-001

## Product verification

Independent verification plans journeys after landing. Preserve all owner restrictions in the source plan.

## Task Detail Files

- [TASK-RDR-004.md](TASK-RDR-004.md)
- [TASK-MST-001.md](TASK-MST-001.md)
- [TASK-DPL-001.md](TASK-DPL-001.md)
- [TASK-DRL-001.md](TASK-DRL-001.md)
