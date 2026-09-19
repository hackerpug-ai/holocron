import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Locator, type Page } from "@playwright/test";

import { mcpCallTool } from "../../scripts/lib/platform-mcp-call.mjs";

/**
 * LIB10-006 — shared world for the sprint-10 gate lane
 * `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query`.
 *
 * Everything the lane needs to stay honest lives here, fail-closed:
 *   - real-form sign-in (the session cookie is minted by BetterAuth into
 *     real D1 through [data-testid="sign-in-form"] — never injected);
 *   - read-only psql helpers over DATABASE_URL (SELECT only — the world is
 *     read, never written);
 *   - the fail-closed facet-world check (200 documents, 26 public, the
 *     104 → 68 → 35 chain, 7 shared inside the cell, deep-research 1),
 *     which throws naming `E2E_SEED_MODE=search` and the private
 *     holocron_test_s10_gate database when the held world is anything else;
 *   - chip locators by role (group aria-label, then exact button name) —
 *     Playwright's default name match is a case-insensitive substring, so
 *     `research` would also hit `deep-research` and `Shared` would hit
 *     `Unshared` without exact: true;
 *   - readCount(page) with the independent formatCount round trip (the
 *     ruled copy is re-stated here, never imported from the product, or
 *     the round trip would be tautological);
 *   - rendered-id reading from data-document-id (documents 12 and 18 share
 *     a title, so a row is NEVER identified by title);
 *   - the direct hybrid_search parity helper over
 *     scripts/lib/platform-mcp-call.mjs with throwOnError: true (its
 *     default die() is process.exit — fatal inside a test process).
 */

/** The locked flow id — the spec's test title, byte-for-byte. */
export const FLOW_ID =
  "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query";

/** The serving base. E2E_BASE_URL repoints it in run commands only. */
export const BASE_URL = (
  process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788"
).replace(/\/+$/, "");

/** The external origin the direct parity leg calls like the BFF does. */
export const ORIGIN_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:14112"
).replace(/\/+$/, "");

/** The operator credential the harness bootstraps through the real form. */
const OPERATOR_EMAIL =
  process.env.E2E_OPERATOR_EMAIL?.trim() || "operator@holocron.local";
const OPERATOR_PASSWORD =
  process.env.E2E_OPERATOR_PASSWORD?.trim() || "holocron-e2e-operator";

/** The held stack's fleet (seed AND query-time embedding — fleet-only). */
const FLEET_MODELS_URL = "http://127.0.0.1:4545/v1/models";

/** Absolute repo root (packages/web/e2e/sprint-10 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** The locked flow's declared evidence directory (human-flows.json). */
export const FLOW_ARTIFACT_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants",
  "e2e-evidence",
);

/** The locked flow's declared artifact path (human-flows.json). */
export const FLOW_ARTIFACT_PATH = path.join(
  FLOW_ARTIFACT_DIR,
  "UC-LIB-02-chips-narrow-the-archive-and-combine-with-a-query.json",
);

/**
 * The pinned facet world (PLAT10-001's overlay on the 200-document search
 * corpus, private holocron_test_s10_gate). The lane COMPUTES these numbers
 * from Postgres at run time and compares them against these pins; the pins
 * are the gate's own literals, never a substitute for the live read.
 */
export const PINNED_WORLD = {
  documents: 200,
  publicDocuments: 26,
  privateDocuments: 174,
  research: 104,
  researchDeep: 68,
  researchDeepPublished: 35,
  sharedInCell: 7,
  deepResearch: 1,
  lexicalLatencyCell: 6,
} as const;

/** Fail-closed env preflight — the lane never runs half-fabricated. */
export function preflight(): void {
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

/** GET /health answers 200 — the held origin is really serving. */
export async function originHealthy(): Promise<boolean> {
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
export async function fleetHasEmbedModel(): Promise<boolean> {
  try {
    const probe = await fetch(FLEET_MODELS_URL, {
      signal: AbortSignal.timeout(3_000),
    });
    if (probe.status !== 200) return false;
    const body = (await probe.json()) as { data?: Array<{ id?: string }> };
    return (body.data ?? []).some((model) =>
      (model.id ?? "").includes("embed"),
    );
  } catch {
    return false;
  }
}

/**
 * One psql query over DATABASE_URL, as unaligned tab-separated rows. The
 * `postgres` driver is not a dependency of @holocron/web, so the world
 * check speaks to the real Postgres through psql — the same real service,
 * zero fabricated rows. READ ONLY: every call in this lane is a SELECT.
 */
export function psqlRows(databaseUrl: string, sqlText: string): string[][] {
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

/** The DATABASE_URL the psql helpers read (preflight guarantees it). */
export function databaseUrl(): string {
  const value = process.env.DATABASE_URL;
  if (!value) {
    throw new Error(
      "DATABASE_URL is unset — the Postgres oracles read the real seeded " +
        "world over it; re-run with the full locked run command (fail-closed)",
    );
  }
  return value;
}

/** One row, one numeric column. */
function psqlNumber(databaseUrl: string, sqlText: string): number {
  const rows = psqlRows(databaseUrl, sqlText);
  const value = Number(rows[0]?.[0]);
  if (!Number.isFinite(value)) {
    throw new Error(
      `the Postgres oracle returned ${JSON.stringify(rows[0])} for a ` +
        "numeric probe — the world read is broken (fail-closed)",
    );
  }
  return value;
}

export type LibraryWorld = {
  totalDocuments: number;
  publicDocuments: number;
  privateDocuments: number;
  researchCount: number;
  researchDeepCount: number;
  researchDeepPublishedCount: number;
  sharedInCellCount: number;
  deepResearchIds: string[];
  lexicalLatencyCellIds: string[];
  categories: string[];
  researchTypes: string[];
  statuses: string[];
};

/**
 * The fail-closed facet-world check, straight from the seeded database.
 * Computes every number from Postgres and compares it with PINNED_WORLD;
 * any mismatch throws naming `E2E_SEED_MODE=search`, the observed value,
 * and the private database — a wrong world proves nothing.
 */
export function readWorld(): LibraryWorld {
  const db = databaseUrl();
  const chain =
    psqlRows(
      db,
      "SELECT count(*), " +
        "count(*) FILTER (WHERE is_public), " +
        "count(*) FILTER (WHERE NOT is_public), " +
        "count(*) FILTER (WHERE category = 'research'), " +
        "count(*) FILTER (WHERE category = 'research' AND research_type = 'deep'), " +
        "count(*) FILTER (WHERE category = 'research' AND research_type = 'deep' AND status = 'published'), " +
        "count(*) FILTER (WHERE category = 'research' AND research_type = 'deep' AND status = 'published' AND is_public), " +
        "count(*) FILTER (WHERE category = 'deep-research') " +
        "FROM documents",
    )[0] ?? [];
  const world: LibraryWorld = {
    totalDocuments: Number(chain[0]),
    publicDocuments: Number(chain[1]),
    privateDocuments: Number(chain[2]),
    researchCount: Number(chain[3]),
    researchDeepCount: Number(chain[4]),
    researchDeepPublishedCount: Number(chain[5]),
    sharedInCellCount: Number(chain[6]),
    deepResearchIds: psqlRows(
      db,
      "SELECT id FROM documents WHERE category = 'deep-research' ORDER BY id",
    ).map((row) => row[0]),
    lexicalLatencyCellIds: psqlRows(
      db,
      "SELECT DISTINCT p.document_id " +
        "FROM passages p JOIN documents d ON d.id::text = p.document_id " +
        "WHERE d.category = 'research' AND d.research_type = 'deep' " +
        "AND d.status = 'published' " +
        "AND p.search_vector @@ websearch_to_tsquery('english', 'latency') " +
        "ORDER BY 1",
    ).map((row) => row[0]),
    categories: psqlRows(
      db,
      "SELECT DISTINCT category FROM documents WHERE category IS NOT NULL ORDER BY 1",
    ).map((row) => row[0]),
    researchTypes: psqlRows(
      db,
      "SELECT DISTINCT research_type FROM documents WHERE research_type IS NOT NULL ORDER BY 1",
    ).map((row) => row[0]),
    statuses: psqlRows(
      db,
      "SELECT DISTINCT status FROM documents WHERE status IS NOT NULL ORDER BY 1",
    ).map((row) => row[0]),
  };

  const mismatch = (
    name: string,
    observed: number | string[],
    expected: number,
  ): string =>
    typeof observed === "number"
      ? `observed ${name} = ${observed}, the facet world requires ${expected}`
      : `observed ${name} carries ${observed.length} values, the facet world requires ${expected}`;

  const problems: string[] = [];
  if (world.totalDocuments !== PINNED_WORLD.documents) {
    problems.push(
      mismatch("document count", world.totalDocuments, PINNED_WORLD.documents),
    );
  }
  if (world.publicDocuments !== PINNED_WORLD.publicDocuments) {
    problems.push(
      mismatch(
        "public documents",
        world.publicDocuments,
        PINNED_WORLD.publicDocuments,
      ),
    );
  }
  if (world.researchCount !== PINNED_WORLD.research) {
    problems.push(
      mismatch("category research", world.researchCount, PINNED_WORLD.research),
    );
  }
  if (world.researchDeepCount !== PINNED_WORLD.researchDeep) {
    problems.push(
      mismatch(
        "research + type deep",
        world.researchDeepCount,
        PINNED_WORLD.researchDeep,
      ),
    );
  }
  if (world.researchDeepPublishedCount !== PINNED_WORLD.researchDeepPublished) {
    problems.push(
      mismatch(
        "research + deep + published",
        world.researchDeepPublishedCount,
        PINNED_WORLD.researchDeepPublished,
      ),
    );
  }
  if (world.sharedInCellCount !== PINNED_WORLD.sharedInCell) {
    problems.push(
      mismatch(
        "shared inside the cell",
        world.sharedInCellCount,
        PINNED_WORLD.sharedInCell,
      ),
    );
  }
  if (world.deepResearchIds.length !== PINNED_WORLD.deepResearch) {
    problems.push(
      mismatch(
        "category deep-research",
        world.deepResearchIds,
        PINNED_WORLD.deepResearch,
      ),
    );
  }
  if (world.lexicalLatencyCellIds.length !== PINNED_WORLD.lexicalLatencyCell) {
    problems.push(
      mismatch(
        "lexical `latency` passages in the cell",
        world.lexicalLatencyCellIds,
        PINNED_WORLD.lexicalLatencyCell,
      ),
    );
  }
  if (problems.length > 0) {
    throw new Error(
      "the held world is not PLAT10-001's facet world on the private " +
        "holocron_test_s10_gate database: " +
        `${problems.join("; ")} — re-seed with E2E_SEED_MODE=search ` +
        "pnpm e2e:web --no-playwright --hold (the seed gate must print " +
        "documents=200 document_assets=6) before re-running (fail-closed: " +
        "a wrong world proves nothing)",
    );
  }
  return world;
}

/**
 * The ruled count copy (LIB10-005), restated INDEPENDENTLY from the ruled
 * words — never imported from the product, or the readCount round trip
 * below would be tautological. shown === total gives `1 document` when
 * total is 1, otherwise `{total} documents`; shown < total gives
 * `{shown} of {total} documents`.
 */
export function formatCount(shown: number, total: number): string {
  if (shown < total) return `${shown} of ${total} documents`;
  return total === 1 ? "1 document" : `${total} documents`;
}

/**
 * Read the library result count through the governed product target. The
 * trimmed textContent excludes React's `<!-- -->` SSR separators. A
 * non-matching text or a failed formatCount round trip (`1 documents`,
 * `35 of 35 documents`) fails the spec.
 */
export async function readCount(
  page: Page,
): Promise<{ shown: number; total: number }> {
  const text = (
    (await page
      .locator('[data-testid="library-result-count"]')
      .textContent()) ?? ""
  ).trim();
  const match = /^(\d+)(?: of (\d+))? documents?$/.exec(text);
  if (!match) {
    throw new Error(
      `the rendered count ${JSON.stringify(text)} is not a ruled count ` +
        "(expected `<n> documents`, `<n> document`, or `<n> of <m> " +
        "documents`) — the count surface is broken (fail-closed)",
    );
  }
  const shown = Number(match[1]);
  const total = match[2] === undefined ? shown : Number(match[2]);
  const roundTrip = formatCount(shown, total);
  if (roundTrip !== text) {
    throw new Error(
      `the rendered count ${JSON.stringify(text)} fails the ruled-copy ` +
        `round trip (expected ${JSON.stringify(roundTrip)}) — a malformed ` +
        "count like `1 documents` or `35 of 35 documents` must fail the " +
        "spec (fail-closed)",
    );
  }
  return { shown, total };
}

/**
 * The facet's combobox trigger by its ruled aria-label (exact — no substring
 * drift). Base UI's trigger carries role="combobox" (the ARIA 1.2 pattern:
 * the trigger IS the combobox). The aria-label is stable whether or not the
 * facet has a selection; the selected VALUE reads from the trigger's text.
 */
export function filterTrigger(page: Page, name: string): Locator {
  return page.getByRole("combobox", { name, exact: true });
}

/**
 * One option in the OPEN popup, by exact option name: `research` must never
 * match `deep-research`, and `Shared` must never match `Unshared`.
 */
export function filterOption(page: Page, label: string): Locator {
  return page.getByRole("option", { name: label, exact: true });
}

/**
 * Open the facet's popup and click one option — the combobox successor of
 * the chip press. Exact names all the way down, bounded click timeouts so a
 * missing surface fails by name, not by test timeout.
 */
export async function pickFilter(
  page: Page,
  group: string,
  label: string,
): Promise<void> {
  await filterTrigger(page, group).click({ timeout: 15_000 });
  await filterOption(page, label).click({ timeout: 15_000 });
}

/**
 * The number of facets holding a selection (0 or 1 per facet): triggers
 * carry `data-active` exactly when the URL holds a value for their facet —
 * the combobox successor of the pressed-chip count.
 */
export async function selectedFilterCount(page: Page): Promise<number> {
  return page
    .locator('[data-testid="library-filter-bar"] [data-active]')
    .count();
}

/**
 * The rendered rows' document ids, in rendered order, from
 * data-document-id on the library-row root. A row without the attribute
 * fails the spec — rows are NEVER identified by title (documents 12 and
 * 18 share one).
 */
export async function readRenderedIds(page: Page): Promise<string[]> {
  const ids = await page
    .locator('[data-testid="library-row"]')
    .evaluateAll((rows) =>
      rows.map((row) => (row as HTMLElement).getAttribute("data-document-id")),
    );
  return ids.map((id, index) => {
    if (!id) {
      throw new Error(
        `library-row ${index + 1} carries no data-document-id — rows are ` +
          "identified by the product's own document id, never by title " +
          "(fail-closed)",
      );
    }
    return id;
  });
}

export type DirectSearchAnswer = {
  ids: string[];
  totalResults: number | null;
};

/**
 * The direct device answer for byte-identical hybrid_search arguments,
 * called from the test process exactly like the BFF calls it
 * (throwOnError: true — the default die() is process.exit, fatal inside a
 * test process). A JSON-RPC error, an isError answer, or empty content
 * THROWS.
 */
export async function directHybridSearch(args: {
  query: string;
  limit: number;
  scope: "documents";
  filters?: Record<string, unknown>;
}): Promise<DirectSearchAnswer> {
  const mcpKey = process.env.E2E_HOLO_KEY_WEB;
  if (!mcpKey) {
    throw new Error(
      "E2E_HOLO_KEY_WEB is unset — the direct parity leg cannot " +
        "authenticate to the origin; re-run with the full locked run " +
        "command (fail-closed)",
    );
  }
  const { text } = await mcpCallTool({
    originUrl: ORIGIN_URL,
    mcpKey,
    name: "hybrid_search",
    args,
    throwOnError: true,
  });
  const parsed = JSON.parse(text) as {
    results?: Array<{ documentId?: string; _id?: string }>;
    totalResults?: number;
  };
  const ids = (parsed.results ?? []).map(
    (row) => row.documentId ?? row._id ?? "",
  );
  if (ids.some((id) => id === "")) {
    throw new Error(
      "the direct hybrid_search answer carries a row with no document id — " +
        "the parity oracle needs exact row identity (fail-closed)",
    );
  }
  return {
    ids,
    totalResults:
      typeof parsed.totalResults === "number" ? parsed.totalResults : null,
  };
}

/**
 * Sign in through the REAL form: the session cookie is minted by BetterAuth
 * into real D1 when the form submits — no cookie injection, no fabricated
 * session. Lands on /chats like a real operator.
 */
export async function signIn(page: Page): Promise<void> {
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
}

/**
 * Postgres count(*) under a WHERE clause — the list-leg count oracle.
 */
export function pgCount(db: string, where: string): number {
  return psqlNumber(db, `SELECT count(*) FROM documents WHERE ${where}`);
}

/**
 * The device's own list ordering: first `limit` ids under the same
 * predicates, ORDER BY created_at DESC, id DESC (uuid column).
 */
export function pgOrderedIds(
  db: string,
  where: string,
  limit: number,
): string[] {
  return psqlRows(
    db,
    `SELECT id FROM documents WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ${limit}`,
  ).map((row) => row[0]);
}

export type RowFact = {
  id: string;
  category: string | null;
  researchType: string | null;
  status: string | null;
  isPublic: boolean;
};

/** The Postgres row facts for a set of rendered ids (predicate oracle). */
export function pgRowFacts(db: string, ids: string[]): Map<string, RowFact> {
  if (ids.length === 0) return new Map();
  const list = ids.map((id) => `'${id}'`).join(", ");
  const rows = psqlRows(
    db,
    `SELECT id, category, research_type, status, is_public FROM documents WHERE id IN (${list})`,
  );
  const facts = new Map<string, RowFact>();
  for (const row of rows) {
    facts.set(row[0], {
      id: row[0],
      category: row[1] === "" ? null : row[1],
      researchType: row[2] === "" ? null : row[2],
      status: row[3] === "" ? null : row[3],
      isPublic: row[4] === "t",
    });
  }
  return facts;
}

/** Set equality by sorted join — ids compare as a set, never by title. */
export function sameSet(a: string[], b: string[]): boolean {
  return [...a].sort().join("\n") === [...b].sort().join("\n");
}
