import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

import { mcpCallTool } from "../../scripts/lib/platform-mcp-call.mjs";

/**
 * LIB09-005 AC-1 — the locked core flow
 * `UC-LIB-01/a-half-remembered-fragment-finds-the-document`.
 *
 * A half-remembered fragment ("cost per token across providers") typed into
 * the real /library search over the 200-document search corpus: the gate
 * document ("Edge Inference Cost Curves") ranks top-5, the zero-shared-word
 * semantic neighbor ("Serving economics of small models") ranks strictly
 * below it, the first ten rows carry body-derived non-title snippets, every
 * rendered kind equals the row's documents.category in Postgres, and the
 * T-LIB-018 five-query parity block (rendered browser ids/order vs a direct
 * mcpCallTool hybrid_search with byte-identical arguments) reports zero
 * mismatches — the rendered rows are identified by title AND body-derived
 * snippet containment (documents 12 and 18 share the gate title, so titles
 * alone are ambiguous; every passage is a verbatim body slice). The
 * wire-capture sink proves exactly one tools/call POST per accepted search
 * against a calibrated baseline.
 *
 * GATED LANE (sprint-04/sprint-08 precedent): this file is excluded from
 * every default collection by playwright.config.ts and collected only for
 * its own gated invocation against the search-corpus hold stack:
 *
 *   (terminal 1 — the real origin on 14112, healthy)
 *   (terminal 2 — E2E_SEED_MODE=search E2E_ORIGIN_MODE=external \
 *                E2E_ORIGIN_URL=http://127.0.0.1:14112 \
 *                pnpm e2e:web --no-playwright --hold)
 *   E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 \
 *     E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key \
 *     DATABASE_URL="$DATABASE_URL" \
 *     pnpm --filter @holocron/web exec playwright test \
 *     packages/web/e2e/sprint-09/hybrid-fragment.spec.ts \
 *     --project=chromium \
 *     --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"
 *
 * Fail-closed, never fabricated: the spec throws naming the remedy when
 * DATABASE_URL/E2E_HOLO_KEY_WEB are unset, when the origin or the fleet
 * embed model is down (query-time embedding is fleet-only), or when the
 * observed archive is not the 200-document search corpus. The direct parity
 * leg runs mcpCallTool with throwOnError: true — its default die() is
 * process.exit, fatal inside a test process. A parity mismatch > 0 FAILS
 * the spec; it is never logged-and-continued. The device never returns zero
 * rows for a non-blank query (the RRF vector arm ranks unconditional
 * nearest neighbours), so no assertion here expects an empty result set.
 */

/** The serving base. E2E_BASE_URL repoints it in run commands only. */
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/** The external origin the direct parity leg calls like the BFF does. */
const ORIGIN_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:14112"
).replace(/\/+$/, "");

/** The operator credential the harness bootstraps through the real form. */
const OPERATOR_EMAIL =
  process.env.E2E_OPERATOR_EMAIL?.trim() || "operator@holocron.local";
const OPERATOR_PASSWORD =
  process.env.E2E_OPERATOR_PASSWORD?.trim() || "holocron-e2e-operator";

const FLOW_ID = "UC-LIB-01/a-half-remembered-fragment-finds-the-document";

/** The locked flow's corpus facts (LIB09-002's search corpus). */
const FRAGMENT_QUERY = "cost per token across providers";
const TARGET_TITLE = "Edge Inference Cost Curves";
const NEIGHBOR_TITLE = "Serving economics of small models";
const CORPUS_DOCUMENTS = 200;
const GATE_SENTENCE_PREFIX = "Batch size above 32 stops improving throughput";

/** The held stack's fleet (seed AND query-time embedding — fleet-only). */
const FLEET_MODELS_URL = "http://127.0.0.1:4545/v1/models";

/** Absolute repo root (packages/web/e2e/sprint-09 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** The locked flow's declared evidence directory (human-flows.json). */
const EVIDENCE_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-09-hybrid-search-answers-a-remembered-fragment",
  "e2e-evidence",
);

/** The locked flow's declared artifact path (human-flows.json). */
const FLOW_ARTIFACT_PATH = path.join(
  EVIDENCE_DIR,
  "UC-LIB-01-a-half-remembered-fragment-finds-the-document.json",
);

/** The harness-held stack's origin wire log (the only honest /mcp channel). */
const WIRE_LOG_PATH = path.join(
  REPO_ROOT,
  ".tmp",
  "e2e-web",
  "logs",
  "origin-wire.jsonl",
);

/**
 * The five fixed T-LIB-018 parity queries, adapted to the page's contract:
 * /library composes exactly {query, limit: 20} (LIB09-004 — no filters key
 * when empty), so every browser-parity query is filter-less and the direct
 * leg mirrors the BFF's forward byte-for-byte: {query, limit: 20,
 * scope: "documents"} with NO filters key.
 */
const PARITY_QUERIES: Array<{ label: string; query: string }> = [
  { label: "fragment-gate-query", query: FRAGMENT_QUERY },
  {
    label: "eleven-word-exact-phrase",
    query: "Batch size above 32 stops improving throughput on the smaller node",
  },
  { label: "no-shared-term", query: "quarterly amphibian logistics" },
  { label: "single-character", query: "q" },
  { label: "hostile-quote-colon-asterisk", query: 'batch "throughput":*' },
];

/** The search limit the page hardcodes (LibrarySearchData input). */
const SEARCH_LIMIT = 20;

/** The q-drivable queries the wire-count leg uses (never-revisited URLs). */
const CALIBRATION_QUERY = "calibration warmup search terms";
const ACCEPTED_COUNT_QUERY = "accepted search wire count probe";

/**
 * The accumulating flow record. Evidence first, verdict second: flush() runs
 * before each assertion group so a red leg still reports what the run
 * observed (the sprint-07 lesson). The searchParity object is flushed
 * multi-line by JSON.stringify and then COLLAPSED onto one literal line —
 * the gate runner greps '"queries": 5, "mismatches": 0' with exactly this
 * spacing, which neither JSON.stringify form produces by itself.
 */
const record: Record<string, unknown> = {
  flow: FLOW_ID,
  baseUrl: BASE_URL,
  originUrl: ORIGIN_URL,
  operatorEmail: OPERATOR_EMAIL,
  fragmentQuery: FRAGMENT_QUERY,
};

function flush() {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  record.recordedAt = new Date().toISOString();
  let text = JSON.stringify(record, null, 2);
  text = text.replace(
    /("searchParity": )\{\n\s*"queries": (\d+),\n\s*"mismatches": (\d+)\n\s*\}/,
    '$1{ "queries": $2, "mismatches": $3 }',
  );
  writeFileSync(FLOW_ARTIFACT_PATH, `${text}\n`);
}

/** The locked flow's required screenshot evidence, beside the artifact. */
async function captureEvidence(page: Page, name: string) {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(
      EVIDENCE_DIR,
      "UC-LIB-01-a-half-remembered-fragment-finds-the-document",
      `${name}.png`,
    ),
    fullPage: true,
  });
}

/** GET /health answers 200 — the held origin is really serving. */
async function originHealthy(): Promise<boolean> {
  try {
    const probe = await fetch(`${ORIGIN_URL}/health`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(3_000),
    });
    return probe.status === 200;
  } catch {
    return false;
  }
}

/** The fleet lists an embed model — query-time embedding is fleet-only. */
async function fleetHasEmbedModel(): Promise<boolean> {
  try {
    const probe = await fetch(FLEET_MODELS_URL, {
      signal: AbortSignal.timeout(3_000),
    });
    if (probe.status !== 200) return false;
    const body = (await probe.json()) as { data?: Array<{ id?: string }> };
    return (body.data ?? []).some((model) =>
      (model.id ?? "").includes("embedding"),
    );
  } catch {
    return false;
  }
}

/**
 * Entries on the /mcp channel. The wire-capture fixture's head parser
 * mislabels entries once a connection is reused (it scans for the next
 * \r\n\r\n, so a JSON body fuses onto the next request line); channel
 * membership is matched STRUCTURALLY, never by exact method string — the
 * approach LIB09-003 validated against this same sink.
 */
function mcpPostCount(): number {
  if (!existsSync(WIRE_LOG_PATH)) return 0;
  const entries: Array<{ path?: unknown; method?: unknown }> = [];
  for (const line of readFileSync(WIRE_LOG_PATH, "utf8").split("\n")) {
    if (line.trim().length === 0) continue;
    try {
      entries.push(JSON.parse(line));
    } catch {
      // A torn tail line mid-append — the stability loop re-reads.
    }
  }
  const channel = entries.filter((entry) => {
    const entryPath =
      typeof entry.path === "string" ? entry.path.split("?")[0] : "";
    return (
      entryPath === "/mcp" ||
      (typeof entry.method === "string" && entry.method.startsWith("{"))
    );
  });
  return channel.filter(
    (entry) =>
      !(
        entry.method === "GET" ||
        (typeof entry.method === "string" && entry.method.endsWith("GET"))
      ),
  ).length;
}

/**
 * Wait until the sink records at least `floor` /mcp POSTs AND the count has
 * held steady for a full second — the capture flushes asynchronously, so a
 * count taken the instant the page settles can miss the last POST of a
 * search and make two identical searches measure differently.
 */
async function waitForPostCountStable(
  floor: number,
  deadlineMs: number,
): Promise<number> {
  const started = Date.now();
  let last = -1;
  let stableSince = Date.now();
  for (;;) {
    const count = mcpPostCount();
    if (count !== last) {
      last = count;
      stableSince = Date.now();
    }
    if (count >= floor && Date.now() - stableSince >= 1_000) return count;
    if (Date.now() - started > deadlineMs) {
      throw new Error(
        `the origin wire sink at ${WIRE_LOG_PATH} never stabilized at ` +
          `${floor}+ /mcp POSTs within ${deadlineMs}ms (observed ${count}) — ` +
          "the held stack's wire capture is the lane's only honest POST " +
          "oracle; re-run against the harness-held stack (fail-closed)",
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** Fail-closed env preflight — the lane never runs half-fabricated. */
function preflight() {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is unset — the world check reads the real seeded " +
        "Postgres over it; boot the search-corpus hold stack " +
        "(E2E_SEED_MODE=search pnpm e2e:web --no-playwright --hold) and " +
        "export its DATABASE_URL before re-running (fail-closed)",
    );
  }
  if (!process.env.E2E_HOLO_KEY_WEB) {
    throw new Error(
      "E2E_HOLO_KEY_WEB is unset — the direct parity leg authenticates to " +
        "the origin with it (the run command pins e2e-web-bff-key); " +
        "re-run with the full locked run command (fail-closed)",
    );
  }
}

type WorldRow = {
  id: string;
  title: string;
  category: string;
  content: string;
};

/**
 * One psql query over DATABASE_URL, as unaligned tab-separated rows. The
 * `postgres` driver is not a dependency of @holocron/web, so the world
 * check speaks to the real Postgres through psql — the same real service,
 * zero fabricated rows.
 */
function psqlRows(databaseUrl: string, sqlText: string): string[][] {
  const probe = spawnSync(
    "psql",
    [databaseUrl, "-t", "-A", "-F", "\t", "-c", sqlText],
    { encoding: "utf8", timeout: 20_000 },
  );
  if (probe.status !== 0 || probe.error) {
    throw new Error(
      "the world check could not read Postgres over DATABASE_URL (psql " +
        `exit ${probe.status}: ${(probe.stderr ?? "").trim().slice(0, 300)}) — ` +
        "this lane reads the real seeded world, never a fabricated one; " +
        "fix DATABASE_URL / psql access and re-run (fail-closed)",
    );
  }
  return probe.stdout
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
    .map((line) => line.split("\t"));
}

/**
 * The fail-closed world check, straight from the seeded database: exactly
 * CORPUS_DOCUMENTS documents, the gate sentence living in exactly one body
 * under TARGET_TITLE, and an id→row map for resolving every row by its
 * DOCUMENT ID.
 *
 * Titles are NOT unique in this world, and that is correct: the standing
 * 19-document fixture seeds 'Edge Inference Cost Curves' twice — document 12
 * (category ai-roi) and document 18 (category research) — byte-identical
 * since before this sprint and pinned by the standing sprint-07/08 gates
 * (seed-e2e.ts:246 and :337). A title can therefore never identify a row
 * here: every resolution goes id→row, with the ids coming from Postgres
 * (this map) and from the app's own documents.search answer on the wire
 * (see searchFromInput). The ONE title-keyed lookup that remains (the
 * neighbor rank) is asserted to have exactly one home first — that
 * assertion genuinely needs title uniqueness, so it fails closed instead
 * of guessing.
 */
function readWorld(): {
  byId: Map<string, WorldRow>;
  byTitle: Map<string, WorldRow[]>;
  gateHome: WorldRow;
  neighbor: WorldRow;
} {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL is unset — the world check reads the real seeded " +
        "Postgres over it; boot the search-corpus hold stack " +
        "(E2E_SEED_MODE=search pnpm e2e:web --no-playwright --hold) and " +
        "export its DATABASE_URL before re-running (fail-closed)",
    );
  }
  const count = Number(
    psqlRows(databaseUrl, "SELECT count(*) FROM documents")[0]?.[0],
  );
  if (count !== CORPUS_DOCUMENTS) {
    throw new Error(
      `the observed archive carries ${count} documents, not the ` +
        `${CORPUS_DOCUMENTS}-document search corpus — re-seed with ` +
        "E2E_SEED_MODE=search pnpm e2e:web --no-playwright --hold " +
        "(the seed gate must print documents=200 document_assets=6) " +
        "before re-running (fail-closed: a wrong world proves nothing)",
    );
  }
  const homes = psqlRows(
    databaseUrl,
    `SELECT id, title, category, regexp_replace(content, '[[:space:]]+', ' ', 'g') AS content FROM documents WHERE content LIKE '%${GATE_SENTENCE_PREFIX}%'`,
  ).map(([id, title, category, content]) => ({
    id,
    title,
    category,
    content: content ?? "",
  }));
  if (homes.length !== 1 || homes[0]?.title !== TARGET_TITLE) {
    throw new Error(
      `the gate sentence's home is ${JSON.stringify(homes.map((h) => h.title))} ` +
        `(${homes.length} bodies), not exactly one ` +
        `"${TARGET_TITLE}" — the world is not LIB09-002's search corpus; ` +
        "re-seed per the hold recipe (fail-closed)",
    );
  }
  const rows = psqlRows(
    databaseUrl,
    "SELECT id, title, category, regexp_replace(content, '[[:space:]]+', ' ', 'g') AS content FROM documents",
  ).map(([id, title, category, content]) => ({
    id,
    title,
    category,
    content: content ?? "",
  }));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const byTitle = new Map<string, WorldRow[]>();
  for (const row of rows) {
    const bucket = byTitle.get(row.title) ?? [];
    bucket.push(row);
    byTitle.set(row.title, bucket);
  }
  const neighbors = rows.filter((row) => row.title === NEIGHBOR_TITLE);
  if (neighbors.length !== 1) {
    throw new Error(
      `the neighbor title "${NEIGHBOR_TITLE}" maps to ${neighbors.length} ` +
        "documents — the neighbor-rank assertion resolves by title, so it " +
        "needs exactly one home (fail-closed, do not guess)",
    );
  }
  return { byId, byTitle, gateHome: homes[0], neighbor: neighbors[0] };
}

/** Collapse all whitespace runs to single spaces — the same normalization
 * the world read applies in SQL — so snippet containment compares words,
 * never spacing. */
function normalizeSpace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Identify ONE rendered row (title + body-derived snippet) as exactly one
 * corpus document. Titles alone are ambiguous — documents 12 and 18 are
 * both "Edge Inference Cost Curves" — so a duplicate-title row resolves by
 * snippet containment: the device snippet is the best passage's text and
 * every passage is a verbatim slice of its document's body (chunkDocument
 * windows the body; rrf keeps the best passage verbatim), so exactly one
 * candidate's body contains the snippet's leading words. Unresolvable →
 * fail closed, never guess.
 */
function identifyRow(
  byTitle: Map<string, WorldRow[]>,
  title: string,
  snippet: string,
): WorldRow {
  const candidates = byTitle.get(title);
  if (!candidates || candidates.length === 0) {
    throw new Error(
      `rendered row titled ${JSON.stringify(title)} has no documents row ` +
        "in the seeded corpus — the render and the world disagree; this is " +
        "a real break, not a mapping problem (fail-closed)",
    );
  }
  if (candidates.length === 1) return candidates[0];
  const normalized = normalizeSpace(snippet);
  for (const length of [120, 60, 24]) {
    const probe = normalized.slice(0, length);
    if (probe.length < 12) break;
    const hits = candidates.filter((row) => row.content.includes(probe));
    if (hits.length === 1) return hits[0];
  }
  throw new Error(
    `rendered row titled ${JSON.stringify(title)} could not be resolved ` +
      `to one of its ${candidates.length} same-titled corpus documents by ` +
      "snippet containment — the rank, kind, and parity claims need an exact " +
      "row identity; refusing to guess (fail-closed)",
  );
}

/** The rendered rows' (title, snippet) pairs, in rendered order. */
async function readRenderedRows(
  page: Page,
): Promise<Array<{ title: string; snippet: string }>> {
  const rows = page.getByTestId("library-row");
  const rendered: Array<{ title: string; snippet: string }> = [];
  for (const row of await rows.all()) {
    const title = (await row.locator("span.line-clamp-1").innerText()).trim();
    const snippetLocator = row.locator("p.line-clamp-2");
    const snippet =
      (await snippetLocator.count()) === 1
        ? (await snippetLocator.innerText()).trim()
        : "";
    rendered.push({ title, snippet });
  }
  return rendered;
}

/**
 * Drive one real page search: type the query into the search input, press
 * Enter, wait until the URL carries q AND search rows render. The rows'
 * DOCUMENT IDENTITIES come afterwards from readRenderedRows + identifyRow
 * (title + body-derived snippet containment) — the app answers the search
 * server-side (page.tsx prefetches documents.search into the island; the
 * browser issues no client /api/trpc POST for this route), so the DOM IS
 * the app's answer surface.
 *
 * The q-ran oracle: the search leg renders at most SEARCH_LIMIT rows
 * (LibrarySearchData's limit), while the pre-spring base renders the plain
 * documents.list page (limit 50) whatever q says. More than SEARCH_LIMIT
 * rows after a submit means the page ignored q — the URL changed but no
 * search ran (the URL-only today-state this lane's RED seals).
 *
 * `fresh: false` skips the plain /library load so a wire-count window
 * carries only the q-driven navigation (used by the calibration leg).
 */
async function searchFromInput(
  page: Page,
  query: string,
  { fresh = true }: { fresh?: boolean } = {},
): Promise<void> {
  if (fresh) await page.goto("/library");
  // The governed product target by attribute form (the policy entry this
  // lane appends). The placeholder fallback selects the SAME real input on
  // the pre-sprint base tree — where the testid does not exist yet — so a
  // RED run reaches the named q-ran failures below instead of dying on a
  // locator timeout.
  const input = page
    .locator('[data-testid="library-search-input"]')
    .or(page.getByPlaceholder("Search the archive…"));
  await expect(
    input,
    "the search input is the governed product target",
  ).toBeVisible();
  await input.fill(query);
  await input.press("Enter");
  try {
    await page.waitForURL((url) => url.searchParams.get("q") === query, {
      timeout: 15_000,
    });
  } catch (error) {
    throw new Error(
      "the page ignores q — pressing Enter never wrote the query to the " +
        "URL (the URL-only pre-sprint state: no search ran, no search rows " +
        "render, and documents.search is absent at this base); the locked " +
        "flow cannot proceed (fail-closed)",
      { cause: error },
    );
  }
  await expect(page.getByTestId("library-row").first()).toBeVisible({
    timeout: 30_000,
  });
  const renderedCount = await page.getByTestId("library-row").count();
  await expect(
    renderedCount,
    `the page ignores q — the URL carries the query but ${renderedCount} ` +
      `list rows rendered (more than the search limit ${SEARCH_LIMIT}): no ` +
      "search ran, these are unfiltered list rows, and documents.search is " +
      "absent at this base (the URL-only pre-sprint state this lane's RED " +
      "seals)",
  ).toBeLessThanOrEqual(SEARCH_LIMIT);
}

test(FLOW_ID, async ({ page }) => {
  test.setTimeout(420_000);

  // ── Fail-closed preconditions ───────────────────────────────────────────
  preflight();
  if (!(await originHealthy())) {
    throw new Error(
      `the origin at ${ORIGIN_URL} is not healthy — the direct parity leg ` +
        "and the page's device calls both need it; boot the held stack per " +
        "the lane recipe and wait for GET /health 200 (fail-closed)",
    );
  }
  if (!(await fleetHasEmbedModel())) {
    throw new Error(
      `the fleet at ${FLEET_MODELS_URL} lists no embedding model — ` +
        "query-time embedding is fleet-only, so every search would fail " +
        "mid-flow; run fleet-start and re-run (fail-closed)",
    );
  }
  record.originHealthy = true;
  record.fleetEmbedModel = true;
  flush();

  // ── The 200-document world check, straight from Postgres ────────────────
  const { byId, byTitle, gateHome, neighbor } = readWorld();
  record.corpusDocuments = CORPUS_DOCUMENTS;
  record.gateSentenceHomeId = gateHome.id;
  record.gateSentenceHomeTitle = gateHome.title;
  record.gateSentenceOccurrences = 1;
  // The corpus's one duplicate title, recorded id-first so the gate sees
  // exactly which documents share it (never resolved by title anywhere).
  record.duplicateTitleHolders = [...byId.values()]
    .filter((row) => row.title === TARGET_TITLE)
    .map((row) => ({ id: row.id, title: row.title, category: row.category }));
  flush();

  // ── Real-form sign-in ───────────────────────────────────────────────────
  await test.step("sign in through the real form", async () => {
    await page.goto("/sign-in");
    const form = page.getByTestId("sign-in-form");
    await expect(
      form,
      "sign-in form is the governed product target",
    ).toBeVisible();
    await form.getByLabel("Email").fill(OPERATOR_EMAIL);
    await form.getByLabel("Password").fill(OPERATOR_PASSWORD);
    await form.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((url) => url.pathname === "/chats");
    record.postSignInPath = new URL(page.url()).pathname;
    flush();
  });

  // ── The fragment search: target top-5, neighbor strictly below ──────────
  let targetRank = 0;
  let neighborRank = 0;
  let fragmentAppIds: string[] = [];
  await test.step("type the fragment query and rank the results", async () => {
    await searchFromInput(page, FRAGMENT_QUERY);

    const rows = page.getByTestId("library-row");
    const rowCount = await rows.count();
    record.renderedRowCount = rowCount;
    await expect(
      rowCount,
      "a non-blank query renders at least ten rows — the device's RRF " +
        "vector arm ranks unconditional nearest neighbours, so fewer than " +
        "ten means the search never really ran",
    ).toBeGreaterThanOrEqual(10);

    const renderedRows = await readRenderedRows(page);
    const titles = renderedRows.map((row) => row.title);
    const appIds = renderedRows.map(
      (row) => identifyRow(byTitle, row.title, row.snippet).id,
    );
    fragmentAppIds = appIds;
    record.renderedTitlesTop10 = titles.slice(0, 10);
    // The target's rank is the rank of the GATE DOCUMENT'S ID in the app's
    // own result order — never a title lookup: document 12 shares the
    // title with the gate document 18, so titles.indexOf could land on
    // either row. The DOM title at that rank corroborates the identity.
    targetRank = appIds.indexOf(gateHome.id) + 1;
    record.targetDocumentId = gateHome.id;
    record.targetRank = targetRank;
    record.targetRankRowTitle = targetRank >= 1 ? titles[targetRank - 1] : null;
    // The neighbor title is world-asserted unique (readWorld), so its
    // indexOf is unambiguous.
    neighborRank = appIds.indexOf(neighbor.id) + 1;
    record.neighborDocumentId = neighbor.id;
    record.neighborRank = neighborRank;
    record.target_in_top_5 = targetRank >= 1 && targetRank <= 5;
    record.semantic_doc_present =
      neighborRank >= 1 && targetRank >= 1 && neighborRank > targetRank;
    flush();
    await captureEvidence(page, "01-fragment-search-results");

    await expect(
      targetRank,
      `the gate document (id ${gateHome.id}, "${TARGET_TITLE}") is absent ` +
        "from the app's rendered top-5 — at the pre-sprint base the page " +
        "ignores q, so no search ran and these are list rows, not " +
        "fragment-query results",
    ).toBeGreaterThanOrEqual(1);
    await expect(targetRank).toBeLessThanOrEqual(5);
    await expect(
      record.targetRankRowTitle,
      "the row at the gate document's id-rank must carry the gate title — " +
        "a mismatch means the render and the app's own answer disagree " +
        "(fail-closed, never guessed)",
    ).toBe(TARGET_TITLE);
    await expect(
      neighborRank,
      `the zero-shared-word neighbor "${NEIGHBOR_TITLE}" must rank STRICTLY ` +
        `below the target (target rank ${targetRank}, neighbor rank ` +
        `${neighborRank}) — its absence means the ranker is lexical-only`,
    ).toBeGreaterThan(targetRank);
  });

  // ── First-10 snippets: body-derived, never empty, never the title ───────
  let kindMismatchCount = 0;
  await test.step("first-10 snippets and kinds vs Postgres", async () => {
    const rows = page.getByTestId("library-row");
    const firstTen = await rows.all();
    let nonEmptySnippets = 0;
    const kindObservations: Array<{
      rank: number;
      title: string;
      renderedKind: string;
      dbCategory: string;
      documentId: string;
      snippetStart: string;
      snippetEqualsTitle: boolean;
    }> = [];
    for (let i = 0; i < 10; i += 1) {
      const row = firstTen[i];
      const title = (await row.locator("span.line-clamp-1").innerText()).trim();
      const snippet = (await row.locator("p.line-clamp-2").innerText()).trim();
      const renderedKind = (
        await row.locator("span[class*='group/badge']").innerText()
      ).trim();
      if (snippet.length > 0 && snippet !== title) nonEmptySnippets += 1;
      // Resolved by ID, never by title: the app's own answer put
      // appIds[i] at render position i, and byId carries that id's
      // Postgres row. A title lookup here could land on the wrong
      // same-titled document (12 vs 18 share the gate title).
      const world = byId.get(fragmentAppIds[i]);
      if (!world) {
        throw new Error(
          `the app's rank-${i + 1} result id ${fragmentAppIds[i]} has no ` +
            "documents row in the seeded corpus — the render and the world " +
            "disagree; this is a real break, not a mapping problem " +
            "(fail-closed)",
        );
      }
      if (title !== world.title) {
        throw new Error(
          `rendered row ${i + 1} titled ${JSON.stringify(title)} disagrees ` +
            `with the app's own rank-${i + 1} result (id ${world.id}, ` +
            `expected title ${JSON.stringify(world.title)}) — the DOM row ` +
            "and the id-resolved world row disagree (fail-closed)",
        );
      }
      const expectedKind =
        world.category === "transcript"
          ? "transcript"
          : world.category === "digest"
            ? "digest"
            : "research";
      if (renderedKind !== expectedKind) kindMismatchCount += 1;
      kindObservations.push({
        rank: i + 1,
        title,
        renderedKind,
        dbCategory: world.category,
        documentId: world.id,
        snippetStart: snippet.slice(0, 60),
        snippetEqualsTitle: snippet === title,
      });
    }
    record.snippet_nonempty_rows = nonEmptySnippets;
    record.kind_mismatch_count = kindMismatchCount;
    record.firstTenKindObservations = kindObservations;
    flush();

    await expect(
      nonEmptySnippets,
      "every first-10 row must carry a body-derived snippet that is not " +
        "its title — at the pre-sprint base the list path renders title-only " +
        "rows with no snippet at all",
    ).toBe(10);
    await expect(
      kindMismatchCount,
      "every rendered kind must equal its row's documents.category in " +
        "Postgres (transcript→transcript, digest→digest, else research) — " +
        "a hardcoded kind constant fails exactly here",
    ).toBe(0);
  });

  // ── The five-query parity block: rendered ids/order vs direct tools/call ─
  await test.step("five-query parity: browser leg vs direct mcpCallTool", async () => {
    const mcpKey = process.env.E2E_HOLO_KEY_WEB;
    if (!mcpKey) {
      throw new Error(
        "E2E_HOLO_KEY_WEB is unset — the direct parity leg cannot " +
          "authenticate to the origin; re-run with the full locked run " +
          "command (fail-closed)",
      );
    }
    const cases: Array<Record<string, unknown>> = [];
    let mismatches = 0;
    for (const { label, query } of PARITY_QUERIES) {
      // The app leg: the page's own documents.search answer on the wire —
      // the ids the render maps verbatim, in rendered order — plus the DOM
      // titles for render-level corroboration.
      await searchFromInput(page, query);
      const renderedRows = await readRenderedRows(page);
      const renderedTitles = renderedRows.map((row) => row.title);
      const appIds = renderedRows.map(
        (row) => identifyRow(byTitle, row.title, row.snippet).id,
      );
      const appTitles = renderedTitles;

      // The direct leg: byte-identical arguments to the BFF's forward
      // ({query, limit, scope:'documents'} — no filters key), throwing
      // mode (die() is process.exit — fatal inside a test process).
      const { text } = await mcpCallTool({
        originUrl: ORIGIN_URL,
        mcpKey,
        name: "hybrid_search",
        args: { query, limit: SEARCH_LIMIT, scope: "documents" },
        throwOnError: true,
      });
      const direct = JSON.parse(text) as {
        results?: Array<{
          documentId?: string;
          _id?: string;
          title?: string;
        }>;
        totalResults?: number;
      };
      const directIds = (direct.results ?? []).map(
        (row) => row.documentId ?? row._id ?? null,
      );
      const directTitles = (direct.results ?? []).map(
        (row) => row.title ?? null,
      );
      // Titles collide in this corpus (docs 12/18), so the device's id
      // order is projected through byId — the id-derived expected titles.
      const directExpectedTitles = directIds.map((id) =>
        id === null ? null : (byId.get(id)?.title ?? null),
      );

      // LITERAL id-order parity: the app's own answer ids vs the device's
      // ids, and the DOM titles vs both title orders.
      const idsMatch = JSON.stringify(appIds) === JSON.stringify(directIds);
      const domTitlesMatchApp =
        JSON.stringify(renderedTitles) === JSON.stringify(appTitles);
      const titlesMatch =
        JSON.stringify(appTitles) === JSON.stringify(directExpectedTitles);
      if (!idsMatch || !domTitlesMatchApp || !titlesMatch) mismatches += 1;
      cases.push({
        label,
        query,
        renderedCount: renderedTitles.length,
        appCount: appIds.length,
        directCount: directIds.length,
        appTop5: appTitles.slice(0, 5),
        directTop5Titles: directTitles.slice(0, 5),
        totalResults: direct.totalResults,
        idsMatch,
        domTitlesMatchApp,
        titlesMatch,
      });
      record.searchParityCases = cases;
      record.searchParity = { queries: PARITY_QUERIES.length, mismatches };
      flush();
    }
    await expect(
      mismatches,
      `parity mismatch on ${mismatches}/5 queries — the app's rendered ` +
        "result ids/order diverge from the device's own hybrid_search " +
        "answer for byte-identical input, which means the client or BFF " +
        "re-ranked, filtered, or merged somewhere on the path",
    ).toBe(0);
  });

  // ── Wire evidence: exactly one tools/call POST per accepted search ──────
  await test.step("wire-count calibration against the held sink", async () => {
    // Calibration through the SAME real page path (fill + Enter with no
    // fresh /library load, so the window carries only the q-navigation): a
    // page search fires device.status (probe-first) + documents.search
    // (server prefetch) + the client island's background verification —
    // each a per-request MCP client whose handshake is initialize +
    // initialized + exactly one tools/call POST. c is that composite's
    // stable POST count; a double-search or retry storm would inflate it.
    const beforeCalibration = mcpPostCount();
    await searchFromInput(page, CALIBRATION_QUERY, { fresh: false });
    const afterCalibration = await waitForPostCountStable(
      beforeCalibration + 2,
      30_000,
    );
    const baseline = afterCalibration - beforeCalibration;

    // The counted accepted search: the delta must equal c exactly.
    const beforeAccepted = mcpPostCount();
    await searchFromInput(page, ACCEPTED_COUNT_QUERY, { fresh: false });
    const afterAccepted = await waitForPostCountStable(
      beforeAccepted + 2,
      30_000,
    );
    const acceptedDelta = afterAccepted - beforeAccepted;

    record.wireEvidence = {
      wireLog: WIRE_LOG_PATH,
      calibratedBaseline: baseline,
      acceptedSearchDelta: acceptedDelta,
      oneToolsCallPerAcceptedSearch: acceptedDelta === baseline,
    };
    flush();

    await expect(
      baseline,
      "the calibrated per-search POST baseline must be at least the SDK " +
        "handshake minimum (initialize + tools/call)",
    ).toBeGreaterThanOrEqual(2);
    await expect(baseline).toBeLessThanOrEqual(12);
    await expect(
      acceptedDelta,
      `an accepted search added ${acceptedDelta} /mcp POSTs against a ` +
        `calibrated baseline of ${baseline} — exactly one tools/call per ` +
        "accepted search is the BFF contract",
    ).toBe(baseline);
  });

  // ── No device error text crossed into the render ────────────────────────
  const roleUnavailableCount = await page.getByText("ROLE_UNAVAILABLE").count();
  record.roleUnavailableInRender = roleUnavailableCount;
  flush();
  await expect(
    roleUnavailableCount,
    "the device's ROLE_UNAVAILABLE text must never cross into the render",
  ).toBe(0);

  record.finalVerdict = "green";
  await captureEvidence(page, "02-final-state");
  flush();
});
