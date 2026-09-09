@@RUN-FLOW flow=UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata sprint=sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened expect=red cmd_sha=f7119faec3a597a8d609df2104c432c1f65f10485b990106f8fb6faffe4e16a5 head=a6107994ea26f1e52cfeea5beb13d09e2ca93c88+dirty at=2026-09-09T11:07:44Z@@
+ pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata"

Running 1 test using 1 worker

  ✘  1 [chromium] › e2e/sprint-04/opengraph-metadata.spec.ts:51:1 › UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata (28ms)


  1) [chromium] › e2e/sprint-04/opengraph-metadata.spec.ts:51:1 › UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata › gate step 5 — og:title is the document title verbatim, exactly once 

    Error: og:title occurs exactly once

    expect(received).toBe(expected) // Object.is equality

    Expected: 1
    Received: 0

      72 |       countMeta(html, "og:title", "property"),
      73 |       "og:title occurs exactly once",
    > 74 |     ).toBe(1);
         |       ^
      75 |     expect(
      76 |       extractMetaContent(html, "og:title", "property"),
      77 |       "og:title equals documents.title verbatim (Edge Inference Cost Curves)",
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/READ03-005/packages/web/e2e/sprint-04/opengraph-metadata.spec.ts:74:7
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/READ03-005/packages/web/e2e/sprint-04/opengraph-metadata.spec.ts:60:3

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-04-opengraph-metada-60d9e-h-and-twitter-card-metadata-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-04-opengraph-metada-60d9e-h-and-twitter-card-metadata-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-04-opengraph-metada-60d9e-h-and-twitter-card-metadata-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-04/opengraph-metadata.spec.ts:51:1 › UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/READ03-005/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata
@@GATE-EXIT=1@@
