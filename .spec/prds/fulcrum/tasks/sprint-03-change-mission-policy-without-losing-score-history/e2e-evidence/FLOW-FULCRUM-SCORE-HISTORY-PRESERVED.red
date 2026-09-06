@@RUN-FLOW flow=FLOW-FULCRUM-SCORE-HISTORY-PRESERVED sprint=sprint-03-change-mission-policy-without-losing-score-history expect=red head=e389eb5aa211beeab9e8b81717a58fcf681f3d96 at=2026-09-06T23:24:18Z@@

BLOCKER — the declared VERIFY command for this flow cannot be executed from this
worktree:

  PLATFORM_IT=1 pnpm vitest run --project integration \
    packages/platform/tests/integration/sprint-03/score-history.test.ts \
    -t "FLOW-FULCRUM-SCORE-HISTORY-PRESERVED"

`packages/platform/tests/integration/sprint-03/score-history.test.ts` does not
exist anywhere in this repository's history (checked `git log --all` for the
path: zero hits) or in the sibling FUL-INFRA-010 worktree, whose branch
(`kb-run-sprint/sprint-03/FUL-INFRA-010`) is still at the wave-D base commit
e389eb5a with a clean tree — the file is FUL-INFRA-010's AC-2 deliverable and
has not landed. This task's own scope explicitly prohibits authoring it
(`packages/platform/tests/integration/sprint-03/*.test.ts` is writeProhibited;
the task text calls the file "FUL-INFRA-010's (consumed read-only)").
Running the vitest command as written fails with "no test files found" for
missing test infrastructure, not for the missing product behavior the RED
proof is supposed to demonstrate — capturing that output here would misrepresent
an infra-completeness gap as a behavioral RED, so it is not captured as if it
satisfied the contract.

--------------------------------------------------------------------------------
REAL RED evidence that DOES exist for this exact migration against this exact
database (holocron_nonprod), captured by FUL-PLAT-017 before this task ran —
quoted verbatim with provenance, not fabricated by this task:

  source:      commit 85c4a18624ffdad3ac51a2c5b2725a1810ff9371
  file:        .tmp/FUL-PLAT-017/cycle-1/red/AC-4-pre-migration-equality-query.txt
  captured at: pre-migration state, holocron_nonprod, real psql

    ERROR:  column "contract_version" does not exist
    LINE 1: ...ores) = (select count(*) from belief_scores where contract_v...
                                                               ^

  file:        .tmp/FUL-PLAT-017/cycle-1/red/AC-4-pre-migration-row-count.txt
    356

By the time this task (FUL-INFRA-011) ran, holocron_nonprod already had
migration 0045 applied (see MIGRATION-0045-SAFETY.log): drizzle_migrations
row id=46, hash=0045_belief_scores_contract_version.sql, created_at
2026-09-06 15:32:40-06 — landed by FUL-PLAT-017's own live-apply verification
run, ~1h50m before this task started. Re-deriving a fresh pre-migration error
on the live target would require dropping/reverting the applied column by
hand-running SQL against holocron_nonprod outside `./bin/holo db:migrate`,
which this task's own critical constraints explicitly forbid ("MUST apply
through the canonical runner ... never hand-run SQL against the database"),
and would risk breaking concurrently-running sprint-03 work that already
depends on the column being present. No other database may be substituted
(writeProhibited: "any database other than holocron_nonprod").

@@GATE-EXIT=BLOCKED@@
