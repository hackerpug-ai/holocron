@@RUN-FLOW flow=UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing sprint=sprint-13-what-is-public-under-his-name-is-answerable-by-scanning expect=red cmd_sha=e5da290b1f3ca72094c21a46a108f08413f903cda0d5deecd9fcac657684e0ac head=f808cba264509374eb0b1704ff26e6a002292bce+dirty at=2026-09-26T20:59:08Z@@
+ E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/toggled-row-state.spec.ts --project=chromium --grep "UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-13/toggled-row-state.spec.ts:283:1 › UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing (1.3s)


  1) [chromium] › e2e/sprint-13/toggled-row-state.spec.ts:283:1 › UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing 

    Error: 7 rows read Public before the share

    expect(received).toBe(expected) // Object.is equality

    Expected: 7
    Received: 0

      326 |     const summaryBefore = (await summary.innerText()).trim();
      327 |     expect(postgresBefore, "psql reads f|NULL before the share").toBe("f|NULL");
    > 328 |     expect(cellRowsBefore, "7 rows read Public before the share").toBe(7);
          |                                                                   ^
      329 |     expect(summaryBefore, "the summary reads 26 public before the share").toBe(
      330 |       "26 public",
      331 |     );
        at /private/tmp/e2e13-003-red-wt/packages/web/e2e/sprint-13/toggled-row-state.spec.ts:328:67

    attachment #1: video (video/webm) ──────────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-13-toggled-row-stat-030c5-nd-warns-against-re-sharing-chromium/video.webm
    ────────────────────────────────────────────────────────────────────────────────────────────────

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-13-toggled-row-stat-030c5-nd-warns-against-re-sharing-chromium/error-context.md

    attachment #3: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-13-toggled-row-stat-030c5-nd-warns-against-re-sharing-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-13-toggled-row-stat-030c5-nd-warns-against-re-sharing-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-13/toggled-row-state.spec.ts:283:1 › UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing 
undefined
/private/tmp/e2e13-003-red-wt/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-13/toggled-row-state.spec.ts --project=chromium --grep UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing
@@GATE-EXIT=1@@
