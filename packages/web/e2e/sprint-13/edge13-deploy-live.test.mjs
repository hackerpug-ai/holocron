// EDGE13-001 — the sprint-13 deploy-live lane (INFRA, production, fail-closed).
//
// Tier-1 e2e over REAL services. There is no local substitute and no mock:
//   - the literal https://docs.holocrnlib.com zone (AC-3's credential-free
//     list-guard probe through the spawned verifier case, AC-4's inherited
//     cases);
//   - the Cloudflare account pinned in packages/web/wrangler.jsonc via
//     wrangler (AC-1's live deployments read, AC-2's live re-read, AC-4's
//     secret list).
//
// GATE — this lane touches production, so it is fail-closed on
// HOLO_DEPLOY_LIVE=1: without it every test THROWS the named error below, so
// a default `pnpm test` or CI run can neither touch production nor report a
// false green. The gate is the FIRST statement of every test, so an ungated
// run reaches no network.
//
// AC-1 writes the pre-deploy record (previousWorkerVersionId +
// deviceReleaseObserved) itself; the deploy it precedes runs out-of-band as
// `cd packages/web && pnpm run deploy`, after which the implementer merges
// workerVersionId + deployedAt (read back from a fresh deployments list)
// into the same record — the EDGE12-001 order. AC-2 verifies the completed
// record against the live account; AC-1 re-runs after the deploy verify the
// persisted rollback target instead of rewriting it.

import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");
const WEB_PACKAGE_DIR = path.join(REPO_ROOT, "packages/web");
const EDGE_DIR = path.join(REPO_ROOT, ".tmp/EDGE13-001");
const LANE_REL = "packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs";

const GATE_MESSAGE =
  "set HOLO_DEPLOY_LIVE=1 to run this lane against production";
const ZONE = "https://docs.holocrnlib.com";
const ZONE_LINE = `zone: ${ZONE} (literal — no override exists)`;
const EXPECTED_SECRETS = [
  "BETTER_AUTH_SECRET",
  "CF_ACCESS_CLIENT_ID",
  "CF_ACCESS_CLIENT_SECRET",
  "HOLO_KEY_WEB",
];
const VERIFIER = path.join("packages/web/scripts/verify-auth-deployed.mjs");
const INHERITED_CASES = [
  "operator-redirect",
  "public-contract",
  "hostile-freeze",
  "signup-closed",
  "reading-column-boundary",
  "share-procedures-deployed",
];
const VERSION_ID = /^[0-9a-f-]{36}$/;
const DEPLOY_PATH = path.join(EDGE_DIR, "deploy.json");
const PLAT_DIR = path.join(REPO_ROOT, ".tmp/PLAT13-002");
const PLAT_DEPLOY = path.join(PLAT_DIR, "deploy.json");
const PLAT_BACKUP = path.join(PLAT_DIR, "deploy.json.bak-ac1");
const PRE_DEPLOY_LIST = path.join(
  EDGE_DIR,
  "cycle-1/red/wrangler-deployments-pre-deploy.txt",
);
const PRE_DEPLOY_SNAPSHOT = path.join(
  EDGE_DIR,
  "cycle-1/red/deploy-previous-only.json",
);
const COMPLETE_KEYS = [
  "deployedAt",
  "deviceReleaseObserved",
  "previousWorkerVersionId",
  "workerVersionId",
];
const PRE_DEPLOY_KEYS = ["deviceReleaseObserved", "previousWorkerVersionId"];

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

function newestLiveVersionId() {
  const list = execFileSync("npx", ["wrangler", "deployments", "list"], {
    cwd: WEB_PACKAGE_DIR,
    encoding: "utf8",
    timeout: 120_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const ids = versionIds(list);
  if (ids.length === 0) {
    throw new Error("the live deployments list carried no (100%) version id");
  }
  return { list, ids, newest: ids[ids.length - 1] };
}

/**
 * R7: the device observation is INFORMATIONAL and NON-BLOCKING. An absent
 * or unreadable file is the literal null, never an error.
 */
function readDeviceVerified() {
  try {
    const verified = JSON.parse(readText(PLAT_DEPLOY)).verified;
    return typeof verified === "boolean" ? verified : null;
  } catch {
    return null;
  }
}

/** Swap the arranged device file in, remembering whether a REAL one existed. */
function arrangeDeviceFile(value) {
  const hadReal = fs.existsSync(PLAT_DEPLOY);
  if (hadReal) fs.renameSync(PLAT_DEPLOY, PLAT_BACKUP);
  if (value === null) {
    fs.rmSync(PLAT_DEPLOY, { force: true });
  } else {
    fs.mkdirSync(PLAT_DIR, { recursive: true });
    fs.writeFileSync(PLAT_DEPLOY, JSON.stringify({ verified: value }));
  }
  return hadReal;
}

function restoreDeviceFile(hadReal) {
  fs.rmSync(PLAT_DEPLOY, { force: true });
  if (hadReal && fs.existsSync(PLAT_BACKUP)) {
    fs.renameSync(PLAT_BACKUP, PLAT_DEPLOY);
  }
}

function writePreDeployRecord(previousWorkerVersionId, deviceReleaseObserved) {
  fs.mkdirSync(EDGE_DIR, { recursive: true });
  const record = { previousWorkerVersionId, deviceReleaseObserved };
  fs.writeFileSync(DEPLOY_PATH, `${JSON.stringify(record, null, 2)}\n`);
  return record;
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

function mergeBase() {
  return execFileSync("git", ["merge-base", "main", "HEAD"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  }).trim();
}

test("AC-1 rollback target recorded before deploy with a non-blocking device observation", () => {
  assertLiveGate();

  const existing = fs.existsSync(DEPLOY_PATH)
    ? JSON.parse(readText(DEPLOY_PATH))
    : null;
  if (existing && existing.workerVersionId !== undefined) {
    // Post-deploy re-run: the record is complete. Verify the persisted
    // rollback target against the live list instead of rewriting it — the
    // rollback target must stay the PRE-deploy id or the record lies.
    expect(Object.keys(existing).sort()).toEqual(COMPLETE_KEYS);
    expect(existing.previousWorkerVersionId).toMatch(VERSION_ID);
    expect(existing.workerVersionId).toMatch(VERSION_ID);
    expect(existing.workerVersionId).not.toBe(existing.previousWorkerVersionId);
    expect([true, null]).toContain(existing.deviceReleaseObserved);
    const live = newestLiveVersionId();
    expect(live.list).toContain(existing.previousWorkerVersionId);
    console.log(
      `deploy.json already complete; rollback target ${existing.previousWorkerVersionId} is still a live deployment entry`,
    );
    return;
  }

  // Pre-deploy: the GIVEN is no deploy.json. Exercise the read-and-record
  // once with the device file present and once with it absent, then persist
  // the record against the REAL restored device state.
  if (fs.existsSync(DEPLOY_PATH)) fs.rmSync(DEPLOY_PATH);

  // case 1 — device_release_observation_present
  let hadReal = arrangeDeviceFile(true);
  try {
    const present = newestLiveVersionId();
    const observed = readDeviceVerified();
    expect(observed).toBe(true);
    writePreDeployRecord(present.newest, observed);
    const record = JSON.parse(readText(DEPLOY_PATH));
    expect(Object.keys(record).sort()).toEqual(PRE_DEPLOY_KEYS);
    expect(record.previousWorkerVersionId).toMatch(VERSION_ID);
    expect(present.list).toContain(record.previousWorkerVersionId);
    expect(record.deviceReleaseObserved).toBe(true);
    expect(record.workerVersionId).toBeUndefined();
    expect(fs.statSync(DEPLOY_PATH).size).toBeGreaterThan(0);
    console.log(
      `present-case rollback target: ${record.previousWorkerVersionId}`,
    );
  } finally {
    restoreDeviceFile(hadReal);
  }

  // case 2 — device_release_observation_absent (R7: absent is not fatal)
  hadReal = arrangeDeviceFile(null);
  let absent;
  try {
    absent = newestLiveVersionId();
    const observed = readDeviceVerified();
    expect(observed).toBeNull();
    writePreDeployRecord(absent.newest, observed);
    const record = JSON.parse(readText(DEPLOY_PATH));
    expect(Object.keys(record).sort()).toEqual(PRE_DEPLOY_KEYS);
    expect(record.previousWorkerVersionId).toMatch(VERSION_ID);
    expect(record.deviceReleaseObserved).toBeNull();
    expect(record.workerVersionId).toBeUndefined();
    expect(fs.statSync(DEPLOY_PATH).size).toBeGreaterThan(0);
  } finally {
    restoreDeviceFile(hadReal);
  }

  // Final record: read the REAL (restored) device file so the persisted note
  // is the true observation at record time, never a fixture value.
  writePreDeployRecord(absent.newest, readDeviceVerified());
  const final = JSON.parse(readText(DEPLOY_PATH));
  expect(Object.keys(final).sort()).toEqual(PRE_DEPLOY_KEYS);
  expect(final.previousWorkerVersionId).toMatch(VERSION_ID);
  expect([true, null]).toContain(final.deviceReleaseObserved);
  console.log(
    `pre-deploy rollback target: ${final.previousWorkerVersionId}; deviceReleaseObserved: ${final.deviceReleaseObserved}`,
  );
}, 180_000);

test("AC-2 deploy records a distinct version from the landed tree", () => {
  assertLiveGate();
  expect(fs.existsSync(DEPLOY_PATH)).toBe(true);
  expect(fs.existsSync(PRE_DEPLOY_LIST)).toBe(true);
  expect(fs.existsSync(PRE_DEPLOY_SNAPSHOT)).toBe(true);

  const deploy = JSON.parse(readText(DEPLOY_PATH));
  expect(Object.keys(deploy).sort()).toEqual(COMPLETE_KEYS);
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
  expect([true, null]).toContain(deploy.deviceReleaseObserved);

  const snapshot = JSON.parse(readText(PRE_DEPLOY_SNAPSHOT));
  expect(Object.keys(snapshot).sort()).toEqual(PRE_DEPLOY_KEYS);
  expect(snapshot.previousWorkerVersionId).toBe(deploy.previousWorkerVersionId);
  expect(snapshot.workerVersionId).toBeUndefined();

  const preIds = versionIds(readText(PRE_DEPLOY_LIST));
  expect(preIds.length).toBeGreaterThan(0);
  expect(preIds[preIds.length - 1]).toBe(deploy.previousWorkerVersionId);

  const { list, ids, newest } = newestLiveVersionId();
  expect(ids.length).toBeGreaterThan(0);
  expect(ids[ids.length - 1]).toBe(deploy.workerVersionId);
  expect(newest).toBe(deploy.workerVersionId);
  const previousIndex = ids.lastIndexOf(deploy.previousWorkerVersionId);
  const workerIndex = ids.lastIndexOf(deploy.workerVersionId);
  expect(previousIndex).toBeGreaterThanOrEqual(0);
  expect(previousIndex).toBeLessThan(workerIndex);
  expect(unknownDeploymentCount(list)).toBe(
    unknownDeploymentCount(readText(PRE_DEPLOY_LIST)) + 1,
  );
  console.log(`newest live deployment: ${newest}`);

  expect(
    gitNameOnly([mergeBase(), "--", "packages/web/wrangler.jsonc"]),
  ).toEqual([]);
}, 120_000);

test("list-guard-no-leak", () => {
  assertLiveGate();
  const out = spawnSync("node", [VERIFIER, "--case", "list-guard-no-leak"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 120_000,
  });
  const text = `${out.stdout ?? ""}${out.stderr ?? ""}`;
  console.log(text);
  expect(text.length).toBeGreaterThan(0);
  expect(text).toContain(ZONE_LINE);
  expect(text).not.toContain("unknown case: list-guard-no-leak");
  if (out.status !== 0) {
    throw new Error(
      `list-guard-no-leak exited ${out.status} against ${ZONE}\n${text}`,
    );
  }
  expect(text).toContain("list-guard-no-leak: PASS");
  expect(text).not.toContain("list-guard-no-leak: FAIL");
  expect((text.match(/status: 401/g) ?? []).length).toBe(2);
  expect((text.match(/cache-control: private, no-store/g) ?? []).length).toBe(
    2,
  );
  expect((text.match(/set-cookie count: 0/g) ?? []).length).toBe(2);
  expect((text.match(/leak-substring "documents":\[: 0/g) ?? []).length).toBe(
    2,
  );
  expect((text.match(/leak-substring "totalCount": 0/g) ?? []).length).toBe(2);
  expect(text).not.toContain("status: 200");
}, 120_000);

test("AC-4 inherited cases pass and the secret and config surface is unchanged", () => {
  assertLiveGate();
  for (const caseName of INHERITED_CASES) {
    const out = spawnSync("node", [VERIFIER, "--case", caseName], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 120_000,
    });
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

  const base = mergeBase();
  const prohibited = [
    "packages/web/wrangler.jsonc",
    "packages/web/migrations",
    "packages/platform",
    "packages/docs-reader",
  ];
  expect(gitNameOnly([base, "--", ...prohibited])).toEqual([]);
  expect(gitNameOnly(["--cached", "--", ...prohibited])).toEqual([]);
  expect(gitNameOnly(["--", ...prohibited])).toEqual([]);

  // The new case is additive only: no existing verifier line was removed or
  // rewritten, so every inherited case body is byte-identical to the trunk.
  const diff = execFileSync("git", ["diff", base, "--", VERIFIER], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  const removed = diff
    .split("\n")
    .filter((line) => line.startsWith("-") && !line.startsWith("---"));
  expect(removed).toEqual([]);
}, 300_000);

test("AC-5 the ungated lane throws and never touches production", () => {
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
  const child = spawnSync("bun", ["test", LANE_REL], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env,
    timeout: 120_000,
  });
  const output = `${child.stdout ?? ""}${child.stderr ?? ""}`;
  console.log(output);
  expect(output.length).toBeGreaterThan(0);
  expect(child.status).not.toBe(0);
  expect(output.split(GATE_MESSAGE).length - 1).toBe(5);
  expect(output).toContain("0 pass");
  expect(output).toContain("5 fail");
  expect(output).not.toContain("(skip)");
  expect(output).not.toContain("(todo)");
  expect(output).not.toContain(ZONE_LINE);
  expect(output).not.toContain(`zone: ${ZONE}`);
  expect(output).not.toContain("list-guard-no-leak: PASS");
}, 180_000);
