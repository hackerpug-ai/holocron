@@RUN-FLOW flow=EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=218d5384f45777c887c69a9e66613b0c644bfe8e1c01f44c249464bbc510f489 head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:14:36Z@@
+ CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs -t "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname"
bun test v1.4.2 (744846f84)

packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs:
85 | 
86 |       expect(res.status, `the live hostname must resolve the pinned token at ${url}`).toBe(200);
87 |       expect(
88 |         cacheHeader,
89 |         "the pinned token's page must carry x-holocron-cache — the attribution header only the successor Worker stamps (the incumbent's own address serves identical content with ZERO such header)",
90 |       ).toBeTruthy();
             ^
error: the pinned token's page must carry x-holocron-cache — the attribution header only the successor Worker stamps (the incumbent's own address serves identical content with ZERO such header)

Received: null

      at <anonymous> (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs:90:9)
(fail) EDGE-PROD — read-only production state (gate06-worker-attribution) > EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname [360.33ms]

 0 pass
 1 fail
 2 expect() calls
Ran 1 test across 1 file. [377.00ms]
@@GATE-EXIT=1@@
