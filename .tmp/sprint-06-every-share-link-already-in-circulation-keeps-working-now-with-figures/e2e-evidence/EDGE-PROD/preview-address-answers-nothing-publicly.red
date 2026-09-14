@@RUN-FLOW flow=EDGE-PROD/preview-address-answers-nothing-publicly sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=3052a4ce3782dba99298977600f2f1a4afef421bad3faaec707887fbd8247b45 head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:14:37Z@@
+ CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs -t "EDGE-PROD/preview-address-answers-nothing-publicly"
bun test v1.4.2 (744846f84)

packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs:
86 |         expect(preview.connectionFailure).toBeTruthy();
87 |       } else {
88 |         expect(
89 |           preview.status,
90 |           `the preview address ${PREVIEW_URL} must answer 404 (or refuse the connection) — workers_dev:false is permanent post-cutover, never 200`,
91 |         ).toBe(404);
               ^
error: the preview address https://docs.holocrnlib.com must answer 404 (or refuse the connection) — workers_dev:false is permanent post-cutover, never 200

Expected: 404
Received: 200

      at <anonymous> (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs:91:11)
(fail) EDGE-PROD — read-only production state (gate06-preview-and-hostname-state) > EDGE-PROD/preview-address-answers-nothing-publicly [1023.90ms]

 0 pass
 1 fail
 1 expect() calls
Ran 1 test across 1 file. [1038.00ms]
@@GATE-EXIT=1@@
