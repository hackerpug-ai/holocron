---
flow_id: FLOW-FULCRUM-VERDICT-CALIBRATION-RECORDED
feature: UC-GATE-03
covers_ucs: [UC-GATE-03]
type: happy_path
tier: visible
scope: task
---
# Verdict calibration: every verdict is recorded with its fit-or-validity kind

Issue several verdicts across candidates via
`holo fulcrum verdict <runId> <kill|advance|redirect|boost>`: each is recorded as the
operator's calibration signal in the verdict ledger with its kind, and fit verdicts are
distinguishable from validity verdicts in the recorded rows.
