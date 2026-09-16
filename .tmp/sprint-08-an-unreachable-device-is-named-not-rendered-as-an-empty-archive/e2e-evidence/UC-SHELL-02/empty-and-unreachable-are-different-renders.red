@@RUN-FLOW flow=UC-SHELL-02/empty-and-unreachable-are-different-renders sprint=sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive expect=red cmd_sha=57b5123d9393bc7f2c0d9b5161e6b47cb7764ea529b3070a19b479f1d2eec646 head=7e4e653d3b3aa4d70d7b06e26ff11c8eab23c778+dirty at=2026-09-16T04:31:52Z@@
+ E2E_UNREACHABLE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s08-origin.pid E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --project=chromium --grep "UC-SHELL-02/empty-and-unreachable-are-different-renders"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-08/empty-vs-unreachable.spec.ts:388:1 › UC-SHELL-02/empty-and-unreachable-are-different-renders run A (486ms)


  1) [chromium] › e2e/sprint-08/empty-vs-unreachable.spec.ts:388:1 › UC-SHELL-02/empty-and-unreachable-are-different-renders run A 

    Error: observed 19 rows where 0 expected — E2E_SEED_MODE=empty was declared but the stack rendered a populated archive (the harness ignored the mode); re-boot with E2E_SEED_MODE=empty and confirm the seed gate printed (documents=0 document_assets=0) before re-running (fail-closed)

      434 |   }
      435 |   if (declaredEmpty && observed.rowCount > 0) {
    > 436 |     throw new Error(
          |           ^
      437 |       `observed ${observed.rowCount} rows where 0 expected — E2E_SEED_MODE=empty was declared but the stack rendered a populated archive (the harness ignored the mode); re-boot with E2E_SEED_MODE=empty and confirm the seed gate printed (documents=0 document_assets=0) before re-running (fail-closed)`,
      438 |     );
      439 |   }
        at /private/tmp/s08-red-overlay/packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts:436:11

    attachment #1: video (video/webm) ──────────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-08-empty-vs-unreach-7beab-are-different-renders-run-A-chromium/video.webm
    ────────────────────────────────────────────────────────────────────────────────────────────────

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-08-empty-vs-unreach-7beab-are-different-renders-run-A-chromium/error-context.md

    attachment #3: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-08-empty-vs-unreach-7beab-are-different-renders-run-A-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-08-empty-vs-unreach-7beab-are-different-renders-run-A-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-08/empty-vs-unreachable.spec.ts:388:1 › UC-SHELL-02/empty-and-unreachable-are-different-renders run A 
undefined
/private/tmp/s08-red-overlay/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-08/empty-vs-unreachable.spec.ts --project=chromium --grep UC-SHELL-02/empty-and-unreachable-are-different-renders
@@GATE-EXIT=1@@
