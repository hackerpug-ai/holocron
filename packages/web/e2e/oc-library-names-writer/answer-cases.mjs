// A separate loopback hop for answers the local Worker cannot produce itself.
// The ordinary list/edit and home tests connect to their origins directly.
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { text } from "node:stream/consumers";
import { withCockpit } from "./local-stack.mjs";

export const search = JSON.parse(
  readFileSync(
    new URL("../contracts/origin-contract.fixtures.json", import.meta.url),
    "utf8",
  ),
).hybrid_search;

export async function withAnswerCases({ originUrl, key }, documentId, run) {
  // Local Workers AI is unavailable. Bind the recorded first hit to the
  // document saved through the door so clicking it makes a real get_document.
  const recorded = structuredClone(search);
  Object.assign(recorded.structuredContent.results[0], {
    documentId,
    _id: documentId,
  });
  const cases = { queries: [], damage: undefined };
  const tap = createServer(async (req, res) => {
    try {
      if (req.url !== "/mcp" || req.method !== "POST")
        return res.writeHead(405).end();
      const body = await text(req);
      const { method, params } = JSON.parse(body);
      const upstream = await fetch(`${originUrl}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: req.headers.accept,
          authorization: req.headers.authorization,
        },
        body,
      });
      const wire = await upstream.text();
      res.writeHead(upstream.status, {
        "content-type":
          upstream.headers.get("content-type") ?? "application/json",
      });
      if (!upstream.ok || method !== "tools/call") return res.end(wire);
      // The stateless MCP door sends one data event per call.
      const data = /^data: (.+)$/m.exec(wire)?.[1];
      if (!data) return res.end(wire);
      const answer = JSON.parse(data);
      if (params.name === "hybrid_search") {
        cases.queries.push(params.arguments);
        answer.result = recorded;
      } else if (cases.damage !== undefined) {
        const content = answer.result.structuredContent;
        if (params.name === "get_document") content.writer = cases.damage;
        if (params.name === "list_documents")
          content.documents[0].writer = cases.damage;
      }
      res.end(wire.replace(data, () => JSON.stringify(answer)));
    } catch {
      res.destroy();
    }
  }).listen(0, "127.0.0.1");
  await once(tap, "listening");
  try {
    const origin = { originUrl: `http://127.0.0.1:${tap.address().port}`, key };
    await withCockpit(origin, ({ page }) => run(page, cases));
  } finally {
    tap.close();
    tap.closeAllConnections();
    await once(tap, "close");
  }
}
