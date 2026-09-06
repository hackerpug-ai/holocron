---
flow_id: FLOW-FULCRUM-CONTRACT-EDIT-RESCORE
feature: UC-LED-06
covers_ucs: [UC-LED-06, UC-GATE-01]
type: happy_path
tier: visible
scope: journey
---
# Contract edit honored next cycle + zero-inference rescore with preserved history

After the v2 contract apply, the next `holo fulcrum '<goal>'` cycle runs under contract version 2 (dossier prints `Contract version: 2`). Apply the v3 fixture (one evidence-component weight change): stdout prints `contract_version=3 weight_version=2 domain_tier_version=2`, then `./bin/holo fulcrum:rescore sleep-discipline` prints `rescored=1 inference_calls=0` — scores recomputed over already-admitted claims under the new weight version with zero model calls. The dossier score-history block shows `Prior score:` (row stamped under the earlier version) and `Current score:` (row stamped under the latest), both non-empty, and historical belief_scores rows still carry their original weight/domain-tier/contract stamps.
