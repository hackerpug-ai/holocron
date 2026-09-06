---
flow_id: FLOW-FULCRUM-TIER-ADD-REASSAY
feature: UC-LED-01
covers_ucs: [UC-LED-01]
type: happy_path
tier: visible
scope: journey
---
# Tier add + re-assay: previously unclassified evidence becomes gradeable

Apply the v2 fixture (`./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v2`) whose only delta is a tier for `plos.org`: stdout prints `contract_version=2 weight_version=1 domain_tier_version=2` — the tier version advances while the weight version does not. Run `./bin/holo fulcrum:reassay sleep-discipline` and read `reassayed=1 admitted=1`. Re-run `./bin/holo fulcrum 'Test whether consistent sleep windows lower next-day cortisol'` and open the new dossier: the formerly provisional `plos.org` evidence now reads `Admission: admitted` under `Domain tier version: 2`. The single-domain operator path `./bin/holo fulcrum:tier-add sleep-discipline <domain> <tier>` routes through the same append code and is proven in the lane test.
