@@RUN-FLOW flow=EDGE-PROD/secrets-are-attached sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=2368213793ddf2d1d22040fe7ec9a9710566b145acd7e8e16de7f2b9e1a024f5 head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:13:48Z@@
+ CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t "EDGE-PROD/secrets-are-attached"
bun test v1.4.2 (744846f84)

packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs:
75 | 
76 |       for (const secret of REQUIRED_SECRETS) {
77 |         expect(
78 |           names,
79 |           `wrangler secret list --name ${WORKER_NAME} (the holocron-web Worker) must still report ${secret} attached (exit ${run.status}; stderr: ${(run.stderr ?? "").slice(0, 300)})`,
80 |         ).toContain(secret);
               ^
error: wrangler secret list --name holocron-web-does-not-exist (the holocron-web Worker) must still report CF_ACCESS_CLIENT_ID attached (exit 1; stderr: npm warn Unknown project config "node-linker". This will stop working in the next major version of npm.
[31m✘ [41;31m[[41;97mERROR[41;31m][0m [1mWorker "holocron-web-does-not-exist" not found.[0m

  
  If this is a new Worker, run `wrangler deploy` first to create it.
  Otherwise, check that )

Expected to contain: "CF_ACCESS_CLIENT_ID"
Received: []

      at <anonymous> (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs:80:11)
(fail) EDGE-PROD — read-only production state (gate06-secrets-state) > EDGE-PROD/secrets-are-attached [1988.12ms]

 0 pass
 1 fail
 1 expect() calls
Ran 1 test across 1 file. [2.00s]
@@GATE-EXIT=1@@
