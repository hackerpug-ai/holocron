@@RUN-FLOW flow=UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query sprint=sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants expect=red cmd_sha=d91b82f7bacf237723a05ec9adebf3dca88275c5f731ef83efaed06a869b28c2 head=9030d05083169483e875a47cc276557e0b3b3984+dirty at=2026-09-18T04:49:45Z@@
+ E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-10/chips-narrow-and-combine.spec.ts:157:1 › UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query (30.6s)


  1) [chromium] › e2e/sprint-10/chips-narrow-and-combine.spec.ts:157:1 › UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query › gate leg: press deep-research in Category 

    TimeoutError: locator.click: Timeout 15000ms exceeded.
    Call log:
      - waiting for getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'deep-research', exact: true })


      139 |   // missing `Category` group / `deep-research` chip on the pre-sprint
      140 |   // tree — crisp, instead of riding the whole test timeout.
    > 141 |   await chipButton(page, group, label).click({ timeout: 15_000 });
          |                                        ^
      142 |   await page.waitForURL(
      143 |     (url) =>
      144 |       Object.entries(expectedParams).every(
        at pressChipAndWait (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/LIB10-006/packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts:141:40)
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/LIB10-006/packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts:276:28
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/LIB10-006/packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts:275:3

    attachment #1: video (video/webm) ──────────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-10-chips-narrow-and-b30fe-ve-and-combine-with-a-query-chromium/video.webm
    ────────────────────────────────────────────────────────────────────────────────────────────────

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-10-chips-narrow-and-b30fe-ve-and-combine-with-a-query-chromium/error-context.md

    attachment #3: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-10-chips-narrow-and-b30fe-ve-and-combine-with-a-query-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-10-chips-narrow-and-b30fe-ve-and-combine-with-a-query-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-10/chips-narrow-and-combine.spec.ts:157:1 › UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/LIB10-006/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query
@@GATE-EXIT=1@@
