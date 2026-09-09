#!/usr/bin/env node
/**
 * READ03-003 cycle-1 GREEN evidence — real composition rendering, no route.
 *
 * The lane spec (og-card-variants.spec.ts) stays committed RED until
 * READ03-004 mounts /d/[token]/opengraph-image. This harness turns green
 * everything that can be proven WITHOUT the route, against REAL services:
 *
 *   1. hero derivation — nominateHeroAsset (READ03-001's production module)
 *      over the REAL origin document's markdown, bytes fetched through the
 *      REAL built Worker asset route.
 *   2. composition — OGCard (the task's Satori tree) rendered by satori
 *      0.16.0 with the COMMITTED subset font, rasterized by @resvg/resvg-wasm
 *      2.4.0: three variants, each a >1000-byte PNG with the 8-byte PNG
 *      signature and IHDR exactly 1200x630, pairwise byte-distinct.
 *   3. leak-freedom — the withdrawn element tree carries no title node.
 *   4. token consumption — OGCard/og-card-styles/UnfurlCard sources contain
 *      zero colour literals and zero px spacing literals in code.
 *   5. mirror — UnfurlCard rendered to static HTML mirrors the same
 *      composition (contain hero, gradient frame, cut overlay, watermark).
 *
 * Everything lands in .tmp/READ03-003/cycle-1/green/ (the three PNGs are the
 * pixel-review artifacts the sprint gate's steps 13/16 mirror).
 */

import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { initWasm, Resvg } from "@resvg/resvg-wasm";
import satori from "satori";

const require = createRequire(import.meta.url);

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** The worktree checkout root (this harness lives at
 * <root>/.tmp/READ03-003/tools/). */
const ROOT = path.resolve(HERE, "../../..");
const WEB_ROOT = path.join(ROOT, "packages", "web");
const OUT_DIR = path.resolve(HERE, "../cycle-1/green");
const BUNDLE_OUT = path.join(HERE, ".build");

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788").replace(
  /\/+$/,
  "",
);
const ORIGIN_URL = (
  process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111"
).replace(/\/+$/, "");

const FIGURES_TOKEN = "share-e2e-figures";
const FIGURES_TITLE = "Edge Inference Cost Curves";
const PLAIN_TITLE = "Usage-based billing rollout";

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(BUNDLE_OUT, { recursive: true });

const findings = [];
function check(name, ok, detail) {
  findings.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exitCode = 1;
}

/** Bundle the TSX composition to importable modules (esbuild, the same
 * hoisted install the Worker build resolves). */
async function bundleComposition() {
  await build({
    alias: { "@": WEB_ROOT },
    bundle: true,
    entryPoints: [
      path.join(WEB_ROOT, "components/og/OGCard.tsx"),
      path.join(WEB_ROOT, "components/organisms/UnfurlCard.tsx"),
      path.join(WEB_ROOT, "lib/public-reader/unfurl.ts"),
    ],
    format: "esm",
    jsx: "automatic",
    outdir: BUNDLE_OUT,
    packages: "external",
  });
}

/** Strip comments so the literal scan reads CODE only. */
function codeOnly(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
}

async function main() {
  await bundleComposition();
  // esbuild preserves entry structure under the common base (packages/web).
  const { OGCard } = await import(
    path.join(BUNDLE_OUT, "components/og/OGCard.js")
  );
  const { UnfurlCard } = await import(
    path.join(BUNDLE_OUT, "components/organisms/UnfurlCard.js")
  );
  const { nominateHeroAsset } = await import(
    path.join(BUNDLE_OUT, "lib/public-reader/unfurl.js")
  );
  const React = (await import("react")).default;
  const { renderToStaticMarkup } = await import("react-dom/server");

  // The wasm file ships beside the package's CJS entry; resolve through the
  // entry itself (the package "exports" map hides package.json).
  const resvgWasm = path.join(
    path.dirname(require.resolve("@resvg/resvg-wasm")),
    "index_bg.wasm",
  );
  await initWasm(readFileSync(resvgWasm));

  // ── 1. the committed font and the REAL hero bytes ────────────────────────
  const fontPath = path.join(WEB_ROOT, "assets/og/archivo-latin-650-subset.ttf");
  const fontBytes = readFileSync(fontPath);
  check(
    "committed-font-non-empty",
    fontBytes.length > 1000,
    `${fontBytes.length} bytes`,
  );

  const originRes = await fetch(`${ORIGIN_URL}/article/${FIGURES_TOKEN}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (originRes.status !== 200) {
    throw new Error(`origin answered ${originRes.status} — is it running?`);
  }
  const originArticle = await originRes.json();
  const heroPath = nominateHeroAsset(
    originArticle.content,
    `/d/${FIGURES_TOKEN}/assets`,
  );
  check(
    "hero-derived-from-real-origin-markdown",
    typeof heroPath === "string" &&
      heroPath.startsWith(`/d/${FIGURES_TOKEN}/assets/`),
    heroPath ?? "null",
  );
  const heroRes = await fetch(`${BASE_URL}${heroPath}`, {
    signal: AbortSignal.timeout(30_000),
  });
  const heroBytes = Buffer.from(await heroRes.arrayBuffer());
  check(
    "hero-bytes-served-by-real-worker",
    heroRes.status === 200 && heroBytes.length > 1000,
    `status ${heroRes.status}, ${heroBytes.length} bytes`,
  );

  // ── 2. render the three variants through satori + resvg ─────────────────
  const heroImageData = heroBytes.buffer.slice(
    heroBytes.byteOffset,
    heroBytes.byteOffset + heroBytes.byteLength,
  );
  const fontData = fontBytes.buffer.slice(
    fontBytes.byteOffset,
    fontBytes.byteOffset + fontBytes.byteLength,
  );

  const trees = {
    "hero-card": OGCard({
      fontData,
      heroImageData,
      title: FIGURES_TITLE,
      variant: "hero",
    }),
    "plain-card": OGCard({
      fontData,
      title: PLAIN_TITLE,
      variant: "no-hero",
    }),
    "withdrawn-card": OGCard({ fontData, variant: "withdrawn" }),
  };

  const PNG_SIGNATURE = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);

  /** satori supports lineClamp natively; verify against its own dist — the
   * check the task orders before trusting the clamp. */
  const satoriDist = readFileSync(require.resolve("satori"), "utf8");
  check(
    "satori-lineClamp-supported",
    satoriDist.includes("lineClamp"),
    "satori 0.16.0 dist exposes lineClamp",
  );

  const pngs = {};
  for (const [name, tree] of Object.entries(trees)) {
    const svg = await satori(tree, {
      fonts: [
        {
          data: fontData,
          name: "Archivo",
          style: "normal",
          weight: 650,
        },
      ],
      height: 630,
      width: 1200,
    });
    const resvg = new Resvg(svg, { fitTo: { mode: "width", value: 1200 } });
    const png = Buffer.from(resvg.render().asPng());
    pngs[name] = png;
    writeFileSync(path.join(OUT_DIR, `${name}.png`), png);

    const sigOk = png.subarray(0, 8).equals(PNG_SIGNATURE);
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    check(
      `${name}-png-contract`,
      sigOk && png.length > 1000 && width === 1200 && height === 630,
      `${png.length} bytes, IHDR ${width}x${height}`,
    );
  }

  const distinct = (a, b) => Buffer.compare(pngs[a], pngs[b]) !== 0;
  check(
    "three-variants-pairwise-byte-distinct",
    distinct("hero-card", "plain-card") &&
      distinct("hero-card", "withdrawn-card") &&
      distinct("plain-card", "withdrawn-card"),
    "hero/plain/withdrawn all differ",
  );

  // ── 3. withdrawn tree leaks no title ─────────────────────────────────────
  const withdrawnSerialized = JSON.stringify(trees["withdrawn-card"]);
  const titleLeaked =
    withdrawnSerialized.includes(FIGURES_TITLE) ||
    withdrawnSerialized.includes(PLAIN_TITLE) ||
    withdrawnSerialized.includes("title");
  check(
    "withdrawn-tree-carries-no-title-node",
    !titleLeaked,
    "no title string and no title prop anywhere in the withdrawn tree",
  );
  check(
    "withdrawn-tree-carries-the-neutral-sentence",
    withdrawnSerialized.includes("This document is no longer shared."),
    "the calm withdrawn literal is the card's only sentence",
  );

  // ── 4. token consumption: zero literals in the renderer sources ──────────
  for (const source of [
    "components/og/OGCard.tsx",
    "components/og/og-card-styles.ts",
    "components/organisms/UnfurlCard.tsx",
  ]) {
    const code = codeOnly(readFileSync(path.join(WEB_ROOT, source), "utf8"));
    const hexLiterals = code.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
    const pxLiterals = code.match(/\b\d+(\.\d+)?px\b/g) ?? [];
    check(
      `token-consumption:${path.basename(source)}`,
      hexLiterals.length === 0 && pxLiterals.length === 0,
      `colour literals: ${hexLiterals.length}, px literals: ${pxLiterals.length}`,
    );
  }

  // ── 5. the DOM mirror renders the same composition ───────────────────────
  const mirrorHtml = {
    hero: renderToStaticMarkup(
      React.createElement(UnfurlCard, {
        heroImageUrl: "/hero-preview.png",
        title: FIGURES_TITLE,
        variant: "hero",
      }),
    ),
    noHero: renderToStaticMarkup(
      React.createElement(UnfurlCard, {
        title: PLAIN_TITLE,
        variant: "no-hero",
      }),
    ),
    withdrawn: renderToStaticMarkup(
      React.createElement(UnfurlCard, { variant: "withdrawn" }),
    ),
  };
  writeFileSync(
    path.join(OUT_DIR, "unfurl-card-mirror.html"),
    [
      "<!doctype html><meta charset='utf-8'>",
      "<title>UnfurlCard mirror — READ03-003 cycle-1</title>",
      "<body style='background:#333;display:flex;flex-direction:column;gap:24px'>",
      ...Object.values(mirrorHtml),
      "</body>",
    ].join("\n"),
  );

  check(
    "mirror-hero-is-contain-not-cover",
    mirrorHtml.hero.includes("object-fit:contain") &&
      !mirrorHtml.hero.includes("cover"),
    "object-fit:contain in the hero mirror",
  );
  check(
    "mirror-carries-the-facet-gradient-and-cut",
    mirrorHtml.hero.includes("linear-gradient") &&
      mirrorHtml.hero.includes("rotate(45deg)"),
    "gradient rim + rotated cut overlay present",
  );
  check(
    "mirror-no-hero-carries-8pct-watermark",
    mirrorHtml.noHero.includes("opacity:0.08"),
    "watermark at the token opacity",
  );
  check(
    "mirror-withdrawn-leaks-no-title",
    !mirrorHtml.withdrawn.includes(FIGURES_TITLE) &&
      !mirrorHtml.withdrawn.includes(PLAIN_TITLE) &&
      mirrorHtml.withdrawn.includes("This document is no longer shared."),
    "withdrawn mirror renders only the neutral sentence",
  );
  const unfurlCardCode = codeOnly(
    readFileSync(path.join(WEB_ROOT, "components/organisms/UnfurlCard.tsx"), "utf8"),
  );
  check(
    "mirror-dropped-the-description-input",
    !unfurlCardCode.includes("description"),
    "no description prop or usage in the mirror source",
  );

  writeFileSync(
    path.join(OUT_DIR, "render-evidence.json"),
    `${JSON.stringify(
      {
        baseline: "pre-implementation Worker build + real origin + real seed",
        checks: findings,
        fontBytes: fontBytes.length,
        heroBytes: heroBytes.length,
        heroPath,
        pngs: Object.fromEntries(
          Object.entries(pngs).map(([name, png]) => [
            name,
            {
              bytes: png.length,
              ihdr: [png.readUInt32BE(16), png.readUInt32BE(20)],
            },
          ]),
        ),
        satori: "0.16.0",
      },
      null,
      2,
    )}\n`,
  );

  console.log(
    `\n${findings.every((f) => f.ok) ? "ALL CHECKS GREEN" : "FAILURES PRESENT"} — artifacts in ${OUT_DIR}`,
  );
}

main().catch((error) => {
  console.error("harness crashed:", error);
  process.exit(1);
});
