import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OG_TOKENS } from "../../lib/og-card/tokens";

/**
 * READ02-011 — pin the `.dark` / `@media (prefers-color-scheme: dark)` parity
 * that styles/tokens.css asserts in prose (header comment, lines 9-11) but
 * that nothing has ever checked.
 *
 * UNIT_TEST_JUSTIFIED: a pure-function regression guard over static CSS text —
 * zero I/O beyond reading styles/tokens.css, zero DOM, zero rendering, and no
 * imports from app/ or components/. The invariant is about the FILE declaring
 * both dark blocks identically, including properties nothing reads yet, which
 * no rendered comparison could ever observe.
 *
 * Comparison contract:
 *   · Only the two DARK blocks are compared. The LIGHT `:root` block differs
 *     from dark by design and is never read.
 *   · Multi-line values (gradients, shadows, font stacks) are whitespace-
 *     normalised before comparing, so a reformat is not reported as drift.
 *   · Extraction fails LOUDLY with a named TokenParityExtractionError when a
 *     block cannot be located or parses to zero properties. A regex that
 *     silently matches nothing would make this whole test worthless, so the
 *     mutated-copy case (AC-4) proves the comparison can actually fail.
 */

/** Resolved relative to this test file, so the suite runs from any cwd. */
const TOKENS_PATH = new URL("../tokens.css", import.meta.url);

/** The `.dark` rule — the class-locked operator shell block. */
const DARK_OPEN = /^\.dark[ \t]*\{/m;

/** Exact at-rule anchor; deliberately does not match prefers-contrast/reduced-motion. */
const MEDIA_ANCHOR = "@media (prefers-color-scheme: dark)";

/** The public-tree `:root` rule nested inside the dark media block. */
const ROOT_OPEN = /:root[ \t]*\{/;

/** A custom-property declaration; values may span lines but never contain `;`. */
const DECLARATION_PATTERN = /(--[A-Za-z0-9-]+)[ \t]*:[ \t]*([^;]*);/g;

type PropertyMap = Map<string, string>;

interface BlockRange {
  /** Offset of the first character inside the block's braces. */
  start: number;
  /** Offset just past the block's closing brace. */
  end: number;
}

class TokenParityExtractionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenParityExtractionError";
  }
}

class TokenParityDriftError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenParityDriftError";
  }
}

interface ValueMismatch {
  key: string;
  darkValue: string;
  mediaValue: string;
}

interface ParityDiff {
  onlyInDark: Array<[key: string, value: string]>;
  onlyInMediaRoot: Array<[key: string, value: string]>;
  valueMismatches: ValueMismatch[];
}

interface ExtractedBlocks {
  /** Comment-stripped source the ranges index into. */
  clean: string;
  darkRange: BlockRange;
  /** Absolute (clean-text) range of the media-nested `:root` block. */
  mediaRootRange: BlockRange;
  dark: PropertyMap;
  mediaRoot: PropertyMap;
}

function stripComments(css: string): string {
  // Replace each block comment with a single space so surrounding tokens stay
  // separated and prose like ".dark" inside comments can never match.
  return css.replace(/\/\*[\s\S]*?\*\//g, " ");
}

function braceMatchedBody(
  source: string,
  openBraceIndex: number,
  label: string,
): BlockRange {
  let depth = 1;
  let cursor = openBraceIndex + 1;
  while (cursor < source.length) {
    const ch = source[cursor];
    if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return { start: openBraceIndex + 1, end: cursor };
      }
    }
    cursor += 1;
  }
  throw new TokenParityExtractionError(
    `token-parity: the ${label} block in styles/tokens.css has an unmatched '{' — the file is malformed for this parser.`,
  );
}

function openingBraceAfter(
  source: string,
  from: number,
  label: string,
): number {
  const at = source.indexOf("{", from);
  if (at === -1) {
    throw new TokenParityExtractionError(
      `token-parity: could not locate the ${label} block in styles/tokens.css. A silent no-match would let this test pass vacuously forever; fix the test's anchors instead.`,
    );
  }
  return at;
}

function parseCustomProperties(body: string): PropertyMap {
  const map: PropertyMap = new Map();
  DECLARATION_PATTERN.lastIndex = 0;
  for (;;) {
    const match = DECLARATION_PATTERN.exec(body);
    if (match === null) {
      break;
    }
    map.set(match[1], match[2].trim());
  }
  return map;
}

function extractBlocks(css: string): ExtractedBlocks {
  const clean = stripComments(css);

  const darkOpen = DARK_OPEN.exec(clean);
  if (!darkOpen) {
    throw new TokenParityExtractionError(
      "token-parity: could not locate the `.dark` rule in styles/tokens.css. The file layout changed; fix this test's anchors rather than trusting a vacuous pass.",
    );
  }
  const darkBrace = darkOpen.index + darkOpen[0].length - 1;
  const darkRange = braceMatchedBody(clean, darkBrace, "`.dark`");

  const mediaAt = clean.indexOf(MEDIA_ANCHOR);
  if (mediaAt === -1) {
    throw new TokenParityExtractionError(
      "token-parity: could not locate the `@media (prefers-color-scheme: dark)` block in styles/tokens.css. The file layout changed; fix this test's anchors rather than trusting a vacuous pass.",
    );
  }
  const mediaBrace = openingBraceAfter(
    clean,
    mediaAt,
    "`@media (prefers-color-scheme: dark)`",
  );
  const mediaRange = braceMatchedBody(
    clean,
    mediaBrace,
    "`@media (prefers-color-scheme: dark)`",
  );

  const rootOpen = ROOT_OPEN.exec(
    clean.slice(mediaRange.start, mediaRange.end),
  );
  if (!rootOpen) {
    throw new TokenParityExtractionError(
      "token-parity: the `@media (prefers-color-scheme: dark)` block contains no `:root` rule in styles/tokens.css. The public-tree dark block moved; fix this test's anchors rather than trusting a vacuous pass.",
    );
  }
  const rootBraceInMedia = rootOpen.index + rootOpen[0].length - 1;
  const mediaRootRange = braceMatchedBody(
    clean,
    mediaRange.start + rootBraceInMedia,
    "`:root` inside `@media (prefers-color-scheme: dark)`",
  );

  const dark = parseCustomProperties(
    clean.slice(darkRange.start, darkRange.end),
  );
  const mediaRoot = parseCustomProperties(
    clean.slice(mediaRootRange.start, mediaRootRange.end),
  );

  if (dark.size === 0) {
    throw new TokenParityExtractionError(
      "token-parity: the `.dark` block was located but contains zero custom properties — refusing to compare an empty map (AC-1).",
    );
  }
  if (mediaRoot.size === 0) {
    throw new TokenParityExtractionError(
      "token-parity: the media-block `:root` was located but contains zero custom properties — refusing to compare an empty map (AC-1).",
    );
  }

  return { clean, darkRange, mediaRootRange, dark, mediaRoot };
}

/** Collapse every whitespace run (including newlines in multi-line values) to one space. */
function normaliseValue(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function diffParity(dark: PropertyMap, mediaRoot: PropertyMap): ParityDiff {
  const diff: ParityDiff = {
    onlyInDark: [],
    onlyInMediaRoot: [],
    valueMismatches: [],
  };

  for (const [key, darkValue] of dark) {
    const mediaValue = mediaRoot.get(key);
    if (mediaValue === undefined) {
      diff.onlyInDark.push([key, normaliseValue(darkValue)]);
      continue;
    }
    const normalisedDark = normaliseValue(darkValue);
    const normalisedMedia = normaliseValue(mediaValue);
    if (normalisedDark !== normalisedMedia) {
      diff.valueMismatches.push({
        key,
        darkValue: normalisedDark,
        mediaValue: normalisedMedia,
      });
    }
  }
  for (const [key, mediaValue] of mediaRoot) {
    if (!dark.has(key)) {
      diff.onlyInMediaRoot.push([key, normaliseValue(mediaValue)]);
    }
  }
  return diff;
}

/**
 * The deliverable is the message: three differences printed separately, so a
 * 3am token edit that touched one dark block and not the other is actionable
 * instead of an unreadable 50-property object diff.
 */
function assertParity(dark: PropertyMap, mediaRoot: PropertyMap): ParityDiff {
  const diff = diffParity(dark, mediaRoot);
  const total =
    diff.onlyInDark.length +
    diff.onlyInMediaRoot.length +
    diff.valueMismatches.length;
  if (total === 0) {
    return diff;
  }

  const lines: string[] = [
    `token-parity: styles/tokens.css dark blocks drifted — \`.dark\` and \`@media (prefers-color-scheme: dark) :root\` declare ${total} difference(s).`,
    "",
    `Keys only in \`.dark\` (${diff.onlyInDark.length}):`,
  ];
  if (diff.onlyInDark.length === 0) {
    lines.push("  (none)");
  }
  for (const [key, value] of diff.onlyInDark) {
    lines.push(`  ${key}: ${value}`);
  }

  lines.push(
    "",
    `Keys only in the media block (${diff.onlyInMediaRoot.length}):`,
  );
  if (diff.onlyInMediaRoot.length === 0) {
    lines.push("  (none)");
  }
  for (const [key, value] of diff.onlyInMediaRoot) {
    lines.push(`  ${key}: ${value}`);
  }

  lines.push(
    "",
    `Keys in both blocks whose values differ (${diff.valueMismatches.length}):`,
  );
  if (diff.valueMismatches.length === 0) {
    lines.push("  (none)");
  }
  for (const mismatch of diff.valueMismatches) {
    lines.push(
      `  ${mismatch.key}`,
      `    .dark:       ${mismatch.darkValue}`,
      `    media block: ${mismatch.mediaValue}`,
    );
  }

  throw new TokenParityDriftError(lines.join("\n"));
}

function readCommittedTokens(): string {
  return readFileSync(TOKENS_PATH, "utf8");
}

describe("styles/tokens.css dark parity (READ02-011)", () => {
  it("locates both dark blocks and returns two non-empty property maps (AC-1)", () => {
    const { dark, mediaRoot } = extractBlocks(readCommittedTokens());

    expect(
      dark.size,
      "`.dark` must yield a non-empty property map",
    ).toBeGreaterThan(0);
    expect(
      mediaRoot.size,
      "`@media (prefers-color-scheme: dark) :root` must yield a non-empty property map",
    ).toBeGreaterThan(0);
  });

  it("fails with a named TokenParityExtractionError when either block cannot be located (AC-1)", () => {
    const missingDark = stripComments(
      ":root { --a: #000; }\n@media (prefers-color-scheme: dark) { :root { --a: #111; } }",
    );
    expect(() => extractBlocks(missingDark)).toThrowError(
      TokenParityExtractionError,
    );
    expect(() => extractBlocks(missingDark)).toThrowError(/\.dark/);

    const missingMedia = stripComments(".dark { --a: #000; }");
    expect(() => extractBlocks(missingMedia)).toThrowError(
      TokenParityExtractionError,
    );
    expect(() => extractBlocks(missingMedia)).toThrowError(
      /prefers-color-scheme/,
    );
  });

  it("fails with a named error when a located block parses to zero custom properties (AC-1)", () => {
    const emptyDark = stripComments(
      ".dark { color: red; }\n@media (prefers-color-scheme: dark) { :root { --a: #111; } }",
    );
    expect(() => extractBlocks(emptyDark)).toThrowError(
      TokenParityExtractionError,
    );
    expect(() => extractBlocks(emptyDark)).toThrowError(
      /zero custom properties/,
    );
  });

  it("declares an identical property set across the two dark blocks (AC-2)", () => {
    const { dark, mediaRoot } = extractBlocks(readCommittedTokens());
    const diff = diffParity(dark, mediaRoot);

    expect(diff.onlyInDark).toEqual([]);
    expect(diff.onlyInMediaRoot).toEqual([]);
  });

  it("declares identical whitespace-normalised values for every shared key (AC-3)", () => {
    const { dark, mediaRoot } = extractBlocks(readCommittedTokens());
    const diff = diffParity(dark, mediaRoot);

    expect(diff.valueMismatches).toEqual([]);
    expect(() => assertParity(dark, mediaRoot)).not.toThrow();
  });

  it("a copy with one media-block key removed and one .dark value altered fails, naming exactly two differences (AC-4)", () => {
    const committed = extractBlocks(readCommittedTokens());

    // Mutate the media block: drop one property entirely.
    const mediaBody = committed.clean.slice(
      committed.mediaRootRange.start,
      committed.mediaRootRange.end,
    );
    expect(mediaBody).toContain("--facet-cut: 14px;");
    const mutatedMediaBody = mediaBody.replace("--facet-cut: 14px;", "");

    // Mutate the .dark block: alter one value.
    const darkBody = committed.clean.slice(
      committed.darkRange.start,
      committed.darkRange.end,
    );
    expect(darkBody).toContain("--background: #0a0e14;");
    const mutatedDarkBody = darkBody.replace(
      "--background: #0a0e14;",
      "--background: #0a0e15;",
    );

    const mutated = [
      committed.clean.slice(0, committed.darkRange.start),
      mutatedDarkBody,
      committed.clean.slice(
        committed.darkRange.end,
        committed.mediaRootRange.start,
      ),
      mutatedMediaBody,
      committed.clean.slice(committed.mediaRootRange.end),
    ].join("");

    const mutatedBlocks = extractBlocks(mutated);
    const diff = diffParity(mutatedBlocks.dark, mutatedBlocks.mediaRoot);

    // Exactly two differences: the removed key now exists only in `.dark`
    // (direction-relative), plus one value mismatch.
    expect(diff.onlyInDark).toEqual([["--facet-cut", "14px"]]);
    expect(diff.onlyInMediaRoot).toEqual([]);
    expect(diff.valueMismatches).toEqual([
      { key: "--background", darkValue: "#0a0e15", mediaValue: "#0a0e14" },
    ]);

    // The failure message names the missing key and the differing key with both values.
    expect(() =>
      assertParity(mutatedBlocks.dark, mutatedBlocks.mediaRoot),
    ).toThrowError(TokenParityDriftError);
    let driftMessage = "";
    try {
      assertParity(mutatedBlocks.dark, mutatedBlocks.mediaRoot);
    } catch (error) {
      driftMessage = error instanceof Error ? error.message : String(error);
    }
    expect(driftMessage).not.toBe("");
    expect(driftMessage).toContain("--facet-cut");
    expect(driftMessage).toContain("--background");
    expect(driftMessage).toContain("#0a0e15");
    expect(driftMessage).toContain("#0a0e14");
    expect(driftMessage).toContain("Keys only in `.dark` (1)");
    expect(driftMessage).toContain("whose values differ (1)");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// READ03-002 — OG card resolved-token bridge parity
// ─────────────────────────────────────────────────────────────────────────────

/** Path to BrandMark.tsx, resolved relative to this test file. */
const BRANDMARK_PATH = new URL(
  "../../components/BrandMark.tsx",
  import.meta.url,
);

/**
 * Assert every OG colour constant equals the committed .dark value.
 * Throws a named error on mismatch so the negative-control test can inspect it.
 */
function assertOgColourParity(dark: PropertyMap): void {
  const checks: Array<{
    name: string;
    ogValue: string;
    cssProperty: string;
  }> = [
    {
      name: "background",
      ogValue: OG_TOKENS.colours.background,
      cssProperty: "--background",
    },
    {
      name: "foreground",
      ogValue: OG_TOKENS.colours.foreground,
      cssProperty: "--foreground",
    },
    {
      name: "edgeAccent",
      ogValue: OG_TOKENS.colours.edgeAccent,
      cssProperty: "--edge-accent",
    },
    {
      name: "mutedInk",
      ogValue: OG_TOKENS.colours.mutedInk,
      cssProperty: "--muted-foreground",
    },
  ];

  for (const check of checks) {
    const cssValue = dark.get(check.cssProperty);
    if (cssValue === undefined) {
      throw new TokenParityDriftError(
        `OG_TOKENS.colours.${check.name} maps to ${check.cssProperty} but that property does not exist in the .dark block`,
      );
    }
    const normCss = normaliseValue(cssValue);
    const normOg = normaliseValue(check.ogValue);
    if (normOg !== normCss) {
      throw new TokenParityDriftError(
        `OG_TOKENS.colours.${check.name} (${check.cssProperty}) drifted: OG_TOKENS has "${normOg}", .dark has "${normCss}"`,
      );
    }
  }

  // Facet-line gradient
  const facetLine = dark.get("--facet-line");
  if (facetLine === undefined) {
    throw new TokenParityDriftError(
      "OG_TOKENS.colours.facetLineStops maps to --facet-line but that property does not exist in the .dark block",
    );
  }
  const normFacetCss = normaliseValue(facetLine);
  const normFacetOg = normaliseValue(OG_TOKENS.colours.facetLineStops.gradient);
  if (normFacetOg !== normFacetCss) {
    throw new TokenParityDriftError(
      `OG_TOKENS.colours.facetLineStops.gradient (--facet-line) drifted: OG_TOKENS has "${normFacetOg}", .dark has "${normFacetCss}"`,
    );
  }
}

describe("READ03-002", () => {
  it("og-card-colour-constants-equal-the-committed-dark-block", () => {
    const { dark } = extractBlocks(readCommittedTokens());

    // Presence guard: OG_TOKENS must actually export something
    expect(OG_TOKENS.colours).toBeDefined();
    expect(OG_TOKENS.colours.background).toBeDefined();

    assertOgColourParity(dark);
  });

  it("og-card-ramp-canvas-and-split-metrics-are-pinned-exactly", () => {
    const { dark } = extractBlocks(readCommittedTokens());

    // Canvas
    expect(OG_TOKENS.geometry.canvas).toEqual({ width: 1200, height: 630 });

    // Padding and accent bar
    expect(OG_TOKENS.geometry.padding).toBe(64);
    expect(OG_TOKENS.geometry.edgeAccentBar).toBe(4);

    // Hero split
    expect(OG_TOKENS.geometry.heroSplit).toEqual({
      titlePercent: 58,
      imagePercent: 42,
    });

    // facetCut compared against extracted .dark value (not a twin literal)
    const cssFacetCut = dark.get("--facet-cut");
    expect(cssFacetCut).toBeDefined();
    expect(OG_TOKENS.geometry.facetCut).toBe(normaliseValue(cssFacetCut ?? ""));

    // Title ramp
    expect(OG_TOKENS.type.titleFontSize).toBe(56);
    expect(OG_TOKENS.type.titleLineHeight).toBe(1.15);
    expect(OG_TOKENS.type.titleFontWeight).toBe(650);
    expect(OG_TOKENS.type.titleLineClamp).toBe(3);
  });

  it("og-card-facet-glyph-path-is-lifted-verbatim-from-brandmark", () => {
    const brandMarkSource = readFileSync(BRANDMARK_PATH, "utf8");

    // Extract the d attribute from BrandMark.tsx
    const pathMatch = brandMarkSource.match(/<path\s+d="([^"]+)"/);
    expect(pathMatch).not.toBeNull();
    const brandMarkPath = pathMatch?.[1];

    // Extract viewBox from BrandMark.tsx
    const viewBoxMatch = brandMarkSource.match(/viewBox="([^"]+)"/);
    expect(viewBoxMatch).not.toBeNull();
    const brandMarkViewBox = viewBoxMatch?.[1];

    // Byte-identical comparison
    expect(OG_TOKENS.glyph.path).toBe(brandMarkPath);
    expect(OG_TOKENS.glyph.viewBox).toBe(brandMarkViewBox);

    // Watermark opacity
    expect(OG_TOKENS.type.watermarkOpacity).toBe(0.08);
  });

  it("og-card-parity-bites-when-tokens-css-drifts", () => {
    const committed = extractBlocks(readCommittedTokens());

    // Mutate the .dark block: alter --edge-accent from #f5a623 to #f5a624
    const darkBody = committed.clean.slice(
      committed.darkRange.start,
      committed.darkRange.end,
    );
    expect(darkBody).toContain("--edge-accent: #f5a623;");
    const mutatedDarkBody = darkBody.replace(
      "--edge-accent: #f5a623;",
      "--edge-accent: #f5a624;",
    );

    const mutated = [
      committed.clean.slice(0, committed.darkRange.start),
      mutatedDarkBody,
      committed.clean.slice(committed.darkRange.end),
    ].join("");

    const mutatedBlocks = extractBlocks(mutated);

    // The og-card assertions must throw on the mutated copy
    expect(() => assertOgColourParity(mutatedBlocks.dark)).toThrowError(
      TokenParityDriftError,
    );

    let driftMessage = "";
    try {
      assertOgColourParity(mutatedBlocks.dark);
    } catch (error) {
      driftMessage = error instanceof Error ? error.message : String(error);
    }

    expect(driftMessage).not.toBe("");
    expect(driftMessage).toContain("--edge-accent");
    expect(driftMessage).toContain("#f5a623");
    expect(driftMessage).toContain("#f5a624");
  });
});
