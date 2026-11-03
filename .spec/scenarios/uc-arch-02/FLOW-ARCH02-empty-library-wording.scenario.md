---
flow_id: FLOW-ARCH02-empty-library-wording
service: web
feature: UC-ARCH-02
priority: P2
type: edge_case
tier: holdout
scope: task
---

# An empty Library talks about documents only, then fills on the first save

On a freshly created test archive that holds zero documents, sign in and open the Library. A visible empty state says there are no documents. Its text speaks only about there being no documents: it mentions neither research runs, nor the hive, nor Fulcrum, and there is no button or link that starts a research run. The page shows no failure banner. Then save one document through the agent door and reload the Library: the empty state is gone, and the saved document's title is the only row.
