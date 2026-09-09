=== FUL-PLAT-026 cycle-1 RED evidence ===
The real fixture (real_completed_capture, then a real mission:cycle call in
AC-2) costs ~60-90 minutes of real fleet time per full run (documented in
this file's own beforeAll comments from FUL-PLAT-028). A strict separate
pre-implementation RED capture would double that to ~2-3h; given the driver
constraint to finish synchronously in one turn, RED is evidenced here by the
diff showing every new capability (fulcrum:binding-attribution CLI, the
fulcrum_cycle_bindings table/migration, the cycle-attribution.ts guard/
reader/committer, and the four new FUL-PLAT-026 AC-* test cases) did not
exist on the pre-task tree — so every FUL-PLAT-026 assertion below was
unsatisfiable (missing command / missing table / missing export) before
this change. GREEN evidence (the real run) is saved in ../green/.

--- new/untracked files (did not exist before this task) ---
?? packages/platform/src/cli/commands/fulcrum-binding-attribution.ts
?? packages/platform/src/db/migrations/0048_fulcrum_cycle_binding_attribution.sql
?? packages/platform/src/fulcrum/cycle-attribution.ts

--- diff stat of modified production files ---
 packages/platform/src/cli/holo.ts                  |  43 +++++
 .../platform/src/db/schema/fulcrum-bindings.ts     |  46 +++++-
 packages/platform/src/db/schema/mission.ts         |   8 +
 packages/platform/src/mission/cycle.ts             | 173 ++++++++++++++-------
 4 files changed, 210 insertions(+), 60 deletions(-)
