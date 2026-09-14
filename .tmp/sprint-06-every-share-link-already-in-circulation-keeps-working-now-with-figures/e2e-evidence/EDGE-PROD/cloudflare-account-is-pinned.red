@@RUN-FLOW flow=EDGE-PROD/cloudflare-account-is-pinned sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=48aeb2955ab936fcdab5a617ae1912b5b387b7498c4f3d199ef202c2535761e6 head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:13:24Z@@
+ CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs -t "EDGE-PROD/cloudflare-account-is-pinned"
bun test v1.4.2 (744846f84)

packages/web/e2e/sprint-06/gate06-account-scope.test.mjs:
73 |       // Auth rejection FIRST (RED): a broken session yields no account id at
74 |       // all — a real named failure, not a wrong-value failure.
75 |       expect(
76 |         accountId,
77 |         `npx wrangler whoami reported no account id (exit ${run.status}) — the session cannot authenticate`,
78 |       ).toBeTruthy();
             ^
error: npx wrangler whoami reported no account id (exit 1) — the session cannot authenticate

Received: ""

      at <anonymous> (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/e2e/sprint-06/gate06-account-scope.test.mjs:78:9)
(fail) EDGE-PROD — read-only production state (gate06-account-scope) > EDGE-PROD/cloudflare-account-is-pinned [1775.86ms]

 0 pass
 1 fail
 1 expect() calls
Ran 1 test across 1 file. [1.83s]
@@GATE-EXIT=1@@
