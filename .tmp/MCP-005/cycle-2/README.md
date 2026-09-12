# MCP-005 — cycle-2 (post-rebase onto main @ 237ddb85a, seed v19)

Rebased 662fa9f4b -> 07467615e per the driver's shared-database hazard note
(worktree carried the v18 seed; holocron_nonprod is shared across sibling worktrees).
Re-verified everything against the v19 base with the NEW seed script:

- lockstep: PASS (3) FAIL (0)
- wrapper (fresh origin boot, pid from .tmp/MCP-005/origin.log): 4 pass / 0 fail / 2 prod-skips
- mint gate: exit 0, no-drift verdict + PASS
- default revoke gate: exit 0, four records byte-identical
- targeted revoke gate: exit 0, post-revocation GET /article/share-e2e-long -> 404
- pnpm typecheck clean; biome clean on the lockstep file

v19 fixtures unchanged for this task: …b00000000012/share-e2e-long and
…b00000000013/share-e2e-revoked both public with seeded tokens; corpus 19 docs,
6 document_assets (FIX-PLAT-014-1's retired pin). share-e2e-figures moved to
…b000000000c (health probes key on the token, not the id — no driver change needed).
