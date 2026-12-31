// D-496 isolated failing-first local browser check for S9 / V-6:
// Exercises the real rendered FilterBar component with real app/globals.css
// (Tailwind v4 + tw-animate-css + shadcn/tailwind.css + tokens.css) in headless
// Chromium over an owned 127.0.0.1 loopback Vite server, with isolated synthetic
// data and zero external traffic. Not a hosted proof claim.
//
// Two Category menus with genuinely different category facet inputs:
//   1. without-fixture-category -> ["history", "research"] (Orchard category: null)
//   2. with-fixture-category    -> ["fixture", "history", "research"] (Orchard category: "fixture")
//
// Unchanged V-6 criterion: when matching choices are visible after settling,
// the menu should not visibly announce an empty result, while an unmatched
// search visibly announces it and clearing restores options.
import assert from "node:assert/strict";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(HERE, "../..");
const HARNESS_URL = "/__s9_d496_filterbar_harness.tsx";
const VIRTUAL_ID = path.join(WEB_DIR, "__s9_d496_filterbar_harness.tsx");
const EMPTY_MESSAGE = "No matching category.";

const SCENARIOS = [
  {
    key: "without-fixture-category",
    description:
      "Synthetic archive before setting missing category: Orchard has category null, so Category facet input contains only history and research.",
    expectedCategoryOptions: ["history", "research"],
    matchQuery: "res",
    expectedMatchOptions: ["research"],
    pickOption: "research",
  },
  {
    key: "with-fixture-category",
    description:
      "Synthetic archive after setting missing category to fixture: Orchard has category fixture, so Category facet input contains fixture, history, and research.",
    expectedCategoryOptions: ["fixture", "history", "research"],
    matchQuery: "fix",
    expectedMatchOptions: ["fixture"],
    pickOption: "fixture",
  },
];

const HARNESS_SOURCE = `
import * as React from "react";
import { createRoot } from "react-dom/client";
import "@/app/globals.css";
import { FilterBar, type FilterFacet } from "@/components/molecules/FilterBar";

type ScenarioKey = "without-fixture-category" | "with-fixture-category";

type SyntheticDoc = {
  id: string;
  title: string;
  writer: "fulcrum" | "laptop";
  category: string | null;
  researchType: "quick" | "report";
  status: "archived" | "draft";
};

const SCENARIO_DOCS: Record<ScenarioKey, SyntheticDoc[]> = {
  "without-fixture-category": [
    {
      id: "doc-orchard",
      title: "Orchard",
      writer: "fulcrum",
      category: null,
      researchType: "report",
      status: "draft",
    },
    {
      id: "doc-history",
      title: "History log",
      writer: "fulcrum",
      category: "history",
      researchType: "quick",
      status: "archived",
    },
    {
      id: "doc-research",
      title: "Research brief",
      writer: "fulcrum",
      category: "research",
      researchType: "report",
      status: "draft",
    },
    {
      id: "doc-laptop",
      title: "Laptop note",
      writer: "laptop",
      category: "research",
      researchType: "quick",
      status: "draft",
    },
  ],
  "with-fixture-category": [
    {
      id: "doc-orchard",
      title: "Orchard",
      writer: "fulcrum",
      category: "fixture",
      researchType: "report",
      status: "draft",
    },
    {
      id: "doc-history",
      title: "History log",
      writer: "fulcrum",
      category: "history",
      researchType: "quick",
      status: "archived",
    },
    {
      id: "doc-research",
      title: "Research brief",
      writer: "fulcrum",
      category: "research",
      researchType: "report",
      status: "draft",
    },
    {
      id: "doc-laptop",
      title: "Laptop note",
      writer: "laptop",
      category: "research",
      researchType: "quick",
      status: "draft",
    },
  ],
};

function deriveFacets(docs: SyntheticDoc[]): FilterFacet[] {
  const categories = [
    ...new Set(
      docs
        .map((doc) => doc.category)
        .filter((category): category is string => category !== null),
    ),
  ].sort();
  const researchTypes = [...new Set(docs.map((doc) => doc.researchType))].sort();
  const statuses = [...new Set(docs.map((doc) => doc.status))].sort();
  const writers = [...new Set(docs.map((doc) => doc.writer))].sort();

  return [
    {
      key: "category",
      label: "Category",
      options: categories.map((value) => ({ value, label: value })),
    },
    {
      key: "type",
      label: "Research type",
      options: researchTypes.map((value) => ({ value, label: value })),
    },
    {
      key: "status",
      label: "Status",
      options: statuses.map((value) => ({
        value,
        label: value[0].toUpperCase() + value.slice(1),
      })),
    },
    {
      key: "writer",
      label: "Writer",
      options: writers.map((value) => ({ value, label: value })),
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
}

function Harness() {
  const params = new URLSearchParams(window.location.search);
  const rawScenario = params.get("scenario");
  if (
    rawScenario !== "without-fixture-category" &&
    rawScenario !== "with-fixture-category"
  ) {
    throw new Error(\`Unknown scenario: \${String(rawScenario)}\`);
  }
  const scenario: ScenarioKey = rawScenario;
  const docs = SCENARIO_DOCS[scenario];
  const facets = React.useMemo(() => deriveFacets(docs), [docs]);
  const [values, setValues] = React.useState<Record<string, string[]>>({});
  const isAudit = values.share?.includes("shared") ?? false;

  React.useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.style.colorScheme = "dark";
  }, []);

  return (
    <main className="min-h-screen bg-background p-6 text-foreground font-sans">
      <div className="mb-4 text-sm text-muted-foreground" data-testid="scenario-meta">
        scenario={scenario} categoryOptions={facets[0].options.map((o) => o.value).join(",")}
      </div>
      <FilterBar
        emphasizedOption={isAudit ? { facetKey: "share", value: "shared" } : undefined}
        facets={facets}
        onClearAll={() => setValues({})}
        onValuesChange={(facetKey, next) =>
          setValues((prev) => ({ ...prev, [facetKey]: next }))
        }
        values={values}
      />
      <pre className="mt-6 text-xs text-muted-foreground" data-testid="category-facet-input">
        {JSON.stringify(facets[0])}
      </pre>
      <pre className="mt-2 text-xs text-muted-foreground" data-testid="filter-values">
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
    <link rel="icon" href="data:," />
    <title>S9 D-496 FilterBar Harness</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${HARNESS_URL}"></script>
  </body>
</html>`;

async function startHarnessServer() {
  const harnessPlugin = {
    name: "s9-d496-filterbar-harness",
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
        if (pathname === "/favicon.ico") {
          res.statusCode = 204;
          res.end();
          return;
        }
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
  assert.equal(address.address, "127.0.0.1", "Vite server must bind loopback");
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
      await Promise.allSettled(
        animations.map((animation) => animation.finished),
      );
    }
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  });
  await page.waitForTimeout(200);
}

async function capturePopupState(page, emptyMessage, screenshotPath) {
  const popup = page.locator('[data-slot="combobox-content"][data-open]');
  await expect(popup).toHaveCount(1);
  await expect(popup).toBeVisible();

  const optionLocators = popup.getByRole("option");
  const optionCount = await optionLocators.count();
  const allOptions = [];
  const visibleOptions = [];
  for (let i = 0; i < optionCount; i++) {
    const opt = optionLocators.nth(i);
    const text = (await opt.innerText()).trim();
    allOptions.push(text);
    if (await opt.isVisible()) {
      visibleOptions.push(text);
    }
  }

  const emptyElLocator = popup.locator('[data-slot="combobox-empty"]');
  const emptyElCount = await emptyElLocator.count();
  assert.ok(
    emptyElCount <= 1,
    `Expected at most 1 [data-slot="combobox-empty"], found ${emptyElCount}`,
  );
  const playwrightEmptyVisible =
    emptyElCount === 1 ? await emptyElLocator.isVisible() : false;

  const domState = await popup.evaluate((el, expectedText) => {
    const empty = el.querySelector('[data-slot="combobox-empty"]');
    const popupStyle = getComputedStyle(el);
    const popupOpacity = Number.parseFloat(popupStyle.opacity);
    const allAnimations = el.getAnimations({ subtree: true });
    const runningAnimations = allAnimations.filter(
      (animation) => animation.playState === "running",
    ).length;

    let emptyDisplay = null;
    let emptyVisibility = null;
    let emptyOpacity = null;
    let effectiveEmptyOpacity = 0;
    let emptyHiddenAncestor = true;
    let emptyBox = null;
    let emptyTextRaw = null;
    let emptyInnerTextRaw = null;
    let emptyTextNormalized = "";

    if (empty) {
      const emptyStyle = getComputedStyle(empty);
      const emptyRect = empty.getBoundingClientRect();
      emptyDisplay = emptyStyle.display;
      emptyVisibility = emptyStyle.visibility;
      emptyOpacity = Number.parseFloat(emptyStyle.opacity);
      emptyBox = {
        width: Math.round(emptyRect.width * 100) / 100,
        height: Math.round(emptyRect.height * 100) / 100,
      };
      emptyTextRaw = empty.textContent ?? "";
      emptyInnerTextRaw =
        empty instanceof HTMLElement ? empty.innerText : emptyTextRaw;
      emptyTextNormalized = emptyInnerTextRaw
        .replace(/[\u2060\u200B-\u200D\uFEFF]/g, "")
        .trim();

      let eff = 1;
      let hidden = false;
      for (let node = empty; node; node = node.parentElement) {
        const st = getComputedStyle(node);
        eff *= Number.parseFloat(st.opacity);
        if (
          st.display === "none" ||
          st.visibility === "hidden" ||
          st.visibility === "collapse"
        ) {
          hidden = true;
        }
      }
      effectiveEmptyOpacity = Math.round(eff * 1_000_000) / 1_000_000;
      emptyHiddenAncestor = hidden;
    }

    const emptyRenderedVisibly =
      Boolean(empty) &&
      !emptyHiddenAncestor &&
      effectiveEmptyOpacity > 0 &&
      Boolean(emptyBox && emptyBox.width > 0 && emptyBox.height > 0) &&
      emptyTextNormalized === expectedText;

    const emptyFullyOpaqueAndVisiblyRendered =
      emptyRenderedVisibly && effectiveEmptyOpacity >= 0.99;

    return {
      popupDisplay: popupStyle.display,
      popupVisibility: popupStyle.visibility,
      popupOpacity,
      popupOpacityRaw: popupStyle.opacity,
      runningAnimations,
      totalAnimations: allAnimations.length,
      popupInnerTextRaw:
        el instanceof HTMLElement ? el.innerText : (el.textContent ?? ""),
      emptyPresentInDom: Boolean(empty),
      emptyDisplay,
      emptyVisibility,
      emptyOpacity,
      effectiveEmptyOpacity,
      emptyHiddenAncestor,
      emptyBox,
      emptyTextRaw,
      emptyInnerTextRaw,
      emptyTextNormalized,
      emptyRenderedVisibly,
      emptyFullyOpaqueAndVisiblyRendered,
    };
  }, emptyMessage);

  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath });
  }

  return {
    allOptions,
    visibleOptions,
    emptyElCount,
    playwrightEmptyVisible,
    ...domState,
    screenshot: screenshotPath ? path.basename(screenshotPath) : null,
  };
}

test("D-496 S9 V-6 FilterBar Category menu hides empty message when choices are visible on two distinct category inputs", async (t) => {
  const evidenceDir = process.env.S9_D496_EVIDENCE_DIR;
  assert.ok(
    evidenceDir && evidenceDir.trim().length > 0,
    "S9_D496_EVIDENCE_DIR must be set to a new empty evidence directory",
  );
  assert.equal(
    existsSync(evidenceDir),
    true,
    `S9_D496_EVIDENCE_DIR must exist as an empty directory before run: ${evidenceDir}`,
  );
  const existingEntries = readdirSync(evidenceDir);
  assert.equal(
    existingEntries.length,
    0,
    `S9_D496_EVIDENCE_DIR is already used (${JSON.stringify(existingEntries)}); refusing to overwrite`,
  );

  assert.notDeepEqual(
    SCENARIOS[0].expectedCategoryOptions,
    SCENARIOS[1].expectedCategoryOptions,
    "The two Category scenarios must genuinely differ in category options",
  );

  const observations = {
    captured_at: null,
    surface:
      "Isolated real FilterBar + real app/globals.css rendered in headless Chromium over owned 127.0.0.1 loopback Vite server (not hosted signed-in Library)",
    criterion:
      "Unchanged V-6 criterion: when matching choices are visible after settling, the menu should not visibly announce an empty result; unmatched search visibly announces it and clearing restores options.",
    evidence_dir: evidenceDir,
    distinct_category_inputs_verified: false,
    scenarios: [],
  };

  const server = await startHarnessServer();
  const browser = await chromium.launch();
  try {
    for (const scenario of SCENARIOS) {
      await t.test(
        `${scenario.key} (${scenario.expectedCategoryOptions.join(", ")}): settled visible options must not announce empty state; matching, unmatched, and clear work`,
        async () => {
          const context = await browser.newContext({
            baseURL: server.baseURL,
            viewport: { width: 1280, height: 720 },
          });
          const loopbackRequests = [];
          const externalRequests = [];
          const pageErrors = [];
          const consoleErrors = [];
          const requestFailures = [];

          await context.route("**/*", async (route) => {
            const url = route.request().url();
            if (url === server.baseURL || url.startsWith(`${server.baseURL}/`)) {
              loopbackRequests.push(url);
              await route.continue();
              return;
            }
            externalRequests.push(url);
            await route.abort("blockedbyclient");
          });

          const page = await context.newPage();
          page.setDefaultTimeout(15_000);
          page.on("pageerror", (error) => {
            pageErrors.push(String(error));
          });
          page.on("console", (msg) => {
            if (msg.type() === "error") {
              consoleErrors.push(msg.text());
            }
          });
          page.on("requestfailed", (req) => {
            requestFailures.push({
              url: req.url(),
              failure: req.failure()?.errorText ?? "unknown",
            });
          });

          let record = null;
          try {
            await page.goto(`/?scenario=${scenario.key}`);
            await expect(page.getByTestId("library-filter-bar")).toBeVisible({
              timeout: 15_000,
            });

            const categoryFacetInput = JSON.parse(
              await page.getByTestId("category-facet-input").innerText(),
            );
            assert.deepEqual(
              categoryFacetInput.options.map((option) => option.value),
              scenario.expectedCategoryOptions,
              `[${scenario.key}] FilterBar category facet input did not match expected distinct scenario input`,
            );

            // Select fulcrum via real Writer combobox.
            await page.getByTestId("library-filter-writer").click();
            const writerPopup = page.locator(
              '[data-slot="combobox-content"][data-open]',
            );
            await expect(writerPopup).toHaveCount(1);
            await writerPopup
              .getByRole("option", { name: "fulcrum", exact: true })
              .click();
            await expect(page.getByTestId("library-filter-writer")).toHaveText(
              "fulcrum",
            );
            await expect(
              page.getByTestId("library-filter-writer"),
            ).toHaveAttribute("data-active", "true");
            await expect(
              page.locator('[data-slot="combobox-content"]'),
            ).toHaveCount(0);

            // Open Category with empty search: capture immediate and settled separately.
            await page.getByTestId("library-filter-category").click();
            const openPopup = page.locator(
              '[data-slot="combobox-content"][data-open]',
            );
            await expect(openPopup).toHaveCount(1);
            await expect(openPopup.getByRole("option")).toHaveCount(
              scenario.expectedCategoryOptions.length,
            );

            const immediate = await capturePopupState(
              page,
              EMPTY_MESSAGE,
              path.join(evidenceDir, `${scenario.key}-immediate.png`),
            );

            await waitForPopupSettled(page);

            const settled = await capturePopupState(
              page,
              EMPTY_MESSAGE,
              path.join(evidenceDir, `${scenario.key}-settled.png`),
            );

            // Matching typeahead narrows visible options.
            const input = openPopup.getByLabel("Filter category", {
              exact: true,
            });
            await input.fill(scenario.matchQuery);
            await waitForPopupSettled(page);
            const matching = await capturePopupState(
              page,
              EMPTY_MESSAGE,
              path.join(evidenceDir, `${scenario.key}-matching.png`),
            );

            // Unmatched typeahead visibly shows the empty state with zero options.
            await input.fill("zzzz-unmatched");
            await waitForPopupSettled(page);
            const unmatched = await capturePopupState(
              page,
              EMPTY_MESSAGE,
              path.join(evidenceDir, `${scenario.key}-unmatched.png`),
            );

            // Clearing typeahead restores all scenario options.
            await input.fill("");
            await waitForPopupSettled(page);
            const clearedTypeahead = await capturePopupState(
              page,
              EMPTY_MESSAGE,
              path.join(evidenceDir, `${scenario.key}-cleared-typeahead.png`),
            );

            // Option selection, reopen-while-selected, popup Clear, and Clear filters.
            await openPopup
              .getByRole("option", { name: scenario.pickOption, exact: true })
              .click();
            await expect(
              page.getByTestId("library-filter-category"),
            ).toHaveText(scenario.pickOption);
            await expect(
              page.getByTestId("library-filter-category"),
            ).toHaveAttribute("data-active", "true");
            await expect(
              page.locator('[data-slot="combobox-content"]'),
            ).toHaveCount(0);
            const valuesAfterSelect = JSON.parse(
              await page.getByTestId("filter-values").innerText(),
            );

            await page.getByTestId("library-filter-category").click();
            await expect(openPopup).toHaveCount(1);
            await waitForPopupSettled(page);
            const reopenedSelected = await capturePopupState(
              page,
              EMPTY_MESSAGE,
              path.join(evidenceDir, `${scenario.key}-reopened-selected.png`),
            );

            await openPopup
              .getByRole("button", { name: "Clear", exact: true })
              .click();
            await page.keyboard.press("Escape");
            await expect(
              page.locator('[data-slot="combobox-content"]'),
            ).toHaveCount(0);
            await expect(
              page.getByTestId("library-filter-category"),
            ).toHaveText("Category");
            const valuesAfterPopupClear = JSON.parse(
              await page.getByTestId("filter-values").innerText(),
            );

            await page.getByTestId("library-clear-filters").click();
            await expect(
              page.getByTestId("library-clear-filters"),
            ).toHaveCount(0);
            const valuesAfterClearAll = JSON.parse(
              await page.getByTestId("filter-values").innerText(),
            );

            record = {
              scenario: scenario.key,
              description: scenario.description,
              categoryFacetInput,
              expectedCategoryOptions: scenario.expectedCategoryOptions,
              matchQuery: scenario.matchQuery,
              expectedMatchOptions: scenario.expectedMatchOptions,
              pickOption: scenario.pickOption,
              immediate,
              settled,
              matching,
              unmatched,
              clearedTypeahead,
              reopenedSelected,
              valuesAfterSelect,
              valuesAfterPopupClear,
              valuesAfterClearAll,
              loopbackRequestCount: loopbackRequests.length,
              externalRequests: [...externalRequests],
              pageErrors: [...pageErrors],
              consoleErrors: [...consoleErrors],
              requestFailures: [...requestFailures],
            };
            observations.scenarios.push(record);
          } finally {
            await context.close();
          }

          // 1. Baseline invariants: zero masked errors, zero external traffic,
          //    settled transition, distinct visible options, matching, unmatched,
          //    clear typeahead, selection, reopen, popup Clear, and Clear filters.
          assert.deepEqual(record.pageErrors, [], `[${scenario.key}] unexpected pageErrors`);
          assert.deepEqual(record.consoleErrors, [], `[${scenario.key}] unexpected consoleErrors`);
          assert.deepEqual(record.requestFailures, [], `[${scenario.key}] unexpected requestFailures`);
          assert.deepEqual(record.externalRequests, [], `[${scenario.key}] unexpected external traffic`);

          assert.equal(record.settled.runningAnimations, 0, `[${scenario.key}] settled popup still animating`);
          assert.ok(
            record.settled.popupOpacity >= 0.99,
            `[${scenario.key}] settled popup not fully opaque: ${record.settled.popupOpacity}`,
          );
          assert.deepEqual(
            record.settled.visibleOptions,
            scenario.expectedCategoryOptions,
            `[${scenario.key}] settled visible options mismatch`,
          );

          assert.equal(record.matching.runningAnimations, 0);
          assert.ok(record.matching.popupOpacity >= 0.99);
          assert.deepEqual(
            record.matching.visibleOptions,
            scenario.expectedMatchOptions,
            `[${scenario.key}] matching visible options mismatch`,
          );

          assert.equal(record.unmatched.runningAnimations, 0);
          assert.ok(record.unmatched.popupOpacity >= 0.99);
          assert.deepEqual(record.unmatched.visibleOptions, []);
          assert.equal(
            record.unmatched.playwrightEmptyVisible,
            true,
            `[${scenario.key}] unmatched search did not expose Playwright-visible empty state`,
          );
          assert.equal(
            record.unmatched.emptyFullyOpaqueAndVisiblyRendered,
            true,
            `[${scenario.key}] unmatched search did not visibly render "${EMPTY_MESSAGE}"`,
          );
          assert.equal(record.unmatched.emptyTextNormalized, EMPTY_MESSAGE);

          assert.equal(record.clearedTypeahead.runningAnimations, 0);
          assert.ok(record.clearedTypeahead.popupOpacity >= 0.99);
          assert.deepEqual(
            record.clearedTypeahead.visibleOptions,
            scenario.expectedCategoryOptions,
          );

          assert.deepEqual(record.valuesAfterSelect, {
            writer: ["fulcrum"],
            category: [scenario.pickOption],
          });
          assert.deepEqual(
            record.reopenedSelected.visibleOptions,
            scenario.expectedCategoryOptions,
          );
          assert.deepEqual(record.valuesAfterPopupClear, {
            writer: ["fulcrum"],
            category: [],
          });
          assert.deepEqual(record.valuesAfterClearAll, {});

          // 2. Unchanged V-6 user-facing criterion: when matching choices are visible
          //    after settling, the menu must not visibly announce an empty result.
          assert.equal(
            record.settled.emptyRenderedVisibly,
            false,
            `[${scenario.key}] settled Category menu visibly rendered contradictory empty message ${JSON.stringify(record.settled.emptyTextNormalized)} alongside visible options ${JSON.stringify(record.settled.visibleOptions)} (popupOpacity=${record.settled.popupOpacity}, effectiveEmptyOpacity=${record.settled.effectiveEmptyOpacity}, runningAnimations=${record.settled.runningAnimations}, emptyDisplay=${record.settled.emptyDisplay}, emptyBox=${JSON.stringify(record.settled.emptyBox)})`,
          );
          assert.equal(
            record.settled.playwrightEmptyVisible,
            false,
            `[${scenario.key}] settled Category menu reported Playwright-visible empty element alongside visible options ${JSON.stringify(record.settled.visibleOptions)}`,
          );
          assert.equal(
            record.matching.emptyRenderedVisibly,
            false,
            `[${scenario.key}] matching Category menu visibly rendered contradictory empty message alongside ${JSON.stringify(record.matching.visibleOptions)}`,
          );
          assert.equal(
            record.clearedTypeahead.emptyRenderedVisibly,
            false,
            `[${scenario.key}] cleared-typeahead Category menu visibly rendered contradictory empty message alongside ${JSON.stringify(record.clearedTypeahead.visibleOptions)}`,
          );
          assert.equal(
            record.reopenedSelected.emptyRenderedVisibly,
            false,
            `[${scenario.key}] reopened-selected Category menu visibly rendered contradictory empty message alongside ${JSON.stringify(record.reopenedSelected.visibleOptions)}`,
          );
        },
      );
    }
  } finally {
    if (observations.scenarios.length === 2) {
      const a = observations.scenarios[0].categoryFacetInput.options.map(
        (option) => option.value,
      );
      const b = observations.scenarios[1].categoryFacetInput.options.map(
        (option) => option.value,
      );
      observations.distinct_category_inputs_verified =
        JSON.stringify(a) !== JSON.stringify(b);
    }
    observations.captured_at = new Date().toISOString();
    writeFileSync(
      path.join(evidenceDir, "observations.json"),
      `${JSON.stringify(observations, null, 2)}\n`,
    );
    await browser.close();
    await server.close();
  }
});
