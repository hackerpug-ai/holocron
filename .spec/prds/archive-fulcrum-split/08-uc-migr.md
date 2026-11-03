---
stability: FEATURE_SPEC
last_validated: 2026-11-03
prd_version: 2.1.0
functional_group: MIGR
---

# Use Cases: Data Migration and Cutover (MIGR)

| ID | Title | Description |
|----|-------|-------------|
| UC-MIGR-01 | Watch the move and know it worked | Inventory before, matching counts after, and a meaning-search parity gate before the switch. |
| UC-MIGR-02 | Every share link checked on the new archive | Live and withdrawn links verified, figures included, with a phone sample. |
| UC-MIGR-03 | The switch: reading never pauses | Minutes-long pause on all writes, one named truth for share changes, plain refusals mid-switch. |
| UC-MIGR-04 | The way back, and a dated finish line | Rollback readable before the switch; old copy kept to a stated date; then off on purpose. |

---

## UC-MIGR-01: Watch the move and know it worked

The operator sees what will move before anything moves, watches counts match after the copy, and gates the switch on meaning-search parity with vectors re-created remotely beforehand. Covers FR-21, FR-22, FR-24.

**Acceptance Criteria**

- ☐ Operator can read a plain inventory of what will move, what is left behind on purpose, and what is still unknown, before anything moves
- ☐ Operator can see source and destination counts side by side for each content type after the copy
- ☐ System can hold the move as not-done while any count differs
- ☐ Operator can run meaning searches he knows the answers to and see the known documents found on the new archive before the switch
- ☐ System can re-create every search vector with the remote embedding service before the switch, so meaning search works from the first minute after cutover

---

## UC-MIGR-02: Every share link checked on the new archive

Before readers are sent there, every circulating link — live and withdrawn — is checked on the new archive, figures included, with a phone sample as a stranger would see it. Covers FR-23.

**Acceptance Criteria**

- ☐ Operator can open the full list of public links before the switch, so the set to check is known
- ☐ Operator can open every circulating share link on the new archive and see its document, with its figures, at the same address
- ☐ Operator can confirm that links withdrawn before the move still show the withdrawn page
- ☐ Operator can open a sample of the links from a phone browser, as a stranger would

---

## UC-MIGR-03: The switch: reading never pauses

The cutover runs with a short pause on saving, one named source of truth for sharing changes, and plain refusals for writes that arrive mid-switch. Owner-confirmed (pause all writes, including share and withdraw, at every door). Covers FR-25.

**Acceptance Criteria**

- ☐ Operator can keep reading documents and opening share links through the whole switch, with no pause
- ☐ Terminal agent can get a plain refusal saying the archive is moving and to try later when it saves during the switch
- ☐ System can refuse a share or withdraw change at every door during the pause with the same plain moving message, so no share change can land in the transfer gap
- ☐ Operator can read which side is the single truth for sharing and withdrawing at every moment of the switch

---

## UC-MIGR-04: The way back, and a dated finish line

The way back is readable before the switch. Lossless return stays supported through the 30-day rollback window in [Planning defaults](./11-technical-requirements/00-planning-defaults.md): journal, pause, reconcile, then change serving authority. The move ends at a checkable finish line after which the old system is switched off on purpose. Covers FR-26 and FR-27.

**Acceptance Criteria**

- ☐ Operator can read the way back before switching
- ☐ Operator can abandon the move with nothing lost when the finish line is not met
- ☐ Operator can see a dated finish line — "migration complete", with how long the old copy is kept — when the move ends
- ☐ Operator can see the old system's services switched off on purpose after the finish line, with the device's database files still on disk and their path and size stated in the finish record
