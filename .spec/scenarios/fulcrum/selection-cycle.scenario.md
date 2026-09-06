---
flow_id: FLOW-FULCRUM-SELECTION-CYCLE
feature: UC-CYC-02
covers_ucs: [UC-CYC-02, UC-CYC-03]
type: happy_path
tier: visible
scope: journey
---
# Selection cycle: EVoI picks aged/boosted work; cadence alternates; kill-question attribution survives

Run `holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --fresh --json`,
allow the due `fulcrum:cycle` job to run, then inspect persisted selection and cycle history:
an aged or boosted item was selected by the deterministic EVoI rule, both discovery and deepening
modes appear in the history, and a later admitted refutation names its earlier queued kill-question.
