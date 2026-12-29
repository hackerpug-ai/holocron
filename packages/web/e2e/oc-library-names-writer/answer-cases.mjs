// Observe real calls to the private origin. Only search playback and the
// explicit malformed-answer cases change the upstream response.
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
  if (documentId)
    Object.assign(recorded.structuredContent.results[0], {
      documentId,
      _id: documentId,
    });
  const cases = {
    queries: [],
    lists: [],
    damage: undefined,
    badWriters: undefined,
    searchContent: undefined,
  };
  const tap = createServer(async (req, res) => {
    try {
      if (req.url !== "/mcp" || req.method !== "POST")
        return res.writeHead(405).end();
      const body = await text(req);
      const { method, params } = JSON.parse(body);
      const list =
        method === "tools/call" && params.name === "list_documents"
          ? { args: params.arguments }
          : undefined;
      if (list) cases.lists.push(list);
      if (method === "tools/call" && params.name === "hybrid_search")
        cases.queries.push(params.arguments);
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
      if (list) {
        list.answer = answer.result.structuredContent;
        if (cases.badWriters !== undefined)
          list.answer.facets.writer = cases.badWriters;
        else if (cases.damage === undefined) return res.end(wire);
      }
      if (params.name === "hybrid_search") {
        const content = cases.searchContent;
        answer.result = content
          ? {
              structuredContent: content,
              content: [{ type: "text", text: JSON.stringify(content) }],
            }
          : recorded;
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
