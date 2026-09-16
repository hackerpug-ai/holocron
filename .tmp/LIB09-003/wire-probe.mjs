// One-off probe: how many POST request-heads does ONE SDK search
// (initialize + tools/call, per-request client) write through the
// origin-wire-capture fixture? Answers the calibration=1 puzzle.
import { spawn } from "node:child_process";
import http from "node:http";
import net from "node:net";
import { readFileSync } from "node:fs";

const worktree = new URL(".", import.meta.url).pathname
  .replace(/\/\.tmp\/LIB09-003\/$/, "/");
const webRoot = `${worktree}packages/web`;
const fixture = `${webRoot}/e2e/fixtures/origin-wire-capture.mjs`;
const tmp = `${worktree}.tmp/LIB09-003/wire-probe`;
import { mkdirSync } from "node:fs";
mkdirSync(tmp, { recursive: true });

const responder = http.createServer((req, res) => {
  if (req.method === "GET") {
    res.writeHead(405);
    res.end();
    return;
  }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const message = JSON.parse(body);
    const headers = { "content-type": "application/json" };
    if (message.id === undefined) {
      res.writeHead(202, headers);
      res.end();
      return;
    }
    if (message.method === "initialize") {
      res.writeHead(200, headers);
      res.end(JSON.stringify({
        jsonrpc: "2.0",
        id: message.id,
        result: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          serverInfo: { name: "probe", version: "0" },
        },
      }));
      return;
    }
    res.writeHead(200, headers);
    res.end(JSON.stringify({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        isError: false,
        structuredContent: {
          results: [],
          totalResults: 0,
          searchMethod: "hybrid",
        },
        content: [{ type: "text", text: "ok" }],
      },
    }));
  });
});
await new Promise((r) => responder.listen(0, "127.0.0.1", r));
const upstreamPort = responder.address().port;

const log = `${tmp}/wire.jsonl`;
const probeListener = net.createServer();
probeListener.listen(0, "127.0.0.1");
const listenPort = probeListener.address().port;
probeListener.close();
const capture = spawn("node", [
  fixture,
  "--listen", `127.0.0.1:${listenPort}`,
  "--upstream", `127.0.0.1:${upstreamPort}`,
  "--log", log,
]);
await new Promise((r) => setTimeout(r, 500));

const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { StreamableHTTPClientTransport } = await import(
  "@modelcontextprotocol/sdk/client/streamableHttp.js"
);

// EXACTLY the BFF's transport shape (packages/web/server/device/mcp.ts).
const transport = new StreamableHTTPClientTransport(
  new URL(`http://127.0.0.1:${listenPort}/mcp`),
  {
    requestInit: { headers: { "x-holo-key": "probe" } },
    fetch: (url, init) =>
      fetch(url, {
        ...init,
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
      }),
  },
);
const client = new Client({ name: "probe", version: "0.1.0" });
await client.connect(transport);
const result = await client.callTool({
  name: "hybrid_search",
  arguments: { query: "probe", limit: 20, scope: "documents" },
});
console.log("isError:", result.isError);
try {
  await client.close();
} catch {}

await new Promise((r) => setTimeout(r, 300));
const entries = readFileSync(log, "utf8").split("\n").filter((l) => l.trim());
console.log("wire entries:", entries.length);
for (const e of entries) console.log(" ", e);
responder.close();
capture.kill("SIGTERM");
process.exit(0);
