---
flow_id: FLOW-FULCRUM-KILL-RETIREMENT-CLOSEOUT
feature: UC-GATE-03
covers_ucs: [UC-GATE-03]
type: happy_path
tier: visible
scope: journey
---
# Kill retirement closeout: an accepted kill retires the candidate with a cited closeout

Run `holo fulcrum verdict <runId> kill` citing a ledger claim: the command returns the
accepted status, the candidate's stage becomes retired, a non-empty retirement closeout is
produced that preserves the claim→evidence→source ledger lineage, and the cited claim
remains readable in the ledger after retirement.
