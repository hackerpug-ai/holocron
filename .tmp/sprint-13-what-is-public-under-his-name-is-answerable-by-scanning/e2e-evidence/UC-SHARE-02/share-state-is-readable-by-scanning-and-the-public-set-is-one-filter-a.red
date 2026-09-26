@@RUN-FLOW flow=UC-SHARE-02/share-state-is-readable-by-scanning-and-the-public-set-is-one-filter-a sprint=sprint-13-what-is-public-under-his-name-is-answerable-by-scanning expect=red cmd_sha=a4e4eb9edb09633e9a0a488773ce833e3fc0a7dee6a63506db80415fac9039ce head=8e4c8dbaa1e869e780bf3df636695b0a49122300+dirty at=2026-09-26T04:18:03Z@@
+ E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/share-state-by-scanning.spec.ts --project=chromium --grep "UC-SHARE-02/share-state-is-readable-by-scanning-and-the-public-set-is-one-filter-a"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-13/share-state-by-scanning.spec.ts:211:1 › UC-SHARE-02/share-state-is-readable-by-scanning-and-the-public-set-is-one-filter-a (1.5s)


  1) [chromium] › e2e/sprint-13/share-state-by-scanning.spec.ts:211:1 › UC-SHARE-02/share-state-is-readable-by-scanning-and-the-public-set-is-one-filter-a 

    Error: the scan saw 200 distinct documents

    expect(received).toBe(expected) // Object.is equality

    Expected: 200
    Received: 50

      284 |       "identified by title",
      285 |   ).toBe(scan.rows.length);
    > 286 |   expect(new Set(ids).size, "the scan saw 200 distinct documents").toBe(
          |                                                                    ^
      287 |     world.documents,
      288 |   );
      289 |
        at /Users/justinrich/Projects/holocron/.tmp/E2E13-002-red-worktree/packages/web/e2e/sprint-13/share-state-by-scanning.spec.ts:286:68

    attachment #1: video (video/webm) ──────────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-13-share-state-by-s-e5276--public-set-is-one-filter-a-chromium/video.webm
    ────────────────────────────────────────────────────────────────────────────────────────────────

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-13-share-state-by-s-e5276--public-set-is-one-filter-a-chromium/error-context.md

    attachment #3: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-13-share-state-by-s-e5276--public-set-is-one-filter-a-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-13-share-state-by-s-e5276--public-set-is-one-filter-a-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-13/share-state-by-scanning.spec.ts:211:1 › UC-SHARE-02/share-state-is-readable-by-scanning-and-the-public-set-is-one-filter-a 
undefined
/Users/justinrich/Projects/holocron/.tmp/E2E13-002-red-worktree/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-13/share-state-by-scanning.spec.ts --project=chromium --grep UC-SHARE-02/share-state-is-readable-by-scanning-and-the-public-set-is-one-filter-a
@@GATE-EXIT=1@@
