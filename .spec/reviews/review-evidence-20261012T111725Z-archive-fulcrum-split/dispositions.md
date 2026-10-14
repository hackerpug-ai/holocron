# Claim dispositions

Original reports remain immutable. Parent checked all retained claims against candidate passages and necessary contextual source. All dispositions concern planning adequacy; no product runtime observation is asserted.

| Original claim | Disposition | Final finding | Basis |
|---|---|---|---|
| [P-001](platform-review.md) | retained | F-001 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [S-002](boundary-review.md) | duplicate-of | F-001 | Same root cause and requirement as the retained claim; source trace in adjudication-traces.md. |
| [P-002](platform-review.md) | retained | F-002 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [P-003](platform-review.md) | retained | F-003 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [P-004](platform-review.md) | retained | F-004 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [P-005](platform-review.md) | retained | F-005 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [S-007](boundary-review.md) | duplicate-of | F-005 | Same root cause and requirement as the retained claim; source trace in adjudication-traces.md. |
| [P-006](platform-review.md) | retained | F-006 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [TQ-005](test-quality-review.md) | duplicate-of | F-006 | Same root cause and requirement as the retained claim; source trace in adjudication-traces.md. |
| [P-007](platform-review.md) | retained | F-007 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [TQ-001](test-quality-review.md) | retained | F-008 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [P-008](platform-review.md) | duplicate-of | F-008 | Same root cause and requirement as the retained claim; source trace in adjudication-traces.md. |
| [S-001](boundary-review.md) | retained | F-009 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [S-003](boundary-review.md) | retained | F-010 | Narrowed to ambiguous replay baseline and cleanup timing after one targeted follow-up. The stronger in-flight rejection/pre-delivery baseline interpretation is refuted because the sidecar never states it; next-request policy is coherent. See boundary-followup-S003.md. |
| [S-004](boundary-review.md) | retained | F-011 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [S-005](boundary-review.md) | retained | F-012 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [S-006](boundary-review.md) | retained | F-013 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [TQ-002](test-quality-review.md) | retained | F-014 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [TQ-003](test-quality-review.md) | retained | F-015 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [TQ-004](test-quality-review.md) | retained | F-016 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [TQ-006](test-quality-review.md) | retained | F-017 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |
| [TQ-007](test-quality-review.md) | retained | F-018 | Source-supported planning defect; primary passages checked in adjudication-traces.md. |

## Counts and qualifications

22 original numbered claims: 18 retained roots and 4 duplicate-of dispositions. No numbered claim discarded in full, no out-of-scope claim, no unresolved numbered finding. One unsupported subclaim of S-003 was refuted and narrowed, not silently removed. One targeted follow-up was used for that claim; no debate-to-consensus cycle.

The final UC-CLIENT-01/AC4 assessment is PASS for next-request revocation, superseding the boundary initial PARTIAL based only on S-003. The retained F-010 concerns a supplemental oracle, not a different required authorization policy.

A domain PASS can coexist with a test-quality FAIL/PARTIAL: final assessment requires adequate contract and adequate planned proof for the original criterion. The criterion table uses the strongest supported revision verdict across assigned dimensions, not reviewer votes.

## Additional raw concerns preserved

- Existing deep_research_control steering/input/output semantics must be covered by the promised pre-port contract capture. Boundary reviewer did not establish a separate defect; it remains a named compatibility obligation, not runtime proof.
- The installed frozen mobile app final-sync message and retired-key tombstone transport are underspecified (boundary UC-RETR-03/AC1 PARTIAL). No runtime result is inferred. Before closure, trace the installed app endpoint/error behavior and document a compatible retirement response; if impossible under the mobile freeze, obtain a scoped owner resolution. No justified client edit is proposed by this review.
- Actual janitor job identities and blob byte inventory remain already-declared diagnostic preconditions. No source assertion establishes that the nine retired workloads caused the storm. Fail closed before migration until those real preconditions are evidenced.
- Cloudflare and Mastra official row-size documentation disagree; use conservative import guards until a real deployed boundary probe resolves it. This documentation disagreement is not elevated into a confirmed candidate runtime defect.

## Scope preservation

Candidate and referenced sidecars remain read-only. No edits to production code, tasks, checkboxes, branches, commits, services, networks or deployment state. Reviewer runtime uses supported default dispatch because the older project model overrides are absent from the active roster; logical expert roles remain explicit.
