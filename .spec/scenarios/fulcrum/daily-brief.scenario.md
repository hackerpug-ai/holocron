---
flow_id: FLOW-FULCRUM-DAILY-BRIEF
feature: UC-GATE-02
covers_ucs: [UC-GATE-02, UC-CYC-05, UC-GATE-05]
type: happy_path
tier: visible
scope: journey
---
# Daily brief: five non-empty sections, nominations ceiling, discovery wildcard, linked dossier, zero read-touches

Open the generated `.holocron/fulcrum/briefs/{YYYY-MM-DD}.md`: `Movers`, `Seed pool`,
`Discovery wildcard`, `Retired this cycle`, and `Loop health` are non-empty; at most three
nominations; at least one discovery wildcard; the dossier link resolves to a readable regenerated
file; reading the brief creates zero touch rows.
