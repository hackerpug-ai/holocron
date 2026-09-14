@@RUN-FLOW flow=EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=795de831492df17611098fe8c41bf1e61b0b5e092da36699e02b7123eac59869 head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:15:48Z@@
+ CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs -t "EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs"
bun test v1.4.2 (744846f84)

packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs:
47 |  * must use the throwing mode: `die()` is `process.exit(1)`, and a process
48 |  * exit skips any enclosing `finally`.
49 |  */
50 | async function postJsonRpc({ originUrl, mcpKey, method, params, label, throwOnError = false }) {
51 |   const fail = (message) => {
52 |     if (throwOnError) throw new Error(message);
                                     ^
error: POST https://holocron.tail011a51.ts.net:44111/mcp -> HTTP 401 for initialize
      at fail (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/scripts/lib/platform-mcp-call.mjs:52:33)
      at postJsonRpc (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/scripts/lib/platform-mcp-call.mjs:70:5)
      at async initialize (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/scripts/lib/platform-mcp-call.mjs:122:9)
      at async mcpCallTool (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/scripts/lib/platform-mcp-call.mjs:154:9)
      at async <anonymous> (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/e2e/sprint-06/gate06-throwaway-audit.test.mjs:73:16)
(fail) EDGE-PROD — read-only production state (gate06-throwaway-audit) > EDGE-PROD/no-orphaned-public-throwaways-from-earlier-runs [54.42ms]

 0 pass
 1 fail
 1 expect() calls
Ran 1 test across 1 file. [75.00ms]
@@GATE-EXIT=1@@
