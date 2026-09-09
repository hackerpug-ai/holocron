---
flow_id: FLOW-FULCRUM-VERDICT-STAGE-MACHINE
feature: UC-GATE-03
covers_ucs: [UC-GATE-03]
type: happy_path
tier: visible
scope: task
---
# Verdict stage machine: all four verdicts issue through the CLI and record

Run `holo fulcrum verdict <runId> <kill|advance|redirect|boost>` against candidates in each
legal starting stage: each of the four verdict kinds returns the literal accepted status
required by its transition, and each write lands as a `mission_verdicts` row (plus a
`touches` row) wrapping `POST /api/missions/:id/verdicts` and the inherited live Postgres
transaction.
