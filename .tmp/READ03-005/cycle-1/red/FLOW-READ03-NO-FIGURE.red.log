@@RUN-FLOW flow=UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking sprint=sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened expect=red cmd_sha=da850faececa8024177e38e7b3b7d28858e1c61eacdd6767b9bafaf12edaed0e head=a6107994ea26f1e52cfeea5beb13d09e2ca93c88+dirty at=2026-09-09T11:07:54Z@@
+ pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-04/no-figure-unfurl.spec.ts:44:1 › UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking (384ms)


  1) [chromium] › e2e/sprint-04/no-figure-unfurl.spec.ts:44:1 › UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking › gate step 14 — the figure-less document unfurls with real prose and zero leaked hostility 

    Error: og:title is the locked literal (Usage-based billing rollout)

    expect(received).toBe(expected) // Object.is equality

    Expected: "Usage-based billing rollout"
    Received: null

      66 |       extractMetaContent(plainHtml, "og:title", "property"),
      67 |       "og:title is the locked literal (Usage-based billing rollout)",
    > 68 |     ).toBe("Usage-based billing rollout");
         |       ^
      69 |
      70 |     const description =
      71 |       extractMetaContent(plainHtml, "og:description", "property") ?? "";
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/READ03-005/packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts:68:7
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/READ03-005/packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts:54:3

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-04-no-figure-unfurl-def7e-as-something-worth-clicking-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-04-no-figure-unfurl-def7e-as-something-worth-clicking-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-04-no-figure-unfurl-def7e-as-something-worth-clicking-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-04/no-figure-unfurl.spec.ts:44:1 › UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/READ03-005/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking
@@GATE-EXIT=1@@
