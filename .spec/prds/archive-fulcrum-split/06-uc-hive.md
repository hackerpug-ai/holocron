---
stability: FEATURE_SPEC
last_validated: 2026-11-02
prd_version: 2.0.0
functional_group: HIVE
---

# Use Cases: Fulcrum Split-Out and Delivery (HIVE)

| ID | Title | Description |
|----|-------|-------------|
| UC-HIVE-01 | Fulcrum runs on the owner's machines, on its own | Its own product: finishes research with the archive unreachable, initiates every exchange itself, and runs on a host that configuration names. |
| UC-HIVE-02 | Deliver finished research whole | One all-or-nothing delivery through the same client door a terminal agent uses. |
| UC-HIVE-03 | Retry, wait, never duplicate, never lose | Finished work survives an unreachable archive; retries never double; refusals name their reason. |
| UC-HIVE-04 | See the hive's state at a glance | Last-heard-from wording in the cockpit; live truth via the CLI on the machines. |

---

## UC-HIVE-01: Fulcrum runs on the owner's machines, on its own

Fulcrum is its own product: it finishes research with the archive unreachable, starts every exchange itself, and is started and stopped with `holo hive start` and `holo hive stop` without touching the archive. Finished research commits locally with its outbox entry. The hive, its database, and its model router run together on one host, `inference1` for now, and neither the laptop nor the holocron device is in its path. Which machine is the host, and which machines serve its models, is configuration. The rules are in [Planning defaults](./11-technical-requirements/00-planning-defaults.md). Covers FR-16.

**Acceptance Criteria**

- ☐ Fulcrum can complete a research run with the archive unreachable, needing the archive only for the final delivery
- ☐ Fulcrum can initiate every exchange itself, with the archive never reaching into the owner's machines
- ☐ Operator can start, stop, and update Fulcrum without changing anything in the archive
- ☐ Fulcrum can complete a research run with the laptop and the holocron device out of its path, using only the router on its host and the machines in that router's pool
- ☐ Operator can move Fulcrum to another fleet machine by changing configuration alone, with waiting deliveries and the research trail intact
- ☐ Operator can add a machine to the fleet by changing configuration alone, with no Fulcrum code or configuration change

---

## UC-HIVE-02: Deliver finished research whole

Fulcrum pushes a finished document with its sources and figures through the same client door a terminal agent uses, and the delivery lands whole or not at all. Covers FR-11's door, FR-12, FR-13.

**Acceptance Criteria**

- ☐ Fulcrum can push a finished research document with its sources and figures through the same client door a terminal agent uses, under its own key
- ☐ System can land a delivery whole or not at all, so a reader never sees a document whose figures or sources are missing
- ☐ Fulcrum can read a confirmation that names the archived document, so it can tell the operator where the result lives
- ☐ Operator can see the delivered document in the Library with Fulcrum as its writer, findable by search
- ☐ System can refuse an oversize or malformed delivery with a named reason at the door instead of accepting a truncated surprise

---

## UC-HIVE-03: Retry, wait, never duplicate, never lose

When the archive cannot be reached, finished work waits on the owner's machines and retries; a retry never creates a second copy; a refusal names its reason. Covers FR-14 and FR-15.

**Acceptance Criteria**

- ☐ Fulcrum can keep a finished run on the owner's machines and retry the delivery on its own when the archive cannot be reached
- ☐ Operator can see how many deliveries are waiting and read the reason any delivery failed
- ☐ System can archive exactly one document when a delivery is retried after a lost confirmation, never two
- ☐ Operator can see a delivery refused with a named reason when Fulcrum's key is revoked, while every other client keeps working

---

## UC-HIVE-04: See the hive's state at a glance

The cockpit shows the last hive report and its receipt time, never a live count. Current disconnected counts come from `holo hive status --json` and `holo hive deliveries --json` on the machines. Timings are in [Planning defaults](./11-technical-requirements/00-planning-defaults.md). Covers FR-17.

**Acceptance Criteria**

- ☐ System can show "never connected" as the hive's state before Fulcrum has ever checked in
- ☐ Operator can see Fulcrum's state as one of running, idle, disconnected, or never connected, worded as "last heard from" with a time
- ☐ Operator can read how long the hive has been disconnected and how much finished work is waiting to be pushed
- ☐ Operator can ask the command line on his own machines for the live state of the hive
- ☐ Operator can keep reading and sharing the archive regardless of the hive's state
