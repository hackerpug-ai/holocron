# Known problems — holocron

Defects and smells found by a cleanup run or a quality review and not yet fixed. Each line names
its area, what is wrong, and the next command that would show it.

## Recorded 2026-11-03 (sprint-01 cleanup)

- **BLOCKING — production shared key cannot be revoked** — `packages/platform/src/cli/commands/clients.ts:143`. `import-legacy` accepts `agents (shared key)`; `revoke` enforces `NAME_PATTERN` and exits 2. Fix shape: let `revoke` accept any name a row can hold (quote it, keep the control-character guard), keep `NAME_PATTERN` for `issue`, and add the crossing test.
- **Tombstone rescan never advances** — `packages/archive/src/door/tools/delivery-cleanup.ts:562-568,617-636`. `lastObservationAt` is written only on collect/reopen, so every sweep takes the same oldest 100 tombstone rows; a late-completing put against a newer attempt is never observed or deleted while its tombstone says `collected`. Next: `/kb-improvement-plan "tombstone rescan window never advances, packages/archive/src/door/tools/delivery-cleanup.ts:562"`.
- **KEY_REVOKED's action suggests an unrunnable issue command** — `packages/archive/src/door/auth.ts:147`. For an imported name with spaces the 401 body says `holo clients issue agents (shared key) --scopes …`, which `issue` still refuses via `NAME_PATTERN`. The operator can mint a pattern-valid new name, but the named action cannot be run. Next: `/kb-improvement-plan "KEY_REVOKED action names an issue command the CLI refuses, packages/archive/src/door/auth.ts:147"`.
- **Request-body cap claimed, not enforced** — `packages/archive/src/door/limits.ts`. `MAX_REQUEST_BODY_BYTES` records the measured ceiling; the door enforces only `MAX_ROW_BYTES` on `document.content`. Comment corrected; the missing guard is a functional change with its own owner.
- **`parseAnswers` has two implementations with different edges** — `packages/platform/src/cli/commands/clients.ts:813-834` vs `packages/archive/tests/harness/holo-cli.ts:196-214`. A decorative `[` line makes the CLI throw a raw `SyntaxError`; the harness raises a named error.
- **`holo.ts` is 9,300 lines** — pre-existing; keep handing each new command group its own module under `packages/platform/src/cli/commands/`.
- **Node lane collects workerd-only files** — `packages/archive/vitest.config.ts:20` includes `tests/sprint-*/**/*.test.ts`, which matches two `cloudflare:test` files. CI hides it; the package's default lane cannot run green.
