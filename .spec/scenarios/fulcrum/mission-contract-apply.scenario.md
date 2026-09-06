---
flow_id: FLOW-FULCRUM-MISSION-CONTRACT-APPLY
feature: UC-GATE-01
covers_ucs: [UC-GATE-01]
type: happy_path
tier: visible
scope: task
---
# Mission contract apply: versioned fitness contract compiles and stamps version 1

Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1` and read stdout: it prints `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1`. Then run `./bin/holo fulcrum 'Test whether consistent sleep windows lower next-day cortisol'` — stdout shows `status=committed` and a non-empty `dossier_path=`. Opening that dossier shows the `plos.org` evidence item as `Admission: provisional` because the v1 tier ladder omits that domain.
