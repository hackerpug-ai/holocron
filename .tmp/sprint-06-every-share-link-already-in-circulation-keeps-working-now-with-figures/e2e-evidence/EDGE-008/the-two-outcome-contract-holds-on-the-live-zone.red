@@RUN-FLOW flow=EDGE-008/the-two-outcome-contract-holds-on-the-live-zone sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=5dab89cdddfcd2e5ec16041b9b3350d4697f20c3e6d8a9282926df0595f921aa head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:07:34Z@@
+ pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep "EDGE-008/the-two-outcome-contract-holds-on-the-live-zone"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-06/token-matrix-live.spec.ts:241:1 › EDGE-008/the-two-outcome-contract-holds-on-the-live-zone (290ms)


  1) [chromium] › e2e/sprint-06/token-matrix-live.spec.ts:241:1 › EDGE-008/the-two-outcome-contract-holds-on-the-live-zone › each reachable case lands in exactly its designed outcome 

    Error: valid-public lands in its designed outcome

    expect(received).toBe(expected) // Object.is equality

    Expected: "document"
    Received: "neither"

      309 |         entry.observedOutcome,
      310 |         `${entry.case} lands in its designed outcome`,
    > 311 |       ).toBe(entry.expectedOutcome);
          |         ^
      312 |     }
      313 |     const outcomes = new Set(entries.map((entry) => entry.observedOutcome));
      314 |     expect(
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-4/packages/web/e2e/sprint-06/token-matrix-live.spec.ts:311:9
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-4/packages/web/e2e/sprint-06/token-matrix-live.spec.ts:305:3

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-06-token-matrix-liv-ed294-ract-holds-on-the-live-zone-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-06-token-matrix-liv-ed294-ract-holds-on-the-live-zone-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-06-token-matrix-liv-ed294-ract-holds-on-the-live-zone-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-06/token-matrix-live.spec.ts:241:1 › EDGE-008/the-two-outcome-contract-holds-on-the-live-zone 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-4/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-06/token-matrix-live.spec.ts --project=chromium --grep EDGE-008/the-two-outcome-contract-holds-on-the-live-zone
@@GATE-EXIT=1@@
