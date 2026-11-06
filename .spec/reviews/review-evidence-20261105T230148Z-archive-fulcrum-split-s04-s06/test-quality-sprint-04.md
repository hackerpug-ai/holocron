# Test-quality seat — Sprint 04 "Watch the move and know it worked"

**Provenance:** This seat report is an extract of the test-quality material produced by the same
independent agent pass that wrote `domain-sprint-04.md` (lines 245–298 and the gate table at
302–344). It is reproduced here as its own raw report so the review contract's standing seat has a
distinct file. The agent assessed both seats in one isolated pass; the two seats were not separate
processes. That is disclosed in the final report's Limits.

**Mode:** planning. No runtime results exist. Every assessment is a planning assessment.

## Oracle strength — does the observation discriminate correct from broken?

Strong: SHR-001's `compareShareLinks()` compares token, document and live state and its contract
says "a count-only check would have called this move done"; LOAD-004's read-back-and-hash;
LOAD-006's first-index fingerprint; LOAD-005's exact-id check; MOVE-007's five negatives;
MOVE-003's quiet-only-when-nothing-changed plus `pg_stat_activity` 0; MOVE-004's refusal pair.

Weak: the binding gate sentence's floors 1,825/11,522 sit below observed 1,886/11,895 (R-15), so a
3.2% truncation passes; step 13's `"docs": 1886` is a count-only literal (R-5); step 14's "hits at
least 90 percent" is a ratio over possibly-wrong content; step 18's "exactly one row" is brittle;
step 22's "prints 0" has no positive control and its precondition is not guaranteed (R-3).

## Fixture reality — do planned fixtures use real dependencies and meaningful state?

Strong: real 200-document fixture seeded by the old system's own commands; real rehearsal
D1/R2/Vectorize stack; real MCP SDK client against the deployed door; real restored Postgres with
the fleet's real embed role; SHR-001 uses real scratch Postgres + run-scoped local D1; the human
gate uses the real production snapshot. No stubs-by-plan found; the policies ban mocks/skips and
the tasks forbid direct D1/Vectorize access from the new-archive side.

Risky: MOVE-001/2/3 AC-2 and MOVE-007's old-side oracle need the holocron host and the home
fleet's embed role; the plan does not declare how CI obtains host/fleet access. LOAD-006's AC-1
needs `OPENAI_API_KEY` and does not state its absent-key branch. These are observations; the
integration lane is `PLATFORM_IT=1`-gated.

## Negative paths — would the planned test notice rejection failures and wrong side effects?

Well covered: LOAD-001/AC-3, LOAD-002/AC-2, LOAD-003/AC-1 (untouched rows byte-identical),
LOAD-004/AC-2, LOAD-004/AC-3, LOAD-005/AC-1 (missing+extra id), LOAD-006/AC-2, MOVE-001/AC-1
(checksum+listing identical), MOVE-003/AC-1, MOVE-004/AC-1, MOVE-006/AC-1, MOVE-006/AC-2,
MOVE-007/AC-1 (five negatives), SHR-001/AC-2, MOVE-010/AC-1, MOVE-011/AC-1.

Gaps: steps 15/16 have no failure branch (R-14); step 22's "0" lacks a positive control and can
pass vacuously; step 30 has no "no rows changed" branch (R-7); MOVE-008's "documents 1 or more"
shares that assumption.

## Findings (test-reality lens)

R-14 (LOW) — embedding and bucket-counter waits have no timeout or failure branch. Source-traced;
HIGH confidence on the missing branch. Fix: add explicit timeouts and failing output.
R-15 (MEDIUM) — the gate sentence's count floors are weak oracles below the observed counts; a 3.2%
truncation passes. Source-traced; HIGH on contradiction, MEDIUM on likelihood. Fix with R-1.
R-3 (MEDIUM) — step 22's "prints 0" is over-strong and its precondition is not guaranteed by the
owner instruction. Source-traced; HIGH on contradiction, MEDIUM on likelihood. Fix: state the
archive-wide rule or relax to the named document.
R-5 (MEDIUM) — hard-coded count literals in steps 11/13/19/26/27 are brittle count-only oracles.
Source-traced; HIGH. Fix: use the snapshot's count.
R-7 (LOW) — step 30 assumes document changes in the 7-day window. Source-traced; MEDIUM. Fix: add a
zero-row branch or seed one change.

## Coverage and limits

No runtime exists. The automated oracles' host/fleet reachability in CI is unresolved. The bodies
of 16 of 17 task files were not read in full. Mutation probes were not run (no implementation).
