---
stability: CONSTITUTION
last_validated: 2026-11-02
prd_version: 2.0.1
---

# Technical Requirements

## Section Index

| # | File | Topic | Stability |
|---|------|-------|-----------|
| 00 | [00-planning-defaults.md](./00-planning-defaults.md) | Single definition of timings, identities, state names, and the inference host (v2.0.1) | CONSTITUTION |
| 01 | [01-architecture-posture.md](./01-architecture-posture.md) | Eleven stances everything else follows from | CONSTITUTION |
| 02 | [02-system-components.md](./02-system-components.md) | Components for both products | CONSTITUTION |
| 03 | [03-data-schema.md](./03-data-schema.md) | D1 archive schema + Fulcrum local ledger | CONSTITUTION |
| 04 | [04-api-design.md](./04-api-design.md) | The client door: MCP tools, keys, delivery contract | CONSTITUTION |
| 05 | [05-architecture-diagram.md](./05-architecture-diagram.md) | ASCII diagram | CONSTITUTION |
| 06 | [06-external-dependencies.md](./06-external-dependencies.md) | Grouped by component, with docs URLs | CONSTITUTION |
| 07 | [07-ui-infrastructure.md](./07-ui-infrastructure.md) | The thin UI delta on the existing web client | CONSTITUTION |
| 08 | [08-technical-risks.md](./08-technical-risks.md) | Risk register carried to the TRD | CONSTITUTION |
| 09 | [09-capability-chains.md](./09-capability-chains.md) | Boundary-crossing chains (CAP-*) | CONSTITUTION |
| 10 | [10-routing.md](./10-routing.md) | Routing & views + Route Delta | CONSTITUTION |
| 11 | [11-e2e-testing.md](./11-e2e-testing.md) | E2E harness constitution | CONSTITUTION |

Routing: see [10-routing.md](./10-routing.md). All routes are states of existing web-client routes;
this PRD adds no route and retires no route.

## Cross-references

- Scope: [../01-scope.md](../01-scope.md) · Roles: [../02-roles.md](../02-roles.md) · Groups: [../03-functional-groups.md](../03-functional-groups.md)
- Test criteria: [../12-e2e-testing-criteria.md](../12-e2e-testing-criteria.md)
- Predecessor PRDs: [../../web-client/](../../web-client/README.md), [../../fulcrum/](../../fulcrum/README.md), [../../mk6-migration/](../../mk6-migration/README.md)
- Verbatim specialist findings: `.tmp/kb-prd-plan/archive-fulcrum-split/proposals/` (in the repo root)

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0.0 | 2026-10-12 | Initial technical requirements, templated from nine staged specialist proposals |
| 1.0.1 | 2026-10-12 | Contract corrections CHG-001–CHG-018. Timings live in 00-planning-defaults.md. Runtime acceptance still pending. |
| 2.0.0 | 2026-11-02 | Inference host named in 00-planning-defaults.md; posture stance 11; components, schema, diagram, dependencies, risks 24–31, CAP-HOST-01, and the harness updated. Runtime acceptance still pending. |
| 2.0.1 | 2026-11-02 | Inference-host details settled in the sprint replan (00-planning-defaults.md, 03-data-schema.md, 09-capability-chains.md); risks 24–26, 29, 30 corrected, risks 32 and 33 added. Runtime acceptance still pending. |
| 2.1.0 | 2026-11-03 | Owner decisions: the cutover write pause lasts at most 10 minutes (00-planning-defaults.md); a client name is unique (03-data-schema.md). Runtime acceptance still pending. |
