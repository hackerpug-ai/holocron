// Isolated browser regression for S9 / V-6: a FilterBar combobox popup must not
// display its empty-state message alongside visible choices, while a genuinely
// unmatched typeahead (or empty facet vocabulary) must display it visibly.
//
// Runs directly against the real FilterBar component and real app/globals.css
// (Tailwind v4 + tw-animate-css + tokens.css) in headless Chromium on an owned
// 127.0.0.1 loopback Vite server — no Worker build, no migrations, no stack.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(HERE, "../..");
const HARNESS_URL = "/__s9_filterbar_harness.tsx";
const VIRTUAL_ID = path.join(WEB_DIR, "__s9_filterbar_harness.tsx");

const HARNESS_SOURCE = `
import * as React from "react";
import { createRoot } from "react-dom/client";
import "@/app/globals.css";
import { FilterBar, type FilterFacet } from "@/components/molecules/FilterBar";

type ScenarioKey = "unnamed-category" | "with-category" | "empty-writer";

const BASE_FACETS: FilterFacet[] = [
  {
    key: "category",
    label: "Category",
    options: [
      { value: "fixture", label: "fixture" },
      { value: "history", label: "history" },
      { value: "research", label: "research" },
    ],
  },
  {
    key: "type",
    label: "Research type",
    options: [
      { value: "quick", label: "quick" },
      { value: "report", label: "report" },
    ],
  },
  {
    key: "status",
    label: "Status",
    options: [
      { value: "archived", label: "Archived" },
      { value: "draft", label: "Draft" },
    ],
  },
  {
    key: "writer",
    label: "Writer",
    options: [
      { value: "fulcrum", label: "fulcrum" },
      { value: "laptop", label: "laptop" },
    ],
  },
  {
    key: "share",
    label: "Share state",
    options: [
      { value: "shared", label: "Shared" },
      { value: "unshared", label: "Unshared" },
    ],
    summary: "0 public",
  },
];

function facetsFor(scenario: ScenarioKey): FilterFacet[] {
  if (scenario === "empty-writer") {
    return BASE_FACETS.map((facet) =>
      facet.key === "writer" ? { ...facet, options: [] } : facet,
    );
  }
  return BASE_FACETS;
}

function Harness() {
  const params = new URLSearchParams(window.location.search);
  const scenario = (params.get("scenario") as ScenarioKey | null) ?? "unnamed-category";
  const initialWriter = params.get("writer");
  const [values, setValues] = React.useState<Record<string, string[]>>(() =>
    initialWriter ? { writer: [initialWriter] } : {},
  );
  const isAudit = values.share?.includes("shared") ?? false;

  React.useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.style.colorScheme = "dark";
  }, []);

  const orchardCategory = scenario === "with-category" ? "fixture" : null;

  return (
    <main className="min-h-screen bg-background p-6 text-foreground font-sans">
      <div className="mb-4 text-sm text-muted-foreground" data-testid="scenario-meta">
        scenario={scenario} orchardCategory={String(orchardCategory)} values={JSON.stringify(values)}
      </div>
      <FilterBar
        emphasizedOption={isAudit ? { facetKey: "share", value: "shared" } : undefined}
        facets={facetsFor(scenario)}
        onClearAll={() => setValues({})}
        onValuesChange={(facetKey, next) =>
          setValues((prev) => ({ ...prev, [facetKey]: next }))
        }
        values={values}
      />
      <pre className="mt-6 text-xs text-muted-foreground" data-testid="filter-values">
        {JSON.stringify(values)}
      </pre>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
`;

const HARNESS_HTML = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="utf-8" />
    <title>S9 FilterBar Harness</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${HARNESS_URL}"></script>
  </body>
</html>`;

async function startHarnessServer() {
  const harnessPlugin = {
    name: "s9-filterbar-harness",
    resolveId(id) {
      if (id === HARNESS_URL) return VIRTUAL_ID;
      return null;
    },
    load(id) {
      if (id === VIRTUAL_ID) return HARNESS_SOURCE;
      return null;
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? "/";
        const pathname = url.split("?")[0];
        if (pathname !== "/" && pathname !== "/index.html") return next();
        const html = await server.transformIndexHtml(url, HARNESS_HTML);
        res.statusCode = 200;
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.end(html);
      });
    },
  };

  const server = await createServer({
    configFile: false,
    root: WEB_DIR,
    logLevel: "error",
    optimizeDeps: { noDiscovery: false },
    resolve: {
      dedupe: ["react", "react-dom"],
      alias: {
        "@": WEB_DIR,
        react: path.join(WEB_DIR, "node_modules/react"),
        "react-dom": path.join(WEB_DIR, "node_modules/react-dom"),
      },
    },
    plugins: [react(), tailwindcss(), harnessPlugin],
    css: {
      postcss: {
        plugins: [],
      },
    },
    server: {
      host: "127.0.0.1",
      port: 0,
      strictPort: false,
      hmr: false,
    },
  });

  await server.listen();
  const address = server.httpServer?.address();
  assert.ok(address && typeof address === "object", "Vite server bound port");
  return {
    baseURL: `http://127.0.0.1:${address.port}`,
    close: () => server.close(),
  };
}

async function waitForPopupSettled(page) {
  await page.evaluate(async () => {
    const popup = document.querySelector(
      '[data-slot="combobox-content"][data-open]',
    );
    if (popup) {
      const animations = popup.getAnimations({ subtree: true });
      await Promise.allSettled(animations.map((animation) => animation.finished));
    }
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  });
  await page.waitForTimeout(200);
}

async function capturePopupState(page, emptyMessage, screenshotPath) {
  const popup = page.locator('[data-slot="combobox-content"][data-open]');
  await expect(popup).toBeVisible();
  const emptyEl = popup.locator('[data-slot="combobox-empty"]');
  const emptyTextLocator = popup.getByText(emptyMessage, { exact: true });
  const options = await popup.getByRole("option").allTextContents();
  const visibleOptions = [];
  const optionCount = await popup.getByRole("option").count();
  for (let i = 0; i < optionCount; i++) {
    const opt = popup.getByRole("option").nth(i);
    if (await opt.isVisible()) {
      visibleOptions.push((await opt.textContent())?.trim() ?? "");
    }
  }
  const domState = await popup.evaluate((el) => {
    const list = el.querySelector('[data-slot="combobox-list"]');
    const empty = el.querySelector('[data-slot="combobox-empty"]');
    const emptyStyle = empty ? getComputedStyle(empty) : null;
    const emptyRect = empty ? empty.getBoundingClientRect() : null;
    const popupStyle = getComputedStyle(el);
    return {
      contentDataEmpty: el.getAttribute("data-empty"),
      contentDataOpen: el.getAttribute("data-open"),
      listDataEmpty: list?.getAttribute("data-empty") ?? null,
      popupOpacity: popupStyle.opacity,
      popupInnerText: el.innerText,
      emptyTextContent: empty?.textContent ?? null,
      emptyDisplay: emptyStyle?.display ?? null,
      emptyVisibility: emptyStyle?.visibility ?? null,
      emptyOpacity: emptyStyle?.opacity ?? null,
      emptyBox: emptyRect
        ? {
            width: Math.round(emptyRect.width * 100) / 100,
            height: Math.round(emptyRect.height * 100) / 100,
          }
        : null,
      runningAnimations: el.getAnimations({ subtree: true }).length,
    };
  });
  const emptyElementVisible = await emptyEl.isVisible().catch(() => false);
  const emptyMessageVisible = await emptyTextLocator
    .isVisible()
    .catch(() => false);

  if (screenshotPath) {
    mkdirSync(path.dirname(screenshotPath), { recursive: true });
    await page.screenshot({ path: screenshotPath });
  }

  return {
    options,
    visibleOptions,
    emptyElementVisible,
    emptyMessageVisible,
    ...domState,
    screenshot: screenshotPath ?? null,
  };
}

test("S9 V-6 FilterBar Category menu hides empty message when choices are visible and shows it when empty", async (t) => {
  const evidenceDir = process.env.S9_EVIDENCE_DIR || null;
  const observations = [];
  const server = await startHarnessServer();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      baseURL: server.baseURL,
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);

    for (const scenario of ["unnamed-category", "with-category"]) {
      await t.test(
        `scenario ${scenario}: settled nonempty Category menu hides empty text, unmatched search shows it, clear restores`,
        async () => {
          await page.goto(`/?scenario=${scenario}`);
          await expect(page.getByTestId("library-filter-bar")).toBeVisible({
            timeout: 15_000,
          });

          // Select fulcrum via the real Writer combobox.
          await page.getByTestId("library-filter-writer").click();
          await page.getByRole("option", { name: "fulcrum", exact: true }).click();
          await expect(page.getByTestId("library-filter-writer")).toHaveText(
            "fulcrum",
          );
          await expect(page.getByTestId("library-filter-writer")).toHaveAttribute(
            "data-active",
            "true",
          );
          await expect(
            page.locator('[data-slot="combobox-content"][data-open]'),
          ).toHaveCount(0);

          // Open Category with empty search.
          await page.getByTestId("library-filter-category").click();
          await expect(
            page
              .locator('[data-slot="combobox-content"][data-open]')
              .getByRole("option"),
          ).toHaveCount(3);

          const immediate = await capturePopupState(
            page,
            "No matching category.",
            evidenceDir
              ? path.join(evidenceDir, `${scenario}-immediate.png`)
              : null,
          );

          await waitForPopupSettled(page);

          const settled = await capturePopupState(
            page,
            "No matching category.",
            evidenceDir
              ? path.join(evidenceDir, `${scenario}-settled.png`)
              : null,
          );

          observations.push({
            scenario,
            phase: "nonempty-empty-search",
            immediate,
            settled,
          });

          // Core S9 / V-6 expectation: choices visible, no contradictory empty message
          // either immediately on open or once the opening transition has settled.
          assert.deepEqual(settled.visibleOptions, [
            "fixture",
            "history",
            "research",
          ]);
          assert.equal(
            settled.emptyElementVisible,
            false,
            `[${scenario}] settled Category popup still rendered visible [data-slot="combobox-empty"] alongside ${JSON.stringify(settled.visibleOptions)} (display=${settled.emptyDisplay}, data-empty=${JSON.stringify(settled.contentDataEmpty)}, innerText=${JSON.stringify(settled.popupInnerText)})`,
          );
          assert.equal(
            settled.emptyMessageVisible,
            false,
            `[${scenario}] settled Category popup still visibly showed "No matching category." alongside ${JSON.stringify(settled.visibleOptions)} (display=${settled.emptyDisplay}, data-empty=${JSON.stringify(settled.contentDataEmpty)}, innerText=${JSON.stringify(settled.popupInnerText)})`,
          );
          assert.equal(
            settled.popupInnerText.includes("No matching category."),
            false,
            `[${scenario}] settled Category popup innerText included empty message: ${JSON.stringify(settled.popupInnerText)}`,
          );
          assert.equal(
            settled.contentDataEmpty,
            null,
            `[${scenario}] settled [data-slot="combobox-content"] unexpectedly carried data-empty=${JSON.stringify(settled.contentDataEmpty)}`,
          );
          assert.equal(
            settled.listDataEmpty,
            null,
            `[${scenario}] settled [data-slot="combobox-list"] unexpectedly carried data-empty=${JSON.stringify(settled.listDataEmpty)}`,
          );
          assert.equal(
            immediate.emptyElementVisible,
            false,
            `[${scenario}] immediate Category popup rendered visible [data-slot="combobox-empty"] alongside choices (display=${immediate.emptyDisplay}, innerText=${JSON.stringify(immediate.popupInnerText)})`,
          );
          assert.equal(
            immediate.emptyMessageVisible,
            false,
            `[${scenario}] immediate Category popup visibly showed "No matching category." alongside choices`,
          );
          assert.equal(
            immediate.popupInnerText.includes("No matching category."),
            false,
            `[${scenario}] immediate Category popup innerText included empty message: ${JSON.stringify(immediate.popupInnerText)}`,
          );
          assert.equal(
            immediate.contentDataEmpty,
            null,
            `[${scenario}] immediate [data-slot="combobox-content"] unexpectedly carried data-empty=${JSON.stringify(immediate.contentDataEmpty)}`,
          );
          assert.equal(
            immediate.listDataEmpty,
            null,
            `[${scenario}] immediate [data-slot="combobox-list"] unexpectedly carried data-empty=${JSON.stringify(immediate.listDataEmpty)}`,
          );

          // Genuinely unmatched typeahead must visibly announce the empty state.
          const input = page.getByLabel("Filter category", { exact: true });
          await input.fill("zzzz-unmatched");
          await waitForPopupSettled(page);

          const unmatched = await capturePopupState(
            page,
            "No matching category.",
            evidenceDir
              ? path.join(evidenceDir, `${scenario}-unmatched.png`)
              : null,
          );
          observations.push({
            scenario,
            phase: "unmatched-typeahead",
            settled: unmatched,
          });

          assert.deepEqual(unmatched.visibleOptions, []);
          assert.equal(
            unmatched.emptyElementVisible,
            true,
            `[${scenario}] unmatched Category search did not make [data-slot="combobox-empty"] visible`,
          );
          assert.equal(
            unmatched.emptyMessageVisible,
            true,
            `[${scenario}] unmatched Category search failed to visibly show "No matching category." (display=${unmatched.emptyDisplay}, data-empty=${JSON.stringify(unmatched.contentDataEmpty)})`,
          );
          assert.equal(unmatched.emptyDisplay, "flex");
          assert.equal(unmatched.contentDataEmpty, "");
          assert.equal(unmatched.listDataEmpty, "");
          assert.ok(
            unmatched.emptyBox &&
              unmatched.emptyBox.width > 0 &&
              unmatched.emptyBox.height > 0,
            `[${scenario}] unmatched empty message had zero bounding box: ${JSON.stringify(unmatched.emptyBox)}`,
          );
          assert.ok(
            unmatched.popupInnerText.includes("No matching category."),
            `[${scenario}] unmatched popup innerText missing empty message`,
          );

          // Clearing typeahead restores all three options and hides the empty message.
          await input.fill("");
          await waitForPopupSettled(page);

          const restored = await capturePopupState(
            page,
            "No matching category.",
            evidenceDir
              ? path.join(evidenceDir, `${scenario}-restored.png`)
              : null,
          );
          observations.push({
            scenario,
            phase: "restored-after-clear-input",
            settled: restored,
          });

          assert.deepEqual(restored.visibleOptions, [
            "fixture",
            "history",
            "research",
          ]);
          assert.equal(restored.emptyElementVisible, false);
          assert.equal(restored.emptyMessageVisible, false);
          assert.equal(
            restored.popupInnerText.includes("No matching category."),
            false,
          );
          assert.equal(restored.contentDataEmpty, null);
          assert.equal(restored.listDataEmpty, null);

          await page.keyboard.press("Escape");
        },
      );
    }

    await t.test(
      "preserves partial match, selection, reopen-while-selected, clear, label-vs-value facets, and empty vocabulary",
      async () => {
        await page.goto("/?scenario=unnamed-category&writer=fulcrum");
        await expect(page.getByTestId("library-filter-writer")).toHaveText(
          "fulcrum",
        );

        // Partial match & selection on Category.
        await page.getByTestId("library-filter-category").click();
        const catInput = page.getByLabel("Filter category", { exact: true });
        await catInput.fill("res");
        await waitForPopupSettled(page);
        const partial = await capturePopupState(
          page,
          "No matching category.",
          null,
        );
        assert.deepEqual(partial.visibleOptions, ["research"]);
        assert.equal(partial.emptyElementVisible, false);
        assert.equal(partial.emptyMessageVisible, false);
        assert.equal(partial.contentDataEmpty, null);

        await page.getByRole("option", { name: "research", exact: true }).click();
        await expect(page.getByTestId("library-filter-category")).toHaveText(
          "research",
        );
        await expect(page.getByTestId("library-filter-category")).toHaveAttribute(
          "data-active",
          "true",
        );
        assert.deepEqual(
          JSON.parse(
            (await page.getByTestId("filter-values").textContent()) ?? "{}",
          ),
          { writer: ["fulcrum"], category: ["research"] },
        );

        // Reopen Category while selected — options stay visible, empty message hidden,
        // keyboard autoHighlight selection works, and Clear removes the selection.
        await page.getByTestId("library-filter-category").click();
        await waitForPopupSettled(page);
        const reopened = await capturePopupState(
          page,
          "No matching category.",
          null,
        );
        assert.deepEqual(reopened.visibleOptions, [
          "fixture",
          "history",
          "research",
        ]);
        assert.equal(reopened.emptyElementVisible, false);
        assert.equal(reopened.emptyMessageVisible, false);
        assert.equal(reopened.contentDataEmpty, null);

        const reopenInput = page.getByLabel("Filter category", { exact: true });
        await reopenInput.fill("his");
        await waitForPopupSettled(page);
        await reopenInput.press("Enter");
        await expect(page.getByTestId("library-filter-category")).toHaveText(
          "history",
        );
        assert.deepEqual(
          JSON.parse(
            (await page.getByTestId("filter-values").textContent()) ?? "{}",
          ),
          { writer: ["fulcrum"], category: ["history"] },
        );

        await page.getByTestId("library-filter-category").click();
        await waitForPopupSettled(page);
        await page.getByRole("button", { name: "Clear", exact: true }).click();
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("library-filter-category")).toHaveText(
          "Category",
        );
        assert.deepEqual(
          JSON.parse(
            (await page.getByTestId("filter-values").textContent()) ?? "{}",
          ),
          { writer: ["fulcrum"], category: [] },
        );

        // Status facet (label "Draft" differs from value "draft").
        await page.getByTestId("library-filter-status").click();
        await waitForPopupSettled(page);
        const statusOpen = await capturePopupState(
          page,
          "No matching status.",
          null,
        );
        assert.deepEqual(statusOpen.visibleOptions, ["Archived", "Draft"]);
        assert.equal(statusOpen.emptyElementVisible, false);
        assert.equal(statusOpen.emptyMessageVisible, false);
        assert.equal(statusOpen.contentDataEmpty, null);

        const statusInput = page.getByLabel("Filter status", { exact: true });
        await statusInput.fill("dra");
        await waitForPopupSettled(page);
        const statusFiltered = await capturePopupState(
          page,
          "No matching status.",
          null,
        );
        assert.deepEqual(statusFiltered.visibleOptions, ["Draft"]);
        assert.equal(statusFiltered.emptyElementVisible, false);
        assert.equal(statusFiltered.emptyMessageVisible, false);
        assert.equal(statusFiltered.contentDataEmpty, null);

        await statusInput.fill("nope");
        await waitForPopupSettled(page);
        const statusEmpty = await capturePopupState(
          page,
          "No matching status.",
          null,
        );
        assert.deepEqual(statusEmpty.visibleOptions, []);
        assert.equal(statusEmpty.emptyElementVisible, true);
        assert.equal(statusEmpty.emptyMessageVisible, true);
        assert.equal(statusEmpty.contentDataEmpty, "");

        await statusInput.fill("");
        await waitForPopupSettled(page);
        await page.getByRole("option", { name: "Draft", exact: true }).click();
        await expect(page.getByTestId("library-filter-status")).toHaveText(
          "Draft",
        );
        assert.deepEqual(
          JSON.parse(
            (await page.getByTestId("filter-values").textContent()) ?? "{}",
          ).status,
          ["draft"],
        );

        // Share state preserves summary and hides empty text when options exist.
        await expect(
          page.getByTestId("library-filter-share-summary"),
        ).toHaveText("0 public");
        await page.getByTestId("library-filter-share").click();
        await waitForPopupSettled(page);
        const shareOpen = await capturePopupState(
          page,
          "No matching share state.",
          null,
        );
        assert.deepEqual(shareOpen.visibleOptions, ["Shared", "Unshared"]);
        assert.equal(shareOpen.emptyElementVisible, false);
        assert.equal(shareOpen.emptyMessageVisible, false);
        assert.equal(shareOpen.contentDataEmpty, null);
        await page.getByRole("option", { name: "Shared", exact: true }).click();
        await expect(
          page.getByTestId("library-filter-share-summary"),
        ).toHaveText("0 public");

        // Clear filters resets all values.
        await page.getByTestId("library-clear-filters").click();
        assert.deepEqual(
          JSON.parse(
            (await page.getByTestId("filter-values").textContent()) ?? "{}",
          ),
          {},
        );
        await expect(page.getByTestId("library-clear-filters")).toHaveCount(0);

        // Empty-options facet (e.g. Writer retained for unknown name on empty vocabulary).
        await page.goto("/?scenario=empty-writer&writer=fulcrum");
        await page.getByTestId("library-filter-writer").click();
        await waitForPopupSettled(page);
        const emptyWriter = await capturePopupState(
          page,
          "No matching writer.",
          null,
        );
        observations.push({
          scenario: "empty-writer",
          phase: "empty-vocabulary",
          settled: emptyWriter,
        });
        assert.deepEqual(emptyWriter.visibleOptions, []);
        assert.equal(emptyWriter.emptyElementVisible, true);
        assert.equal(emptyWriter.emptyMessageVisible, true);
        assert.equal(emptyWriter.contentDataEmpty, "");
      },
    );
  } finally {
    if (evidenceDir) {
      mkdirSync(evidenceDir, { recursive: true });
      writeFileSync(
        path.join(evidenceDir, "observations.json"),
        `${JSON.stringify({ captured_at: new Date().toISOString(), observations }, null, 2)}\n`,
      );
    }
    await browser.close();
    await server.close();
  }
});
