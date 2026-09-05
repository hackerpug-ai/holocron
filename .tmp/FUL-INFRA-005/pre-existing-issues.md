# FUL-INFRA-005 — pre-existing issues (stash-proofed)

## 1. unit lane: `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`

- Symptom: `missing fixture <worktree>/.tmp/S-UPLOAD-01/test-fixture.jpg` — the
  S-UPLOAD-01 fixture is a gitignored, cwd-relative generated artifact that was
  never generated in this fresh worktree.
- Proof: with all FUL-INFRA-005 changes stashed (`git stash -u`), the test still
  fails on clean HEAD (1 failed / 0 passed).
- Resolution for this task: copied the generated fixture from the main checkout
  into the worktree (`.tmp/S-UPLOAD-01/test-fixture.jpg`, no code change).
  `pnpm test:unit` is now fully green (595 passed).

## 2. `pnpm fallow:boundaries`: "2 test-only dependencies (drizzle-kit, eventsource)"

- Warning-level finding (exit code 0) about `packages/platform/package.json`
  dependencies — file untouched by this task.
- Proof: identical output and exit 0 on clean HEAD with changes stashed.
