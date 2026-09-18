# LIB10-005 GREEN evidence (cycle 1, 2026-09-17)

Implementation commit: 08fd374c0794a903c29ddaaa0d2d6009fa39a736 (7 files,
all in WRITE-ALLOWED). Held stack: library_facet_world_held_stack on
holocron_test_s10_gate (seed gate documents=200; psql proof
104|68|35|26|174|1; deep,quick,web|archived,draft,published).

## Server-rendered walk (curl -b jar, step-*.stripped.html here)

| gate step | URL | observed |
|---|---|---|
| 15 | /library | `50 of 200 documents`; 50 rows; 4 groups (Category, Research type, Status, Share state); 27 chips total (19 Category incl deep-research); flex-wrap on group wrappers and ToggleGroups; no Clear link |
| 16 | /library?category=deep-research | `1 document`; 1 row data-document-id=…b00000000002 `E2E Document 2 (deep-research)`; 1 aria-pressed |
| 17a-c | ?category=research [&type=deep &status=published] | `50 of 104 documents` -> `50 of 68 documents` -> `35 documents`; 35 rows |
| 19 | ?share=shared | `26 documents`, 26 rows |
| 19 | ?share=unshared | `50 of 174 documents`, 50 rows, 0 public among rendered ids in Postgres |
| 18 | ?q=latency | `20 documents`, 20 rows |
| AC-2 end | ?category=research&type=deep&status=published&q=latency&share=shared | `7 documents`, 7 rows |
| 21 | ?category=deep-research&share=unshared | `0 documents`; `No matches`; `Nothing matches these filters.`; Clear filters button; no empty-archive panel; 0 rows |
| 21b | ...&q=latency | `0 documents`; `Nothing matched &quot;latency&quot; with these filters.` |
| — | /library?q=zzzznothing | device returns 20 nearest-vector rows (vector leg has no floor — sprint-09 declared deviation), so the q-only `Nothing matched "{q}".` string is unreachable in this world; the variant logic is in place |

`undefined` appears only inside the RSC flight payload ($undefined markers),
never in row text.

## Chrome walk (green-walk.mjs, real Chromium 1440x900, real form sign-in)

green-walk.json + step-15..22.png here: 31/31 assertions PASS, including
the four group order, the 19-chip Category group wrapping (72px tall,
scrollWidth == clientWidth == 1440), chips surviving the query, no
`undefined`/`Public since` row text under Shared, both one-click clears
landing on exactly `http://127.0.0.1:8788/library` with the search input
emptied and zero pressed chips.

## Regression flows (regression/ here)

| flow | world | result |
|---|---|---|
| sprint-09 UC-LIB-01/a-half-remembered-fragment… (gate step 33) | facet world | exit 0, `1 passed (8.4s)` |
| sprint-09 UC-LIB-01/an-exact-phrase-typed-verbatim… (gate step 34) | facet world | exit 0, `1 passed (1.8s)` |
| sprint-08 UC-SHELL-02/… run A (empty leg) | empty world | exit 0, `1 passed (2.9s)` |
| sprint-08 UC-SHELL-02/… run B (unreachable leg; run B SIGTERMed the live external origin, pid verified dead, port quiet) | full world, external origin | exit 0, `1 passed (1.7s)` |
| sprint-07 UC-SHELL-01/one-sign-in-reaches… (gate step 36) | default world (19 docs) | exit 0, `1 passed (12.6s)` |

## Gates

- `pnpm --filter @holocron/web run typecheck` — exit 0
- biome check on the seven WRITE-ALLOWED files — exit 0
- AC/TC flow proofs (AC-1..AC-5, TC-1..TC-7) run after LIB10-006/007 land
  their locked flows (wave E/F), per the task's DEPENDENCIES note.
