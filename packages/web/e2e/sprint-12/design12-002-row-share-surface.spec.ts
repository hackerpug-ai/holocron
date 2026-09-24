import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

import { signIn } from "../sprint-10/library-world";

/**
 * DESIGN12-002 — the Library row is the document-row share surface.
 *
 * Story ids come from the served Storybook production build's index.json.
 * /library and /chats are the held Worker after a real /sign-in. No route
 * interception, no cookie injection, no skipped tests.
 */

const CANONICAL_URL =
  "https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6";
const ROW_TITLE = "Organisms/LibraryRow";
const COMPOSER_PLACEHOLDER = "Ask, search, or type / for commands…";
const RETIRED = ["Document", "Card"].join("");

const SPEC_DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(SPEC_DIR, "..", "..");

test.describe.configure({ mode: "serial" });

type StoryIndexEntry = {
  id?: string;
  title?: string;
  name?: string;
};
type StoryIndex = { entries?: Record<string, StoryIndexEntry> };

type ReadoutBox = {
  scrollWidth: number;
  clientWidth: number;
  textOverflow: string;
  userSelect: string;
  className: string;
  textContent: string;
  dataUrl: string | null;
};

function requireEnv(name: "E2E_STORYBOOK_URL" | "E2E_BASE_URL"): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is unset — this lane does not boot its own server`,
    );
  }
  return value.replace(/\/+$/, "");
}

function storySlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function loadStoryIndex(base: string): Promise<StoryIndex> {
  const response = await fetch(`${base}/index.json`);
  if (!response.ok) {
    throw new Error(
      `storybook index.json answered ${response.status} — the build is not being served`,
    );
  }
  return (await response.json()) as StoryIndex;
}

async function storyIdFor(
  base: string,
  storyTitle: string,
  storyName: string,
): Promise<string> {
  const index = await loadStoryIndex(base);
  const entries = Object.values(index.entries ?? {});
  const wanted = `--${storySlug(storyName)}`;
  const match = entries.find(
    (entry) =>
      entry.title === storyTitle &&
      (entry.name === storyName ||
        (entry.id ?? "").endsWith(wanted) ||
        (entry.id ?? "") === `${storySlug(storyTitle)}${wanted}`),
  );
  if (!match?.id) {
    const carried = entries
      .filter((entry) => entry.title === storyTitle)
      .map((entry) => entry.name ?? entry.id ?? "<unnamed>");
    throw new Error(
      `storybook index.json has no "${storyName}" under "${storyTitle}" (found: [${carried.join(", ")}])`,
    );
  }
  return match.id;
}

async function openStory(
  page: Page,
  title: string,
  name: string,
  viewport: { width: number; height: number },
): Promise<void> {
  const storybook = requireEnv("E2E_STORYBOOK_URL");
  await page.setViewportSize(viewport);
  const id = await storyIdFor(storybook, title, name);
  await page.goto(
    `${storybook}/iframe.html?id=${encodeURIComponent(id)}&viewMode=story`,
  );
  await expect(page.locator('[data-testid="library-row"]')).toHaveCount(1);
}

function countOccurrences(text: string, literal: string): number {
  let count = 0;
  let from = 0;
  while (from <= text.length) {
    const at = text.indexOf(literal, from);
    if (at < 0) break;
    count += 1;
    from = at + literal.length;
  }
  return count;
}

function stripComments(source: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, "");
  return withoutBlocks
    .split("\n")
    .map((line) => {
      const at = line.indexOf("//");
      return at >= 0 ? line.slice(0, at) : line;
    })
    .join("\n");
}

function walkSource(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "storybook-static") {
      continue;
    }
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSource(abs));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push(abs);
    }
  }
  return out;
}

function retiredIdentifierHits(): { count: number; files: string[] } {
  const needle = new RegExp(`\\b${RETIRED}\\b`);
  const roots = ["components", "app", "lib", "server", "e2e"].map((name) =>
    path.join(WEB_ROOT, name),
  );
  const files: string[] = [];
  let count = 0;
  for (const root of roots) {
    for (const file of walkSource(root)) {
      const hits = (
        stripComments(readFileSync(file, "utf8")).match(needle) ?? []
      ).length;
      if (hits > 0) {
        files.push(path.relative(WEB_ROOT, file));
        count += hits;
      }
    }
  }
  return { count, files };
}

function sourceFilesEmitting(literal: string): string[] {
  const roots = ["components", "app"].map((name) => path.join(WEB_ROOT, name));
  const files: string[] = [];
  for (const root of roots) {
    for (const file of walkSource(root)) {
      if (readFileSync(file, "utf8").includes(literal)) {
        files.push(path.relative(WEB_ROOT, file));
      }
    }
  }
  return files;
}

async function readRowUrl(page: Page): Promise<ReadoutBox> {
  const row = page.locator('[data-testid="library-row"]');
  const readout = row.locator('[data-share-affordance="url"]');
  await expect(readout).toHaveCount(1);
  return readout.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      textOverflow: style.textOverflow,
      userSelect: style.userSelect,
      className: el.getAttribute("class") ?? "",
      textContent: el.textContent ?? "",
      dataUrl: el.getAttribute("data-share-url"),
    };
  });
}

function assertUrlLegible(box: ReadoutBox): void {
  expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth + 1);
  expect(box.textOverflow).toBe("clip");
  expect(box.textOverflow).not.toBe("ellipsis");
  expect(box.userSelect).toBe("all");
  expect(box.userSelect).not.toBe("none");
  expect(box.textContent).toBe(CANONICAL_URL);
  expect(box.textContent).toHaveLength(70);
  expect(box.dataUrl).toBe(box.textContent);
  expect(box.className).not.toMatch(/\btruncate\b/);
  expect(box.className).not.toMatch(/\bline-clamp-/);
  expect(box.className).not.toMatch(/\bwhitespace-nowrap\b/);
}

async function openMenu(page: Page): Promise<void> {
  await page.getByRole("button", { name: "More actions", exact: true }).click();
  await expect(
    page.locator('[data-slot="dropdown-menu-content"]'),
  ).toBeVisible();
}

async function menuLabels(page: Page): Promise<string[]> {
  const popup = page.locator('[data-slot="dropdown-menu-content"]');
  return popup
    .locator('[data-slot="dropdown-menu-item"]')
    .evaluateAll((els) =>
      els.map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim()),
    );
}

function labelCount(labels: string[], wanted: string): number {
  return labels.filter((label) => label === wanted).length;
}

test("DESIGN12-002 AC-1 every Library row declares its surface kind and carries the whole URL on the row, never inside the menu", async ({
  page,
}) => {
  test.setTimeout(180_000);
  expect(CANONICAL_URL).toHaveLength(70);

  await openStory(page, ROW_TITLE, "Shared", { width: 1440, height: 1000 });
  const storySurfaces = await page.locator("[data-share-surface]").count();
  expect(
    storySurfaces,
    "data-share-surface count in the Shared story",
  ).toBeGreaterThan(0);

  const row = page.locator('[data-testid="library-row"]');
  await expect(row).toHaveAttribute("data-share-surface", "document-row");
  await expect(row).toHaveAttribute("data-testid", "library-row");
  const pip = row.locator('[data-share-affordance="pip"]');
  await expect(pip).toHaveCount(1);
  await expect(pip).toHaveAttribute("aria-label", "Shared");

  assertUrlLegible(await readRowUrl(page));
  await expect(
    page.locator(
      '[data-slot="dropdown-menu-content"] [data-share-affordance="url"]',
    ),
  ).toHaveCount(0);
  await expect(row.locator('[data-share-affordance="url"]')).toHaveCount(1);

  await page.setViewportSize({ width: 390, height: 844 });
  assertUrlLegible(await readRowUrl(page));
  await expect(
    page.locator(
      '[data-slot="dropdown-menu-content"] [data-share-affordance="url"]',
    ),
  ).toHaveCount(0);

  const urlSources = sourceFilesEmitting('data-share-affordance="url"');
  expect(urlSources).toEqual(["components/molecules/ShareUrlReadout.tsx"]);

  const base = requireEnv("E2E_BASE_URL");
  await page.goto(`${base}/sign-in`);
  await signIn(page);
  await page.goto(`${base}/library`);
  const rows = page.locator('[data-testid="library-row"]');
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  const rowCount = await rows.count();
  const surfaceCount = await page
    .locator('[data-share-surface="document-row"]')
    .count();
  const identified = await page
    .locator('[data-testid="library-row"][data-document-id]')
    .count();
  expect(rowCount).toBeGreaterThan(0);
  expect(surfaceCount).toBe(rowCount);
  expect(identified).toBe(rowCount);
});

test("DESIGN12-002 AC-2 Open is offered only when the row is really shared, so a stale token can never hand the operator a dead link", async ({
  page,
}) => {
  test.setTimeout(180_000);

  await openStory(page, ROW_TITLE, "Stale Token Unshared", {
    width: 1440,
    height: 1000,
  });
  await openMenu(page);
  const staleLabels = await menuLabels(page);
  const stale = {
    open: labelCount(staleLabels, "Open"),
    copy: labelCount(staleLabels, "Copy link"),
    share: labelCount(staleLabels, "Share"),
    unshare: labelCount(staleLabels, "Unshare"),
    labels: staleLabels,
  };
  expect(stale, "Open rendered for an unshared row with a stale url").toEqual({
    open: 0,
    copy: 0,
    share: 1,
    unshare: 0,
    labels: ["Share"],
  });
  await expect(page.locator('[data-share-affordance="open"]')).toHaveCount(0);
  await expect(page.locator('[data-share-affordance="copy"]')).toHaveCount(0);
  await expect(page.locator('[data-share-affordance="toggle"]')).toHaveCount(1);

  await openStory(page, ROW_TITLE, "Shared", { width: 1440, height: 1000 });
  await openMenu(page);
  const sharedLabels = await menuLabels(page);
  expect(labelCount(sharedLabels, "Open")).toBe(1);
  expect(labelCount(sharedLabels, "Copy link")).toBe(1);
  expect(labelCount(sharedLabels, "Unshare")).toBe(1);
  expect(labelCount(sharedLabels, "Share")).toBe(0);

  const open = page.locator('[data-share-affordance="open"]');
  await expect(open).toHaveCount(1);
  await expect(open).toHaveAttribute("href", CANONICAL_URL);
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open).toHaveAttribute("rel", "noopener noreferrer");
  const href = await open.getAttribute("href");
  expect(href?.startsWith("https://")).toBe(true);
  expect(href === "" || href?.startsWith("/")).toBe(false);

  const copy = page.locator('[data-share-affordance="copy"]');
  await expect(copy).toHaveCount(1);
  await expect(copy).toHaveText(/Copy link/);
  await expect(page.locator('[data-share-affordance="toggle"]')).toHaveCount(1);
});

test("DESIGN12-002 AC-3 a row with no share handlers renders no share affordance at all, and the conversation surface carries none", async ({
  page,
}) => {
  test.setTimeout(180_000);

  const chats = readFileSync(
    path.join(WEB_ROOT, "components/screens/ChatsScreen.tsx"),
    "utf8",
  );
  const libraryRow = readFileSync(
    path.join(WEB_ROOT, "components/organisms/LibraryRow.tsx"),
    "utf8",
  );
  const contract = {
    chatsCopy: countOccurrences(chats, "onCopyLink"),
    chatsToggle: countOccurrences(chats, "onToggleShare"),
    optionalCopy: /onCopyLink\?\s*:\s*\(\)\s*=>\s*void/.test(libraryRow),
    optionalToggle: /onToggleShare\?\s*:\s*\(\)\s*=>\s*void/.test(libraryRow),
    canShare: libraryRow.includes(
      "const canShare = Boolean(onCopyLink && onToggleShare)",
    ),
    defaultNoop:
      /onCopyLink\s*=\s*\(\s*\)\s*=>|onToggleShare\s*=\s*\(\s*\)\s*=>/.test(
        libraryRow,
      ),
  };
  expect(contract, "required handlers and ChatsScreen share no-ops").toEqual({
    chatsCopy: 0,
    chatsToggle: 0,
    optionalCopy: true,
    optionalToggle: true,
    canShare: true,
    defaultNoop: false,
  });
  for (const component of [
    "ShareStatePip",
    "LibraryRowActions",
    "ShareUrlReadout",
  ]) {
    const needle = `<${component}`;
    let from = 0;
    let found = 0;
    while (from < libraryRow.length) {
      const at = libraryRow.indexOf(needle, from);
      if (at < 0) break;
      found += 1;
      const window = libraryRow.slice(Math.max(0, at - 500), at);
      expect(window, `${component} is behind canShare`).toContain(
        "canShare &&",
      );
      from = at + needle.length;
    }
    expect(found, `${component} is rendered`).toBeGreaterThan(0);
  }
  expect(chats).not.toMatch(/onCopyLink=\{\(\)\s*=>\s*\{\s*\}\}/);
  expect(chats).not.toMatch(/onToggleShare=\{\(\)\s*=>\s*\{\s*\}\}/);

  await openStory(page, ROW_TITLE, "Research Finished No Share", {
    width: 1440,
    height: 1000,
  });
  const row = page.locator('[data-testid="library-row"]');
  await expect(row).toHaveAttribute("data-share-surface", "document-row");
  await expect(row.locator("[data-share-affordance]")).toHaveCount(0);
  await expect(row.locator('[aria-label="More actions"]')).toHaveCount(0);
  await expect(row.locator('[data-slot="dropdown-menu-trigger"]')).toHaveCount(
    0,
  );
  await expect(
    row.locator(
      '[role="img"][aria-label="Shared"], [role="img"][aria-label="Unshared"]',
    ),
  ).toHaveCount(0);
  const text = (await row.innerText()).replace(/\s+/g, " ");
  expect(text).toContain("Q3 infra migration risks");
  expect(text).toContain("1840 words");
  expect(text).toContain("3 figures");
  expect(text).toContain("Open in Library →");

  const base = requireEnv("E2E_BASE_URL");
  await page.goto(`${base}/sign-in`);
  await signIn(page);
  await page.goto(`${base}/chats`);
  await expect(page.getByPlaceholder(COMPOSER_PLACEHOLDER)).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator("[data-share-affordance]")).toHaveCount(0);
});

test(`DESIGN12-002 AC-4 ${RETIRED} is gone from the tree, and nothing it carried was lost`, async ({
  page,
}) => {
  test.setTimeout(180_000);

  const componentPath = path.join(
    WEB_ROOT,
    "components/molecules",
    `${RETIRED}.tsx`,
  );
  const storyPath = path.join(
    WEB_ROOT,
    "components/molecules",
    `${RETIRED}.stories.tsx`,
  );
  const surviving = [componentPath, storyPath].filter((file) =>
    existsSync(file),
  );
  expect(surviving, `surviving ${RETIRED} paths`).toEqual([]);

  const hits = retiredIdentifierHits();
  expect(hits, `${RETIRED} identifier outside a prose comment`).toEqual({
    count: 0,
    files: [],
  });

  const storybook = requireEnv("E2E_STORYBOOK_URL");
  const index = await loadStoryIndex(storybook);
  const entries = Object.values(index.entries ?? {});
  const retiredTitle = `Molecules/${RETIRED}`;
  expect(entries.filter((entry) => entry.title === retiredTitle)).toEqual([]);
  expect(
    entries.some(
      (entry) =>
        entry.title === ROW_TITLE && entry.name === "Research Finished",
    ),
  ).toBe(true);

  await openStory(page, ROW_TITLE, "Research Finished", {
    width: 1440,
    height: 1000,
  });
  const text = (
    await page.locator('[data-testid="library-row"]').innerText()
  ).replace(/\s+/g, " ");
  expect(text).toContain("1840 words");
  expect(text).toContain("3 figures");
  expect(text).toContain("Open in Library →");
});

test("DESIGN12-002 AC-5 the portaled ··· menu is still attributed to the row surface, so no share affordance is ever orphaned", async ({
  page,
}) => {
  test.setTimeout(180_000);

  await openStory(page, ROW_TITLE, "Shared", { width: 1440, height: 1000 });
  const row = page.locator('[data-testid="library-row"]');
  await openMenu(page);
  const popup = page.locator('[data-slot="dropdown-menu-content"]');
  const portaledOutsideRow = await popup.evaluate((el) => {
    return el.closest('[data-testid="library-row"]') === null;
  });
  expect(portaledOutsideRow).toBe(true);
  await expect(
    popup,
    "orphaned popup items: the portaled menu does not re-declare data-share-surface",
  ).toHaveAttribute("data-share-surface", "document-row");
  await expect(row).toHaveAttribute("data-share-surface", "document-row");

  const openCensus = await page
    .locator("[data-share-affordance]")
    .evaluateAll((els) => {
      const kinds = new Set<string>();
      let orphans = 0;
      for (const el of els) {
        const surface = el.closest("[data-share-surface]");
        if (!surface) {
          orphans += 1;
          continue;
        }
        kinds.add(surface.getAttribute("data-share-surface") ?? "");
      }
      return { orphans, kinds: [...kinds].sort(), affordances: els.length };
    });
  expect(openCensus.orphans, "orphaned affordances").toBe(0);
  expect(openCensus.kinds).toEqual(["document-row"]);
  expect(openCensus.affordances).toBeGreaterThan(0);

  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  const closedOutside = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="library-row"]');
    let outside = 0;
    for (const el of document.querySelectorAll("[data-share-affordance]")) {
      if (!root || !root.contains(el)) outside += 1;
    }
    return outside;
  });
  expect(closedOutside, "portaled affordances with the menu closed").toBe(0);
  await expect(row.locator('[data-share-affordance="pip"]')).toHaveCount(1);
  await expect(row.locator('[data-share-affordance="url"]')).toHaveCount(1);
});
