@@RUN-FLOW flow=MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked sprint=sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures expect=red cmd_sha=b3d51b4f2f0a5aba2fad0289b60618cf339e0e1c0694261bb796cb8aaadfdfeb head=5cbb3e345f51a716d4ba61ae7138652c76dfc4bc+dirty at=2026-09-14T04:17:12Z@@
+ PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked"
bun test v1.4.2 (744846f84)

packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs:
429 |         detail(run),
430 |       ).toContain(`live GET ${expectedBase}${livePath} -> 200`);
431 |       expect(out, detail(run)).toContain(
432 |         "live body carries the throwaway title -> yes",
433 |       );
434 |       expect(out, detail(run)).toMatch(/x-holocron-cache: (HIT|MISS)/);
                                     ^
error: --- exit 1 ---
stdout:
mcp key: repl…-key (from HOLO_KEY_MCP; scope mcp; never printed) sha256:9cbc5649
origin: connected (https://origin-docs.holocrnlib.com, Access probe -> 404)
served description: Share a document at https://docs.holocrnlib.com/d/<token>. Returns shareUrl. Revoke with unshare_document.
tools/call store_document via POST /mcp -> {"documentId":"2f83fb6e-1bab-4a57-ae29-34488973505f","title":"sprint-06-cutover-verification-aff03a18-2a70-424e-aa75-8ef000bc0c04"}
shareUrl: https://docs.holocrnlib.com/d/mcp-12dd7dd0-1018-4467-8d0c-b6e40b3cb6f3
AC-2 shape ^https://docs\.holocrnlib\.com/d/[A-Za-z0-9_-]+$ -> MATCH
acceptance packages/web/lib/share-token.ts -> yes
acceptance packages/docs-reader/src/reader.ts -> yes
description origin == shareUrl origin -> https://docs.holocrnlib.com (no drift)
live GET https://holocron-docs-reader.justin-d51.workers.dev/d/mcp-12dd7dd0-1018-4467-8d0c-b6e40b3cb6f3 -> 200
live content-type: text/html; charset=utf-8
x-holocron-cache: ABSENT
live body carries the throwaway title -> yes
tools/call unshare_document via POST /mcp -> {"documentId":"2f83fb6e-1bab-4a57-ae29-34488973505f","isPublic":false}

stderr:
FAIL: 0 x-holocron-cache headers on the response — the incumbent answered and the cutover has not taken effect


Expected substring or pattern: /x-holocron-cache: (HIT|MISS)/
Received: "mcp key: repl…-key (from HOLO_KEY_MCP; scope mcp; never printed) sha256:9cbc5649\norigin: connected (https://origin-docs.holocrnlib.com, Access probe -> 404)\nserved description: Share a document at https://docs.holocrnlib.com/d/<token>. Returns shareUrl. Revoke with unshare_document.\ntools/call store_document via POST /mcp -> {\"documentId\":\"2f83fb6e-1bab-4a57-ae29-34488973505f\",\"title\":\"sprint-06-cutover-verification-aff03a18-2a70-424e-aa75-8ef000bc0c04\"}\nshareUrl: https://docs.holocrnlib.com/d/mcp-12dd7dd0-1018-4467-8d0c-b6e40b3cb6f3\nAC-2 shape ^https://docs\\.holocrnlib\\.com/d/[A-Za-z0-9_-]+$ -> MATCH\nacceptance packages/web/lib/share-token.ts -> yes\nacceptance packages/docs-reader/src/reader.ts -> yes\ndescription origin == shareUrl origin -> https://docs.holocrnlib.com (no drift)\nlive GET https://holocron-docs-reader.justin-d51.workers.dev/d/mcp-12dd7dd0-1018-4467-8d0c-b6e40b3cb6f3 -> 200\nlive content-type: text/html; charset=utf-8\nx-holocron-cache: ABSENT\nlive body carries the throwaway title -> yes\ntools/call unshare_document via POST /mcp -> {\"documentId\":\"2f83fb6e-1bab-4a57-ae29-34488973505f\",\"isPublic\":false}\n"

      at <anonymous> (/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/FIX-GATE06-3/packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs:434:32)
(fail) MCP-005 — share-link drivers (real subprocesses, real stack) > MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked [811.99ms]

 0 pass
 8 filtered out
 1 fail
 3 expect() calls
Ran 1 test across 1 file. [907.00ms]
@@GATE-EXIT=1@@
