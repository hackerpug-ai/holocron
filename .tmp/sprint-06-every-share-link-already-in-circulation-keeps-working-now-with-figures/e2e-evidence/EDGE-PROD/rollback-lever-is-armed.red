@@RUN-FLOW flow=EDGE-PROD/rollback-lever-is-armed sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=0ae8423800ce86e462be4ae98b07ca492087bef42479fb5972c57fc7f7a136d7 head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:15:37Z@@
+ CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/rollback-lever-is-armed"
bun test v1.4.2 (744846f84)

packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs:
77 |       });
78 | 
79 |       expect(
80 |         routeCount,
81 |         `${INCUMBENT_CONFIG_PATH} must declare the EXACT pattern ${EXACT_ROUTE_PATTERN} exactly once — the incumbent's surviving docs.holocrnlib.com route is the one-command rollback and is never edited`,
82 |       ).toBe(1);
             ^
error: /var/folders/rt/8_hh9gmj43x4763f7_l_nk3c0000gn/T/tmp.1sAlr5ckdT/gate06-red-wrangler.jsonc must declare the EXACT pattern "pattern": "docs.holocrnlib.com" exactly once — the incumbent's surviving docs.holocrnlib.com route is the one-command rollback and is never edited

Expected: 1
Received: 0

      at <anonymous> (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs:82:9)
(fail) EDGE-PROD — read-only production state (gate06-rollback-and-deployments) > EDGE-PROD/rollback-lever-is-armed [2.78ms]

 0 pass
 1 filtered out
 1 fail
 1 expect() calls
Ran 1 test across 1 file. [23.00ms]
@@GATE-EXIT=1@@
