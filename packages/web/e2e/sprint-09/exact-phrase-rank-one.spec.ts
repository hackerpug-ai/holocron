import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

/**
 * LIB09-005 AC-2 — the locked edge flow
 * `UC-LIB-01/an-exact-phrase-typed-verbatim-ranks-first`.
 *
 * The eleven-word gate sentence — "Batch size above 32 stops improving
 * throughput on the smaller node" — is committed in exactly ONE seeded body
 * (document 18, "Edge Inference Cost Curves"; the corpus also carries
 * batching paraphrases WITHOUT that wording). Pasting the sentence verbatim
 * into the real /library search at 1440x900 must put that document at rank
 * 1, fully inside the first screen, with a rank-1 snippet containing
 * "Batch size above 32" — the case a purely semantic ranker fails (a
 * paraphrase would float up) and a static/recency ordering fails (the
 * verbatim match is not the newest document).
 *
 * GATED LANE (sprint-04/sprint-08 precedent): excluded from every default
 * collection by playwright.config.ts; collected only under
 * E2E_SEARCH_GATED=1 against the search-corpus hold stack — same terminal
 * recipe as hybrid-fragment.spec.ts, with this file and
 * --grep "UC-LIB-01/an-exact-phrase-typed-verbatim-ranks-first".
 *
 * Fail-closed, never fabricated: the spec throws naming the remedy when
 * DATABASE_URL is unset, the origin or the fleet embed model is down, or
 * the observed world is not the 200-document corpus with the sentence's
 * exactly-one home. The device never returns zero rows for a non-blank
 * query, so no assertion here expects an empty result set.
 */

test.use({ viewport: { width: 1440, height: 900 } });

/** The serving base. E2E_BASE_URL repoints it in run commands only. */
const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);

/** The external origin whose health the lane's GIVEN assumes. */
const ORIGIN_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:14112"
).replace(/\/+$/, "");

/** The operator credential the harness bootstraps through the real form. */
const OPERATOR_EMAIL =
  process.env.E2E_OPERATOR_EMAIL?.trim() || "operator@holocron.local";
const OPERATOR_PASSWORD =
  process.env.E2E_OPERATOR_PASSWORD?.trim() || "holocron-e2e-operator";

/** The held stack's fleet (query-time embedding — fleet-only). */
const FLEET_MODELS_URL = "http://127.0.0.1:4545/v1/models";

const FLOW_ID = "UC-LIB-01/an-exact-phrase-typed-verbatim-ranks-first";

/** The locked flow's corpus facts (LIB09-002's search corpus). */
const EXACT_PHRASE =
  "Batch size above 32 stops improving throughput on the smaller node";
const SNIPPET_FRAGMENT = "Batch size above 32";
const SOURCE_TITLE = "Edge Inference Cost Curves";
const CORPUS_DOCUMENTS = 200;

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
  "UC-LIB-01-an-exact-phrase-typed-verbatim-ranks-first.json",
);

/**
 * The accumulating flow record (evidence first, verdict second — flush()
 * runs before each assertion group so a red leg still reports the run).
 */
const record: Record<string, unknown> = {
  flow: FLOW_ID,
  baseUrl: BASE_URL,
  originUrl: ORIGIN_URL,
  operatorEmail: OPERATOR_EMAIL,
  query: EXACT_PHRASE,
  viewport: { width: 1440, height: 900 },
};

function flush() {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  record.recordedAt = new Date().toISOString();
  writeFileSync(FLOW_ARTIFACT_PATH, `${JSON.stringify(record, null, 2)}\n`);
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
 * CORPUS_DOCUMENTS documents, and the sentence living in exactly ONE body
 * under SOURCE_TITLE (document 18 — the gate sentence's "seeded document
 * 7" is a recorded nomenclature drift: document 7 is the share-e2e-legacy
 * figures fixture; the observed home is recorded so drift is visible, but
 * a home under any other title fails closed).
 */
function readWorld(): { id: string; title: string } {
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
    `SELECT id, title FROM documents WHERE content LIKE '%${EXACT_PHRASE}%'`,
  ).map(([id, title]) => ({ id, title }));
  if (homes.length !== 1 || homes[0]?.title !== SOURCE_TITLE) {
    throw new Error(
      `the eleven-word sentence's home is ${JSON.stringify(homes.map((h) => h.title))} ` +
        `(${homes.length} bodies), not exactly one ` +
        `"${SOURCE_TITLE}" (document 18) — the world is not LIB09-002's ` +
        "search corpus; re-seed per the hold recipe (fail-closed)",
    );
  }
  return homes[0];
}

test(FLOW_ID, async ({ page }) => {
  test.setTimeout(300_000);

  // ── Fail-closed preconditions ───────────────────────────────────────────
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is unset — the world check reads the real seeded " +
        "Postgres over it; boot the search-corpus hold stack " +
        "(E2E_SEED_MODE=search pnpm e2e:web --no-playwright --hold) and " +
        "export its DATABASE_URL before re-running (fail-closed)",
    );
  }
  if (!(await originHealthy())) {
    throw new Error(
      `the origin at ${ORIGIN_URL} is not healthy — the page's device ` +
        "search needs it; boot the held stack per the lane recipe and wait " +
        "for GET /health 200 (fail-closed)",
    );
  }
  if (!(await fleetHasEmbedModel())) {
    throw new Error(
      `the fleet at ${FLEET_MODELS_URL} lists no embedding model — ` +
        "query-time embedding is fleet-only, so the search would fail " +
        "mid-flow; run fleet-start and re-run (fail-closed)",
    );
  }
  record.originHealthy = true;
  record.fleetEmbedModel = true;
  flush();

  // ── The world check: document 18 is the sentence's exactly-one home ─────
  const home = readWorld();
  record.corpusDocuments = CORPUS_DOCUMENTS;
  record.expectedSourceDocumentId = home.id;
  record.expectedSourceTitle = home.title;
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

  // ── Paste the sentence verbatim ─────────────────────────────────────────
  await test.step("paste the eleven-word sentence and rank the results", async () => {
    await page.goto("/library");
    // The governed product target by attribute form (the policy entry this
    // lane appends). The placeholder fallback selects the SAME real input on
    // the pre-sprint base tree — where the testid does not exist yet — so a
    // RED run reaches the named rank-1 failure below instead of dying on a
    // locator timeout.
    const input = page
      .locator('[data-testid="library-search-input"]')
      .or(page.getByPlaceholder("Search the archive…"));
    await expect(
      input,
      "the search input is the governed product target",
    ).toBeVisible();
    await input.fill(EXACT_PHRASE);
    await input.press("Enter");
    await page.waitForURL((url) => url.searchParams.get("q") === EXACT_PHRASE, {
      timeout: 15_000,
    });
    await expect(page.getByTestId("library-row").first()).toBeVisible({
      timeout: 30_000,
    });

    const rows = page.getByTestId("library-row");
    const rendered = await rows.all();
    const titles: string[] = [];
    for (const row of rendered) {
      titles.push((await row.locator("span.line-clamp-1").innerText()).trim());
    }
    record.renderedRowCount = rendered.length;
    record.renderedTitlesTop5 = titles.slice(0, 5);
    const rankOfSource = titles.indexOf(SOURCE_TITLE) + 1;
    record.rank_of_source = rankOfSource;
    flush();
    await page.screenshot({
      path: path.join(
        EVIDENCE_DIR,
        "UC-LIB-01-an-exact-phrase-typed-verbatim-ranks-first",
        "01-exact-phrase-results.png",
      ),
      fullPage: true,
    });

    await expect(
      rendered.length,
      "a verbatim-present phrase renders rows — the device's RRF vector " +
        "arm ranks unconditional nearest neighbours, so zero rows means " +
        "the search never ran",
    ).toBeGreaterThanOrEqual(10);
    await expect(
      rankOfSource,
      `"${SOURCE_TITLE}" (the sentence's exactly-one home) is not rank 1 — ` +
        `observed rank ${rankOfSource || "absent"}; a paraphrase above it ` +
        "means the ranker is semantic-only, and at the pre-sprint base the " +
        "page ignores q so no search ran at all",
    ).toBe(1);

    // ── Rank-1 row fully inside the 1440x900 first screen ─────────────────
    const rankOne = rendered[0];
    const box = await rankOne.boundingBox();
    const viewport = page.viewportSize();
    const inViewport =
      box !== null &&
      viewport !== null &&
      box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= viewport.width &&
      box.y + box.height <= viewport.height;
    record.visible_without_scroll = inViewport;
    record.rankOneBox = box;
    flush();
    await expect(
      inViewport,
      "the rank-1 row must sit fully inside the 1440x900 first screen — " +
        "the remembered-phrase answer is the one thing the operator " +
        "must not scroll for",
    ).toBe(true);

    // ── The rank-1 snippet carries the fragment ───────────────────────────
    // Guarded read: a rank-1 row missing its snippet surfaces through the
    // NAMED snippet_contains_fragment failure (empty snippet) instead of a
    // bare locator timeout.
    const snippetLoc = rankOne.locator("p.line-clamp-2");
    const snippet =
      (await snippetLoc.count()) === 1
        ? (await snippetLoc.innerText()).trim()
        : "";
    record.rankOneSnippetStart = snippet.slice(0, 80);
    record.snippet_contains_fragment = snippet.includes(SNIPPET_FRAGMENT);
    record.source_document_id = home.id;
    record.source_title = SOURCE_TITLE;
    flush();
    await expect(
      record.snippet_contains_fragment,
      `the rank-1 snippet must contain "${SNIPPET_FRAGMENT}" — the body ` +
        "carries the verbatim sentence, so its snippet must show it",
    ).toBe(true);
  });

  record.finalVerdict = "green";
  flush();
});
