---
flow_id: FLOW-FULCRUM-RECONSIDER-BRIEF
feature: UC-LED-06
covers_ucs: [UC-LED-06]
type: happy_path
tier: visible
scope: journey
---
# Reconsider: retired candidate resurfaces in the next brief

With the fixture's retired candidate `sleep-window-cortisol-01` now beating its leader after rescore, run `./bin/holo fulcrum:brief sleep-discipline` — stdout prints `brief written: .holocron/fulcrum/briefs/<file>`. Open that newest brief file: it contains a `Reconsider` section naming `sleep-window-cortisol-01`, alongside the existing sprint-02 sections (`Movers`, `Seed pool`, ...). The resurface is deterministic rescoring output, not a model judgment.
