import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

import {
  collectShareAffordanceCensus,
  type ShareAffordanceCensus,
} from "../fixtures/share-affordance-census";
import {
  DOC_19,
  databaseUrl,
  psqlRows,
  readShareWorld,
  signIn,
} from "./share-world";

/*
 * LIB12-003 — zero-affordance share surfaces.
 *
 * The census throws when a route renders no [data-share-surface]. This spec
 * walks the six held routes on the real Worker and composes the locked E1
 * and E2 lines the same way the edge flow does: kinds come from census.kinds,
 * a forbidden count is missing unless Object.hasOwn(perKind, kind), and a
 * throw is a vacuous route rather than a zero.
 */

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const ROUTES = [
  "/library",
  "/library?q=inference",
  "/library?share=shared",
  "/library?category=ai-roi",
  `/library/${DOC_19}`,
  "/chats",
] as const;

const FORBIDDEN = [
  "conversation",
  "collection",
  "search-result-set",
  "filter-view",
  "research-card",
] as const;

const MARKERS = ["collection", "filter-view", "research-card"] as const;

const PERMITTED = ["document-row", "document-view"] as const;

const E1 =
  '"surface_kinds_with_share_affordances": 2, "kinds": ["document-row", "document-view"], "routes_swept": 6, "affordances_on_chats": 0, "vacuous_routes": 0';

const E2 =
  '"conversation": 0, "collection": 0, "search-result-set": 0, "filter-view": 0, "research-card": 0';

const SHARE_PREFIX = ["https:", "", "docs.holocrnlib.com", "d", ""].join("/");

const CENSUS_PATH = path.join(
  REPO_ROOT,
  "packages/web/e2e/fixtures/share-affordance-census.ts",
);

const CHATS_SHOT = path.join(
  REPO_ROOT,
  ".tmp",
  "LIB12-003",
  "cycle-1",
  "green",
  "ac-2-chats.png",
);

test.use({
  viewport: { width: 1440, height: 1000 },
  storageState: { cookies: [], origins: [] },
});
test.describe.configure({ timeout: 240_000 });

type Measured =
  | { route: string; ok: true; census: ShareAffordanceCensus }
  | { route: string; ok: false; message: string };

type ForbiddenTotals = Record<(typeof FORBIDDEN)[number], number | null>;

function psqlCount(sqlText: string): string {
  const rows = psqlRows(databaseUrl(), sqlText);
  const value = rows[0]?.[0];
  if (value === undefined) {
    throw new Error(`psql returned no row for ${sqlText}`);
  }
  return value;
}

function censusStillThrows(): string {
  const source = readFileSync(CENSUS_PATH, "utf8");
  const at = source.indexOf("surfaces.length === 0");
  if (at < 0) {
    throw new Error("census source no longer contains surfaces.length === 0");
  }
  const follow = source.slice(at, at + 320);
  if (!follow.includes("throw")) {
    throw new Error(
      "census source no longer throws when surfaces.length === 0",
    );
  }
  if (/\breturn\b/.test(follow)) {
    throw new Error("census source returns a value when surfaces.length === 0");
  }
  const diff = spawnSync(
    "git",
    [
      "diff",
      "--name-only",
      "HEAD",
      "--",
      "packages/web/e2e/fixtures/share-affordance-census.ts",
    ],
    { cwd: REPO_ROOT, encoding: "utf8" },
  );
  if (diff.status !== 0) {
    throw new Error(
      `git diff of the census failed: ${(diff.stderr || "").slice(0, 300)}`,
    );
  }
  if ((diff.stdout || "").trim() !== "") {
    throw new Error(`census source was edited: ${diff.stdout.trim()}`);
  }
  return follow;
}

async function openRoute(page: Page, route: string): Promise<void> {
  if (route === "/library") {
    await page.goto("/library");
    return;
  }
  if (route === "/library?q=inference") {
    await page.goto("/library?q=inference");
    return;
  }
  if (route === "/library?share=shared") {
    await page.goto("/library?share=shared");
    return;
  }
  if (route === "/library?category=ai-roi") {
    await page.goto("/library?category=ai-roi");
    return;
  }
  if (route === `/library/${DOC_19}`) {
    await page.goto(`/library/${DOC_19}`);
    return;
  }
  if (route === "/chats") {
    await page.goto("/chats");
    return;
  }
  throw new Error(`LIB12-003 has no literal page.goto for ${route}`);
}

async function settle(page: Page, route: string): Promise<void> {
  await openRoute(page, route);
  await expect(page.locator('[data-testid="sign-in-form"]')).toHaveCount(0);
  if (route === "/chats") {
    await expect(
      page.locator('[data-testid="empty-state-empty-conversation"]'),
    ).toBeVisible();
    await expect(page.locator("textarea")).toBeVisible();
    return;
  }
  if (route.includes("q=inference")) {
    await expect(
      page.locator('[data-testid="empty-state-no-matches"]'),
    ).toBeVisible();
    await expect(page.locator('[data-testid="library-row"]')).toHaveCount(0);
    return;
  }
  if (route.startsWith("/library/")) {
    await expect(
      page.locator('[data-testid="document-reading-column"]'),
    ).toBeVisible();
    return;
  }
  await expect(
    page.locator('[data-testid="library-row"]').first(),
  ).toBeVisible();
}

async function measure(page: Page, route: string): Promise<Measured> {
  await settle(page, route);
  const url = page.url();
  try {
    const census = await page.evaluate(collectShareAffordanceCensus);
    console.log(`LIB12-003 census ${url} ${JSON.stringify(census)}`);
    return { route, ok: true, census };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(`LIB12-003 census threw on ${url}: ${message}`);
    return { route, ok: false, message };
  }
}

function compose(measured: Measured[]): {
  e1: string;
  e2: string;
  vacuous: number;
  forbidden: ForbiddenTotals;
  permitted: Record<(typeof PERMITTED)[number], number>;
} {
  const vacuous = measured.filter((row) => !row.ok).length;
  const kindSet = new Set<string>();
  const forbidden = Object.fromEntries(
    FORBIDDEN.map((kind) => [kind, null]),
  ) as ForbiddenTotals;
  const permitted = { "document-row": 0, "document-view": 0 };
  let chatsAffordances: number | null = null;

  for (const row of measured) {
    if (!row.ok) continue;
    for (const kind of row.census.kinds) kindSet.add(kind);
    for (const kind of FORBIDDEN) {
      if (Object.hasOwn(row.census.perKind, kind)) {
        forbidden[kind] = (forbidden[kind] ?? 0) + row.census.perKind[kind];
      }
    }
    for (const kind of PERMITTED) {
      if (Object.hasOwn(row.census.perKind, kind)) {
        permitted[kind] += row.census.perKind[kind];
      }
    }
    if (row.census.route === "/chats") {
      chatsAffordances = row.census.affordances;
    }
  }

  const kinds = [...kindSet].sort();
  const chatsValue =
    chatsAffordances === null ? "missing" : String(chatsAffordances);
  const e1 = [
    `"surface_kinds_with_share_affordances": ${kinds.length}`,
    `"kinds": [${kinds.map((kind) => JSON.stringify(kind)).join(", ")}]`,
    `"routes_swept": ${measured.length}`,
    `"affordances_on_chats": ${chatsValue}`,
    `"vacuous_routes": ${vacuous}`,
  ].join(", ");
  const e2 = FORBIDDEN.map((kind) => {
    const value = forbidden[kind];
    return `"${kind}": ${value === null ? "missing" : value}`;
  }).join(", ");
  return { e1, e2, vacuous, forbidden, permitted };
}

async function signedIn(page: Page): Promise<void> {
  await signIn(page);
  await expect(page.locator('[data-testid="sign-in-form"]')).toHaveCount(0);
}

test("LIB12-003 AC-1 the empty search state renders a search-result-set surface and no share affordance", async ({
  page,
}) => {
  await signedIn(page);
  await settle(page, "/library?q=inference");
  const searchUrl = page.url();
  console.log(`LIB12-003 AC-1 url ${searchUrl}`);

  const searchSurface = page.locator(
    '[data-share-surface="search-result-set"]',
  );
  const surfaceCount = await page.locator("[data-share-surface]").count();
  console.log(
    `LIB12-003 AC-1 surfaces ${surfaceCount} search-result-set ${await searchSurface.count()}`,
  );

  const census = await page.evaluate(collectShareAffordanceCensus);
  console.log(`LIB12-003 AC-1 census ${JSON.stringify(census)}`);

  await expect(searchSurface).toHaveCount(1);
  await expect(searchSurface).toBeVisible();
  await expect(
    searchSurface.getByText("No matches", { exact: true }),
  ).toBeVisible();
  await expect(
    searchSurface.locator('[data-testid="empty-state-no-matches"]'),
  ).toHaveCount(1);
  await expect(searchSurface.locator("[data-share-affordance]")).toHaveCount(0);
  await expect(page.locator("[data-share-surface]")).toHaveCount(1);
  await expect(page.locator('[data-testid="library-row"]')).toHaveCount(0);
  expect(census.perKind["search-result-set"]).toBe(0);
  expect(Object.hasOwn(census.perKind, "search-result-set")).toBe(true);

  await settle(page, "/library");
  const library = await page.evaluate(collectShareAffordanceCensus);
  console.log(`LIB12-003 AC-1 library ${JSON.stringify(library)}`);
  expect(library.affordances).toBeGreaterThan(0);
  expect(library.kinds).toEqual(["document-row"]);
});

test("LIB12-003 AC-2 chats renders one conversation surface and no share control", async ({
  page,
}) => {
  await signedIn(page);
  await settle(page, "/chats");

  const census = await page.evaluate(collectShareAffordanceCensus);
  console.log(`LIB12-003 AC-2 census ${JSON.stringify(census)}`);
  expect(census.perKind.conversation).toBe(0);
  expect(census.affordances).toBe(0);

  const surface = page.locator('[data-share-surface="conversation"]');
  await expect(surface).toHaveCount(1);
  await expect(surface).toBeVisible();
  await expect(
    surface.locator('[data-testid="empty-state-empty-conversation"]'),
  ).toHaveCount(1);
  await expect(surface.locator("textarea")).toHaveCount(1);

  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.locator("[data-share-affordance]")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Open", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Open", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("menuitem", { name: "Open", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("menuitem", { name: "Share", exact: true }),
  ).toHaveCount(0);

  const text = await page.evaluate(() => document.body?.innerText ?? "");
  console.log(`LIB12-003 AC-2 text ${JSON.stringify(text)}`);
  expect(text).not.toContain("Copy link");
  expect(text).not.toContain("Share menu");
  expect(text).not.toContain(SHARE_PREFIX);

  mkdirSync(path.dirname(CHATS_SHOT), { recursive: true });
  await page.screenshot({ path: CHATS_SHOT, fullPage: true });
  console.log(`LIB12-003 AC-2 screenshot ${CHATS_SHOT}`);
});

test("LIB12-003 AC-3 collection filter-view and research-card are hidden markers counted at zero", async ({
  page,
}) => {
  await signedIn(page);
  const measured: Measured[] = [];
  const seen = { collection: 0, "filter-view": 0, "research-card": 0 };

  for (const route of ROUTES) {
    measured.push(await measure(page, route));
    for (const kind of MARKERS) {
      const marker = page.locator(`[data-share-surface="${kind}"]`);
      const count = await marker.count();
      seen[kind] += count;
      for (let index = 0; index < count; index += 1) {
        const one = marker.nth(index);
        await expect(one).toBeHidden();
        await expect(one.locator("[data-share-affordance]")).toHaveCount(0);
        const markerText = (await one.innerText()).trim();
        expect(markerText).toBe("");
        expect(markerText).not.toContain("Copy link");
      }
    }
  }

  const { e2, forbidden, permitted } = compose(measured);
  console.log(`LIB12-003 AC-3 markers ${JSON.stringify(seen)}`);
  console.log(`LIB12-003 AC-3 e2 ${e2}`);
  console.log(`LIB12-003 AC-3 permitted ${JSON.stringify(permitted)}`);

  expect(seen.collection).toBe(1);
  expect(seen["filter-view"]).toBe(1);
  expect(seen["research-card"]).toBe(1);
  for (const kind of FORBIDDEN) {
    expect(forbidden[kind], `${kind} missing from the rendered map`).toBe(0);
  }
  expect(permitted["document-row"]).toBeGreaterThan(0);
  expect(permitted["document-view"]).toBeGreaterThan(0);
  expect(e2).toBe(E2);
});

test("LIB12-003 AC-4 six routes are non-vacuous and only document surfaces hold affordances", async ({
  page,
}) => {
  const world = readShareWorld();
  const documents = psqlCount("select count(*) from documents");
  const passages = psqlCount("select count(*) from passages");
  console.log(`psql documents ${documents}`);
  console.log(`psql passages ${passages}`);
  console.log(`LIB12-003 AC-4 world ${JSON.stringify(world)}`);
  expect(documents).toBe("19");
  expect(passages).toBe("0");
  expect(world.totalDocuments).toBe(19);

  const follow = censusStillThrows();
  console.log(`LIB12-003 AC-4 census throw window ${JSON.stringify(follow)}`);

  await signedIn(page);
  const measured: Measured[] = [];
  for (const route of ROUTES) {
    measured.push(await measure(page, route));
  }
  const { e1, e2, vacuous } = compose(measured);
  console.log(`LIB12-003 AC-4 e1 ${e1}`);
  console.log(`LIB12-003 AC-4 e2 ${e2}`);

  expect(measured.every((row) => row.ok)).toBe(true);
  expect(vacuous).toBe(0);
  expect(e1).toBe(E1);
  expect(e2).toBe(E2);
});
