@@RUN-FLOW flow=EDGE-PROD/access-policy-accepts-the-service-token sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=a4de160807ca31f5b2b068b80693862a2ba0c26a20d8c880dd861a46dfe23ba0 head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:13:47Z@@
+ CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-access-policy.test.mjs -t "EDGE-PROD/access-policy-accepts-the-service-token"
bun test v1.4.2 (744846f84)

packages/web/e2e/sprint-06/gate06-access-policy.test.mjs:
79 |       );
80 | 
81 |       expect(
82 |         credentialed.status,
83 |         `the credentialed request to the Access policy on origin-docs.holocrnlib.com must pass (404 = passed, no fixture behind the probe path)`,
84 |       ).toBe(404);
             ^
error: the credentialed request to the Access policy on origin-docs.holocrnlib.com must pass (404 = passed, no fixture behind the probe path)

Expected: 404
Received: 403

      at <anonymous> (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/e2e/sprint-06/gate06-access-policy.test.mjs:84:9)
(fail) EDGE-PROD — read-only production state (gate06-access-policy) > EDGE-PROD/access-policy-accepts-the-service-token [501.77ms]

 0 pass
 1 fail
 1 expect() calls
Ran 1 test across 1 file. [515.00ms]
@@GATE-EXIT=1@@
