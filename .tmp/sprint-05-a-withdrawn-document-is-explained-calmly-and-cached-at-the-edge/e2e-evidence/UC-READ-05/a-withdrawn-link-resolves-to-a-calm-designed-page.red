@@RUN-FLOW flow=UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page sprint=sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge expect=red cmd_sha=0d85f6e919941eeb0f78394edf6583eadb4ceac42f87fdf3c0747c592aab35a7 head=c907d380a1b3db86d9219f6a9a4c632b4466b878+dirty at=2026-09-12T00:08:59Z@@
+ pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-05/withdrawn-page.spec.ts:206:1 › UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page (897ms)


  1) [chromium] › e2e/sprint-05/withdrawn-page.spec.ts:206:1 › UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page › gate step 9 — a never-minted token serves a byte-identical calm 404 

    Error: the never-minted body is byte-identical to the revoked body — enumeration learns nothing

    expect(received).toBe(expected) // Object.is equality

    Expected: 0
    Received: 1

      460 |       Buffer.compare(revokedBody, neverMintedBody),
      461 |       "the never-minted body is byte-identical to the revoked body — enumeration learns nothing",
    > 462 |     ).toBe(0);
          |       ^
      463 |
      464 |     const neverMintedHtml = neverMintedBody.toString();
      465 |     expect(
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/RED-BASE/packages/web/e2e/sprint-05/withdrawn-page.spec.ts:462:7
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/RED-BASE/packages/web/e2e/sprint-05/withdrawn-page.spec.ts:449:3

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-05-withdrawn-page-U-377bc-ves-to-a-calm-designed-page-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-05-withdrawn-page-U-377bc-ves-to-a-calm-designed-page-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-05-withdrawn-page-U-377bc-ves-to-a-calm-designed-page-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-05/withdrawn-page.spec.ts:206:1 › UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/RED-BASE/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page
@@GATE-EXIT=1@@
