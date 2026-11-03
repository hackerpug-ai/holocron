---
flow_id: FLOW-HIVE02-library-and-meaning-find
service: web
feature: UC-HIVE-02
priority: P1
type: happy_path
tier: holdout
scope: task
---

# Delivered documents are found by meaning only once indexed, and keep their writer

Deliver two documents on unrelated topics, for example tidal energy and medieval glassmaking, each worded so that a paraphrase query shares no words with it. Both appear in the Library with writer Fulcrum. A paraphrase query for the tidal-energy document, whose word search finds nothing, returns that document within the semantic-search readiness bound. Then deliver a third document while the embedding provider is failing. It is listed in the Library at once, a meaning search does not return it while its embedding is pending, and once the provider recovers it is returned within the readiness bound. An edit to any of the three leaves its writer as Fulcrum.
