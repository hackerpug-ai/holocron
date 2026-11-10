#!/usr/bin/env node
/**
 * RDR-003 — holocron-web's gated deploy: a version reaches readers only after it
 * serves the canary page itself.
 *
 *   node packages/web/scripts/promote-web-version.mjs [wrangler versions upload args…]
 *   pnpm -C packages/web run deploy                       # the same command
 *
 * Before this command, `deploy` was `vinext build && wrangler deploy`: one
 * upload put a build in front of every reader with no check at all. A naive check
 * would not have helped either, because the document render re-enters the Worker
 * through `env.SELF` without a version pin and the public cache key was shared
 * with production — so the 100% version answered for a candidate that could not
 * render a page (RDR-003's RED seam recorded exactly that: a candidate built with
 * `--var ORIGIN_BASE_URL:https://origin-docs.invalid` answered 200 with the
 * canary marker).
 *
 * What this command does, in order:
 *
 *   1. `vinext build`.
 *   2. `wrangler versions upload` — a version that takes NO reader traffic.
 *   3. `wrangler versions deploy <previous>@100 <candidate>@0` — the documented
 *      smoke-test shape: the candidate is in the deployment at 0% so a version
 *      override can reach it, and no reader can.
 *   4. Probe `GET <public origin>/d/<CANARY_TOKEN>` with
 *      `Cloudflare-Workers-Version-Overrides: holocron-web="<candidate>"` until
 *      the answer is stamped `x-holocron-version: <candidate>` (up to 120 s — a 0%
 *      entry takes seconds to reach every data centre), then judge it: 200 AND the
 *      body carries `holocron-canary-serving`.
 *   5. Refuse (exit 1) and take the candidate out of the deployment, leaving
 *      `<previous id>` alone at 100% — or promote: `wrangler versions deploy
 *      <candidate>@100`, then print the one rollback command.
 *
 * Printed records, exactly the lines the gate steps read (nothing else reaches
 * stdout; the build, the upload and every probe observation go to stderr):
 *
 *   refused  refused <candidate id>: canary answered <status>, expected 200 with
 *            holocron-canary-serving; readers stay on <previous id>
 *            refused <candidate id>: canary answered 200 without
 *            holocron-canary-serving; readers stay on <previous id>
 *            refused <candidate id>: candidate never answered as itself
 *   promoted promoted <candidate id>: canary answered 200 with holocron-canary-serving
 *            rollback: pnpm -C packages/web exec wrangler rollback <previous id>
 *
 * Honesty contract:
 *
 *   - Fails closed BEFORE any upload when `CANARY_TOKEN` is unset: a candidate
 *     with no canary to judge would be promoted blind, so the command names
 *     RDR-001's `## Handoff` (where the value lives) and uploads nothing.
 *   - NEVER gives the candidate reader traffic before its probe passes. If
 *     Cloudflare refuses the 0% entry the run stops; it never falls back to 1% or
 *     more, because a share above zero sends readers to an unjudged build.
 *   - Judges only a response the candidate itself produced: a version override is
 *     not applied when Cloudflare cannot match it, and the request is then served
 *     by the percentage split — a 200 from the version that already serves readers
 *     must never count as the candidate passing.
 *   - Removes the candidate from the deployment on EVERY refusal path, so the
 *     deployment is left exactly as it was (`<previous id>@100` only).
 *   - Never prints a key, a token or a secret: version ids, statuses and the
 *     public canary URL only.
 *
 * Exit: 0 = the candidate answered its own canary page and now serves readers;
 * 1 = it was refused (or the run could not reach the point of judging it).
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CANARY_MARKER, readCanary } from "./lib/canary.mjs";

/** `packages/web`, resolved from this file, never from the caller's directory. */
const WEB_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

/** The Worker's name, as the version-override dictionary keys it. */
const WORKER_NAME = "holocron-web";

/** The live public reader the canary is judged on. */
const DEFAULT_PUBLIC_ORIGIN = "https://docs.holocrnlib.com";

/**
 * How long a candidate may take to answer as itself.
 *
 * A 0% entry is created in one data centre and takes seconds to be visible
 * everywhere; until then a version-override request is served by the percentage
 * split. Two minutes is far past that propagation and still short enough that a
 * candidate which never answers is named instead of hanging the deploy.
 */
const PROBE_TIMEOUT_MS = 120_000;

/** How often the candidate's page is re-read while it propagates. */
const PROBE_EVERY_MS = 3_000;

/** The one command that undoes a promotion, printed with the previous version id. */
const ROLLBACK_PREFIX = "rollback: pnpm -C packages/web exec wrangler rollback";

const UUID_SOURCE =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

const USAGE =
  "usage: node packages/web/scripts/promote-web-version.mjs [wrangler versions upload args]";

/** Operator-facing progress, on stderr — stdout stays the gate's lines only. */
function note(message) {
  console.error(`promote: ${message}`);
}

/** A named failure. Nothing is promoted, and the message states what to do. */
function fail(message) {
  console.error(`promote: FAIL ${message}`);
  process.exit(1);
}

/**
 * One child process, run from `packages/web`.
 *
 * Output is captured rather than inherited so the gate lines stay the only thing
 * on stdout; a failure prints what the child said, and a success forwards it to
 * stderr for the operator.
 */
function run(command, args, { allowFailure = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: WEB_DIR,
    env: process.env,
    encoding: "utf8",
    timeout: 1_200_000,
  });
  if (result.error) {
    fail(
      `${command} ${args.join(" ")} could not start: ${result.error.message}`,
    );
  }
  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  const output = `${stdout}${stderr}`;
  if (!allowFailure && result.status !== 0) {
    process.stderr.write(output);
    fail(`${command} ${args.join(" ")} exited ${String(result.status)}`);
  }
  return { status: result.status, stdout, stderr, output };
}

/** The real `wrangler` this package installed. */
function wrangler(args, options) {
  return run("pnpm", ["exec", "wrangler", ...args], options);
}

/** `(<percent>%) <version id>` pairs from `wrangler deployments status`. */
function deploymentVersions(raw) {
  const marker = raw.indexOf("Version(s):");
  if (marker < 0) return [];
  const versions = [];
  const pattern = new RegExp(`\\((\\d{1,3})%\\)\\s+(${UUID_SOURCE})`, "gi");
  const block = raw.slice(marker);
  for (;;) {
    const match = pattern.exec(block);
    if (match === null) break;
    versions.push({ share: Number.parseInt(match[1], 10), id: match[2] });
  }
  return versions;
}

/** The version serving every reader right now, which must be the only one. */
function previousVersion() {
  const status = wrangler(["deployments", "status"], { allowFailure: true });
  if (status.status !== 0) {
    process.stderr.write(status.output);
    fail(
      "`wrangler deployments status` failed, so this run cannot learn which version serves readers",
    );
  }
  const versions = deploymentVersions(status.output);
  if (versions.length !== 1 || versions[0].share !== 100) {
    fail(
      `expected exactly one version at 100% before the run, saw ${JSON.stringify(versions)} — a deployment already split cannot be judged safely`,
    );
  }
  return versions[0].id;
}

/** The uploaded candidate's id, from `wrangler versions upload`'s own report. */
function uploadedVersionId(output) {
  const pattern = new RegExp(
    `(?:Worker )?Version ID:\\s*(${UUID_SOURCE})`,
    "i",
  );
  const match = pattern.exec(output);
  if (match === null) {
    fail(
      `\`wrangler versions upload\` printed no version id, so there is nothing to judge:\n${output}`,
    );
  }
  return match[1];
}

/**
 * Take the candidate out of the deployment, leaving `<previous id>` alone at 100%.
 *
 * Every refusal path calls this. A deployment holding the judged version at 0% is
 * not "as it was", and leaving one behind would let the next run start from a
 * split deployment (which `previousVersion` then refuses).
 */
function removeCandidate(previous) {
  const removed = wrangler(["versions", "deploy", `${previous}@100`, "-y"], {
    allowFailure: true,
  });
  if (removed.status === 0) {
    note(`candidate removed: ${previous} is the only version at 100%`);
    return;
  }
  process.stderr.write(removed.output);
  console.error(
    `promote: FAIL the candidate could not be removed — run \`pnpm -C packages/web exec wrangler versions deploy ${previous}@100 -y\` before anything else`,
  );
}

/** Refuse the candidate, restore the deployment, and exit 1 with the gate line. */
function refuse(previous, candidate, sentence) {
  removeCandidate(previous);
  console.log(`refused ${candidate}: ${sentence}`);
  process.exit(1);
}

/**
 * Read the candidate's own canary page until the candidate answers it.
 *
 * The override is what makes this a judgement of the candidate instead of of the
 * version serving readers; `x-holocron-version` is what proves it arrived. Returns
 * null when no observation ever came back stamped with the candidate's id.
 */
async function waitForCandidate(candidate, origin, token) {
  const override = {
    "Cloudflare-Workers-Version-Overrides": `${WORKER_NAME}="${candidate}"`,
  };
  const deadline = Date.now() + PROBE_TIMEOUT_MS;
  for (;;) {
    let observation;
    try {
      observation = await readCanary(origin, token, override);
    } catch (error) {
      note(`probe: ${error?.message ?? String(error)}`);
      observation = { status: 0, markerPresent: false, version: null };
    }
    note(
      `probe: ${origin}/d/<canary> answered ${observation.status}, marker ${
        observation.markerPresent ? "present" : "absent"
      }, version ${observation.version ?? "unstamped"}`,
    );
    if (observation.version === candidate) return observation;
    if (Date.now() >= deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, PROBE_EVERY_MS));
  }
}

// ── Preflight: fail closed before anything is uploaded. ──────────────────────

const extraArgs = process.argv.slice(2);
if (extraArgs.includes("--help") || extraArgs.includes("-h")) {
  console.log(USAGE);
  process.exit(0);
}

const token = (process.env.CANARY_TOKEN ?? "").trim();
if (!token) {
  fail(
    "CANARY_TOKEN is not set, so no candidate can be judged — RDR-001's `## Handoff` records where its value lives (the `CANARY_TOKEN=` line `node packages/web/scripts/canary-page.mjs create` printed, kept in the operator's .env). Nothing was uploaded and no reader was affected.",
  );
}

const origin = (
  process.env.PUBLIC_DOCS_ORIGIN?.trim() || DEFAULT_PUBLIC_ORIGIN
).replace(/\/+$/, "");

// ── Build, upload, enter at 0%, judge. ───────────────────────────────────────

const previous = previousVersion();
note(`readers are on ${previous}@100`);

note("building holocron-web");
const build = run("pnpm", ["exec", "vinext", "build"]);
process.stderr.write(build.output);

note("uploading the build as a version that takes no reader traffic");
const upload = wrangler(["versions", "upload", ...extraArgs]);
process.stderr.write(upload.output);
const candidate = uploadedVersionId(upload.output);
note(`uploaded ${candidate}; entering it at 0% beside ${previous}@100`);

const entered = wrangler(
  ["versions", "deploy", `${previous}@100`, `${candidate}@0`, "-y"],
  { allowFailure: true },
);
if (entered.status !== 0) {
  process.stderr.write(entered.output);
  // A 0% entry is the only shape that lets a candidate be judged without reader
  // traffic. A share above zero would send readers to an unjudged build, so this
  // run stops instead of falling back.
  removeCandidate(previous);
  fail(
    `Cloudflare did not accept the 0% entry for ${candidate} (wrangler exited ${String(entered.status)}). Readers stay on ${previous}. A candidate is judged at 0% or it does not ship — this command never falls back to a share above 0%.`,
  );
}

note(`judging ${candidate} on ${origin} with its own render`);
const answer = await waitForCandidate(candidate, origin, token);

if (answer === null) {
  refuse(previous, candidate, "candidate never answered as itself");
}

if (answer.status !== 200) {
  refuse(
    previous,
    candidate,
    `canary answered ${answer.status}, expected 200 with ${CANARY_MARKER}; readers stay on ${previous}`,
  );
}

if (!answer.markerPresent) {
  refuse(
    previous,
    candidate,
    `canary answered 200 without ${CANARY_MARKER}; readers stay on ${previous}`,
  );
}

note(`moving readers to ${candidate}`);
const promoted = wrangler(["versions", "deploy", `${candidate}@100`, "-y"], {
  allowFailure: true,
});
if (promoted.status !== 0) {
  process.stderr.write(promoted.output);
  removeCandidate(previous);
  fail(
    `the judged candidate ${candidate} could not be promoted (wrangler exited ${String(promoted.status)}); readers stay on ${previous}`,
  );
}
process.stderr.write(promoted.output);

console.log(`promoted ${candidate}: canary answered 200 with ${CANARY_MARKER}`);
console.log(`${ROLLBACK_PREFIX} ${previous}`);
process.exit(0);
