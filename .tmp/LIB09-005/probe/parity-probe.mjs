import { mcpCallTool } from "/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-09-hybrid-search-answers-a-remembered-fragment/LIB09-005/packages/web/scripts/lib/platform-mcp-call.mjs";
const { text } = await mcpCallTool({
  originUrl: "http://127.0.0.1:14112",
  mcpKey: "e2e-web-bff-key",
  name: "hybrid_search",
  args: { query: "cost per token across providers", limit: 5, scope: "documents" },
  throwOnError: false,
});
console.log(text.slice(0, 400));
