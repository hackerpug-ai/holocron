---
stability: FEATURE_SPEC
last_validated: 2026-10-12
prd_version: 1.0.0
---

# Functional Groups

| Group | Prefix | Description |
|-------|--------|-------------|
| Cloud archive availability | ARCH | The archive serves readers, the operator, and agents with no home machine in the path, with honest failure states, safe independent updates, and a health watch. |
| Client identity and writer attribution | CLIENT | Named clients with scoped keys: list, issue, revoke alone, and see who wrote every document. |
| Fulcrum split-out and delivery | HIVE | Fulcrum as its own product on the owner's machines: runs offline, delivers finished research whole, retries without duplicating, and reports its state. |
| Research request routing | RSCH | Research requests left at the archive's door, collected by Fulcrum, with immediate answers, progress, and cancel. |
| Data migration and cutover | MIGR | The one-time move of content, files, and share links with remotely re-created vectors, a checked switch, and a dated finish line. |
| Retirement and decommission | RETR | Dead workloads, retired tools, and the mobile sync retired on purpose, with nothing disappearing silently. |

## Use Case Summary

| Group | UCs |
|-------|-----|
| Cloud archive availability (ARCH) | 5 |
| Client identity and writer attribution (CLIENT) | 2 |
| Fulcrum split-out and delivery (HIVE) | 4 |
| Research request routing (RSCH) | 2 |
| Data migration and cutover (MIGR) | 4 |
| Retirement and decommission (RETR) | 3 |
| **Total** | **20** |
