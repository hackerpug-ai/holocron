@@RUN-FLOW flow=EDGE-PROD/deployment-histories-are-intact sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=87b3aa2e8b316accf1c8b8744eb6dbf3b268ff899aee056723f7c22accffdee0 head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:14:38Z@@
+ CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/deployment-histories-are-intact"
bun test v1.4.2 (744846f84)

packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs:
119 |       });
120 | 
121 |       expect(
122 |         successor.versionIds.length,
123 |         `${WORKER_NAME} must report at least one deployment version (exit ${successor.exitCode})`,
124 |       ).toBeGreaterThanOrEqual(1);
              ^
error: holocron-web-does-not-exist must report at least one deployment version (exit 1)

Expected: >= 1
Received: 0

      at <anonymous> (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs:124:9)
(fail) EDGE-PROD — read-only production state (gate06-rollback-and-deployments) > EDGE-PROD/deployment-histories-are-intact [2337.90ms]

 0 pass
 1 filtered out
 1 fail
 1 expect() calls
Ran 1 test across 1 file. [2.35s]
@@GATE-EXIT=1@@
