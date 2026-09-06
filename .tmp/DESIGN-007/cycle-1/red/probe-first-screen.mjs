// DESIGN-007 RED-cycle probe — throwaway, never a test file.
// Measures the pre-existing first-screen behavior of the real built Worker at
// 390x844 WebKit light with an empty storage state, BEFORE the task's spec
// exists, and prints one JSON observation document. Not scanned by policy
// checkers (lives under .tmp/), not imported by anything.
import { webkit } from "playwright-core";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:8888";
const target = `${BASE_URL.replace(/\/+$/, "")}/d/share-e2e-long`;

const browser = await webkit.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  colorScheme: "light",
  storageState: { cookies: [], origins: [] },
});
const page = await context.newPage();

const response = await page.goto(target, { waitUntil: "load" });
const observations = {
  target,
  status: response ? response.status() : null,
  setCookieHeaders: response
    ? (await response.headersArray()).filter(
        (header) => header.name.toLowerCase() === "set-cookie",
      )
    : null,
  geometry: await page.evaluate(() => {
    const LINE_TOP_TOLERANCE_PX = 2;
    const viewportHeight = 844;
    const title = document.querySelector(
      ".reading-measure-pad > h1.reading-title",
    );
    const band = document.querySelector(
      ".reading-measure-pad > header[data-provenance-band]",
    );
    const typeset = document.querySelector(".reading-column > .typeset");
    const titleRect = title?.getBoundingClientRect() ?? null;
    const bandRect = band?.getBoundingClientRect() ?? null;
    const paragraphs = typeset ? Array.from(typeset.querySelectorAll("p")) : [];
    let aboveFoldLineCount = 0;
    let aboveFoldCharCount = 0;
    const fullLineCharCounts = [];
    let totalLineCount = 0;
    for (const paragraph of paragraphs) {
      const contents = document.createRange();
      contents.selectNodeContents(paragraph);
      const rects = Array.from(contents.getClientRects()).filter(
        (rect) => rect.height > 0,
      );
      aboveFoldLineCount += rects.filter(
        (rect) => rect.bottom <= viewportHeight,
      ).length;
      const lines = [];
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        if (node instanceof Text && node.textContent) {
          const value = node.textContent;
          for (let index = 0; index < value.length; index += 1) {
            const charRange = document.createRange();
            charRange.setStart(node, index);
            charRange.setEnd(node, index + 1);
            const charRect = charRange.getClientRects()[0];
            if (!charRect || charRect.width <= 0) continue;
            const line = lines.find(
              (candidate) =>
                Math.abs(candidate.top - charRect.top) <=
                LINE_TOP_TOLERANCE_PX,
            );
            if (line) line.chars += 1;
            else lines.push({ top: charRect.top, chars: 1 });
          }
        }
        node = walker.nextNode();
      }
      totalLineCount += lines.length;
      for (const line of lines) {
        if (line.top <= viewportHeight) aboveFoldCharCount += line.chars;
      }
      const fullLines = lines.slice(0, Math.max(0, lines.length - 1));
      for (const line of fullLines) fullLineCharCounts.push(line.chars);
    }
    const surface = document.querySelector("[data-public-surface]");
    const timeEl = band?.querySelector("time") ?? null;
    return {
      titleText: title?.textContent?.trim() ?? null,
      titleBottomPx: titleRect ? Math.round(titleRect.bottom * 10) / 10 : null,
      h1Count: document.querySelectorAll("h1").length,
      bandBottomPx: bandRect ? Math.round(bandRect.bottom * 10) / 10 : null,
      bandHeightPx: bandRect ? Math.round(bandRect.height * 10) / 10 : null,
      bandScrollHeightPx: band?.scrollHeight ?? null,
      bandText: band?.innerText ?? null,
      timeText: timeEl?.textContent?.trim() ?? null,
      timeDateTime: timeEl?.getAttribute("datetime") ?? null,
      paragraphCount: paragraphs.length,
      aboveFoldLineCount,
      aboveFoldCharCount,
      lineStats: {
        min: fullLineCharCounts.length ? Math.min(...fullLineCharCounts) : 0,
        max: fullLineCharCounts.length ? Math.max(...fullLineCharCounts) : 0,
        average: fullLineCharCounts.length
          ? Math.round(
              (fullLineCharCounts.reduce((a, b) => a + b, 0) /
                fullLineCharCounts.length) *
                10,
            ) / 10
          : 0,
        fullLineCount: fullLineCharCounts.length,
        totalLineCount,
      },
      scrollY: window.scrollY,
      docScrollWidthPx: document.documentElement.scrollWidth,
      docClientWidthPx: document.documentElement.clientWidth,
      signInAnchorCount: Array.from(document.querySelectorAll("a")).filter(
        (anchor) => /sign ?in/i.test(anchor.textContent ?? ""),
      ).length,
      dialogCount: document.querySelectorAll("[role=dialog]").length,
      surfaceBackground: surface
        ? getComputedStyle(surface).backgroundColor
        : null,
      provenanceColor: timeEl ? getComputedStyle(timeEl).color : null,
    };
  }),
};

console.log(JSON.stringify(observations, null, 2));
await browser.close();
