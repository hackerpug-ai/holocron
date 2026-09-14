@@RUN-FLOW flow=EDGE-PROD/production-corpus-baseline-is-recorded sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=e58691f6975398e8b1a461491c951d256b7b4816dfd55dc20610fe5922e7b112 head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:14:29Z@@
+ CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs -t "EDGE-PROD/production-corpus-baseline-is-recorded"
bun test v1.4.2 (744846f84)

packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs:
71 |       if (run.status !== 0 && !haltedWithoutFigures) {
72 |         // A real failure: quote the real stderr and fail.
73 |         throw new Error(
74 |           `capture-circulating-baseline.sh exited ${run.status} without the accepted halt — ` +
75 |             `real stderr:\n${stderr.slice(0, 2000)}`,
76 |         );
             ^
error: capture-circulating-baseline.sh exited 1 without the accepted halt — real stderr:
FAIL: POST https://holocron.tail011a51.ts.net:44111/mcp tools/call list_documents -> HTTP 401

      at <anonymous> (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs:76:9)
(fail) EDGE-PROD — read-only production state (gate06-corpus-baseline) > EDGE-PROD/production-corpus-baseline-is-recorded [63.54ms]

 0 pass
 1 fail
Ran 1 test across 1 file. [89.00ms]
@@GATE-EXIT=1@@
