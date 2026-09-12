@@RUN-FLOW flow=UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach sprint=sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge expect=red cmd_sha=e972f142a9d36b151e64b041c71f0df123e1100fb4d004948c7c1c057974685b head=b3e85e099b366170c3c621d4657c2796d10260fb+dirty at=2026-09-12T00:07:28Z@@
+ pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-05/withdrawn-edge-cache.spec.ts:238:1 › UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach (2.6s)


  1) [chromium] › e2e/sprint-05/withdrawn-edge-cache.spec.ts:238:1 › UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach 

    Error: the window holds at most one /article/share-e2e-revoked fill line in total — a second fill line means a repeat visit reached the device and the negative cache failed

    expect(received).toBeLessThanOrEqual(expected)

    Expected: <= 1
    Received:    2

      313 |     `the window holds at most one /article/${E2E_REVOKED_SHARE_TOKEN} fill line in total — ` +
      314 |       "a second fill line means a repeat visit reached the device and the negative cache failed",
    > 315 |   ).toBeLessThanOrEqual(1);
          |     ^
      316 |   if (firstStamp === "HIT") {
      317 |     expect(
      318 |       revokedLines.length,
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/RED-BASE/packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts:315:5

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-05-withdrawn-edge-c-39482-e-so-dead-links-never-reach-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-05-withdrawn-edge-c-39482-e-so-dead-links-never-reach-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-05-withdrawn-edge-c-39482-e-so-dead-links-never-reach-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-05/withdrawn-edge-cache.spec.ts:238:1 › UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/RED-BASE/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach
@@GATE-EXIT=1@@
