@@RUN-FLOW flow=UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view sprint=sprint-11-the-operator-s-reading-column-is-the-stranger-s-page expect=red cmd_sha=f8522010c3c9c638225c5eeb68a990a9b86fe4cffa03d7e9bed0550122c3cb7c head=8eff2abe6a56a864c5d730db59632758c139e90d at=2026-09-19T06:35:32Z@@
+ E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep "UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-11/citations-and-anchors.spec.ts:221:1 › UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view (15.9s)


  1) [chromium] › e2e/sprint-11/citations-and-anchors.spec.ts:221:1 › UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view › open /library and click row 2's title link 

    TimeoutError: locator.getAttribute: Timeout 15000ms exceeded.
    Call log:
      - waiting for getByTestId('library-row').nth(1).getByRole('link', { name: 'Edge Inference Cost Curves', exact: true })


       at sprint-11/reading-column-world.ts:224

      222 |   }
      223 |   const link = row.getByRole("link", { name: DOC_12_TITLE, exact: true });
    > 224 |   const href = await link.getAttribute("href", { timeout: 15_000 });
          |                           ^
      225 |   if (href !== `/library/${documentId}`) {
      226 |     throw new Error(
      227 |       `row ${rowIndex + 1}'s title link carries href ` +
        at openRowDocument (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-005/packages/web/e2e/sprint-11/reading-column-world.ts:224:27)
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-005/packages/web/e2e/sprint-11/citations-and-anchors.spec.ts:249:5
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-005/packages/web/e2e/sprint-11/citations-and-anchors.spec.ts:247:3

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-11-citations-and-an-12d4c-ide-the-operator-s-own-view-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-11-citations-and-an-12d4c-ide-the-operator-s-own-view-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-11-citations-and-an-12d4c-ide-the-operator-s-own-view-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-11/citations-and-anchors.spec.ts:221:1 › UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-005/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-11/citations-and-anchors.spec.ts --project=chromium --grep UC-LIB-03/citations-and-anchors-work-inside-the-operator-s-own-view
@@GATE-EXIT=1@@
