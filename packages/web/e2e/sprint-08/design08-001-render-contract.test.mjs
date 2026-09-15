// DESIGN08-001 — the device-state render contract checks.
//
// Verification surface: the REAL Storybook 10 vite production build over the
// REAL components (`cd packages/web && pnpm sandbox:capture`, the fixture's
// cli seed step) plus real source-tree greps over the real component tree.
// No injected DOM, no mocks: every assertion below reads the built bundles
// in packages/web/storybook-static or the production source files.
//
// Seed before running (the fixture's `storybook_states` seed_method: cli):
//
//   cd packages/web && pnpm sandbox:capture
//
// TC-1 refuses a stale artifact — storybook-static/index.json must be newer
// than every in-scope component source file, so a green TC-1 proves a
// capture ran over the current source.
//
// KNOWN TOOLCHAIN CAVEAT (pre-existing at HEAD, outside this task's write
// scope): with packages/web/vite.config.ts present, the vinext + cloudflare
// RSC environment chain crashes storybook's client-only build
// (@vitejs/plugin-rsc assets-manifest: `Object.values(undefined)` — no `rsc`
// bundle is ever produced in a storybook build). See
// .tmp/DESIGN08-001/cycle-1/red/01-sandbox-capture-verbatim-FAIL.log. The
// out-of-scope fix is a `.storybook/main.ts` `viteFinal` (or builder
// `viteConfigPath`) that keeps the RSC chain out of storybook's build.

import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const WEB_ROOT = path.resolve(import.meta.dir, "../..");
const REPO_ROOT = path.resolve(WEB_ROOT, "../..");
const STORYBOOK_STATIC = path.join(WEB_ROOT, "storybook-static");
const INDEX_JSON = path.join(STORYBOOK_STATIC, "index.json");
const COMPONENTS_DIR = path.join(WEB_ROOT, "components");
const APP_DIR = path.join(WEB_ROOT, "app");
const COPY_MODULE = path.join(WEB_ROOT, "lib", "device-status-copy.ts");
const BANNER = path.join(
  COMPONENTS_DIR,
  "molecules/DeviceUnreachableBanner.tsx",
);
const EMPTY_STATE = path.join(COMPONENTS_DIR, "molecules/EmptyState.tsx");
const INDICATOR = path.join(COMPONENTS_DIR, "DeviceStatusIndicator.tsx");

const IN_SCOPE_SOURCES = [
  BANNER,
  path.join(COMPONENTS_DIR, "molecules/DeviceUnreachableBanner.stories.tsx"),
  EMPTY_STATE,
  path.join(COMPONENTS_DIR, "molecules/EmptyState.stories.tsx"),
  INDICATOR,
  path.join(COMPONENTS_DIR, "DeviceStatusIndicator.stories.tsx"),
  path.join(COMPONENTS_DIR, "screens/LibraryScreen.tsx"),
  path.join(COMPONENTS_DIR, "screens/LibraryScreen.stories.tsx"),
  path.join(COMPONENTS_DIR, "screens/ChatsScreen.tsx"),
  path.join(COMPONENTS_DIR, "screens/ChatsScreen.stories.tsx"),
  COPY_MODULE,
];

/** grep -rn -F over a directory tree: every matching [file, line] pair. */
function grepTree(dir, needle, include = undefined) {
  const hits = [];
  const walk = (entry) => {
    for (const name of fs.readdirSync(entry)) {
      const full = path.join(entry, name);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        walk(full);
        continue;
      }
      if (include && !name.endsWith(include)) continue;
      for (const [i, line] of fs
        .readFileSync(full, "utf8")
        .split("\n")
        .entries()) {
        if (line.includes(needle))
          hits.push([path.relative(WEB_ROOT, full), i + 1]);
      }
    }
  };
  walk(dir);
  return hits;
}

function readBundleTree(needle) {
  return grepTree(STORYBOOK_STATIC, needle);
}

describe("DESIGN08-001 TC-1 — capture indexes the 5 pinned story ids", () => {
  it("storybook-static/index.json exists and is newer than every in-scope source", () => {
    expect(fs.existsSync(INDEX_JSON)).toBe(true);
    const artifactMtime = fs.statSync(INDEX_JSON).mtimeMs;
    const stale = IN_SCOPE_SOURCES.filter(
      (file) => fs.statSync(file).mtimeMs > artifactMtime,
    );
    expect(stale).toEqual([]);
  });

  it("index.json contains the 4 banner state-stories and the unauthorized indicator story", () => {
    const entries = Object.keys(
      JSON.parse(fs.readFileSync(INDEX_JSON, "utf8")).entries,
    );
    const needed = [
      "molecules-deviceunreachablebanner--asleep-library",
      "molecules-deviceunreachablebanner--asleep-chats",
      "molecules-deviceunreachablebanner--unauthorized-library",
      "molecules-deviceunreachablebanner--unauthorized-chats",
      "components-devicestatusindicator--unauthorized",
    ];
    expect(needed.filter((id) => !entries.includes(id))).toEqual([]);
  });
});

describe("DESIGN08-001 TC-2 — built bundles carry the asleep two-tier copy + retry testid", () => {
  it("a built bundle carries the asleep primary, muted tier, and device-retry literal", () => {
    expect(
      readBundleTree("your holocron is asleep").length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      readBundleTree("Everything here needs the device. Nothing has been lost.")
        .length,
    ).toBeGreaterThanOrEqual(1);
    expect(readBundleTree("device-retry").length).toBeGreaterThanOrEqual(1);
  });

  it("the banner source carries the governed root testid with state/variant data attributes", () => {
    const src = fs.readFileSync(BANNER, "utf8");
    expect(src.includes('data-testid="device-unreachable-banner"')).toBe(true);
    expect(src.includes("data-state={status}")).toBe(true);
    expect(src.includes("data-variant={variant}")).toBe(true);
  });
});

describe("DESIGN08-001 TC-3 — unauthorized copy ships; the Retry branch is asleep-only", () => {
  it("a built bundle carries the unauthorized primary, muted tier, and device-sign-in literal", () => {
    expect(
      readBundleTree("your holocron is asking you to sign in again").length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      readBundleTree("refused this browser's credentials").length,
    ).toBeGreaterThanOrEqual(1);
    expect(readBundleTree("device-sign-in").length).toBeGreaterThanOrEqual(1);
  });

  it("Retry renders only in the asleep branch; the unauthorized branch navigates to /sign-in", () => {
    const src = fs.readFileSync(BANNER, "utf8");
    const asleepStart = src.indexOf('status === "asleep" ?');
    const elseStart = src.indexOf(") : (", asleepStart);
    expect(asleepStart).toBeGreaterThan(-1);
    expect(elseStart).toBeGreaterThan(asleepStart);
    const asleepBranch = src.slice(asleepStart, elseStart);
    const unauthorizedBranch = src.slice(elseStart);
    expect(asleepBranch.includes("device-retry")).toBe(true);
    expect(asleepBranch.includes("device-sign-in")).toBe(false);
    expect(unauthorizedBranch.includes("device-sign-in")).toBe(true);
    expect(unauthorizedBranch.includes("device-retry")).toBe(false);
    expect(unauthorizedBranch.includes('href="/sign-in"')).toBe(true);
  });
});

describe("DESIGN08-001 TC-4 — the device-state copy has exactly one definition site", () => {
  it("zero hardcoded asleep literals remain under components/ and app/", () => {
    expect(grepTree(COMPONENTS_DIR, "your holocron is asleep")).toEqual([]);
    expect(grepTree(APP_DIR, "your holocron is asleep")).toEqual([]);
  });

  it("the copy module defines the asleep primary and muted tier exactly once each", () => {
    const lines = fs.readFileSync(COPY_MODULE, "utf8").split("\n");
    expect(
      lines.filter((l) => l.includes("your holocron is asleep")).length,
    ).toBe(1);
    expect(
      lines.filter((l) =>
        l.includes("Everything here needs the device. Nothing has been lost."),
      ).length,
    ).toBe(1);
  });

  it("exactly the banner and EmptyState import from @/lib/device-status-copy", () => {
    const importers = [
      ...new Set(
        [
          ...grepTree(COMPONENTS_DIR, "device-status-copy"),
          ...grepTree(APP_DIR, "device-status-copy"),
        ].map(([file]) => file),
      ),
    ].sort();
    expect(importers).toEqual([
      "components/molecules/DeviceUnreachableBanner.tsx",
      "components/molecules/EmptyState.tsx",
    ]);
  });
});

describe("DESIGN08-001 TC-5 — empty-archive keeps its literal, testid shape, and action gate", () => {
  it("The archive is empty has exactly one source site (EmptyState.tsx)", () => {
    const hits = [
      ...grepTree(COMPONENTS_DIR, "The archive is empty", ".tsx"),
      ...grepTree(APP_DIR, "The archive is empty", ".tsx"),
    ];
    expect(hits).toEqual([
      ["components/molecules/EmptyState.tsx", expect.any(Number)],
    ]);
  });

  it("the root testid follows empty-state-{variant} and the action gate still requires onAction", () => {
    const src = fs.readFileSync(EMPTY_STATE, "utf8");
    expect(src.includes(`empty-state-\${variant}`)).toBe(true);
    expect(src.includes("data-variant={variant}")).toBe(true);
    expect(src.includes("actionLabel && onAction")).toBe(true);
  });

  it("the empty-state- prefix ships in a built bundle", () => {
    expect(readBundleTree("empty-state-").length).toBeGreaterThanOrEqual(1);
  });
});

describe("DESIGN08-001 TC-6 — web-scoped typecheck and lint are clean", () => {
  it("pnpm --filter @holocron/web run typecheck exits 0 (the widened union compiles)", () => {
    const run = spawnSync(
      "pnpm",
      ["--filter", "@holocron/web", "run", "typecheck"],
      {
        cwd: REPO_ROOT,
        encoding: "utf8",
        timeout: 240_000,
      },
    );
    expect(run.status).toBe(0);
  });

  it("biome check over the task's in-scope files exits 0", () => {
    // NOTE: the package-wide `pnpm --filter @holocron/web run lint` fails at
    // HEAD on 13 pre-existing findings in files OUTSIDE this task's write
    // scope (scripts/*.mjs, e2e/sprint-04|06 landed evidence tests,
    // components/ui primitives, and styles/tokens.css — a CONSTITUTION
    // file). None of the 13 touch this task's files; the in-scope set must
    // stay clean, and that is what this leg asserts.
    const biome = path.join(REPO_ROOT, "node_modules/.bin/biome");
    const run = spawnSync(biome, ["check", ...IN_SCOPE_SOURCES], {
      cwd: path.join(REPO_ROOT, "packages/web"),
      encoding: "utf8",
      timeout: 240_000,
    });
    expect(run.status).toBe(0);
  });
});
