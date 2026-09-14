@@RUN-FLOW flow=EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=69247095e640ff08e9fc78a3de4fee3796c6897b1e938898d58674decd8d251a head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:07:35Z@@
+ pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-06/token-matrix-live.spec.ts:388:1 › EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception (2.2s)


  1) [chromium] › e2e/sprint-06/token-matrix-live.spec.ts:388:1 › EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception › every reachable hostile path resolves as document-or-withdrawn HTML 

    Error: relative-dot-segment-into-api answers 200, 404 or 308 (got 403)

    expect(received).toContain(expected) // indexOf

    Expected value: 403
    Received array: [200, 404, 308]

      413 |         [200, 404, 308],
      414 |         `${hostileCase.case} answers 200, 404 or 308 (got ${hostileCase.status})`,
    > 415 |       ).toContain(hostileCase.status);
          |         ^
      416 |       expect(
      417 |         hostileCase.contentType.startsWith("text/html"),
      418 |         `${hostileCase.case} content-type begins text/html (got ${hostileCase.contentType})`,
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-4/packages/web/e2e/sprint-06/token-matrix-live.spec.ts:415:9
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-4/packages/web/e2e/sprint-06/token-matrix-live.spec.ts:410:3

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-06-token-matrix-liv-b833c-e-named-zone-edge-exception-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-06-token-matrix-liv-b833c-e-named-zone-edge-exception-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-06-token-matrix-liv-b833c-e-named-zone-edge-exception-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-06/token-matrix-live.spec.ts:388:1 › EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-4/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception
@@GATE-EXIT=1@@
