---
stability: FEATURE_SPEC
last_validated: 2026-10-12
prd_version: 1.0.1
functional_group: RETR
---

# Use Cases: Retirement and Decommission (RETR)

| ID | Title | Description |
|----|-------|-------------|
| UC-RETR-01 | Dead workloads retired, not ported | Nine dead content workloads stop running in both products; none becomes a Fulcrum workload. |
| UC-RETR-02 | No tool disappears silently | Every pre-split tool name still works, answers where it went, or says plainly that it is gone. |
| UC-RETR-03 | Mobile is deprecated | Sync shuts down and the key is refused by name. No app update and no in-app retirement message. |

---

## UC-RETR-01: Dead workloads retired, not ported

Subscriptions, feeds, what's-new, morning digest, shop, toolbelt, assimilation, business-report, and audio transcripts stop running in both products; none becomes a Fulcrum workload. Owner-confirmed (verified dead in production since 2026-08). Covers FR-28.

**Acceptance Criteria**

- ☐ Operator can see subscriptions, feeds, what's-new, morning digest, shop, toolbelt, assimilation, business-report, and audio transcripts stop running in both products
- ☐ System can run no retired workload as part of Fulcrum
- ☐ Operator can see the retired workloads' scheduled jobs and mission templates removed, with the misbehaving janitor jobs stopped

---

## UC-RETR-02: No tool disappears silently

Every tool name an agent could call before the split still works at the archive's door, answers where it went, or answers plainly that it is gone. Covers FR-29.

**Acceptance Criteria**

- ☐ Terminal agent can still call every surviving archive tool by the same name at the archive's door
- ☐ Terminal agent can get a stated answer naming where a tool went when a tool moves
- ☐ Terminal agent can get a stated answer that a tool is retired and will not return when it is gone, never a bare unknown-tool error

---

## UC-RETR-03: Mobile is deprecated

At cutover the mobile sync service shuts down. Nothing in the archive depends on it, and the retired key is refused by name. No app update is required, and no in-app retirement message is required. Covers FR-32.

**Acceptance Criteria**

- ☐ Operator can see the mobile sync service shut down at cutover, without an app update or an in-app retirement message
- ☐ Operator can replay the mobile key and see it refused by name, with the deprecation date in the answer
- ☐ System can serve every archive capability with the mobile sync path switched off, so nothing depends on it
