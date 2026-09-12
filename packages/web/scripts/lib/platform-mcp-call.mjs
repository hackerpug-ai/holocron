/**
 * MCP-005 — the shared JSON-RPC wire helper for the e2e share-link drivers.
 *
 * Lifted from revoke-e2e-shared-document.mjs because TWO real consumers need
 * identical envelope handling (SSE data: lines and application/json), the
 * same die-on-failure discipline, and the same header/timeout behaviour over
 * POST {origin}/mcp with Bearer <HOLO_KEY_MCP>. Not a speculative
 * abstraction.
 *
 * Honesty contract (same as the drivers'):
 *   - Dies (`FAIL: …`, exit 1) on a disconnected origin, a non-2xx, a
 *     JSON-RPC error, `isError:true`, or empty content — never a silent skip,
 *     never a direct DB write. The ONLY platform write paths are MCP tools.
 *   - Sends `initialize` before `tools/call` (the gateway is stateless —
 *     gateway.ts `sessionIdGenerator: undefined` — so this is protocol
 *     politeness, not a session requirement).
 *   - Never prints the key; callers show `keyFingerprint(key)` only.
 */

const FETCH_TIMEOUT_MS = 15_000;

export function die(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

async function fetchWithTimeout(url, init) {
  return fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    ...init,
  });
}

/** Log-safe fingerprint — never the full key (scoped-key.ts convention). */
export function keyFingerprint(key) {
  if (!key) return "empty";
  if (key.length <= 8) return `${key.slice(0, 2)}…`;
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

/**
 * POST one JSON-RPC payload and return the JSON-RPC `result`.
 * Dies on transport, HTTP, envelope, and JSON-RPC-error failures.
 */
async function postJsonRpc({ originUrl, mcpKey, method, params, label }) {
  let response;
  try {
    response = await fetchWithTimeout(`${originUrl}/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${mcpKey}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
    });
  } catch (error) {
    die(`POST ${originUrl}/mcp: disconnected (${error?.cause?.code ?? error?.message})`);
  }
  if (!response.ok) {
    die(`POST ${originUrl}/mcp -> HTTP ${response.status} for ${label}`);
  }

  let payload;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const raw = await response.text();
    const payloads = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice("data:".length).trim();
      if (!data || data === "[DONE]") continue;
      try {
        payloads.push(JSON.parse(data));
      } catch {
        // progress comments and keep-alives are not JSON-RPC payloads
      }
    }
    payload = [...payloads]
      .reverse()
      .find(
        (candidate) =>
          candidate.result !== undefined || candidate.error !== undefined,
      );
    if (!payload) {
      die("SSE stream from POST /mcp contained no JSON-RPC result");
    }
  } else {
    try {
      payload = await response.json();
    } catch (error) {
      die(
        `invalid JSON from POST /mcp: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if (payload.error) {
    die(
      `${label} returned a JSON-RPC error: ` +
        `${payload.error.code ?? "?"} ${payload.error.message ?? "unknown"}`,
    );
  }
  const result = payload.result;
  if (!result) {
    die(`${label} omitted result`);
  }
  return result;
}

async function initialize({ originUrl, mcpKey }) {
  await postJsonRpc({
    originUrl,
    mcpKey,
    method: "initialize",
    label: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "holocron-share-link-driver", version: "1" },
    },
  });
}

/**
 * `initialize` (defensive on a stateless gateway) then `tools/call`.
 * Returns `{ result, text }` where `text` is content[0].text (validated
 * non-empty). Dies on `isError:true`, extracting the tool's own message from
 * a JSON-encoded content payload when present.
 */
export async function mcpCallTool({
  originUrl,
  mcpKey,
  name,
  args,
  allowIsError = false,
}) {
  await initialize({ originUrl, mcpKey });
  const label = `tools/call ${name}`;
  const result = await postJsonRpc({
    originUrl,
    mcpKey,
    method: "tools/call",
    params: { name, arguments: args ?? {} },
    label,
  });
  if (result.isError === true) {
    const text = result.content?.[0]?.text ?? "";
    let message = text || "tool execution failed";
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed.message === "string" && parsed.message.length > 0)
        message = parsed.message;
    } catch {
      // plain-text upstream message
    }
    // Callers probing a maybe-absent target (allowIsError) classify the
    // failure themselves — e.g. the mint driver's named seed remedy.
    if (allowIsError) {
      return { result, text, isError: true, message };
    }
    die(`${label} failed (isError:true): ${message}`);
  }
  const text = result.content?.[0]?.text;
  if (typeof text !== "string" || text.length === 0) {
    die(`${label} returned empty content`);
  }
  return { result, text };
}

/**
 * `initialize` then `tools/list`; returns the served tools array.
 * The live SERVED description read this way is the promise side of the
 * T-READ-024 no-drift check.
 */
export async function mcpToolsList({ originUrl, mcpKey }) {
  await initialize({ originUrl, mcpKey });
  const result = await postJsonRpc({
    originUrl,
    mcpKey,
    method: "tools/list",
    params: {},
    label: "tools/list",
  });
  const tools = result.tools;
  if (!Array.isArray(tools) || tools.length === 0) {
    die("tools/list returned no tools");
  }
  return tools;
}
