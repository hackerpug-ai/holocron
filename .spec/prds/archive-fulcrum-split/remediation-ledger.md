---
stability: TEST_SPEC
last_validated: 2026-10-12
prd_version: 1.0.1
---

# Remediation ledger — v1.0.1

One row per CHG-001–CHG-018. Each row is a **documentation correction**. None of these rows is runtime verification. Runtime acceptance is still pending. This file is not an independent review of the revision. The published v1.0.0 review and its evidence are unchanged.

Timings and state names are defined once in [Planning defaults](./11-technical-requirements/00-planning-defaults.md).

## Still open before implementation or cutover

- Blob discovery
- Scheduler identification
- Deployed size limits
- Real-service gates (R2, D1, fleet, provider, iMessage, restored-snapshot rollback)

## New scenarios

These ten `flow_id`s were added because an existing scenario could not carry the failure path without changing its identity. Every pre-existing `flow_id` remains.

| New flow_id | CHG |
|---|---|
| FLOW-HIVE02-stale-generation-rejected | CHG-001 |
| FLOW-HIVE02-changed-payload-refused | CHG-001 |
| FLOW-RSCH02-cancel-at-capacity | CHG-002 |
| FLOW-RSCH02-cancel-pending-archive-down | CHG-002 |
| FLOW-ARCH03-embedding-survives-worker | CHG-003 |
| FLOW-ARCH03-foreign-space-refused | CHG-013 |
| FLOW-ARCH03-wrong-index-identity | CHG-015 |
| FLOW-ARCH03-direct-route-denied | CHG-011 |
| FLOW-ARCH02-archive-credential-failure | CHG-012 |
| FLOW-CLIENT01-unauthorized-management | CHG-011 |

## Corrections

| CHG | Affected contracts | Discriminating future check | Label |
|---|---|---|---|
| CHG-001 | [04-api-design.md](./11-technical-requirements/04-api-design.md) delivery tools; [03-data-schema.md](./11-technical-requirements/03-data-schema.md) `fulcrum_deliveries` and `research_requests`; [CAP-DELIV-01](./11-technical-requirements/09-capability-chains.md); T-HIVE-005, T-HIVE-011 | FLOW-HIVE02-stale-generation-rejected, FLOW-HIVE02-changed-payload-refused, FLOW-HIVE02-idempotent-replay, FLOW-HIVE03-lost-ack-no-duplicate, FLOW-RSCH02-cancel-delivery-race. Real D1/R2: one result, stale generation rejected, changed payload leaves committed figure bytes unchanged. | documentation correction |
| CHG-002 | `deep_research_control`, `deep_research_result`, and `hive_check_in` in 04-api-design.md; [CAP-CTRL-01](./11-technical-requirements/09-capability-chains.md); T-RSCH-007; UC-RSCH-02 AC-2 | FLOW-RSCH02-cancel-queued-and-running, FLOW-RSCH02-cancel-at-capacity, FLOW-RSCH02-cancel-pending-archive-down. Real hive at capacity stops after acknowledgement. Unavailable test archive stays pending cancellation. `cancel_requested` stays readable until that acknowledgement. | documentation correction |
| CHG-003 | [CAP-EMBD-01](./11-technical-requirements/09-capability-chains.md); `embedding_jobs` keyed by document revision and embedding-space revision in 03-data-schema.md; Planning defaults readiness and backoff; T-ARCH-013 | FLOW-ARCH03-embedding-survives-worker. Save during real provider failure, replace the Worker, restore the provider, retrieve within the readiness bound. A stale revision cannot replace current vectors. | documentation correction |
| CHG-004 | [01-architecture-posture.md](./11-technical-requirements/01-architecture-posture.md) stance 7; [06-external-dependencies.md](./11-technical-requirements/06-external-dependencies.md); T-MIGR-005 | FLOW-ARCH03-embedding-fallback, FLOW-MIGR01-parity-fail-fallback. Full-corpus rebuild into a new index before promotion. Foreign-dimension write refused. | documentation correction |
| CHG-005 | [CAP-CUT-01](./11-technical-requirements/09-capability-chains.md); `mutation_journal`; stance 8; T-MIGR-014; UC-MIGR-04 | FLOW-MIGR04-rollback-with-real-writes, FLOW-MIGR04-rollback-readable. Restored snapshot: post-cutover save, update, file, withdrawal, revocation, and local research survive. Authority changes only after reconciliation. | documentation correction |
| CHG-006 | `hive_reports` in 03-data-schema.md; `hive_check_in` and `hive.status`; T-HIVE-015, T-HIVE-016; Planning defaults timings and commands | FLOW-HIVE04-disconnected-detail, FLOW-HIVE04-cli-live-state, FLOW-HIVE04-state-never-lies. Cockpit keeps the last report. `holo hive deliveries --json` shows the two local completions. Reconnect advances the cockpit. | documentation correction |
| CHG-007 | Fulcrum survivor rows in [02-system-components.md](./11-technical-requirements/02-system-components.md) and 03-data-schema.md; T-HIVE-001 | FLOW-HIVE01-offline-run. Private Postgres with exactly that schema, retired ETL absent, real fleet, restart, outbox still present. Shrink is not allowed before this passes. | documentation correction |
| CHG-008 | Monitor row in 02-system-components.md; stance 9; CAP-DEPL-01; T-ARCH-021, T-ARCH-022 | FLOW-ARCH05-health-alert-pages, FLOW-ARCH05-door-probe-alert, FLOW-ARCH05-wrong-content-alert. Probe every minute. Alert after two consecutive failures, including wrong content and MCP-only. Receipt within five minutes. No manual cron. | documentation correction |
| CHG-009 | Writer rules in 04-api-design.md and `documents.writer_client_id`; CAP-KEY-01; T-CLIENT-008, T-CLIENT-009 | FLOW-CLIENT02-writer-survives-edit, FLOW-CLIENT02-pre-split-honest. A creates, B edits, A remains. Pre-split null stays null. Forged payload identity is ignored. | documentation correction |
| CHG-010 | T-HIVE-012; next-request sentence in 04-api-design.md; orphan cleanup in Planning defaults | FLOW-CLIENT01-revoked-mid-write. Snapshot after the admitted call finishes. Replay does not change it. Orphan figures stay invisible and are cleaned up within 24 hours. | documentation correction |
| CHG-011 | Operator CLI authority and default-deny in 04-api-design.md; CAP-KEY-01; T-CLIENT-001, T-ARCH-011 | FLOW-CLIENT01-unauthorized-management, FLOW-ARCH03-direct-route-denied. Absent, read-only, and Fulcrum credentials change no client rows. Direct private routes make zero content reads. | documentation correction |
| CHG-012 | [07-ui-infrastructure.md](./11-technical-requirements/07-ui-infrastructure.md) banner row; UC-ARCH-02 AC-3 and AC-4; T-ARCH-007, T-ARCH-008 | FLOW-ARCH02-signin-failure-plain, FLOW-ARCH02-archive-credential-failure. Session refusal offers sign-in before an archive call. Valid session plus revoked web key shows archive failure and keeps the session. | documentation correction |
| CHG-013 | `search_vector` in 04-api-design.md; CAP-EMBD-01; T-ARCH-012 | FLOW-ARCH03-foreign-space-refused, FLOW-ARCH03-dimension-cap. Same-length old-model vector is `EMBEDDING_SPACE_MISMATCH`. Matching `embeddingSpaceId` returns the known document. Address/key-only callers hit that named exception. | documentation correction |
| CHG-014 | [11-e2e-testing.md](./11-technical-requirements/11-e2e-testing.md) acceptance section; T-RSCH-001, T-RSCH-004, T-HIVE-001 | FLOW-HIVE01-offline-run, J-COCKPIT-CHAT, J-RESEARCH-START. Real Anthropic archive-chat dispatch and real fleet completion. Recorded or skipped output does not close the check. | documentation correction |
| CHG-015 | T-ARCH-013; migration gates in 11-e2e-testing.md; CAP-EMBD-01 | FLOW-ARCH03-semantic-find, FLOW-ARCH03-wrong-index-identity. Vector branch hits with zero lexical matches. Wrong passage ids fail when the count matches. | documentation correction |
| CHG-016 | T-ARCH-002; preview row in 07-ui-infrastructure.md; Planning defaults iMessage and Anthropic | FLOW-ARCH01-preview-card. Changed image bytes at the same URL fail. Fresh iMessage conversation shows pre-migration and post-migration card evidence before the link is opened. | documentation correction |
| CHG-017 | T-ARCH-005, T-HIVE-003, T-HIVE-010, T-HIVE-016; local commands in Planning defaults | FLOW-ARCH02-full-session-home-off, FLOW-HIVE04-cli-live-state, J-COCKPIT-LIBRARY, J-HIVE-STATUS. Desktop gate starts signed out and does all six actions. First contact runs `holo hive start`, `stop`, `status --json`, and `deliveries --json`. | documentation correction |
| CHG-018 | T-HIVE-005; CAP-DELIV-01 failure modes | FLOW-HIVE02-whole-or-not-at-all. Disposable partial R2 upload and failed D1 batch. Continuous visibility checks. Same-id retry yields exactly one complete document. | documentation correction |
