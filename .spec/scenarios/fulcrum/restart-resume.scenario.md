---
flow_id: FLOW-FULCRUM-RESTART-RESUME
feature: UC-CYC-06
covers_ucs: [UC-CYC-06]
type: boundary
tier: visible
scope: journey
---
# Mid-cycle restart: resume from Postgres, no stolen lease, exactly one commit/brief/dossier

During one in-flight leased cycle, kickstart the Mastra and scheduler services. After both
return, the same run resumes from Postgres, no live lease is stolen, and exactly one final
commit, brief, and linked dossier exist.
