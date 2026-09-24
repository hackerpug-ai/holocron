import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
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
  FLOW_ARTIFACT_EDGE,
  FLOW_ID_EDGE,
  FLOW_PNG_EDGE,
  psqlRows,
  readShareToken,
  readShareWorld,
  signIn,
} from "./share-world";

/**
 * E2E12-003 — the locked flow
 * UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable.
 *
 * One test. Sign in through the real form, unshare document 19 through
 * documents.unshare, measure six live routes with E2E12-001's one census,
 * then issue two documents.share calls on that same authed connection.
 * Records are composed from what the run observed and flushed before the
 * late assertions. Postgres is SELECT-only. Document 19 only.
 */

if (
  FLOW_ID_EDGE !==
  "UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable"
) {
  throw new Error("FLOW_ID_EDGE drifted from the locked flow id");
}

const SPEC_PATH = fileURLToPath(import.meta.url);
const SURFACE_TIMEOUT = 15_000;
const DESKTOP = { width: 1440, height: 1000 };
const SHARE_URL_RE = /^https:\/\/docs\.holocrnlib\.com\/d\/mcp-[0-9a-f-]{36}$/;

const PIN_E1 =
  '"surface_kinds_with_share_affordances": 2, "kinds": ["document-row", "document-view"], "routes_swept": 6, "affordances_on_chats": 0, "vacuous_routes": 0';
const PIN_E2 =
  '"conversation": 0, "collection": 0, "search-result-set": 0, "filter-view": 0, "research-card": 0';
const PIN_E3 =
  '"shares_issued": 2, "tokens_after": 1, "token_changed_on_second_share": false, "row_reports_public": true';

const FORBIDDEN_KINDS = [
  "conversation",
  "collection",
  "search-result-set",
  "filter-view",
  "research-card",
] as const;

const READY = [
  '[data-testid="library-row"]',
  '[data-testid="empty-state-no-matches"]',
  '[data-testid="empty-state-empty-archive"]',
  '[data-testid="empty-state-empty-conversation"]',
  '[data-testid="empty-state-not-found"]',
  '[data-testid="document-reading-column"]',
  '[data-share-surface="document-view"]',
  '[data-testid="device-unreachable-banner"]',
].join(", ");

type Sweep = {
  route: string;
  census: ShareAffordanceCensus | null;
  error: string | null;
};

type ShareAnswer = {
  status: number;
  token: string;
  url: string;
  raw: string;
};

function flush(lines: string[]) {
  mkdirSync(path.dirname(FLOW_ARTIFACT_EDGE), { recursive: true });
  writeFileSync(FLOW_ARTIFACT_EDGE, `${lines.join("\n")}\n`);
}

function field(name: string, value: string): string {
  return `"${name}": ${value}`;
}

function kindsLiteral(kinds: string[]): string {
  return `[${kinds.map((kind) => `"${kind}"`).join(", ")}]`;
}

function shareColumn(documentId: string): string {
  const rows = psqlRows(
    databaseUrl(),
    `select is_public, coalesce(share_token,'NULL') from documents where id='${documentId}'`,
  );
  if (rows.length !== 1) {
    throw new Error(
      `share-state oracle returned ${rows.length} rows for ${documentId}`,
    );
  }
  return `${rows[0]?.[0]}|${rows[0]?.[1]}`;
}

function publicTokenCount(documentId: string): string {
  const rows = psqlRows(
    databaseUrl(),
    `select count(*) from documents where id='${documentId}' and is_public and share_token is not null`,
  );
  const value = rows[0]?.[0];
  if (value === undefined) {
    throw new Error("public-token count oracle returned no row");
  }
  return value;
}

/** Contiguous banned spellings are absent from this file; the check joins the parts. */
function bannedConstructHits(source: string): number {
  const needles = [
    ["page", "route("].join("."),
    ["add", "Cookies("].join(""),
    ["add", "InitScript("].join(""),
    ["INSERT", "INTO", "documents"].join(" "),
  ];
  let hits = 0;
  for (const needle of needles) {
    hits += source.split(needle).length - 1;
  }
  return hits;
}

function readShareFields(raw: string): { token: string; url: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { token: "", url: "" };
  }
  if (typeof parsed !== "object" || parsed === null) {
    return { token: "", url: "" };
  }
  const result = (parsed as { result?: { data?: unknown } }).result;
  const data = result?.data;
  if (typeof data !== "object" || data === null) {
    return { token: "", url: "" };
  }
  const record = data as { shareToken?: unknown; shareUrl?: unknown };
  return {
    token: typeof record.shareToken === "string" ? record.shareToken : "",
    url: typeof record.shareUrl === "string" ? record.shareUrl : "",
  };
}

async function postShare(page: Page): Promise<ShareAnswer> {
  const response = await page.request.post("/api/trpc/documents.share", {
    data: { id: DOC_19 },
    headers: { "content-type": "application/json" },
  });
  const raw = await response.text();
  const fields = readShareFields(raw);
  return {
    status: response.status(),
    token: fields.token,
    url: fields.url,
    raw,
  };
}

async function settle(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="sign-in-form"]')).toHaveCount(0, {
    timeout: SURFACE_TIMEOUT,
  });
  await expect(page.locator(READY).first()).toBeVisible({
    timeout: SURFACE_TIMEOUT,
  });
}

async function measure(page: Page): Promise<Sweep> {
  const url = new URL(page.url());
  const route = `${url.pathname}${url.search}`;
  await settle(page);
  try {
    const census = await page.evaluate(collectShareAffordanceCensus);
    return { route, census, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { route, census: null, error: message };
  }
}

function kindCount(sweeps: Sweep[], kind: string): number | null {
  let seen = false;
  let total = 0;
  for (const sweep of sweeps) {
    const perKind = sweep.census?.perKind;
    if (!perKind || !Object.hasOwn(perKind, kind)) continue;
    seen = true;
    total += perKind[kind] ?? 0;
  }
  return seen ? total : null;
}

test("UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const lines: string[] = [];
  const baseURL = process.env.E2E_BASE_URL;
  if (!baseURL) {
    throw new Error(
      "E2E_BASE_URL is unset — the locked run command supplies it",
    );
  }

  const world = readShareWorld();
  const specSource = readFileSync(SPEC_PATH, "utf8");
  expect(world.totalDocuments, "held document count").toBe(19);
  expect(world.totalDocumentAssets, "held document_assets count").toBe(6);
  expect(
    bannedConstructHits(specSource),
    "banned constructs in this spec",
  ).toBe(0);

  const context = await browser.newContext({
    viewport: DESKTOP,
    baseURL,
  });
  const page = await context.newPage();

  try {
    await page.goto("/sign-in");
    await signIn(page);
    await expect(page.locator('[data-testid="sign-in-form"]')).toHaveCount(0);
    const cookies = await context.cookies();
    const sessionCookies = cookies.filter((cookie) =>
      cookie.name.endsWith("better-auth.session_token"),
    );
    expect(
      sessionCookies.length,
      "server-minted session cookie",
    ).toBeGreaterThan(0);

    const unshared = await page.request.post("/api/trpc/documents.unshare", {
      data: { id: DOC_19 },
      headers: { "content-type": "application/json" },
    });
    const unsharedBody = await unshared.text();
    expect(unshared.status(), unsharedBody.slice(0, 400)).toBe(200);
    const startState = shareColumn(DOC_19);
    expect(startState, "document 19 before any share leg").toBe("f|NULL");

    await page.goto("/library");
    const library = await measure(page);
    await page.goto("/library?q=inference");
    const search = await measure(page);
    await page.goto("/library?share=shared");
    const sharedFilter = await measure(page);
    await page.goto("/library?category=ai-roi");
    const category = await measure(page);
    await page.goto(`/library/${DOC_19}`);
    const documentView = await measure(page);
    await page.goto("/chats");
    const chats = await measure(page);
    const sweeps = [
      library,
      search,
      sharedFilter,
      category,
      documentView,
      chats,
    ];

    const kindSet = [
      ...new Set(sweeps.flatMap((sweep) => sweep.census?.kinds ?? [])),
    ].sort();
    const vacuous = sweeps.filter((sweep) => sweep.census === null).length;
    const chatsAffordances =
      chats.census === null ? "missing" : String(chats.census.affordances);
    lines.push(
      [
        field("surface_kinds_with_share_affordances", String(kindSet.length)),
        field("kinds", kindsLiteral(kindSet)),
        field("routes_swept", String(sweeps.length)),
        field("affordances_on_chats", chatsAffordances),
        field("vacuous_routes", String(vacuous)),
      ].join(", "),
    );
    flush(lines);

    const chatsAffordanceCount = await page
      .locator("[data-share-affordance]")
      .count();
    const chatsSwitchCount = await page.locator('[role="switch"]').count();
    const chatsText = await page.evaluate(() => document.body?.innerText ?? "");
    mkdirSync(path.dirname(FLOW_PNG_EDGE), { recursive: true });
    const png = await page.screenshot({ path: FLOW_PNG_EDGE, fullPage: true });

    lines.push(
      FORBIDDEN_KINDS.map((kind) => {
        const count = kindCount(sweeps, kind);
        return field(kind, count === null ? "missing" : String(count));
      }).join(", "),
    );
    flush(lines);

    const first = await postShare(page);
    const second = await postShare(page);
    await page.goto("/library");
    await settle(page);
    const row = page.locator(
      `[data-testid="library-row"][data-document-id="${DOC_19}"]`,
    );
    await expect(row).toBeVisible({ timeout: SURFACE_TIMEOUT });
    const pipLabel =
      (await row
        .locator('[data-share-affordance="pip"]')
        .getAttribute("aria-label")) ?? "";
    const tokensAfterText = publicTokenCount(DOC_19);
    const liveToken = readShareToken(DOC_19);
    const tokensAfter = Number(tokensAfterText);
    const tokenChanged =
      first.token.length === 0 ||
      second.token.length === 0 ||
      first.token !== second.token;
    const rowReportsPublic =
      pipLabel === "Shared" &&
      tokensAfterText === "1" &&
      liveToken !== null &&
      liveToken === first.token;
    lines.push(
      [
        field("shares_issued", "2"),
        field(
          "tokens_after",
          Number.isFinite(tokensAfter) ? String(tokensAfter) : "missing",
        ),
        field("token_changed_on_second_share", String(tokenChanged)),
        field("row_reports_public", String(rowReportsPublic)),
      ].join(", "),
    );
    flush(lines);

    const sweepErrors = sweeps
      .filter((sweep) => sweep.error !== null)
      .map((sweep) => `${sweep.route}: ${sweep.error}`)
      .join(" || ");
    expect.soft(sweepErrors, "a route census threw").toBe("");
    expect.soft(sweeps).toHaveLength(6);
    expect.soft(vacuous, "vacuous routes").toBe(0);
    expect.soft(kindSet).toEqual(["document-row", "document-view"]);
    expect.soft(library.census?.affordances ?? 0).toBeGreaterThan(0);
    expect.soft(documentView.census?.affordances ?? 0).toBeGreaterThan(0);
    expect.soft(chats.census, "chats census returned").not.toBeNull();
    expect.soft(chats.census?.affordances).toBe(0);
    expect
      .soft(chats.census?.perKind, "conversation kind rendered on /chats")
      .toHaveProperty("conversation", 0);
    for (const sweep of [sharedFilter, category]) {
      expect.soft(sweep.census, `${sweep.route} census`).not.toBeNull();
      expect
        .soft(sweep.census?.kinds ?? [], `${sweep.route} row kinds`)
        .toEqual(["document-row"]);
    }
    expect.soft(search.census, `${search.route} census`).not.toBeNull();
    expect
      .soft(
        (search.census?.kinds ?? []).every((kind) => kind === "document-row"),
        "search rows stay document-row",
      )
      .toBe(true);
    for (const kind of FORBIDDEN_KINDS) {
      expect.soft(kindCount(sweeps, kind), kind).toBe(0);
    }
    expect.soft(kindCount(sweeps, "document-row")).toBeGreaterThan(0);
    expect.soft(kindCount(sweeps, "document-view")).toBeGreaterThan(0);
    expect.soft(lines[0]).toBe(PIN_E1);

    expect
      .soft(png.byteLength, "chats screenshot bytes")
      .toBeGreaterThanOrEqual(10_000);
    expect
      .soft(statSync(FLOW_PNG_EDGE).size, "chats screenshot file")
      .toBeGreaterThanOrEqual(10_000);
    expect
      .soft(chatsAffordanceCount, "[data-share-affordance] on /chats")
      .toBe(0);
    expect.soft(chatsSwitchCount, '[role="switch"] on /chats').toBe(0);
    expect.soft(chatsText).not.toContain("Copy link");
    expect.soft(chatsText).not.toContain("Open");
    expect.soft(chatsText).not.toContain("https://docs.holocrnlib.com/d/");
    expect.soft(lines[1]).toBe(PIN_E2);

    expect.soft(first.status, first.raw.slice(0, 400)).toBe(200);
    expect.soft(second.status, second.raw.slice(0, 400)).toBe(200);
    expect.soft(first.token).toBe(second.token);
    expect.soft(first.url).toBe(second.url);
    expect.soft(first.url).toMatch(SHARE_URL_RE);
    expect.soft(second.url).toMatch(SHARE_URL_RE);
    expect.soft(first.url.length).toBeGreaterThan(0);
    expect.soft(second.url.length).toBeGreaterThan(0);
    expect.soft(tokensAfterText).toBe("1");
    expect.soft(pipLabel).toBe("Shared");
    expect.soft(liveToken).toBe(first.token);
    expect.soft(tokenChanged).toBe(false);
    expect.soft(rowReportsPublic).toBe(true);
    expect.soft(lines[2]).toBe(PIN_E3);
    expect.soft(startState).toBe("f|NULL");
  } finally {
    await context.close();
  }
});
