---
stability: FEATURE_SPEC
last_validated: 2026-10-12
prd_version: 1.0.1
functional_group: RSCH
---

# Use Cases: Research Request Routing (RSCH)

| ID | Title | Description |
|----|-------|-------------|
| UC-RSCH-01 | Leave a research request at the archive's door | Research requested with the tools already known there; the archive holds it; Fulcrum collects it. |
| UC-RSCH-02 | Check a run's progress and cancel it | Progress and cancellation through the same door, including the already-delivered case. |

---

## UC-RSCH-01: Leave a research request at the archive's door

Research is requested with the tools already known at the archive's door; the archive holds the request; Fulcrum collects it when it checks in and runs it at home. Owner-confirmed (ask-at-archive, Fulcrum collects). Covers FR-18 and FR-19.

**Acceptance Criteria**

- ☐ Operator can ask for deep research from the terminal or the cockpit's Chats using the research tools already known there
- ☐ Whoever asks for research can read an immediate plain answer naming the state — accepted and by whom, hive offline, or hive busy — with no silent hang
- ☐ Operator can see a request show as waiting for Fulcrum, with the time the hive was last heard from, when no hive is collecting
- ☐ Fulcrum can collect a queued request when it checks in and run it on the owner's machines
- ☐ System can keep a pending request across hive restarts and archive updates

---

## UC-RSCH-02: Check a run's progress and cancel it

Progress and cancellation travel through the same door the request was left at, including the already-delivered case. Covers FR-20.

**Acceptance Criteria**

- ☐ Operator can check a research run's progress through the same door the request was left at
- ☐ Operator can cancel a queued or running request through that door, including while the hive is at capacity; a queued cancel is terminal immediately and a running cancel stays cancel_requested until the hive acknowledges stopping
- ☐ Operator can read "already delivered" naming the archived document when cancelling a run that has already landed
- ☐ Operator can read the hive's stated reason when a research run fails
