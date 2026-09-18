// LIB10-003 — the MCP surface-contract lane: six legs against the held facet
// world, one bun:test file.
//
// The web lanes never touch the consumers this lane proves: the
// tools/list-validating SDK client (Leg A), the strict declared output
// schemas (Leg B), the SDK's plain-text Zod gate (Leg C), the unmodified
// packages/mcp stdio server (Leg D), the chat knowledge aliases through
// Mastra's own validator (Leg E), and the cutover soak-fence oracle (Leg F).
//
// READ-ONLY by contract: every MCP call is a read tool over the real HTTP
// origin's scoped-key middleware (web key) or through the real stdio server
// (mcp-scope key); every psql read runs with
// PGOPTIONS='-c default_transaction_read_only=on' and each leg asserts an
// unchanged documents fingerprint, so the held gate database is provably
// untouched.
//
// The lane runs against the harness-held stack (gate steps 1-3), never a
// stack this file boots:
//
//   # hold the stack from the repo root (private database, search corpus):
//   DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate \
//     HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_SEED_MODE=search \
//     E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold
//
//   # the full unfiltered lane (gate step 13's command) — MUST be the last
//   # artifact-writing run after any filtered -t verify:
//   env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate \
//     HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 \
//     E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key \
//     FLEET_URL=http://127.0.0.1:4545 \
//     bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs
//
// Evidence ordering (the plat-017 last-writer-wins rule): contract.json is
// written ONLY by a full-file run that executed and passed all six legs. A
// `-t` single-leg run captures nothing and clobbers nothing. Zod failures are
// asserted by their real SDK/Mastra plain text — never a JSON `code`.

import { afterAll, expect, it } from "bun:test";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  keyFingerprint,
  mcpCallTool,
} from "../../scripts/lib/platform-mcp-call.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-10 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const ARTIFACT_DIR = path.join(REPO_ROOT, ".tmp", "LIB10-003");
const ARTIFACT_PATH = path.join(ARTIFACT_DIR, "contract.json");

const ORIGIN_URL =
  process.env.E2E_ORIGIN_URL?.trim() || "http://127.0.0.1:14112";
const WEB_KEY =
  process.env.E2E_HOLO_KEY_WEB?.trim() ||
  process.env.HOLO_KEY_WEB?.trim() ||
  "e2e-web-bff-key";
const MCP_KEY =
  process.env.E2E_HOLO_KEY_MCP?.trim() ||
  process.env.HOLO_KEY_MCP?.trim() ||
  "e2e-revoke-mcp-key";
// The stdio consumer (Leg D) resolves PLATFORM_URL / HOLO_KEY_MCP itself.
const STDIO_ENTRY = path.join(REPO_ROOT, "packages/mcp/src/mastra/stdio.ts");
const STDIO_CWD = path.join(REPO_ROOT, "packages/mcp");

// The four-filter cell (AC-1 case 2 / AC-5): research × deep × published ×
// public — the facet world pins it at 7 documents.
const FOUR_FILTERS = {
  category: "research",
  researchType: "deep",
  status: "published",
  isPublic: true,
};

// ── read-only psql helper (the ONLY database path) ─────────────────────

const execFileP = promisify(execFile);

async function psql(sqlText) {
  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error(
      "DATABASE_URL is not set — the lane reads the held gate database through read-only psql and refuses to guess it",
    );
  }
  // psql does not read DATABASE_URL — the URL IS the connection argument.
  const { stdout } = await execFileP(
    "psql",
    [
      process.env.DATABASE_URL.trim(),
      "-X",
      "-At",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      sqlText,
    ],
    {
      env: { ...process.env, PGOPTIONS: "-c default_transaction_read_only=on" },
      timeout: 60_000,
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  return stdout;
}

/** TC-8: count + md5 over the held documents table (the orchestrator's line). */
async function documentsFingerprint() {
  const out = await psql(
    "select count(*), md5(string_agg(id::text||status||coalesce(is_public::text,'-')||coalesce(research_type,'-')||coalesce(category,'-')||updated_at::text, ',' order by id)) from documents",
  );
  const line = out.trim();
  if (!/^\d+\|[0-9a-f]{32}$/.test(line)) {
    throw new Error(
      `unreadable documents fingerprint: ${JSON.stringify(line)}`,
    );
  }
  return line;
}

/** JS-sorted DISTINCT vocabulary for one documents column (psql, read-only). */
async function psqlVocabulary(column) {
  const out = await psql(
    `select distinct ${column} from documents where ${column} is not null`,
  );
  return out
    .split("\n")
    .map((value) => value.trim())
    .filter(Boolean)
    .sort();
}

/** One scalar count through the read-only helper. */
async function psqlCount(where) {
  const out = await psql(`select count(*) from documents where ${where}`);
  const count = Number(out.trim());
  if (!Number.isInteger(count)) {
    throw new Error(
      `unreadable psql count for ${where}: ${JSON.stringify(out)}`,
    );
  }
  return count;
}

/**
 * TC-8 guard: run `fn`, then assert the documents fingerprint is unchanged.
 * The leg's own failure (if any) still surfaces — the fingerprint is the
 * second, independent assertion, never a replacement.
 */
async function withFingerprintGuard(fn) {
  const before = await documentsFingerprint();
  let failure;
  try {
    await fn();
  } catch (error) {
    failure = error;
  }
  const after = await documentsFingerprint();
  if (after !== before) {
    throw new Error(
      `the held documents fingerprint changed across the leg (${before} → ${after}) — the lane wrote to the held world`,
      failure ? { cause: failure } : undefined,
    );
  }
  if (failure) throw failure;
}

// ── lane state + the contract artifact ──────────────────────────────────

const lane = {
  origin: ORIGIN_URL,
  captured_at: null,
  legs: {
    A: { ran: false, passed: false },
    B: { ran: false, passed: false },
    C: { ran: false, passed: false },
    D: { ran: false, passed: false },
    E: { ran: false, passed: false },
    F: { ran: false, passed: false },
  },
  // The captured real error texts (the contract's named artifacts).
  sdk_error_texts: {},
  mastra_error_text: null,
  captures: {},
};

afterAll(() => {
  const ids = Object.keys(lane.legs);
  const allRan = ids.every((id) => lane.legs[id].ran);
  const allPassed = ids.every((id) => lane.legs[id].passed);
  if (!allRan || !allPassed) return; // partial or failing run — never write
  lane.captured_at = new Date().toISOString();
  const artifact = {
    task: "LIB10-003",
    origin: lane.origin,
    captured_at: lane.captured_at,
    key_fingerprints: {
      web: keyFingerprint(WEB_KEY),
      mcp: keyFingerprint(MCP_KEY),
    },
    legs: { A: true, B: true, C: true, D: true, E: true, F: true },
    sdk_error_texts: lane.sdk_error_texts,
    mastra_error_text: lane.mastra_error_text,
    captures: lane.captures,
  };
  const serialized = JSON.stringify(artifact, null, 2);
  // Leak bound: an ambient (non-pinned) key value never reaches the artifact.
  for (const [name, key, pinned] of [
    ["web", WEB_KEY, "e2e-web-bff-key"],
    ["mcp", MCP_KEY, "e2e-revoke-mcp-key"],
  ]) {
    if (key && key !== pinned && serialized.includes(key)) {
      throw new Error(
        `the ambient ${name} key value leaked into the evidence artifact — refusing to write it`,
      );
    }
  }
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  fs.writeFileSync(ARTIFACT_PATH, `${serialized}\n`);
  console.log(
    `[lib10-003] contract written (${path.relative(REPO_ROOT, ARTIFACT_PATH)}) — legs: A,B,C,D,E,F all true`,
  );
});

// ── shared call shapes ──────────────────────────────────────────────────

/** Raw JSON-RPC tools/call (Legs B, C, F) → structuredContent or parsed text. */
async function callToolRaw(name, args, { allowIsError = false } = {}) {
  const { result, text, isError } = await mcpCallTool({
    originUrl: ORIGIN_URL,
    mcpKey: WEB_KEY,
    name,
    args,
    allowIsError: true,
    throwOnError: true,
  });
  if (allowIsError) return { result, text, isError };
  if (isError === true) {
    throw new Error(`${name} failed unexpectedly (isError:true): ${text}`);
  }
  const structured = result.structuredContent ?? JSON.parse(text);
  return { result, text, payload: structured };
}

/** The strictOutputParse predicate (mcp-production-tool-audit.test.ts:192-197). */
function strictParse(getTool, toolId, output) {
  const schema = getTool(toolId).outputSchema;
  const candidate = schema;
  return typeof candidate.strict === "function"
    ? candidate.strict().safeParse(output)
    : candidate.safeParse(output);
}

/** Facet vocabulary assertions shared by Legs B, E, and F. */
function expectFacetsMatchPsql(facets, vocabulary) {
  expect(Object.keys(facets).sort()).toEqual([
    "category",
    "researchType",
    "status",
  ]);
  expect(facets.category).toEqual(vocabulary.category);
  expect(facets.researchType).toEqual(vocabulary.researchType);
  expect(facets.status).toEqual(vocabulary.status);
  expect(facets.category.length).toBeGreaterThan(0);
}

// ── Leg A — tools/list-primed SDK Client accepts every changed answer ───

it("LIB10-003 AC-1 Leg A", async () => {
  lane.legs.A.ran = true;
  await withFingerprintGuard(async () => {
    const { Client } = await import(
      "@modelcontextprotocol/sdk/client/index.js"
    );
    const { StreamableHTTPClientTransport } = await import(
      "@modelcontextprotocol/sdk/client/streamableHttp.js"
    );

    const transport = new StreamableHTTPClientTransport(
      new URL(`${ORIGIN_URL}/mcp`),
      { requestInit: { headers: { authorization: `Bearer ${WEB_KEY}` } } },
    );
    const client = new Client({
      name: "lib10-003-surface-contract",
      version: "1.0.0",
    });
    try {
      await client.connect(transport);
      // tools/list FIRST — the client caches each tool's output schema and
      // starts validating structuredContent on every later callTool.
      const listed = await client.listTools();
      const listTool = listed.tools.find(
        (tool) => tool.name === "list_documents",
      );
      const hybridTool = listed.tools.find(
        (tool) => tool.name === "hybrid_search",
      );
      expect(listTool).toBeDefined();
      expect(hybridTool).toBeDefined();

      // The strict nested filters slot is advertised on BOTH tools.
      expect(listTool.inputSchema.properties.filters.additionalProperties).toBe(
        false,
      );
      expect(
        hybridTool.inputSchema.properties.filters.additionalProperties,
      ).toBe(false);
      // The pre-change start signature: no filters slot at all.
      expect(listTool.inputSchema.properties.filters).toBeDefined();
      // The description names the three new surface words.
      for (const word of ["filters", "totalCount", "facets"]) {
        expect(listTool.description).toContain(word);
      }
      expect(listTool.description).not.toBe("List documents with pagination");

      // The three list calls (case 1), cross-checked against psql.
      const psqlTotal = await psqlCount("true");
      const psqlResearch = await psqlCount("category = 'research'");
      const listAll = await client.callTool({
        name: "list_documents",
        arguments: {},
      });
      const listAllPayload = listAll.structuredContent;
      expect(listAllPayload.documents).toHaveLength(50);
      expect(listAllPayload.totalCount).toBe(200);
      expect(listAllPayload.totalCount).toBe(psqlTotal);
      const listFive = await client.callTool({
        name: "list_documents",
        arguments: { limit: 5 },
      });
      const listFivePayload = listFive.structuredContent;
      expect(listFivePayload.documents).toHaveLength(5);
      expect(listFivePayload.totalCount).toBe(200);
      const listResearch = await client.callTool({
        name: "list_documents",
        arguments: { limit: 50, filters: { category: "research" } },
      });
      const listResearchPayload = listResearch.structuredContent;
      expect(listResearchPayload.documents).toHaveLength(50);
      expect(
        listResearchPayload.documents.every(
          (row) => row.category === "research",
        ),
      ).toBe(true);
      expect(listResearchPayload.totalCount).toBe(104);
      expect(listResearchPayload.totalCount).toBe(psqlResearch);

      // The three search calls (case 2), same connection.
      const searchSources = await client.callTool({
        name: "hybrid_search",
        arguments: { query: "latency", limit: 5 },
      });
      const searchSourcesPayload = searchSources.structuredContent;
      expect(searchSourcesPayload.results).toHaveLength(5);
      expect(searchSourcesPayload.searchMethod).toBe("hybrid");
      const searchDocuments = await client.callTool({
        name: "hybrid_search",
        arguments: { query: "latency", limit: 20, scope: "documents" },
      });
      const searchDocumentsPayload = searchDocuments.structuredContent;
      expect(searchDocumentsPayload.results).toHaveLength(20);
      expect(searchDocumentsPayload.totalResults).toBe(20);
      const searchFiltered = await client.callTool({
        name: "hybrid_search",
        arguments: {
          query: "latency",
          limit: 20,
          scope: "documents",
          filters: FOUR_FILTERS,
        },
      });
      const searchFilteredPayload = searchFiltered.structuredContent;
      expect(searchFilteredPayload.results).toHaveLength(7);
      expect(searchFilteredPayload.totalResults).toBe(7);
      expect(
        searchFilteredPayload.results.every(
          (row) => row.isPublic === true && row.category === "research",
        ),
      ).toBe(true);

      // Every call above ran through the client's own output-schema
      // validation (any rejection would have thrown). Capture the digest.
      lane.captures.A = {
        list_counts: [
          listAllPayload.documents.length,
          listFivePayload.documents.length,
          listResearchPayload.documents.length,
        ],
        total_counts: [
          listAllPayload.totalCount,
          listFivePayload.totalCount,
          listResearchPayload.totalCount,
        ],
        search_rows: [
          searchSourcesPayload.results.length,
          searchDocumentsPayload.results.length,
          searchFilteredPayload.results.length,
        ],
        psql_total: psqlTotal,
        psql_research: psqlResearch,
        client_output_schema_rejections: 0,
      };
    } finally {
      try {
        await client.close();
      } catch {
        // already closed
      }
    }
  });
  lane.legs.A.passed = true;
}, 180_000);

// ── Leg B — every live answer parses under the strict declared schema ───

it("LIB10-003 AC-2 Leg B", async () => {
  lane.legs.B.ran = true;
  await withFingerprintGuard(async () => {
    const { getTool } = await import("../../../platform/src/tools/registry.ts");
    const vocabulary = {
      category: await psqlVocabulary("category"),
      researchType: await psqlVocabulary("research_type"),
      status: await psqlVocabulary("status"),
    };

    const listAnswers = [];
    for (const args of [
      {},
      { limit: 5 },
      { limit: 50, filters: { category: "research" } },
    ]) {
      const { payload } = await callToolRaw("list_documents", args);
      listAnswers.push({ args, payload });
    }
    const searchAnswers = [];
    for (const args of [
      { query: "latency", limit: 5 },
      { query: "latency", limit: 20, scope: "documents" },
      {
        query: "latency",
        limit: 20,
        scope: "documents",
        filters: FOUR_FILTERS,
      },
    ]) {
      const { payload } = await callToolRaw("hybrid_search", args);
      searchAnswers.push({ args, payload });
    }

    // All six live answers parse under getTool(id).outputSchema.strict().
    let strictFailures = 0;
    for (const answer of listAnswers) {
      const parsed = strictParse(getTool, "list_documents", answer.payload);
      if (!parsed.success) strictFailures += 1;
    }
    for (const answer of searchAnswers) {
      const parsed = strictParse(getTool, "hybrid_search", answer.payload);
      if (!parsed.success) strictFailures += 1;
    }
    expect(strictFailures).toBe(0);

    // The five list + documents-scope answers carry exactly the psql facets.
    const faceted = [
      ...listAnswers.map((a) => a.payload),
      searchAnswers[1].payload,
      searchAnswers[2].payload,
    ];
    for (const payload of faceted) {
      expectFacetsMatchPsql(payload.facets, vocabulary);
    }

    // The scope-omitted answer: no facets, source-row keys only.
    const scopeOmitted = searchAnswers[0].payload;
    expect(Object.hasOwn(scopeOmitted, "facets")).toBe(false);
    for (const row of scopeOmitted.results) {
      expect(
        Object.keys(row).every((key) =>
          ["_id", "content", "score", "title"].includes(key),
        ),
      ).toBe(true);
    }

    lane.captures.B = {
      strict_parse_failures: strictFailures,
      facet_category_count: faceted[0].facets.category.length,
      facet_research_type: faceted[0].facets.researchType,
      facet_status: faceted[0].facets.status,
      scope_omitted_row_keys: Object.keys(scopeOmitted.results[0] ?? {}).sort(),
    };
  });
  lane.legs.B.passed = true;
}, 180_000);

// ── Leg C — nested strictness refuses by name; top level stays lenient ──

it("LIB10-003 AC-3 Leg C", async () => {
  lane.legs.C.ran = true;
  await withFingerprintGuard(async () => {
    // list_documents: unknown nested key → SDK plain text naming the path.
    const listTag = await callToolRaw(
      "list_documents",
      { limit: 50, filters: { tag: "x" } },
      { allowIsError: true },
    );
    expect(listTag.isError).toBe(true);
    expect(listTag.text).toContain('Unrecognized key: "tag" at filters');
    // The SDK text is plain — never the gateway's JSON {code, message}.
    let listTagJson = null;
    try {
      listTagJson = JSON.parse(listTag.text);
    } catch {
      // plain text — the required shape
    }
    expect(listTagJson).toBeNull();

    // list_documents: mistyped nested value names the path.
    const listIsPublic = await callToolRaw(
      "list_documents",
      { limit: 50, filters: { isPublic: "true" } },
      { allowIsError: true },
    );
    expect(listIsPublic.isError).toBe(true);
    expect(listIsPublic.text).toContain("at filters.isPublic");

    // list_documents: the top-level category shape is stripped, not refused.
    const listTopCategory = await callToolRaw("list_documents", {
      limit: 50,
      category: "digest",
    });
    expect(listTopCategory.payload.documents).toHaveLength(50);
    expect(listTopCategory.payload.totalCount).toBe(200);

    // hybrid_search: the same nested strictness on the search surface.
    const hybridTag = await callToolRaw(
      "hybrid_search",
      {
        query: "latency",
        limit: 20,
        scope: "documents",
        filters: { tag: "x" },
      },
      { allowIsError: true },
    );
    expect(hybridTag.isError).toBe(true);
    expect(hybridTag.text).toContain('Unrecognized key: "tag" at filters');

    const hybridIsPublic = await callToolRaw(
      "hybrid_search",
      {
        query: "latency",
        limit: 20,
        scope: "documents",
        filters: { isPublic: "true" },
      },
      { allowIsError: true },
    );
    expect(hybridIsPublic.isError).toBe(true);
    expect(hybridIsPublic.text).toContain("at filters.isPublic");

    // hybrid_search: the packages/mcp stdio shape (top-level category) works.
    const hybridTopCategory = await callToolRaw("hybrid_search", {
      query: "latency",
      limit: 5,
      category: "digest",
    });
    expect(hybridTopCategory.payload.results).toHaveLength(5);
    expect(hybridTopCategory.payload.searchMethod).toBe("hybrid");

    lane.sdk_error_texts = {
      list_documents_unknown_filters_key: listTag.text,
      list_documents_string_is_public: listIsPublic.text,
      hybrid_search_unknown_filters_key: hybridTag.text,
      hybrid_search_string_is_public: hybridIsPublic.text,
    };
    lane.captures.C = {
      list_top_category_rows: listTopCategory.payload.documents.length,
      list_top_category_total_count: listTopCategory.payload.totalCount,
      hybrid_top_category_rows: hybridTopCategory.payload.results.length,
    };
  });
  lane.legs.C.passed = true;
}, 180_000);

// ── Leg D — the unmodified packages/mcp stdio server still works ────────

it("LIB10-003 AC-4 Leg D", async () => {
  lane.legs.D.ran = true;
  await withFingerprintGuard(async () => {
    const { Client } = await import(
      "@modelcontextprotocol/sdk/client/index.js"
    );
    const { StdioClientTransport } = await import(
      "@modelcontextprotocol/sdk/client/stdio.js"
    );

    const transport = new StdioClientTransport({
      command: "bun",
      args: [STDIO_ENTRY],
      cwd: STDIO_CWD,
      env: {
        PATH: process.env.PATH ?? "",
        HOME: process.env.HOME ?? "",
        PLATFORM_URL: ORIGIN_URL,
        HOLO_KEY_MCP: MCP_KEY,
      },
      stderr: "pipe",
    });
    const client = new Client({
      name: "lib10-003-stdio-probe",
      version: "1.0.0",
    });
    try {
      await client.connect(transport);
      const listed = await client.listTools();
      const names = listed.tools.map((tool) => tool.name);
      expect(names).toContain("list_documents");
      expect(names).toContain("hybrid_search");

      const listResult = await client.callTool({
        name: "list_documents",
        arguments: { limit: 3 },
      });
      expect(listResult.isError === true).toBe(false);
      const listPayload =
        listResult.structuredContent ?? JSON.parse(listResult.content[0].text);
      expect(listPayload.documents).toHaveLength(3);

      const searchResult = await client.callTool({
        name: "hybrid_search",
        arguments: { query: "latency", limit: 3, category: "research" },
      });
      expect(searchResult.isError === true).toBe(false);
      const searchPayload =
        searchResult.structuredContent ??
        JSON.parse(searchResult.content[0].text);
      expect(searchPayload.results).toHaveLength(3);
      expect(String(searchPayload.error ?? "")).not.toContain(
        "MCP error -32602",
      );

      // The 3 newest documents in Postgres order — a stubbed platform client
      // would disagree with the independent SELECT.
      const psqlIds = (
        await psql(
          "select id::text from documents order by created_at desc, id desc limit 3",
        )
      )
        .split("\n")
        .map((id) => id.trim())
        .filter(Boolean);
      expect(psqlIds).toHaveLength(3);
      expect(listPayload.documents.map((row) => row.id)).toEqual(psqlIds);

      lane.captures.D = {
        stdio_tools: names.filter((name) =>
          ["list_documents", "hybrid_search"].includes(name),
        ),
        list_ids: listPayload.documents.map((row) => row.id),
        search_rows: searchPayload.results.length,
      };
    } finally {
      try {
        await client.close();
      } catch {
        // already closed
      }
    }
  });
  lane.legs.D.passed = true;
}, 240_000);

// ── Leg E — the chat knowledge aliases through Mastra's validator ───────

it("LIB10-003 AC-5 Leg E", async () => {
  lane.legs.E.ran = true;
  await withFingerprintGuard(async () => {
    const { getTool, resolveToolId } = await import(
      "../../../platform/src/tools/registry.ts"
    );

    expect(resolveToolId("browse_category")).toBe("list_documents");
    expect(resolveToolId("knowledge_base_stats")).toBe("list_documents");
    expect(resolveToolId("search_knowledge_base")).toBe("hybrid_search");

    // The research chip filter narrows to 104, page of 50, all research rows.
    const psqlResearch = await psqlCount("category = 'research'");
    const research = await getTool("browse_category").tool.execute({
      filters: { category: "research" },
    });
    expect(research.documents).toHaveLength(50);
    expect(research.totalCount).toBe(104);
    expect(research.totalCount).toBe(psqlResearch);
    expect(research.documents.every((row) => row.category === "research")).toBe(
      true,
    );

    // The unknown key returns Mastra's {error: true} object — never a throw,
    // never a silent strip.
    let tagResult;
    let tagThrew = null;
    try {
      tagResult = await getTool("browse_category").tool.execute({
        filters: { tag: "x" },
      });
    } catch (error) {
      tagThrew = error;
    }
    expect(tagThrew).toBeNull();
    expect(tagResult?.error).toBe(true);
    expect(typeof tagResult?.message).toBe("string");
    expect(
      tagResult.message.startsWith(
        "Tool input validation failed for list_documents",
      ),
    ).toBe(true);
    lane.mastra_error_text = tagResult.message;

    // knowledge_base_stats → list_documents carries the whole-archive facets.
    const stats = await getTool("knowledge_base_stats").tool.execute({});
    const vocabulary = {
      category: await psqlVocabulary("category"),
      researchType: await psqlVocabulary("research_type"),
      status: await psqlVocabulary("status"),
    };
    expectFacetsMatchPsql(stats.facets, vocabulary);

    // The search alias applies all four filters through the real fleet.
    const search = await getTool("search_knowledge_base").tool.execute({
      query: "latency",
      limit: 20,
      scope: "documents",
      filters: FOUR_FILTERS,
    });
    expect(search.results).toHaveLength(7);
    expect(search.totalResults).toBe(7);
    expect(search.results.every((row) => row.isPublic === true)).toBe(true);

    lane.captures.E = {
      research_rows: research.documents.length,
      research_total_count: research.totalCount,
      stats_category_count: stats.facets.category.length,
      search_rows: search.results.length,
    };
  });
  lane.legs.E.passed = true;
}, 240_000);

// ── Leg F — the soak-fence oracle still accepts the new payload shape ───

it("LIB10-003 AC-6 Leg F", async () => {
  lane.legs.F.ran = true;
  await withFingerprintGuard(async () => {
    const {
      evaluateReadToolSuccess,
      payloadCorrespondsToPostgres,
      selectPostgresOracleForTool,
    } = await import("../../../platform/src/cutover/soak-fence.ts");

    // The sprint29 shapeOnly fixture keeps parsing (optional output fields).
    const shapeOnly = evaluateReadToolSuccess("list_documents", {
      status: 200,
      isError: false,
      payload: { documents: [{ id: "x" }], hasMore: false },
      rawByteLength: 40,
      raw: '{"documents":[{"id":"x"}],"hasMore":false}',
    });
    expect(shapeOnly.schema_valid).toBe(true);
    expect(shapeOnly.postgres_backed).toBe(false);
    expect(shapeOnly.correspondence_matched).toBe(false);
    expect(shapeOnly.ok).toBe(false);

    // The live {} answer through the real origin. Regression guard: the
    // payload's id projection must satisfy the soak oracle on BOTH sides of
    // the device change (totalCount/facets presence is Legs A/B's contract,
    // not this leg's — the guard must stay green on the start signature).
    const { result, text } = await callToolRaw("list_documents", {});
    const payload = result.structuredContent ?? JSON.parse(text);
    expect(payload.documents).toHaveLength(50);

    // The independent soak oracle SELECT (the exported function, not a copy).
    const seeds = {
      documentId: payload.documents[0].id,
      subscriptionId: "00000000-0000-4000-8000-000000000000",
      researchSessionId: "",
      improvementId: "",
      assimilationSessionId: "",
      toolId: "",
      shopSessionId: "",
      profileId: "",
      runId: "lib10-003-surface-contract",
    };
    const oracleResult = await selectPostgresOracleForTool(
      "list_documents",
      seeds,
      { databaseUrl: process.env.DATABASE_URL?.trim() },
    );
    expect(oracleResult.ok).toBe(true);
    const oracle = oracleResult.ok ? oracleResult.oracle : null;
    expect(oracle.documents).toHaveLength(50);

    // The live payload (totalCount + facets) corresponds to the oracle ids.
    const corresponds = payloadCorrespondsToPostgres(
      "list_documents",
      payload,
      oracle,
      seeds,
    );
    expect(corresponds).toBe(true);
    const verdict = evaluateReadToolSuccess(
      "list_documents",
      {
        status: 200,
        isError: false,
        payload,
        rawByteLength: text.length,
        raw: text,
      },
      { oracle, seeds, oracleOk: true },
    );
    expect(verdict.schema_valid).toBe(true);
    expect(verdict.correspondence_matched).toBe(true);
    expect(verdict.postgres_backed).toBe(true);
    expect(verdict.ok).toBe(true);

    lane.captures.F = {
      shape_only: shapeOnly,
      live_verdict: verdict,
      oracle_documents: oracle.documents.length,
    };
  });
  lane.legs.F.passed = true;
}, 240_000);
