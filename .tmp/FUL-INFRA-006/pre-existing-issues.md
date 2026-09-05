# FUL-INFRA-006 — pre-existing issues encountered

## repo-test gate: packages/mobile preview-thumbnail fixture missing (environment)

- Symptom: `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`
  failed the pre-commit `repo-test` (pnpm test:unit) gate with
  `missing fixture <worktree>/.tmp/S-UPLOAD-01/test-fixture.jpg`.
- Proof pre-existing: `git stash -u` → re-run → identical failure (test asserts
  `existsSync` on a gitignored `.tmp` fixture that is never committed).
- Repair: copied the fixture from the main tree
  (`/Users/justinrich/Projects/holocron/.tmp/S-UPLOAD-01/test-fixture.jpg`) into
  this worktree. No source change; unrelated to FUL-INFRA-006 scope.
- Result: gate green; second commit attempt succeeded.
