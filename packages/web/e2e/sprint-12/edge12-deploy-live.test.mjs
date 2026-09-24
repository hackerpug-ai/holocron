// EDGE12-001 — the sprint-12 deploy-live lane (INFRA, production, fail-closed).
//
// Tier-1 e2e over REAL services. There is no local substitute and no mock:
//   - the literal https://docs.holocrnlib.com zone (AC-1's pre-deploy seal,
//     AC-3's credential-free share/unshare probe, AC-4's inherited cases,
//     AC-5's edge-cache samples);
//   - the Cloudflare account pinned in packages/web/wrangler.jsonc via
//     wrangler (AC-2's deployments list, AC-4's secret list).
//
// GATE — this lane touches production, so it is fail-closed on
// HOLO_DEPLOY_LIVE=1: without it every test THROWS the named error below,
// so a default `pnpm test` or CI run can neither touch production nor report
// a false green. AC-1 bonds to the write-once pre-deploy seal; that 404
// cannot be reproduced after the deploy it precedes.
//
// Run:  HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs

import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");
const WEB_PACKAGE_DIR = path.join(REPO_ROOT, "packages/web");
const EDGE_DIR = path.join(REPO_ROOT, ".tmp/EDGE12-001");

const GATE_MESSAGE =
  "set HOLO_DEPLOY_LIVE=1 to run this lane against production";
const ZONE = "https://docs.holocrnlib.com";
const ZONE_LINE = `zone: ${ZONE} (literal \u2014 no override exists)`;
const EXPECTED_SECRETS = [
  "BETTER_AUTH_SECRET",
  "CF_ACCESS_CLIENT_ID",
  "CF_ACCESS_CLIENT_SECRET",
  "HOLO_KEY_WEB",
];
const VERIFIER = path.join("packages/web/scripts/verify-auth-deployed.mjs");
const VERIFIER_ABS = path.join(REPO_ROOT, VERIFIER);
const GREEN_CASES = [
  "operator-redirect",
  "public-contract",
  "hostile-freeze",
  "signup-closed",
  "reading-column-boundary",
];
const VERSION_ID = /^[0-9a-f-]{36}$/;
const SEAL_PATH = path.join(EDGE_DIR, "red/share-procedures-deployed.json");
const RED_LOG = path.join(
  EDGE_DIR,
  "cycle-1/red/share-procedures-deployed.log",
);
const DEPLOY_PATH = path.join(EDGE_DIR, "deploy.json");
const PRE_DEPLOY_LIST = path.join(
  EDGE_DIR,
  "cycle-1/red/wrangler-deployments-pre-deploy.txt",
);
const PRE_DEPLOY_SNAPSHOT = path.join(
  EDGE_DIR,
  "cycle-1/red/deploy-previous-only.json",
);
const PUBLIC_CACHE = "public, max-age=60, s-maxage=60";
const CDN_CACHE = "max-age=60";
const SAMPLE_MARKS_S = [0, 3, 15, 65, 90];

function assertLiveGate() {
  if (process.env.HOLO_DEPLOY_LIVE !== "1") {
    throw new Error(GATE_MESSAGE);
  }
}

function readText(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function versionIds(text) {
  return [...text.matchAll(/Version\(s\):\s+\(100%\)\s+([0-9a-f-]{36})/g)].map(
    (match) => match[1],
  );
}

function unknownDeploymentCount(text) {
  return (text.match(/Source:\s+Unknown \(deployment\)/g) ?? []).length;
}

function gitNameOnly(args) {
  const out = execFileSync("git", ["diff", "--name-only", ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  return out
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function readingColumnBoundarySource(source) {
  const start = source.indexOf("async function caseReadingColumnBoundary()");
  if (start < 0) {
    throw new Error("caseReadingColumnBoundary is missing");
  }
  const end = source.indexOf(
    "// ---------------------------------------------------------------------------",
    start,
  );
  if (end < 0) {
    throw new Error("caseReadingColumnBoundary section end is missing");
  }
  return source.slice(start, end);
}

function runVerifier(caseName) {
  return spawnSync("node", [VERIFIER, "--case", caseName], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 120_000,
  });
}

function ageOf(header) {
  if (header === null || header === "") return null;
  const value = Number.parseInt(header, 10);
  if (!Number.isFinite(value)) {
    throw new Error(`unparseable age header "${header}"`);
  }
  return value;
}

/**
 * Cold fill on this zone omits cf-cache-status. The worker stamps
 * x-holocron-cache: MISS (proxy.ts). A literal cf-cache-status MISS is also
 * cold. A HIT is never cold.
 */
function isColdFill(sample) {
  return (
    sample.holo === "MISS" &&
    sample.cf !== "HIT" &&
    (sample.cf === null || sample.cf === "MISS")
  );
}

async function sampleDocument(url) {
  const res = await fetch(url, {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  await res.arrayBuffer();
  if (new URL(res.url).host !== "docs.holocrnlib.com") {
    throw new Error(
      `wrong zone: the response came from ${new URL(res.url).host}`,
    );
  }
  return {
    status: res.status,
    cf: res.headers.get("cf-cache-status"),
    age: ageOf(res.headers.get("age")),
    cc: res.headers.get("cache-control"),
    cdn: res.headers.get("cloudflare-cdn-cache-control"),
    holo: res.headers.get("x-holocron-cache"),
  };
}

test("AC-1 RED share-procedures-deployed sealed before deploy", () => {
  assertLiveGate();
  expect(fs.existsSync(SEAL_PATH)).toBe(true);
  expect(fs.existsSync(RED_LOG)).toBe(true);
  expect(fs.existsSync(DEPLOY_PATH)).toBe(true);

  const raw = readText(SEAL_PATH);
  expect(raw.length).toBeGreaterThan(0);
  expect(raw).not.toContain("share-procedures-deployed: PASS");
  const seal = JSON.parse(raw);
  expect(typeof seal.capturedAt).toBe("string");
  expect(Number.isNaN(Date.parse(seal.capturedAt))).toBe(false);
  expect(seal.zone).toBe(ZONE);
  expect(seal.verdict).toBe("share-procedures-deployed: FAIL");

  const share = seal.probes.find(
    (probe) =>
      probe.path === "/api/trpc/documents.share" && probe.cookie === "none",
  );
  const unshare = seal.probes.find(
    (probe) =>
      probe.path === "/api/trpc/documents.unshare" && probe.cookie === "none",
  );
  const byId = seal.probes.find(
    (probe) => probe.path === "/api/trpc/documents.byId",
  );
  expect(share).toBeDefined();
  expect(unshare).toBeDefined();
  expect(byId).toBeDefined();
  expect(share.status).toBe(404);
  expect(unshare.status).toBe(404);
  expect(share.message).toBe('No procedure found on path "documents.share"');
  expect(unshare.message).toBe(
    'No procedure found on path "documents.unshare"',
  );
  expect(share.body).toContain("No procedure found on path");
  expect(unshare.body).toContain("No procedure found on path");
  expect(share.jsonRpcCode).toBe(-32004);
  expect(unshare.jsonRpcCode).toBe(-32004);
  expect(byId.path).toBe("/api/trpc/documents.byId");
  expect(byId.status).toBe(401);
  expect((raw.match(/"status": 404/g) ?? []).length).toBe(2);

  const log = readText(RED_LOG);
  expect(log).toContain(ZONE_LINE);
  expect(log).toContain("share-procedures-deployed: FAIL");
  expect(log).not.toContain("share-procedures-deployed: PASS");
  const exitCode = log.match(/^exit-code: (\d+)$/m);
  expect(exitCode).not.toBeNull();
  expect(Number(exitCode[1])).not.toBe(0);

  const deploy = JSON.parse(readText(DEPLOY_PATH));
  expect(typeof deploy.deployedAt).toBe("string");
  expect(deploy.deployedAt.length).toBeGreaterThan(0);
  expect(Date.parse(seal.capturedAt)).toBeLessThan(
    Date.parse(deploy.deployedAt),
  );
}, 30_000);

test("AC-2 deploy records a distinct version and a read rollback target", () => {
  assertLiveGate();
  expect(fs.existsSync(DEPLOY_PATH)).toBe(true);
  expect(fs.existsSync(PRE_DEPLOY_LIST)).toBe(true);
  expect(fs.existsSync(PRE_DEPLOY_SNAPSHOT)).toBe(true);

  const deploy = JSON.parse(readText(DEPLOY_PATH));
  expect(Object.keys(deploy).sort()).toEqual(
    ["deployedAt", "previousWorkerVersionId", "workerVersionId"].sort(),
  );
  for (const key of [
    "previousWorkerVersionId",
    "workerVersionId",
    "deployedAt",
  ]) {
    expect(typeof deploy[key]).toBe("string");
    expect(deploy[key].length).toBeGreaterThan(0);
  }
  expect(deploy.previousWorkerVersionId).toMatch(VERSION_ID);
  expect(deploy.workerVersionId).toMatch(VERSION_ID);
  expect(deploy.workerVersionId).not.toBe(deploy.previousWorkerVersionId);
  expect(Number.isNaN(Date.parse(deploy.deployedAt))).toBe(false);

  const snapshot = JSON.parse(readText(PRE_DEPLOY_SNAPSHOT));
  expect(snapshot.previousWorkerVersionId).toBe(deploy.previousWorkerVersionId);
  expect(snapshot.workerVersionId).toBeUndefined();
  expect(snapshot.deployedAt).toBeUndefined();
  expect(Object.keys(snapshot)).toEqual(["previousWorkerVersionId"]);

  const preIds = versionIds(readText(PRE_DEPLOY_LIST));
  expect(preIds.length).toBeGreaterThan(0);
  expect(preIds[preIds.length - 1]).toBe(deploy.previousWorkerVersionId);

  const list = execFileSync("npx", ["wrangler", "deployments", "list"], {
    cwd: WEB_PACKAGE_DIR,
    encoding: "utf8",
    timeout: 120_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const ids = versionIds(list);
  expect(ids.length).toBeGreaterThan(0);
  expect(ids[ids.length - 1]).toBe(deploy.workerVersionId);
  const previousIndex = ids.lastIndexOf(deploy.previousWorkerVersionId);
  const workerIndex = ids.lastIndexOf(deploy.workerVersionId);
  expect(previousIndex).toBeGreaterThanOrEqual(0);
  expect(previousIndex).toBeLessThan(workerIndex);
  expect(unknownDeploymentCount(list)).toBe(
    unknownDeploymentCount(readText(PRE_DEPLOY_LIST)) + 1,
  );
  console.log(`newest live deployment: ${ids[ids.length - 1]}`);

  expect(gitNameOnly(["main", "--", "packages/web/wrangler.jsonc"])).toEqual(
    [],
  );
}, 120_000);

test("AC-3 GREEN share and unshare answer 401 on the deployed router", () => {
  assertLiveGate();
  const out = runVerifier("share-procedures-deployed");
  const text = `${out.stdout ?? ""}${out.stderr ?? ""}`;
  console.log(text);
  if (out.status !== 0) {
    throw new Error(
      `share-procedures-deployed exited ${out.status} against ${ZONE}\n${text}`,
    );
  }
  expect(text).toContain(ZONE_LINE);
  expect(text).toContain("share-procedures-deployed: PASS");
  expect(text).not.toContain("share-procedures-deployed: FAIL");
  expect(text).not.toContain("No procedure found on path");
  expect(text).not.toContain("status: 404");
  expect(text).not.toContain("status: 200");
  expect((text.match(/status: 401/g) ?? []).length).toBeGreaterThanOrEqual(5);
  expect(
    (text.match(/set-cookie count: 0/g) ?? []).length,
  ).toBeGreaterThanOrEqual(4);
  expect(text).toContain("cache-control: private, no-store");
  expect(text).not.toContain("location: http");
}, 120_000);

test("AC-4 inherited cases pass and the secret and config surface is unchanged", () => {
  assertLiveGate();
  for (const caseName of GREEN_CASES) {
    const out = runVerifier(caseName);
    const text = `${out.stdout ?? ""}${out.stderr ?? ""}`;
    console.log(
      `${caseName}: exit ${out.status} — ${(out.stdout ?? "").trim().split("\n").pop()}`,
    );
    if (out.status !== 0) {
      throw new Error(
        `${caseName} exited ${out.status} against ${ZONE}\n${text}`,
      );
    }
    expect(text).toContain(`${caseName}: PASS`);
    expect(text).not.toContain(`${caseName}: FAIL`);
  }

  const list = execFileSync("npx", ["wrangler", "secret", "list"], {
    cwd: WEB_PACKAGE_DIR,
    encoding: "utf8",
    timeout: 60_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const firstBracket = list.indexOf("[");
  expect(firstBracket).toBeGreaterThanOrEqual(0);
  const parsed = JSON.parse(list.slice(firstBracket));
  const names = parsed
    .map((entry) => (typeof entry === "string" ? entry : (entry?.name ?? "")))
    .filter(Boolean)
    .sort();
  console.log(`secret names: ${names.join(", ")}`);
  expect(names).toEqual([...EXPECTED_SECRETS].sort());
  expect(names).not.toContain("AUTH_ALLOW_BOOTSTRAP");

  const prohibited = [
    "packages/web/wrangler.jsonc",
    "packages/web/migrations",
    "packages/platform",
  ];
  expect(gitNameOnly(["main", "--", ...prohibited])).toEqual([]);
  expect(gitNameOnly(["--cached", "--", ...prohibited])).toEqual([]);
  expect(gitNameOnly(["--", ...prohibited])).toEqual([]);

  const mainSource = execFileSync(
    "git",
    ["show", "main:packages/web/scripts/verify-auth-deployed.mjs"],
    { cwd: REPO_ROOT, encoding: "utf8" },
  );
  expect(readingColumnBoundarySource(readText(VERIFIER_ABS))).toBe(
    readingColumnBoundarySource(mainSource),
  );
}, 300_000);

test("AC-5 the 60 second edge bound measured on a never-minted token", async () => {
  assertLiveGate();
  const token = `mcp-${crypto.randomUUID()}`;
  const url = `${ZONE}/d/${token}`;
  console.log(`never-minted token: ${token}`);
  const started = Date.now();
  const samples = [];
  for (const mark of SAMPLE_MARKS_S) {
    const wait = mark * 1000 - (Date.now() - started);
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    const sample = await sampleDocument(url);
    const recorded = { t: mark, ...sample };
    samples.push(recorded);
    console.log(`t+${mark} ${JSON.stringify(recorded)}`);
  }

  for (const sample of samples) {
    expect(sample.cc).toBe(PUBLIC_CACHE);
    expect(sample.cdn).toBe(CDN_CACHE);
    expect(sample.holo).toBeTruthy();
    if (sample.age !== null) {
      expect(sample.age).toBeLessThanOrEqual(60);
    }
  }

  const [t0, t3, t15, t65, t90] = samples;
  expect(isColdFill(t0)).toBe(true);
  expect(t0.cf).not.toBe("HIT");
  expect(t3.cf).toBe("HIT");
  expect(t15.cf).toBe("HIT");
  expect(t3.age).not.toBeNull();
  expect(t15.age).not.toBeNull();
  expect(t15.age).toBeGreaterThanOrEqual(t3.age);
  expect(t15.age).toBeGreaterThanOrEqual(10);
  expect(isColdFill(t65)).toBe(true);
  expect(t65.cf).not.toBe("HIT");
  expect(t90.cf).toBe("HIT");
  expect(t90.age).not.toBeNull();
  expect(t90.age).toBeLessThan(30);
  expect(t90.holo).toBeTruthy();
}, 180_000);

test("AC-6 the ungated lane throws and never touches production", () => {
  assertLiveGate();
  const source = readText(fileURLToPath(import.meta.url));
  const skipCall = ["test", "skip"].join(".");
  const itSkipCall = ["it", "skip"].join(".");
  const todoCall = `.${"todo"}`;
  expect(source.includes(skipCall)).toBe(false);
  expect(source.includes(itSkipCall)).toBe(false);
  expect(source.includes(todoCall)).toBe(false);

  const env = { ...process.env };
  delete env.HOLO_DEPLOY_LIVE;
  const child = spawnSync(
    "bun",
    ["test", "packages/web/e2e/sprint-12/edge12-deploy-live.test.mjs"],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      env,
      timeout: 60_000,
    },
  );
  const output = `${child.stdout ?? ""}${child.stderr ?? ""}`;
  console.log(output);
  expect(child.status).not.toBe(0);
  const messages =
    output.match(
      /set HOLO_DEPLOY_LIVE=1 to run this lane against production/g,
    ) ?? [];
  expect(messages.length).toBe(6);
  expect(output).toContain("0 pass");
  expect(output).toContain("6 fail");
  expect(output).not.toContain("(skip)");
  expect(output).not.toContain("(todo)");
  expect(output).not.toContain(ZONE_LINE);
  expect(output).not.toContain("share-procedures-deployed: PASS");
  expect(output.length).toBeGreaterThan(0);
}, 90_000);
