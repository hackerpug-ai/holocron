@@RUN-FLOW flow=UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page sprint=sprint-12-one-document-one-link-verified-before-it-is-sent expect=red cmd_sha=7a207be892742e9ea67e61e6700e9484f7ce9a1a0757e395a2f380b275ba2e1a head=7e96da59304ce0357ee4b6946cb97d97a4bfef3a+dirty at=2026-09-24T14:21:41Z@@
+ E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/publish-copy-and-open.spec.ts --project=chromium --grep "UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page"

Running 1 test using 1 worker

(node:95643) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
  ✘  1 [chromium] › e2e/sprint-12/publish-copy-and-open.spec.ts:231:1 › UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page (153ms)


  1) [chromium] › e2e/sprint-12/publish-copy-and-open.spec.ts:231:1 › UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page 

    Error: the held world is not the gate's default seed (E2E_SEED_MODE=full on the private holocron_nonprod cluster): observed doc7 token = mcp-d823b501-298f-4f6c-9ce1-7623da301bc2, the default world requires share-e2e-legacy — re-seed with E2E_SEED_MODE=full pnpm e2e:web --no-playwright --hold (the seed gate must print documents=19 document_assets=6) before re-running (fail-closed: a wrong world proves nothing)

       at sprint-12/share-world.ts:221

      219 |
      220 |   if (problems.length > 0) {
    > 221 |     throw new Error(
          |           ^
      222 |       "the held world is not the gate's default seed (E2E_SEED_MODE=full on " +
      223 |         "the private holocron_nonprod cluster): " +
      224 |         `${problems.join("; ")} — re-seed with E2E_SEED_MODE=full ` +
        at readShareWorld (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-002/packages/web/e2e/sprint-12/share-world.ts:221:11)
        at /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-002/packages/web/e2e/sprint-12/publish-copy-and-open.spec.ts:243:3

    Error Context: ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-12-publish-copy-and-611f2-the-recipient-s-actual-page-chromium/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────────────────────
    ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-12-publish-copy-and-611f2-the-recipient-s-actual-page-chromium/trace.zip
    Usage:

        pnpm exec playwright show-trace ../../.tmp/e2e-web/run-artifacts/playwright-results/sprint-12-publish-copy-and-611f2-the-recipient-s-actual-page-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/sprint-12/publish-copy-and-open.spec.ts:231:1 › UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page 
undefined
/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-12-one-document-one-link-verified-before-it-is-sent/E2E12-002/packages/web:
 ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1: playwright test packages/web/e2e/sprint-12/publish-copy-and-open.spec.ts --project=chromium --grep UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page
@@GATE-EXIT=1@@
