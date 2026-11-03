---
flow_id: FLOW-RSCH01-request-scope-enforced
service: mcp-door
feature: UC-RSCH-01
priority: P1
type: security
tier: holdout
scope: task
---

# Only the right keys can ask for or claim research

With a key scoped to archive:read only, call deep_research on a concrete topic. It is refused with KEY_SCOPE_MISSING, naming research:request. No request appears in the queue, and Fulcrum's next check-in collects nothing. Control: the same topic sent with a terminal agent's key is accepted and returns a session id. Then, with that terminal agent's key, call research_requests_claim. It is refused, naming research:operate, and the request the agent just left stays queued until Fulcrum collects it.
