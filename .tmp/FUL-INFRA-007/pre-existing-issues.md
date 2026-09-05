# Pre-existing failures proven via git stash + rerun (before any fix attempt)
Test: packages/mobile/tests/components/improvements/preview-thumbnail.test.ts (S-UPLOAD-01 AC-4)
Failure: missing fixture <worktree>/.tmp/S-UPLOAD-01/test-fixture.jpg — deterministic, unrelated to platform inference diff.
Proof: with all FUL-INFRA-007 changes stashed (git stash -u), vitest run --project unit on that file still fails with the identical AssertionError (rerun_exit=1, /tmp/preexisting-proof.log).
Resolution: restored the generated fixture from the main repo checkout into this worktree's gitignored .tmp (no tracked file changed); unit gate then green (594 passed).
