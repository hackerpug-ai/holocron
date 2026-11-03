---
flow_id: FLOW-RETR02-no-silent-rename
service: mcp-door
feature: UC-RETR-02
priority: P1
type: security
tier: holdout
scope: task
---

# Old fields survive on the full and empty paths; only the listed exception changes

Using a pre-split capture, call every surviving tool after the split with the same inputs, and also with a query that matches nothing. Every name is unchanged. Every result field present before is still present with the same type and meaning, on the empty path too: a search that matches nothing returns an empty list in the same field, not a missing field or a changed type. New fields such as writer or request status may appear and do not fail the check; a renamed, removed, or retyped field does. search_vector is the one listed exception: a call with only the old inputs is refused with EMBEDDING_SPACE_MISMATCH, and that refusal is expected.
