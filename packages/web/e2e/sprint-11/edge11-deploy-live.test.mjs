// EDGE11-001 — the sprint-11 deploy-live lane (INFRA, production, fail-closed).
//
// Tier-1 e2e over REAL services — there is no local substitute and no mock:
//   - the real Cloudflare Access application fronting origin-docs.holocrnlib.com
//     over the live cloudflared tunnel (AC-1's gate-step-58 curl pair, both
//     requests inside ONE subshell so an env-unset false-refusal cannot pass);
//   - the real docs.holocrnlib.com zone served by the deployed holocron-web
//     Worker (AC-4 runs every verify-auth-deployed.mjs case against it);
//   - the real Cloudflare account pinned in packages/web/wrangler.jsonc via
//     wrangler (AC-3's deployments delta, AC-5's unchanged secret set).
//
// GATE — this lane touches production, so it is fail-closed on
// HOLO_DEPLOY_LIVE=1: without it every test THROWS the named error below
// (never test.skip), so a default `pnpm test`/CI run can neither touch
// production nor report a false green. AC-2 is the pre-deploy RED seal: the
// reading-column-boundary case ran against the live pre-deploy zone and
// failed; its verbatim stdout/stderr is frozen at
// .tmp/EDGE11-001/red/reading-column-boundary.log and this lane bonds to that
// artifact (a RED run can never be reproduced after the deploy it precedes).
//
// Run:  HOLO_DEPLOY_LIVE=1 bun test packages/web/e2e/sprint-11/edge11-deploy-live.test.mjs

import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");
const WEB_PACKAGE_DIR = path.join(REPO_ROOT, "packages/web");
const EDGE_DIR = path.join(REPO_ROOT, ".tmp/EDGE11-001");

const GATE_MESSAGE =
  "set HOLO_DEPLOY_LIVE=1 to run this lane against production";
const ZONE = "https://docs.holocrnlib.com";
const ASSET_URL =
  "https://origin-docs.holocrnlib.com/api/documents/00000000-0000-4000-8000-000000000000/assets/00000000-0000-4000-8000-000000000000";
const EXPECTED_ACCESS_PAIR = ["401 application/json", "403 text/html"];
const EXPECTED_SECRETS = [
  "BETTER_AUTH_SECRET",
  "CF_ACCESS_CLIENT_ID",
  "CF_ACCESS_CLIENT_SECRET",
  "HOLO_KEY_WEB",
];
const VERIFIER = path.join("packages/web/scripts/verify-auth-deployed.mjs");
const GREEN_CASES = [
  "operator-redirect",
  "public-contract",
  "hostile-freeze",
  "signup-closed",
  "reading-column-boundary",
];

function assertLiveGate() {
  if (process.env.HOLO_DEPLOY_LIVE !== "1") {
    throw new Error(GATE_MESSAGE);
  }
}

/**
 * The checkout .env carrying the CF Access pair (gate step 58's "this
 * checkout's .env"). A worktree ships without untracked files, so the
 * worktree-local .env wins when present and the PRIMARY checkout's .env (the
 * git common dir's owner) is the fallback.
 */
function checkoutEnvFile() {
  const local = path.join(REPO_ROOT, ".env");
  if (fs.existsSync(local)) return local;
  const commonDir = execFileSync(
    "git",
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { cwd: REPO_ROOT, encoding: "utf8" },
  ).trim();
  return path.join(path.resolve(commonDir, ".."), ".env");
}

/** The literal gate-step-58 subshell: source .env, then BOTH curls in it. */
function runAccessCurlPair() {
  const envFile = checkoutEnvFile();
  if (!fs.existsSync(envFile)) {
    throw new Error(
      `the checkout .env carrying the CF Access pair was not found (looked for ${envFile})`,
    );
  }
  const script = [
    "set -a",
    `. '${envFile}'`,
    "set +a",
    `curl -s -o /dev/null -w '%{http_code} %{content_type}\\n' -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" ${ASSET_URL}`,
    `curl -s -o /dev/null -w '%{http_code} %{content_type}\\n' ${ASSET_URL}`,
  ].join("\n");
  const out = spawnSync("/bin/zsh", ["-c", script], {
    encoding: "utf8",
    timeout: 60_000,
  });
  if (out.error) {
    throw new Error(`the gate-step-58 subshell failed — ${out.error.message}`);
  }
  const lines = out.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length !== 2) {
    throw new Error(
      `expected exactly two curl status lines from the subshell, got: ${JSON.stringify(lines)}`,
    );
  }
  return lines;
}

function writeBlockedAccess(observed) {
  fs.mkdirSync(EDGE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(EDGE_DIR, "blocked-access.json"),
    `${JSON.stringify(
      {
        haltedAt: new Date().toISOString(),
        path: ASSET_URL,
        expected: EXPECTED_ACCESS_PAIR,
        observed,
        verdict:
          "the Worker's asset hop cannot be proven to reach the device through the Access front on this path — the deploy does not proceed",
        diagnosisLogs: ".tmp/EDGE11-001/cycle-1/red/ac1-*.log",
      },
      null,
      2,
    )}\n`,
  );
}

test("AC-1 Access admits the service token on the device asset path", () => {
  assertLiveGate();
  const lines = runAccessCurlPair();
  console.log(`credentialed: ${lines[0]}`);
  console.log(`anonymous:    ${lines[1]}`);

  // curl prints "%{http_code} %{content_type}"; an empty content type (the
  // tunnel's bare status-only 404) leaves just the three digits after trim —
  // the status is always the line's leading number, read live, never assumed.
  const statusOf = (line) => /^\d{3}/.exec(line)?.[0] ?? null;
  const credStatus = statusOf(lines[0]);
  const anonStatus = statusOf(lines[1]);
  if (credStatus === null || anonStatus === null) {
    throw new Error(
      `unparseable curl status lines from the subshell: ${JSON.stringify(lines)}`,
    );
  }
  if (credStatus !== "401") {
    // The task's halt contract: a credentialed request that is refused (403)
    // or that never reaches the device's key gate (any other status) halts
    // the task and records the observed pair BEFORE any deploy.
    writeBlockedAccess(lines);
    throw new Error(
      `the credentialed request against ${ASSET_URL} answered "${lines[0]}" — ` +
        `expected ${EXPECTED_ACCESS_PAIR[0]}. Access admission on the device ` +
        "asset path is unproven, so the deploy does not proceed; the observed " +
        "pair is written to .tmp/EDGE11-001/blocked-access.json",
    );
  }
  expect(lines[0].includes("application/json")).toBe(true);
  expect(anonStatus).toBe("403");
  expect(lines[1].includes("text/html")).toBe(true);
  expect(credStatus).not.toBe("200");
  expect(anonStatus).not.toBe("200");
}, 60_000);

test("AC-2 RED reading-column-boundary before deploy", () => {
  assertLiveGate();
  // The RED seal is the verbatim capture of the case's live run against the
  // PRE-DEPLOY zone. It can never be re-produced after the deploy it
  // precedes, so this test bonds to the artifact and polices it.
  const redLog = path.join(EDGE_DIR, "red/reading-column-boundary.log");
  expect(fs.existsSync(redLog)).toBe(true);
  const text = fs.readFileSync(redLog, "utf8");
  expect(text.length).toBeGreaterThan(0);
  expect(text).toContain(`zone: ${ZONE} (literal — no override exists)`);
  expect(text).toContain("reading-column-boundary: FAIL");
  expect(text).not.toContain("reading-column-boundary: PASS");
  const exitCode = text.match(/^exit-code: (\d+)$/m);
  expect(exitCode).not.toBeNull();
  expect(Number(exitCode[1])).not.toBe(0);
}, 30_000);

test("AC-3 Worker deploy records a distinct version and a rollback target", () => {
  assertLiveGate();
  const deployJsonPath = path.join(EDGE_DIR, "deploy.json");
  expect(fs.existsSync(deployJsonPath)).toBe(true);
  const deploy = JSON.parse(fs.readFileSync(deployJsonPath, "utf8"));
  for (const key of [
    "previousWorkerVersionId",
    "workerVersionId",
    "deployedAt",
  ]) {
    expect(typeof deploy[key]).toBe("string");
    expect(deploy[key].length).toBeGreaterThan(0);
  }
  expect(deploy.workerVersionId).not.toBe(deploy.previousWorkerVersionId);

  // Read the live deployments list and take the NEWEST code deployment
  // (Source: Unknown (deployment)) — it must be exactly the version this
  // deploy produced, never an invented id. wrangler prints ASCENDING
  // (oldest first — the gate's own `deployments list | tail -8` reads the
  // newest from the tail), so the newest code deploy is the LAST match.
  const list = execFileSync("npx", ["wrangler", "deployments", "list"], {
    cwd: WEB_PACKAGE_DIR,
    encoding: "utf8",
    timeout: 120_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const entries = [
    ...list.matchAll(
      /Source:\s+Unknown \(deployment\)[\s\S]*?Version\(s\):\s+\(100%\)\s+([0-9a-f-]{36})/g,
    ),
  ].map((match) => match[1]);
  expect(entries.length).toBeGreaterThan(0);
  console.log(`newest live code deployment: ${entries[entries.length - 1]}`);
  expect(entries[entries.length - 1]).toBe(deploy.workerVersionId);
}, 120_000);

test("AC-4 GREEN all five verifier cases pass live", () => {
  assertLiveGate();
  for (const caseName of GREEN_CASES) {
    const out = spawnSync("node", [VERIFIER, "--case", caseName], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 240_000,
    });
    console.log(
      `${caseName}: exit ${out.status} — ${(out.stdout ?? "").trim().split("\n").pop()}`,
    );
    if (out.status !== 0) {
      throw new Error(
        `${caseName} exited ${out.status} against ${ZONE}\n${out.stdout ?? ""}${out.stderr ?? ""}`,
      );
    }
    expect(out.stdout).toContain(`${caseName}: PASS`);
  }
}, 300_000);

test("AC-5 no credential written, secret set unchanged", () => {
  assertLiveGate();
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

  const credentialLiteral =
    /HOLO_OPERATOR_(EMAIL|PASSWORD)=|@holocron\.local|holocron-e2e-operator/;
  for (const file of [
    "packages/web/scripts/verify-auth-deployed.mjs",
    "packages/web/package.json",
  ]) {
    const text = fs.readFileSync(path.join(REPO_ROOT, file), "utf8");
    expect(credentialLiteral.test(text)).toBe(false);
  }
}, 60_000);
