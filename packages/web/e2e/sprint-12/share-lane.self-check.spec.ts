/*
 * E2E12-001 — sprint-12 lane self-check.
 *
 * Proves the fail-closed share world reader against the held Postgres
 * cluster, the share-affordance census's refusal on a route with no share
 * surface, the E2E_SHARE_GATED chromium-only collection, and the additive
 * operator surface-policy amendment.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

import { collectShareAffordanceCensus } from "../fixtures/share-affordance-census";
import { signIn } from "../sprint-10/library-world";
import {
  CANONICAL_SHARE_PATH_RE,
  CANONICAL_SHARE_URL_RE,
  canonicalShareUrl,
  DOC_7,
  DOC_12,
  DOC_19,
  databaseUrl,
  FLOW_ARTIFACT_CORE,
  FLOW_ARTIFACT_EDGE,
  FLOW_ID_CORE,
  FLOW_ID_EDGE,
  FLOW_PNG_CORE,
  FLOW_PNG_EDGE,
  FLOW_RED_PROOF_CORE,
  FLOW_RED_PROOF_EDGE,
  psqlRows,
  readShareToken,
  readShareWorld,
} from "./share-world";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);
const POLICY_PATH = path.join(
  REPO_ROOT,
  ".spec/e2e-policy/operator-shell-surface.json",
);
const PRE_AMENDMENT_PATH = path.join(
  REPO_ROOT,
  ".tmp/E2E12-001/red/operator-shell-surface.pre-amendment.json",
);
const CONFIG_PATH = path.join(REPO_ROOT, "packages/web/playwright.config.ts");
const SPEC_PATH = path.join(
  REPO_ROOT,
  "packages/web/e2e/sprint-12/share-lane.self-check.spec.ts",
);
const CHECKER_PATH = path.join(
  homedir(),
  "Projects/brain/tools/e2e-surface/e2e_surface_check.py",
);
const PLAYWRIGHT_BIN = path.join(REPO_ROOT, "node_modules/.bin/playwright");
const WEBKIT_IGNORE =
  '[...gatedIgnore, "**/sprint-11/*.spec.ts", "**/sprint-12/*.spec.ts"]';

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 120_000 });

type SurfacePolicy = {
  require_product_target_any: string[];
  banned_patterns: string[];
};

function databaseUrlWithName(value: string, name: string): string {
  const parsed = new URL(value);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

function psqlExec(url: string, sqlText: string): void {
  const probe = spawnSync(
    "psql",
    [url, "-v", "ON_ERROR_STOP=1", "-c", sqlText],
    { encoding: "utf8", timeout: 20_000 },
  );
  if (probe.status !== 0 || probe.error) {
    const detail = (probe.stderr || probe.stdout || probe.error?.message || "")
      .trim()
      .slice(0, 400);
    throw new Error(`psql exit ${probe.status}: ${detail}`);
  }
}

function listedTitles(stdout: string): string[] {
  const titles: string[] = [];
  for (const line of stdout.split("\n")) {
    if (!line.includes("›")) continue;
    const title = line.split("›").at(-1)?.trim() ?? "";
    if (title.length > 0) titles.push(title);
  }
  return titles;
}

function listSprint12(options: {
  gated: boolean;
  project?: "chromium" | "webkit";
}): ReturnType<typeof spawnSync> {
  const env = { ...process.env };
  if (options.gated) {
    env.E2E_SHARE_GATED = "1";
  } else {
    delete env.E2E_SHARE_GATED;
  }
  const args = [
    "test",
    "packages/web/e2e/sprint-12/share-lane.self-check.spec.ts",
    "--list",
  ];
  if (options.project) {
    args.push("--project", options.project);
  }
  return spawnSync(PLAYWRIGHT_BIN, args, {
    cwd: path.join(REPO_ROOT, "packages", "web"),
    env,
    encoding: "utf8",
    timeout: 60_000,
  });
}

function runChecker(policyPath: string): ReturnType<typeof spawnSync> {
  return spawnSync(
    "python3",
    [
      CHECKER_PATH,
      "--test",
      "packages/web/e2e/sprint-12/share-lane.self-check.spec.ts",
      "--policy",
      policyPath,
      "--governed",
    ],
    { cwd: REPO_ROOT, encoding: "utf8", timeout: 30_000 },
  );
}

function text(value: string | Uint8Array | null | undefined): string {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return Buffer.from(value).toString("utf8");
}

function processOutput(result: ReturnType<typeof spawnSync>): string {
  return `${text(result.stdout)}\n${text(result.stderr)}`;
}

async function expectNoShareSurface(
  page: Page,
  route: "/library" | "/chats",
): Promise<void> {
  const surfaceCount = await page.evaluate(
    () => document.querySelectorAll("[data-share-surface]").length,
  );
  expect(
    surfaceCount,
    `no [data-share-url] and no [data-share-affordance] under [data-share-surface] on ${route}`,
  ).toBe(0);
  let returned: unknown = "not-evaluated";
  let message = "";
  try {
    returned = await page.evaluate(collectShareAffordanceCensus);
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  expect(returned, `${route} must not return a census`).toBe("not-evaluated");
  expect(message).toContain("[data-share-surface]");
  expect(message).toContain("fail-closed");
  expect(message).toContain(route);
  console.log(`E2E12-001 AC-2 ${route} rejection: ${message}`);
}

test("E2E12-001 AC-1 the world reader computes the default world from real Postgres and throws on anything else", () => {
  const held = process.env.DATABASE_URL;
  if (!held) {
    throw new Error(
      "DATABASE_URL is unset — readShareWorld reads the held cluster over it (fail-closed)",
    );
  }
  const heldUrl = new URL(databaseUrl());
  expect(heldUrl.pathname).toBe("/holocron_nonprod");
  expect(heldUrl.port).toBe("55412");

  const world = readShareWorld();
  const documents = Number(
    psqlRows(held, "SELECT count(*) FROM documents")[0]?.[0],
  );
  const assets = Number(
    psqlRows(held, "SELECT count(*) FROM document_assets")[0]?.[0],
  );
  console.log(`E2E12-001 AC-1 world ${JSON.stringify(world)}`);
  expect(world.totalDocuments).toBe(documents);
  expect(world.totalDocumentAssets).toBe(assets);
  expect(world.totalDocuments).toBe(19);
  expect(world.totalDocumentAssets).toBe(6);
  expect(world.doc7ImageNodes).toBe(3);
  expect(world.doc7ImageNodes).not.toBe(5);
  expect(world.doc7Token).toBe("share-e2e-legacy");
  expect(world.doc12Token).toBe("share-e2e-figures");
  expect(world.doc19Token).toBe("share-e2e-revoked");
  expect(readShareToken(DOC_7)).toBe(world.doc7Token);
  expect(readShareToken(DOC_12)).toBe(world.doc12Token);
  expect(readShareToken(DOC_19)).toBe(world.doc19Token);
  expect(CANONICAL_SHARE_PATH_RE.test(`/d/${world.doc7Token}`)).toBe(false);
  const minted = "mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6";
  expect(canonicalShareUrl(minted)).toBe(
    "https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6",
  );
  expect(CANONICAL_SHARE_URL_RE.test(canonicalShareUrl(minted))).toBe(true);
  expect(FLOW_ID_CORE).toBe(
    "UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page",
  );
  expect(FLOW_ID_EDGE).toBe(
    "UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable",
  );
  expect(
    FLOW_ARTIFACT_CORE.endsWith(
      "UC-SHARE-01-publish-copy-and-see-the-recipient-s-actual-page.json",
    ),
  ).toBe(true);
  expect(
    FLOW_RED_PROOF_CORE.endsWith(
      "UC-SHARE-01-publish-copy-and-see-the-recipient-s-actual-page.red.log",
    ),
  ).toBe(true);
  expect(
    FLOW_PNG_CORE.endsWith(
      "UC-SHARE-01-publish-copy-and-see-the-recipient-s-actual-page.png",
    ),
  ).toBe(true);
  expect(
    FLOW_ARTIFACT_EDGE.endsWith(
      "UC-SHARE-01-one-document-one-link-and-nothing-else-is-shareable.json",
    ),
  ).toBe(true);
  expect(
    FLOW_RED_PROOF_EDGE.endsWith(
      "UC-SHARE-01-one-document-one-link-and-nothing-else-is-shareable.red.log",
    ),
  ).toBe(true);
  expect(
    FLOW_PNG_EDGE.endsWith(
      "UC-SHARE-01-one-document-one-link-and-nothing-else-is-shareable.png",
    ),
  ).toBe(true);

  const emptyName = `e2e12_001_empty_${process.pid}_${Date.now()}`;
  let created = false;
  try {
    psqlExec(held, `CREATE DATABASE ${emptyName}`);
    created = true;
    psqlExec(
      databaseUrlWithName(held, emptyName),
      "CREATE TABLE documents (id uuid, content text, share_token text, is_public boolean); CREATE TABLE document_assets (document_id text, file_object_id text);",
    );
    const observedEmpty = Number(
      psqlRows(
        databaseUrlWithName(held, emptyName),
        "SELECT count(*) FROM documents",
      )[0]?.[0],
    );
    expect(observedEmpty).toBe(0);
    process.env.DATABASE_URL = databaseUrlWithName(held, emptyName);
    let thrown: Error | undefined;
    let returned: unknown = "not-evaluated";
    try {
      returned = readShareWorld();
    } catch (error) {
      thrown = error instanceof Error ? error : new Error(String(error));
    }
    expect(returned, "an empty world must not return a census of zeros").toBe(
      "not-evaluated",
    );
    expect(thrown, "empty world must throw").toBeTruthy();
    expect(thrown?.message).toContain("E2E_SEED_MODE=full");
    expect(thrown?.message).toContain("observed document count = 0");
    console.log(`E2E12-001 AC-1 empty rejection: ${thrown?.message}`);
  } finally {
    process.env.DATABASE_URL = held;
    if (created) {
      psqlExec(held, `DROP DATABASE ${emptyName}`);
    }
  }
});

test("E2E12-001 AC-2 the share-affordance census throws rather than reporting a clean zero on a route with no share surface", async ({
  page,
}) => {
  await page.goto("/sign-in");
  await signIn(page);
  await page.goto("/library");
  await expectNoShareSurface(page, "/library");
  await page.goto("/chats");
  await expectNoShareSurface(page, "/chats");
});

test("E2E12-001 AC-3 E2E_SHARE_GATED releases sprint-12 in chromium only and a default collection collects none of it", () => {
  const specSource = readFileSync(SPEC_PATH, "utf8");
  const skipCall = ["test", "skip("].join(".");
  expect(specSource.includes(skipCall)).toBe(false);

  const ungated = listSprint12({ gated: false });
  const ungatedOut = processOutput(ungated);
  console.log(`E2E12-001 AC-3 ungated status=${ungated.status}\n${ungatedOut}`);
  expect(
    text(ungated.stdout).trim().length,
    "empty stdout is not a pass",
  ).toBeGreaterThan(0);
  expect(ungatedOut).toContain("No tests found");
  expect(ungated.status).not.toBe(0);

  const chromium = listSprint12({ gated: true, project: "chromium" });
  const chromiumOut = text(chromium.stdout);
  console.log(
    `E2E12-001 AC-3 chromium status=${chromium.status}\n${processOutput(chromium)}`,
  );
  expect(
    chromiumOut.trim().length,
    "empty stdout is not a pass",
  ).toBeGreaterThan(0);
  expect(chromium.status).toBe(0);
  const titles = listedTitles(chromiumOut);
  expect(titles).toHaveLength(4);
  for (const title of titles) {
    expect(title.startsWith("E2E12-001 AC-")).toBe(true);
  }
  expect(chromiumOut).toContain("Total: 4 tests");

  const webkit = listSprint12({ gated: true, project: "webkit" });
  const webkitOut = processOutput(webkit);
  console.log(`E2E12-001 AC-3 webkit status=${webkit.status}\n${webkitOut}`);
  expect(
    text(webkit.stdout).trim().length,
    "empty stdout is not a pass",
  ).toBeGreaterThan(0);
  expect(webkitOut).toContain("No tests found");
  expect(webkit.status).not.toBe(0);

  const configSource = readFileSync(CONFIG_PATH, "utf8");
  const hits = configSource.split(WEBKIT_IGNORE).length - 1;
  expect(hits).toBe(1);
});

test("E2E12-001 AC-4 the surface-policy amendment is additive and load-bearing", () => {
  const amended = runChecker(POLICY_PATH);
  const amendedOut = processOutput(amended);
  console.log(`E2E12-001 AC-4 amended status=${amended.status}\n${amendedOut}`);
  expect(
    amendedOut.trim().length,
    "empty checker output is not a pass",
  ).toBeGreaterThan(0);
  expect(amended.status, amendedOut).toBe(0);

  const previous = runChecker(PRE_AMENDMENT_PATH);
  const previousOut = processOutput(previous);
  console.log(
    `E2E12-001 AC-4 pre-amendment status=${previous.status}\n${previousOut}`,
  );
  expect(
    previousOut.trim().length,
    "empty checker output is not a pass",
  ).toBeGreaterThan(0);
  expect(previous.status).toBe(1);
  expect(previousOut).toContain("PRODUCT_TARGET_MISSING");

  const amendedPolicy = JSON.parse(
    readFileSync(POLICY_PATH, "utf8"),
  ) as SurfacePolicy;
  const prePolicy = JSON.parse(
    readFileSync(PRE_AMENDMENT_PATH, "utf8"),
  ) as SurfacePolicy;
  expect(prePolicy.require_product_target_any).toHaveLength(9);
  expect(amendedPolicy.require_product_target_any).toHaveLength(12);
  expect(amendedPolicy.require_product_target_any.slice(0, 9)).toEqual(
    prePolicy.require_product_target_any,
  );
  expect(amendedPolicy.require_product_target_any.slice(9)).toEqual([
    "\\[data-share-url\\]",
    "\\[data-share-surface\\]",
    "\\[data-share-affordance\\]",
  ]);
  expect(amendedPolicy.banned_patterns).toHaveLength(17);
  expect(amendedPolicy.banned_patterns).toEqual(prePolicy.banned_patterns);
  expect(amendedPolicy.banned_patterns).toContain(String.raw`test\.skip\(`);
  expect(amendedPolicy.banned_patterns).toContain(
    String.raw`INSERT\s+INTO\s+documents`,
  );
  expect(POLICY_PATH).not.toBe(PRE_AMENDMENT_PATH);
});
