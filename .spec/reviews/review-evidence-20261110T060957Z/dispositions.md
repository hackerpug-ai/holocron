# Disposition log — sprint-04 red-hat review

Candidate reviewed: 47aafc1c18cb2a52d43f7117c54260b633a7457b (tree 27bce1342).
Three independent reviewers, no shared conclusions before their reports were saved.

| Raw claim | Disposition | Why |
|---|---|---|
| RH-1 | retained, MEDIUM | Verified: the gate's step-30 sentence exists only in SPRINT.md. |
| RH-2 | retained, MEDIUM | Verified: the local-fleet count never enters the verdict. |
| RH-3 | retained, MEDIUM | Verified: that read opens no read-only transaction. |
| RH-4 | retained, MEDIUM | Verified: the telemetry restore runs on one branch only. |
| RH-5 | retained, LOW | Verified: a snapshot source starts a cluster inside the snapshot dir. |
| RH-6 | retained, LOW | Verified: countSides calls readDestination, which spawns wrangler. |
| RH-7 | duplicate-of TQ-4 | Same skip, same file. |
| RH-8 | duplicate-of TQ-1 | Same withdrawn capability. |
| RH-9 | retained, LOW | Plausible; not fixed this cycle. |
| TQ-1 | retained, CRITICAL | Verified: requireOpenAiKey() at :886; owner withdrew OpenAI 2026-11-09. |
| TQ-2 | retained, CRITICAL | Verified: no `--remote` assertion in the archive test. |
| TQ-3 | retained, CRITICAL | Verified: counts.test.ts only lists vectors. |
| TQ-4 | retained, HIGH | Verified: `itLive` at :55. |
| TQ-5 | retained, HIGH | Verified: counts.test.ts fails without PLATFORM_IT. |
| TQ-6 | retained, HIGH | Verified: the named path does not exist; the real file is under packages/platform. |
| TQ-7 | REFUTED as a defect | MOVE-002/AC-2 and MOVE-003/AC-2 require exactly those production observations. Recorded as a known limitation instead. |
| TQ-8 | retained, HIGH | Verified: the test rebuilds the index itself. |
| TQ-9..TQ-16 | retained, MEDIUM/LOW | Not fixed this cycle; recorded in known-problems. |
| TQ-17 | retained, MEDIUM | Verified: every holdout entry reads NONE_BOUND. |
| CF-1 | retained, HIGH | Verified: cf-api.ts:627 uses the two-token form; destination.ts:411 and copy-contract.test.ts:179 use `--cursor=`. |
| CF-2 | retained, MEDIUM | Verified: no page cap in cf-api's loop. |
| CF-3..CF-12 | retained, MEDIUM/LOW | Not fixed this cycle; recorded in known-problems. |

## Fixes landed in this cycle

| Finding | Fix | Merge |
|---|---|---|
| CF-1, CF-2 | `--cursor=<value>` and a bounded paging loop with a named error, pinned by a new unit test | f3de494cc |
| TQ-1 | LOAD-006's withdrawn OpenAI lane retired as a named refusal; `reembed` marked WITHDRAWN in the help; the always-throwing tombstone deleted | ff5f65a88, 3aae227ca |
| TQ-2, TQ-3, TQ-4, TQ-8 | deploy argv extracted and asserted; vector-identity perturbation case added; skip replaced by a refusal; the product's own fts rebuild line asserted | 71b750a70 |
| TQ-6 | coverage row pointed at the real test; the share-links flow declared in human-flows.json | cadd9eb17 |
| TQ-5 | all 16 migrate lanes route through the shared fail-closed helper, so the local lane excludes them and CI still runs them | merged with RD |

Gates after the fixes: typecheck 0, lint 0 (735 warnings, unchanged), boundaries 0, unit lane 656 passed / 30 skipped (was 636 before the sprint's cleanup), archive sprint-04 lane 7/7.
