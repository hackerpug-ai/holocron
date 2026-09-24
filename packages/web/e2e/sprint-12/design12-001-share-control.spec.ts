import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  type Browser,
  type BrowserContext,
  chromium,
  expect,
  type Page,
  test,
} from "@playwright/test";

import { signIn } from "../sprint-10/library-world";

/**
 * DESIGN12-001 — ShareControl is the one share surface.
 *
 * Storybook stories are the real production build (`pnpm sandbox:capture`)
 * served at E2E_STORYBOOK_URL. Story ids come from that build's index.json.
 * AC-5 signs in through the real form on the held Worker and reads the
 * document route. Clipboard permissions are the browser's own. No route
 * interception, no cookie injection, no skipped tests.
 *
 * The rename makes sprint 11's server-HTML count of the old label vacuous.
 * AC-1 is sprint 12's own positive count of the new label, plus a product
 * tree count of zero for the old one.
 */

const CANONICAL_URL =
  "https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6";
const SENTINEL = "design12-001-sentinel";
const DOC_7 = "00000000-0000-4000-8000-b00000000007";
const NORMAL_DESCRIPTION =
  "Anyone with the link can read this. Turning it off stops the link within 60 seconds.";
const ASLEEP_DESCRIPTION =
  "Your holocron is asleep — sharing can't be confirmed right now.";
const SPINNER_NAME = "Updating the public link";

const SPEC_DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(SPEC_DIR, "..", "..");

test.describe.configure({ mode: "serial" });

type StoryIndexEntry = {
  id?: string;
  title?: string;
  name?: string;
};
type StoryIndex = { entries?: Record<string, StoryIndexEntry> };

function requireEnv(name: "E2E_STORYBOOK_URL" | "E2E_BASE_URL"): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is unset — this lane does not boot its own server`,
    );
  }
  return value.replace(/\/+$/, "");
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("could not bind a debugging port"));
        return;
      }
      const { port } = address;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

async function waitForPort(port: number): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      await new Promise<void>((resolve, reject) => {
        const socket = net.connect(port, "127.0.0.1", () => {
          socket.end();
          resolve();
        });
        socket.once("error", reject);
      });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("headed Chrome never opened its debugging port");
}

/**
 * A Chrome window this test did not ask Playwright to launch. Playwright's
 * own browser forces focus emulation, so document.hasFocus() stays true
 * after another page is brought forward and clipboard.writeText never
 * rejects. This window has no such override. A second page in front makes
 * hasFocus() false, and writeText then rejects on its own.
 */
async function connectUnownedWindow(): Promise<{
  context: BrowserContext;
  page: Page;
  stop: () => Promise<void>;
}> {
  const userData = mkdtempSync(path.join(tmpdir(), "design12-001-"));
  const port = await freePort();
  const chrome = spawn(
    chromium.executablePath(),
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userData}`,
      "--no-first-run",
      "--no-default-browser-check",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let browser: Browser | undefined;
  try {
    await waitForPort(port);
    const slash = "/";
    const endpoint = `http:${slash}${slash}127.0.0.1:${port}`;
    browser = await chromium.connectOverCDP(endpoint, { noDefaults: true });
    const context = browser.contexts()[0];
    const page = context?.pages()[0];
    if (!context || !page) {
      throw new Error("headed Chrome did not expose its default page");
    }
    return {
      context,
      page,
      stop: async () => {
        await browser?.close().catch(() => undefined);
        if (!chrome.killed) chrome.kill("SIGKILL");
      },
    };
  } catch (error) {
    await browser?.close().catch(() => undefined);
    if (!chrome.killed) chrome.kill("SIGKILL");
    throw error;
  }
}

function storySlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function storyIdFor(
  base: string,
  storyTitle: string,
  storyName: string,
): Promise<string> {
  const response = await fetch(`${base}/index.json`);
  if (!response.ok) {
    throw new Error(
      `storybook index.json answered ${response.status} — the build is not being served`,
    );
  }
  const index = (await response.json()) as StoryIndex;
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

async function grantClipboard(page: Page, origin: string): Promise<void> {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin,
  });
}

async function openStory(
  page: Page,
  title: string,
  name: string,
  viewport: { width: number; height: number },
): Promise<void> {
  const storybook = requireEnv("E2E_STORYBOOK_URL");
  await page.setViewportSize(viewport);
  await grantClipboard(page, storybook);
  const id = await storyIdFor(storybook, title, name);
  await page.goto(
    `${storybook}/iframe.html?id=${encodeURIComponent(id)}&viewMode=story`,
  );
}

function walkTsx(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "storybook-static") {
      continue;
    }
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsx(abs));
    } else if (entry.name.endsWith(".tsx")) {
      out.push(abs);
    }
  }
  return out;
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

function literalHits(
  roots: string[],
  literal: string,
): { count: number; files: string[] } {
  const files: string[] = [];
  let count = 0;
  for (const root of roots) {
    for (const file of walkTsx(root)) {
      const hits = countOccurrences(readFileSync(file, "utf8"), literal);
      if (hits > 0) {
        files.push(path.relative(WEB_ROOT, file));
        count += hits;
      }
    }
  }
  return { count, files };
}

async function renderedText(page: Page): Promise<string> {
  return page.evaluate(() => document.body.innerText);
}

type ReadoutBox = {
  scrollWidth: number;
  clientWidth: number;
  textOverflow: string;
  userSelect: string;
  overflowWrap: string;
  whiteSpace: string;
  textContent: string;
  dataUrl: string | null;
  className: string;
  tag: string;
  inFieldLabel: boolean;
};

async function readReadout(page: Page): Promise<ReadoutBox> {
  const readout = page.locator('[data-share-affordance="url"]');
  await expect(readout).toHaveCount(1);
  return readout.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      textOverflow: style.textOverflow,
      userSelect: style.userSelect,
      overflowWrap: style.overflowWrap,
      whiteSpace: style.whiteSpace,
      textContent: el.textContent ?? "",
      dataUrl: el.getAttribute("data-share-url"),
      className: el.getAttribute("class") ?? "",
      tag: el.tagName,
      inFieldLabel: el.closest('[data-slot="field-label"]') !== null,
    };
  });
}

function assertReadoutLegible(box: ReadoutBox): void {
  expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth + 1);
  expect(box.textOverflow).toBe("clip");
  expect(box.textOverflow).not.toBe("ellipsis");
  expect(box.userSelect).toBe("all");
  expect(box.overflowWrap).toBe("anywhere");
  expect(box.whiteSpace).not.toBe("nowrap");
  expect(box.textContent).toBe(CANONICAL_URL);
  expect(box.textContent).toHaveLength(70);
  expect(box.dataUrl).toBe(box.textContent);
  expect(box.inFieldLabel).toBe(false);
  expect(box.tag).toBe("SPAN");
  expect(box.className).not.toMatch(/truncate/);
  expect(box.className).not.toMatch(/line-clamp/);
  expect(box.className).not.toMatch(/whitespace-nowrap/);
}

async function urlCarryingFields(page: Page): Promise<number> {
  return page.evaluate((url) => {
    return [...document.querySelectorAll("input, textarea")].filter((el) => {
      const field = el as HTMLInputElement | HTMLTextAreaElement;
      return field.value === url || (el.textContent ?? "") === url;
    }).length;
  }, CANONICAL_URL);
}

type ShareState = {
  spinnerCount: number;
  spinnerRole: string | null;
  spinnerName: string | null;
  disabled: boolean;
  description: string;
};

async function readShareState(page: Page): Promise<ShareState> {
  const spinner = page.locator('[data-slot="spinner"]');
  const spinnerCount = await spinner.count();
  const sw = page.getByRole("switch");
  await expect(sw).toHaveCount(1);
  const description = (
    (await page.locator('[data-slot="field-description"]').textContent()) ?? ""
  ).trim();
  return {
    spinnerCount,
    spinnerRole:
      spinnerCount > 0 ? await spinner.first().getAttribute("role") : null,
    spinnerName:
      spinnerCount > 0
        ? await spinner.first().getAttribute("aria-label")
        : null,
    disabled: (await sw.getAttribute("data-disabled")) !== null,
    description,
  };
}

async function seedClipboard(page: Page, value: string): Promise<void> {
  await page.bringToFront();
  await page.evaluate((text) => navigator.clipboard.writeText(text), value);
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(value);
}

test("DESIGN12-001 AC-1 the switch is named Public link and the literal Share publicly is gone from the product tree", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openStory(page, "Molecules/ShareControl", "On", {
    width: 1440,
    height: 1000,
  });

  const named = page.getByRole("switch", { name: "Public link", exact: true });
  await expect(named).toHaveCount(1);
  await expect(page.getByRole("switch")).toHaveCount(1);
  await expect(named).toHaveAccessibleName("Public link");

  const ariaLabel = await named.getAttribute("aria-label");
  expect(ariaLabel).toBeNull();
  const labelledBy = await named.getAttribute("aria-labelledby");
  expect(labelledBy).toBeTruthy();
  const titleText = await page.evaluate((id) => {
    return document.getElementById(id ?? "")?.textContent ?? "";
  }, labelledBy);
  expect(titleText.trim()).toBe("Public link");

  const text = await renderedText(page);
  expect(countOccurrences(text, "Public link")).toBe(1);
  expect(countOccurrences(text, "Share publicly")).toBe(0);

  const product = literalHits(
    [path.join(WEB_ROOT, "components"), path.join(WEB_ROOT, "app")],
    "Share publicly",
  );
  expect(product.count, product.files.join(", ")).toBe(0);
});

test("DESIGN12-001 AC-2 the whole 70-character URL is legible and selectable at 1440 and at 390, and the readout is a sibling of FieldLabel", async ({
  page,
}) => {
  test.setTimeout(180_000);
  expect(CANONICAL_URL).toHaveLength(70);

  const stories: Array<{ title: string; name: string; clickSwitch: boolean }> =
    [
      { title: "Molecules/ShareControl", name: "On", clickSwitch: true },
      {
        title: "Molecules/ShareUrlReadout",
        name: "Default",
        clickSwitch: false,
      },
      {
        title: "Molecules/ShareUrlReadout",
        name: "Narrow",
        clickSwitch: false,
      },
    ];

  for (const story of stories) {
    await openStory(page, story.title, story.name, {
      width: 1440,
      height: 1000,
    });
    assertReadoutLegible(await readReadout(page));
    expect(await urlCarryingFields(page)).toBe(0);

    await page.setViewportSize({ width: 390, height: 844 });
    assertReadoutLegible(await readReadout(page));
    expect(await urlCarryingFields(page)).toBe(0);

    if (story.clickSwitch) {
      const sw = page.getByRole("switch", {
        name: "Public link",
        exact: true,
      });
      const before = await sw.getAttribute("aria-checked");
      expect(before).toBe("true");
      await page.locator('[data-share-affordance="url"]').click();
      await expect(sw).toHaveAttribute("aria-checked", "true");
    }
  }

  const urlFiles = literalHits(
    [path.join(WEB_ROOT, "components"), path.join(WEB_ROOT, "app")],
    'data-share-affordance="url"',
  );
  expect(urlFiles.files).toEqual(["components/molecules/ShareUrlReadout.tsx"]);
});

test("DESIGN12-001 AC-3 Copy writes the exact URL and confirms only on fulfilment; a rejected write names the failure and leaves the clipboard alone", async () => {
  test.setTimeout(180_000);
  const window = await connectUnownedWindow();
  const { page } = window;
  try {
    await openStory(page, "Molecules/ShareControl", "On", {
      width: 1440,
      height: 1000,
    });
    await seedClipboard(page, SENTINEL);

    await page.locator('[data-share-affordance="copy"]').click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(CANONICAL_URL);
    const copied = page
      .locator('[data-slot="toast"]')
      .filter({ hasText: "Link copied" });
    await expect(copied).toHaveCount(1);

    await expect(copied).toHaveCount(0, { timeout: 10_000 });
    await seedClipboard(page, SENTINEL);

    const other = await window.context.newPage();
    const storybook = requireEnv("E2E_STORYBOOK_URL");
    await other.goto(`${storybook}/index.html`);
    await other.bringToFront();
    await expect
      .poll(() => page.evaluate(() => document.hasFocus()))
      .toBe(false);

    const focusedAtDispatch = await page.evaluate(() => document.hasFocus());
    expect(focusedAtDispatch).toBe(false);
    await page.locator('[data-share-affordance="copy"]').dispatchEvent("click");

    const failed = page
      .locator('[data-slot="toast"]')
      .filter({ hasText: "Couldn't copy the link" });
    await expect(failed).toHaveCount(1);
    await expect(failed.locator('[data-slot="toast-icon"]')).toHaveCount(1);
    await expect(
      page.locator('[data-slot="toast"]').filter({ hasText: "Link copied" }),
    ).toHaveCount(0);

    await page.bringToFront();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(SENTINEL);
    await other.close();
  } finally {
    await window.stop();
  }
});

test("DESIGN12-001 AC-4 a write in flight and a sleeping device are two different states on one control, not the same grey switch", async ({
  page,
}) => {
  test.setTimeout(180_000);

  await openStory(page, "Molecules/ShareControl", "Writing", {
    width: 1440,
    height: 1000,
  });
  await page.getByRole("switch", { name: "Public link", exact: true }).click();
  const spinner = page.locator('[data-slot="spinner"]');
  await expect(spinner).toHaveCount(1);
  await expect(spinner).toHaveAttribute("role", "status");
  await expect(spinner).toHaveAccessibleName(SPINNER_NAME);
  const writing = await readShareState(page);
  expect(writing.spinnerCount).toBe(1);
  expect(writing.spinnerRole).toBe("status");
  expect(writing.spinnerName).toBe(SPINNER_NAME);
  expect(writing.disabled).toBe(true);
  expect(writing.description).toBe(NORMAL_DESCRIPTION);

  await openStory(page, "Molecules/ShareControl", "Device Asleep", {
    width: 1440,
    height: 1000,
  });
  const asleep = await readShareState(page);
  expect(asleep.spinnerCount).toBe(0);
  expect(asleep.disabled).toBe(true);
  expect(asleep.description).toBe(ASLEEP_DESCRIPTION);

  await openStory(page, "Molecules/ShareControl", "On", {
    width: 1440,
    height: 1000,
  });
  const settled = await readShareState(page);
  expect(settled.spinnerCount).toBe(0);
  expect(settled.disabled).toBe(false);
  expect(settled.description).toBe(NORMAL_DESCRIPTION);

  expect(`${writing.spinnerCount}|${writing.description}`).not.toBe(
    `${asleep.spinnerCount}|${asleep.description}`,
  );
});

test("DESIGN12-001 AC-5 ProvenanceHeader offers no share slot, and the reading column and the band stay free of share affordances on the real route", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const base = requireEnv("E2E_BASE_URL");
  await page.goto(`${base}/sign-in`);
  await signIn(page);
  await page.goto(`${base}/library/${DOC_7}`);
  await expect(
    page.locator('[data-testid="document-reading-column"]'),
  ).toHaveCount(1, { timeout: 30_000 });

  const band = page.locator("[data-provenance-band]");
  await expect(band).toHaveCount(1);
  await expect(band.locator('[role="switch"]')).toHaveCount(0);
  await expect(band.getByRole("button")).toHaveCount(0);
  await expect(band.locator("[data-share-affordance]")).toHaveCount(0);

  const column = page.locator('[data-testid="document-reading-column"]');
  await expect(column.locator('[role="switch"]')).toHaveCount(0);
  await expect(column.locator("[data-share-affordance]")).toHaveCount(0);

  const header = readFileSync(
    path.join(WEB_ROOT, "components/molecules/ProvenanceHeader.tsx"),
    "utf8",
  );
  const stories = readFileSync(
    path.join(WEB_ROOT, "components/molecules/ProvenanceHeader.stories.tsx"),
    "utf8",
  );
  expect(header).not.toMatch(/\baction\b/);
  expect(header).not.toContain("ShareControl");
  expect(header).not.toContain("React.ReactNode");
  expect(stories).not.toContain("AuthedWithShareControl");
  expect(stories).not.toMatch(/\baction\b/);
});
