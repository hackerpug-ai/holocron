@@RUN-FLOW flow=READ06-CANON/canonical-string-is-stable-on-the-live-zone sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=684c42c0a14d99d7d32bdec022ce522a0a9658981c0116b48c84cc03100bda93 head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:07:38Z@@
+ pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep "READ06-CANON/canonical-string-is-stable-on-the-live-zone"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-06/canonical-origin-live.spec.ts:149:1 › READ06-CANON/canonical-string-is-stable-on-the-live-zone (110ms)


  1) [chromium] › e2e/sprint-06/canonical-origin-live.spec.ts:149:1 › READ06-CANON/canonical-string-is-stable-on-the-live-zone › the UNSPOOFED document carries exactly one canonical element stating the literal public origin 

    Error: the unspoofed document carries exactly 1 canonical element (status 404, content-type text/html; charset=UTF-8)

    expect(received).toBe(expected) // Object.is equality

    Expected: 1
    Received: 0

      164 |       countCanonical(observed.body),
      165 |       `the unspoofed document carries exactly 1 canonical element (status ${observed.status}, content-type ${observed.contentType})`,
    > 166 |     ).toBe(1);
          |       ^
      167 |     expect(
      168 |       canonicalHref(observed.body),
      169 |       "the unspoofed canonical href is the hardcoded literal public page URL",
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-4/packages/web/e2e/sprint-06/canonical-origin-live.spec.ts:166:7
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-4/packages/web/e2e/sprint-06/canonical-origin-live.spec.ts:156:3

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-06-canonical-origin-dacd9--is-stable-on-the-live-zone-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-06-canonical-origin-dacd9--is-stable-on-the-live-zone-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-06-canonical-origin-dacd9--is-stable-on-the-live-zone-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-06/canonical-origin-live.spec.ts:149:1 › READ06-CANON/canonical-string-is-stable-on-the-live-zone 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-4/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-06/canonical-origin-live.spec.ts --project=chromium --grep READ06-CANON/canonical-string-is-stable-on-the-live-zone
@@GATE-EXIT=1@@
