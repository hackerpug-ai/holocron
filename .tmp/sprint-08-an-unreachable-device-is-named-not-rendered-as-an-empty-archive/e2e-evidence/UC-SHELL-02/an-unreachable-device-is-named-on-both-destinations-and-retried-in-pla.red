@@RUN-FLOW flow=UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla sprint=sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive expect=red cmd_sha=ebbdc92f4e82eec017072248cb63f855c73345c27f4cf848eef51c643bf7eb67 head=7e4e653d3b3aa4d70d7b06e26ff11c8eab23c778+dirty at=2026-09-16T04:30:42Z@@
+ E2E_UNREACHABLE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_ORIGIN_PID_FILE=/tmp/s08-origin.pid E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --project=chromium --grep "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-08/device-unreachable-retry.spec.ts:269:1 › UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla (5.7s)


  1) [chromium] › e2e/sprint-08/device-unreachable-retry.spec.ts:269:1 › UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla › the /library reload names the condition in its initial HTML 

    Error: the library render carries the device-unreachable-banner

    expect(locator).toHaveCount(expected) failed

    Locator:  getByTestId('device-unreachable-banner')
    Expected: 1
    Received: 0
    Timeout:  5000ms

    Call log:
      - the library render carries the device-unreachable-banner with timeout 5000ms
      - waiting for getByTestId('device-unreachable-banner')
        14 × locator resolved to 0 elements
           - unexpected value "0"


      368 |       page.getByTestId("device-unreachable-banner"),
      369 |       "the library render carries the device-unreachable-banner",
    > 370 |     ).toHaveCount(1);
          |       ^
      371 |     await expect(
      372 |       page.getByTestId("device-unreachable-banner"),
      373 |       "the banner names the asleep state",
        at /private/tmp/s08-red-overlay/packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts:370:7
        at /private/tmp/s08-red-overlay/packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts:340:3

    attachment #1: video (video/webm) ──────────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-08-device-unreachab-e5f7b-inations-and-retried-in-pla-chromium/video.webm
    ────────────────────────────────────────────────────────────────────────────────────────────────

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-08-device-unreachab-e5f7b-inations-and-retried-in-pla-chromium/error-context.md

    attachment #3: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-08-device-unreachab-e5f7b-inations-and-retried-in-pla-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-08-device-unreachab-e5f7b-inations-and-retried-in-pla-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-08/device-unreachable-retry.spec.ts:269:1 › UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla 
undefined
/private/tmp/s08-red-overlay/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-08/device-unreachable-retry.spec.ts --project=chromium --grep UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla
@@GATE-EXIT=1@@
