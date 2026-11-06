# Disposition log — Sprint 04

Raw reports: `domain-sprint-04.md` (R-1…R-15) and `test-quality-sprint-04.md` (test-reality lens).
Every raw claim is accounted for below. No raw finding was refuted; the parent re-checked each
material claim against the artifact and the codebase and found the evidence sufficient.

| Raw ID | Disposition | Final ID | Evidence check |
|---|---|---|---|
| R-1 | retained | F-001 | Re-checked SPRINT.md:23 ("share tokens 67") vs :25/:36 ("72"); ROADMAP:77/:557/:570/:597/:620. Confirmed. |
| R-2 | retained | F-002 | SPRINT.md:32 "runnable by a stranger verbatim" confirmed; owner questions list the prerequisites. |
| R-3 | retained | F-003 | SPRINT.md:28 document-level instruction vs :56 archive-wide "no passage on the rehearsal archive"; `toFtsQuery` join(' ') confirmed. |
| R-4 | retained | F-004 | "about 25" (:28) vs "25" (:23, :55) confirmed. |
| R-5 | retained | F-005 | "or more" (:36/:40/:59) vs literals (:45/:47/:53/:60/:61) confirmed. |
| R-6 | retained | F-006 | 12-e2e-testing-criteria.md:154 "chat history" under "moves"; 10-team-contributions.md:93 "ports read-only"; plan "stays". |
| R-7 | retained | F-007 | Step 30 "d of 1 or more" and TASK-MOVE-008.md:44 "documents 1 or more"; no zero-row branch. |
| R-8 | retained | F-008 | Coverage table lists five flows; SHR-001 absent though steps 25/28/29 exercise it. |
| R-9 | retained | F-009 | Step 20/22/23 Python slices and `--tool-arg` array; vector.ts:73 Zod array. |
| R-10 | retained | F-010 | Step 32 quotes three UC clauses, runs only inventory. |
| R-11 | retained | F-011 | TASK-MOVE-006.md:58 and :79 both [PRIMARY]; contract both primary true. |
| R-12 | retained | F-012 | TASK-MOVE-010 AC-1 INSERT vs coldboot/surface banned patterns. |
| R-13 | retained | F-013 | grep OPENAI_API_KEY .env.example AGENTS.md → 0 hits. |
| R-14 | retained | F-014 | Steps 15/16 have no timeout/failure branch. |
| R-15 | retained | F-015 | SPRINT.md:23 1,825/11,522 vs :25/:36/:59 1,886/11,895; 480 MB vs 503,549,928 bytes. |
| test-quality R-3/R-5/R-7/R-14/R-15 | duplicate-of | F-003/F-005/F-007/F-014/F-015 | Same root causes as the domain findings; no separate final IDs. |
| Over-engineering lens | out-of-scope | — | Five conditions do not hold; no shrink finding retained. |

No unresolved CRITICAL/HIGH claims. R-12's policy-checker behavior and R-9's Inspector coercion
remain unresolved but at MEDIUM/LOW; they stay visible as limits, not as blocking findings.
