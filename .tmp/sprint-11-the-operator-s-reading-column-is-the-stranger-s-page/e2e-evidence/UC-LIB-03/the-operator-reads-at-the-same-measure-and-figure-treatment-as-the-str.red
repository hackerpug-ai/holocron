@@RUN-FLOW flow=UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str sprint=sprint-11-the-operator-s-reading-column-is-the-stranger-s-page expect=red cmd_sha=96a39d77c4e32bfb12329b8a3d7a68b32bcf9230c673237611612f4b2c6c9e97 head=2bc341c1df77fa916973de910812adcaf5a3bd1c at=2026-09-19T05:32:12Z@@
+ E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-11/reading-column-parity.spec.ts:197:1 › UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str (15.7s)


  1) [chromium] › e2e/sprint-11/reading-column-parity.spec.ts:197:1 › UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str › open /library and click row 8's title link 

    TimeoutError: locator.getAttribute: Timeout 15000ms exceeded.
    Call log:
      - waiting for getByTestId('library-row').nth(7).getByRole('link', { name: 'Edge Inference Cost Curves', exact: true })


       at sprint-11/reading-column-world.ts:224

      222 |   }
      223 |   const link = row.getByRole("link", { name: DOC_12_TITLE, exact: true });
    > 224 |   const href = await link.getAttribute("href", { timeout: 15_000 });
          |                           ^
      225 |   if (href !== `/library/${documentId}`) {
      226 |     throw new Error(
      227 |       `row ${rowIndex + 1}'s title link carries href ` +
        at openRowDocument (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-004/packages/web/e2e/sprint-11/reading-column-world.ts:224:27)
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-004/packages/web/e2e/sprint-11/reading-column-parity.spec.ts:211:5
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-004/packages/web/e2e/sprint-11/reading-column-parity.spec.ts:209:3

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-11-reading-column-p-6bfdf-figure-treatment-as-the-str-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-11-reading-column-p-6bfdf-figure-treatment-as-the-str-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-11-reading-column-p-6bfdf-figure-treatment-as-the-str-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-11/reading-column-parity.spec.ts:197:1 › UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-004/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str
@@GATE-EXIT=1@@
