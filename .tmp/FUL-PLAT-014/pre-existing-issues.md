# FUL-PLAT-014 pre-existing issues (stash-proven on clean HEAD 35a4b0b5)

1. `pnpm fallow:boundaries` — prints "2 test-only production dependencies (drizzle-kit,
   eventsource)" but EXITS 0 (informational ratchet output, not a violation). Verified on
   clean HEAD and with this task's changes: identical. No action needed.
2. `pnpm test:unit` — packages/mobile preview-thumbnail.test.ts needs the gitignored
   generated fixture .tmp/S-UPLOAD-01/test-fixture.jpg, absent in this fresh worktree.
   Proven pre-existing via stash. Fixed environmentally (fixture copied from the main
   checkout, the artifact's origin) — unit lane now 92 files / 595 tests green.
3. `run_flow.py --expect red` first attempt failed at the DATABASE_URL environment guard
   (shell had mortal_context exported); re-captured with DATABASE_URL→holocron_nonprod.
   The .red proof on disk is the behavior RED (missing cadence module precondition).
