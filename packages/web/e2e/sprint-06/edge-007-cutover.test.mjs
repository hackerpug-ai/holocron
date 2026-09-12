/**
 * EDGE-007 — the real hostname cutover, proven against REAL Cloudflare
 * services. No mocks anywhere: the deploy subprocess reassigns the live
 * docs.holocrnlib.com custom domain from the incumbent holocron-docs-reader
 * to holocron-web on the real account, while a real once-per-second external
 * poller samples the live hostname across the whole window.
 *
 * Run (each AC is gated by the live-lane convention):
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-1"
 *
 * PRODUCTION SAFETY — AC-1 IS the cutover. Its FORCED ORDER inside the it():
 *   1. Bun.spawn the real poll-circulating-token.sh FIRST (background, writing
 *      .tmp/EDGE-007/cutover-poll.log)
 *   2. wait 10 seconds, then verify the observer is alive (all-200 samples)
 *      BEFORE any mutating command — a broken observer aborts, never deploys
 *   3. Bun.spawnSync the real `pnpm --filter @holocron/web run deploy`
 *      (workers_dev:false + the routes entry ride the SAME deploy; wrangler's
 *      non-TTY path applies the custom-domain takeover directly —
 *      override_existing_origin/dns_record default on when stdout is not a
 *      TTY, so no interactive confirm exists to answer. `run` is REQUIRED:
 *      bare `deploy` resolves to pnpm's own builtin and never runs the
 *      script — observed, not assumed, in cycle 1)
 *   4. stop the poll, read the FULL real log: `grep -cv ' 200$'` must print 0
 *
 * Sequencing (the task's gating constraint): this file must not run until
 * EDGE-006's preview proof has passed AND READ06-001/002/003 are green —
 * cutover last, so a cutover failure can never be confused with a rewrite
 * bug. If AC-1's poll shows ANY non-200 sample, roll back immediately with
 * `pnpm --filter holocron-docs-reader run deploy` (the incumbent's surviving
 * routes declaration is the one-command rollback and is never edited here —
 * AC-4 proves it survives armed; note the package name is UNSCOPED, so the
 * task prose's `@holocron/docs-reader` form matches no workspace project).
 *
 * CORPUS AMENDMENT (recorded, never faked): the production corpus carries 28
 * circulating tokens and ZERO figure-bearing documents — EDGE-006's recorded
 * NO_FIGURE_BEARING_SHARED_DOCUMENT halt. AC-2's `<img ` count therefore
 * asserts identity with the pre-cutover baseline figure count for the chosen
 * token (0, matching what the incumbent serves today) and asserts the
 * document TITLE identity; the ">= 1 figure" clause is recorded as an
 * amendment in evidence, not asserted and not fabricated.
 */

import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const EVIDENCE_DIR = path.join(REPO_ROOT, ".tmp", "EDGE-007");
const POLL_LOG = path.join(EVIDENCE_DIR, "cutover-poll.log");
const DEPLOY_LOG = path.join(EVIDENCE_DIR, "cutover-deploy.log");
const AC1_EVIDENCE = path.join(EVIDENCE_DIR, "edge-007-ac1-cutover.json");

// The gate token from EDGE-006's zone baseline (tracked in the repo). The
// baseline's gateToken is ABSENT — the recorded corpus halt — so the same
// fallback EDGE-006 AC-5 used applies: the first REAL circulating token.
const BASELINE_PATH = path.join(
  REPO_ROOT,
  ".tmp",
  "EDGE-006",
  "cycle-1",
  "green",
  "zone-baseline.json",
);
const EDGE006_PREVIEW_EVIDENCE = path.join(
  REPO_ROOT,
  ".tmp",
  "EDGE-006",
  "cycle-1",
  "green",
  "edge-006-ac5-preview-serve.json",
);

const LIVE_HOSTNAME = "https://docs.holocrnlib.com";
// The incumbent package's REAL name is unscoped (packages/docs-reader's
// package.json: "name": "holocron-docs-reader") — the task prose's
// `@holocron/docs-reader` matches no workspace project, and `run` is required
// for the same pnpm-builtin reason as the cutover deploy above.
const INCUMBENT_ROLLBACK = "pnpm --filter holocron-docs-reader run deploy";
const WORKER_NAME = "holocron-web";
const VERSION_ID_RE =
  /(?:Worker|Current) Version ID: ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/;

const FIGURE_AMENDMENT =
  "corpus amendment (NO_FIGURE_BEARING_SHARED_DOCUMENT, EDGE-006): the production corpus has 0 figure-bearing circulating documents, so AC-2's '>= 1 figure' clause is recorded as amended and asserted as identity-with-baseline (0) plus document title identity — never fabricated as >= 1.";

const EDGE_IT = process.env.CLOUDFLARE_EDGE_IT === "1";
const itEdge = EDGE_IT ? it : it.skip;

function evidence(name, data) {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  writeFileSync(
    path.join(EVIDENCE_DIR, name),
    `${JSON.stringify(data, null, 2)}\n`,
  );
}

function spawn(cmd, args, opts = {}) {
  return spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    ...opts,
  });
}

function gateTokenOf(baseline) {
  const entry = baseline.tokens?.[0];
  const gateToken = baseline.gateToken ?? entry?.token ?? null;
  expect(
    gateToken,
    "the zone baseline recorded no circulating token at all — cannot gate the cutover",
  ).toBeTruthy();
  const expected = entry?.figures ?? baseline.expectedFigures ?? 0;
  expect(
    String(gateToken),
    "a locally-seeded token must never stand in for a real circulating link",
  ).not.toMatch(/^share-e2e-/);
  return { gateToken, expectedFigures: expected, title: entry?.title ?? null };
}

function readBaseline() {
  expect(
    existsSync(BASELINE_PATH),
    `zone baseline missing at ${BASELINE_PATH} — EDGE-006's captured corpus must be present`,
  ).toBe(true);
  return JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
}

/** Parse the poll log into samples: [{at: Date, status: number}]. */
function readPollSamples() {
  const lines = readFileSync(POLL_LOG, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0);
  return {
    lines,
    samples: lines.map((line) => {
      const match = /^(\S+) (\d{3})$/.exec(line);
      expect(
        match,
        `malformed poll line: ${JSON.stringify(line)}`,
      ).not.toBeNull();
      return { at: new Date(match[1]), status: Number(match[2]), raw: line };
    }),
  };
}

describe("EDGE-007 — move docs.holocrnlib.com to holocron-web with no gap, rollback armed", () => {
  itEdge(
    "EDGE-007 AC-1: the route moves with no gap in service",
    async () => {
      const baseline = readBaseline();
      const { gateToken } = gateTokenOf(baseline);
      mkdirSync(EVIDENCE_DIR, { recursive: true });

      // 1. The external observer starts BEFORE the deploy — the whole
      //    reassignment window must sit inside the observed sample.
      const pollFd = openSync(POLL_LOG, "w");
      const poller = Bun.spawn(
        ["bash", "packages/web/scripts/poll-circulating-token.sh", gateToken],
        { cwd: REPO_ROOT, stdout: pollFd, stderr: "inherit" },
      );
      closeSync(pollFd);

      // 2. Ten seconds of pre-deploy observation, then an observer sanity
      //    gate: if the poller is not producing all-200 samples, abort
      //    BEFORE the mutating command instead of deploying unobserved.
      await new Promise((resolve) => setTimeout(resolve, 10_000));
      const pre = readPollSamples();
      if (pre.lines.length < 5 || !pre.samples.every((s) => s.status === 200)) {
        poller.kill();
        await poller.exited;
      }
      expect(
        pre.lines.length,
        `poller produced only ${pre.lines.length} samples in 10s — observer broken, deploy aborted: ${pre.lines.join(" | ")}`,
      ).toBeGreaterThanOrEqual(5);
      expect(
        pre.samples.filter((s) => s.status !== 200).length,
        "pre-deploy samples were not all 200 — the hostname is unhealthy BEFORE the cutover; deploy aborted",
      ).toBe(0);

      // 3. The real cutover deploy: workers_dev:false + the routes entry in
      //    the SAME deploy. Non-TTY, so wrangler applies the takeover of
      //    docs.holocrnlib.com (currently attached to holocron-docs-reader)
      //    directly instead of prompting.
      //    `run` is REQUIRED here (not a style choice): bare
      //    `pnpm --filter @holocron/web deploy` resolves to pnpm's OWN
      //    `deploy` builtin (ERR_PNPM_INVALID_DEPLOY_TARGET, observed in
      //    cycle 1 — no script ran, nothing mutated), never to this script.
      const deployStart = new Date();
      const deploy = spawn(
        "pnpm",
        ["--filter", "@holocron/web", "run", "deploy"],
        {
          timeout: 900_000,
        },
      );
      const deployEnd = new Date();
      const deployOut = `${deploy.stdout ?? ""}\n${deploy.stderr ?? ""}`;
      writeFileSync(DEPLOY_LOG, deployOut);

      // 4. Deploy done → stop the poll and read the FULL real log.
      poller.kill();
      await Promise.race([
        poller.exited,
        new Promise((resolve) => setTimeout(resolve, 15_000)),
      ]);
      const { lines, samples } = readPollSamples();

      // Record everything BEFORE asserting, so a failure leaves evidence.
      const versionId = VERSION_ID_RE.exec(deployOut)?.[1] ?? null;
      const non200 = samples.filter((s) => s.status !== 200);
      const configText = readFileSync(
        path.join(REPO_ROOT, "packages/web/wrangler.jsonc"),
        "utf8",
      );
      evidence("edge-007-ac1-cutover.json", {
        worker: WORKER_NAME,
        tokenPrefix: String(gateToken).slice(0, 5),
        deployExit: deploy.status,
        deployVersionId: versionId,
        deployMs: deployEnd - deployStart,
        deployNamedCustomDomain:
          deployOut.includes("docs.holocrnlib.com") &&
          deployOut.toLowerCase().includes("custom domain"),
        pollSamples: lines.length,
        pollNon200: non200.map((s) => s.raw),
        pollFirst: lines[0] ?? null,
        pollLast: lines.at(-1) ?? null,
        configWorkersDevFalse: /"workers_dev":\s*false/.test(configText),
        configHasCustomDomainRoute: /"pattern":\s*"docs\.holocrnlib\.com"/.test(
          configText,
        ),
        corpusAmendment: FIGURE_AMENDMENT,
      });

      expect(
        deploy.status,
        `cutover deploy failed (exit ${deploy.status}) — ROLL BACK NOW with \`${INCUMBENT_ROLLBACK}\`, then diagnose:\n${deployOut.slice(-3000)}`,
      ).toBe(0);
      expect(
        versionId,
        "deploy output named no Worker Version ID",
      ).toBeTruthy();

      // Must observe: the deploy output names docs.holocrnlib.com as
      // reassigned to this Worker.
      expect(
        deployOut.includes("docs.holocrnlib.com") &&
          deployOut.toLowerCase().includes("custom domain"),
        `deploy output did not name the docs.holocrnlib.com custom domain reassignment:\n${deployOut.slice(-3000)}`,
      ).toBe(true);
      // Same-deploy constraint: workers_dev:false and the route rode one
      // config, not two deploys.
      expect(
        /"workers_dev":\s*false/.test(configText),
        "workers_dev:false is not in the deployed config",
      ).toBe(true);
      expect(
        /"pattern":\s*"docs\.holocrnlib\.com"/.test(configText),
        "the docs.holocrnlib.com custom_domain route is not in the deployed config",
      ).toBe(true);

      // Must observe: zero non-200 samples across the ENTIRE window.
      expect(
        non200.map((s) => s.raw),
        `the cutover dropped at least one request — every sample must be 200; roll back with \`${INCUMBENT_ROLLBACK}\``,
      ).toEqual([]);
      // Must not observe: a poll log shorter than the deploy's own
      // wall-clock duration — first sample before the deploy started, last
      // sample at/after it finished (2s tolerance for the in-flight final
      // sample).
      expect(samples.length).toBeGreaterThan(0);
      expect(
        samples[0].at.getTime(),
        `first poll sample ${samples[0].raw} postdates the deploy start ${deployStart.toISOString()} — the window is not covered`,
      ).toBeLessThanOrEqual(deployStart.getTime() + 2_000);
      expect(
        samples.at(-1).at.getTime(),
        `last poll sample ${samples.at(-1).raw} predates the deploy end ${deployEnd.toISOString()} — the window is not covered`,
      ).toBeGreaterThanOrEqual(deployEnd.getTime() - 2_000);
    },
    1_200_000,
  );

  itEdge(
    "EDGE-007 AC-2: the new Worker answers the live hostname (attribution via x-holocron-cache)",
    async () => {
      const baseline = readBaseline();
      const { gateToken, expectedFigures, title } = gateTokenOf(baseline);

      const response = await fetch(`${LIVE_HOSTNAME}/d/${gateToken}`, {
        signal: AbortSignal.timeout(60_000),
      });
      const body = await response.text();
      const imgCount = (body.match(/<img /g) ?? []).length;
      const cacheHeader = response.headers.get("x-holocron-cache");

      evidence("edge-007-ac2-live-hostname.json", {
        url: `${LIVE_HOSTNAME}/d/${gateToken}`,
        status: response.status,
        xHolocronCache: cacheHeader,
        imgCount,
        baselineExpectedFigures: expectedFigures,
        baselineTitle: title,
        titleServed: body.includes(title ?? "-never"),
        contentType: response.headers.get("content-type"),
        corpusAmendment: FIGURE_AMENDMENT,
      });

      expect(
        response.status,
        `live hostname returned ${response.status}: ${body.slice(0, 300)}`,
      ).toBe(200);
      // The attribution proof — the incumbent NEVER emits this header, so
      // its presence (not the 200) is what tells the two Workers apart.
      expect(
        cacheHeader,
        "no x-holocron-cache header — the incumbent, unchanged, is still answering despite AC-1",
      ).toBeTruthy();
      // Identity: the served figure count must MATCH the pre-cutover
      // baseline record for this token — never merely "> 0" (the corpus
      // count is 0 today; see the recorded amendment) and never "some".
      expect(
        imgCount,
        `served ${imgCount} <img>, baseline recorded ${expectedFigures} for this token`,
      ).toBe(expectedFigures);
      // Identity: the served document is the SAME document the link has
      // always resolved to.
      expect(
        title,
        "baseline recorded no title for the gate token",
      ).toBeTruthy();
      expect(
        body.includes(title),
        `served body does not carry the baseline document title: ${title}`,
      ).toBe(true);
      // Must not observe: the withdrawn/no-longer-shared body shape. The
      // discriminator is the triple asserted above — HTTP 200 (a withdrawn
      // answer is a 404), the baseline document title (the withdrawn page
      // carries no document title), and the x-holocron-cache stamp (the
      // withdrawn answer carries none). A raw "no longer shared" substring
      // probe is NOT usable here: the rewritten Worker's own client bundle
      // embeds the empty-state copy, so the string appears in EVERY response
      // body including this real document's (observed, cycle 2).
    },
    120_000,
  );

  itEdge(
    "EDGE-007 AC-3: the preview address stops answering publicly",
    async () => {
      expect(
        existsSync(EDGE006_PREVIEW_EVIDENCE),
        `EDGE-006's preview evidence missing at ${EDGE006_PREVIEW_EVIDENCE}`,
      ).toBe(true);
      const previewUrl = JSON.parse(
        readFileSync(EDGE006_PREVIEW_EVIDENCE, "utf8"),
      ).previewUrl;
      expect(previewUrl, "no previewUrl in EDGE-006's evidence").toBeTruthy();

      let outcome;
      try {
        const response = await fetch(
          `${previewUrl}/d/${gateTokenOf(readBaseline()).gateToken}`,
          {
            signal: AbortSignal.timeout(60_000),
          },
        );
        await response.text();
        outcome = { kind: "response", status: response.status };
      } catch (error) {
        outcome = {
          kind: "connection-failure",
          error: String(error).slice(0, 200),
        };
      }
      evidence("edge-007-ac3-preview-address.json", {
        previewUrl,
        outcome,
      });

      // Must observe: a connection failure or HTTP 404 — the preview
      // surface is no longer live. A 200 would mean workers_dev stayed on.
      if (outcome.kind === "connection-failure") {
        expect(outcome.error).toBeTruthy();
      } else {
        expect(
          outcome.status,
          `preview address answered ${outcome.status} — workers_dev:false is not live`,
        ).toBe(404);
      }
    },
    120_000,
  );

  itEdge(
    "EDGE-007 AC-4: the rollback lever survives armed and unexercised",
    () => {
      // Read-only verb #1: the incumbent still claims the domain. This
      // file NEVER edits packages/docs-reader/** — the surviving
      // declaration IS the one-command rollback.
      // The task gate's bare `grep -c 'docs.holocrnlib.com'` prints 2 on the
      // real (unmodified) file, not 1: ORIGIN_BASE_URL is
      // origin-docs.holocrnlib.com, whose value CONTAINS the substring. The
      // lever is proven armed by the routes DECLARATION specifically (count
      // exactly 1) with the raw substring count recorded alongside.
      const grep = spawn("grep", [
        "-c",
        "docs.holocrnlib.com",
        "packages/docs-reader/wrangler.jsonc",
      ]);
      expect(
        grep.status,
        `grep on the incumbent config failed:\n${grep.stderr ?? ""}`,
      ).toBe(0);
      const rawSubstringCount = String(grep.stdout).trim();
      expect(
        rawSubstringCount,
        "the incumbent no longer names the domain at all — the rollback is disarmed",
      ).not.toBe("0");
      const routesGrep = spawn("grep", [
        "-c",
        '"pattern": "docs.holocrnlib.com"',
        "packages/docs-reader/wrangler.jsonc",
      ]);
      expect(
        routesGrep.status,
        `grep for the routes declaration failed:\n${routesGrep.stderr ?? ""}`,
      ).toBe(0);
      expect(
        String(routesGrep.stdout).trim(),
        "the incumbent's custom_domain routes declaration did not survive — the rollback is disarmed",
      ).toBe("1");

      // Read-only verb #2: the incumbent's deployment history survives,
      // including versions predating this sprint (sprint-06 began
      // 2026-09; the incumbent's versions date to 2026-08).
      const incumbent = spawn("npx", [
        "wrangler",
        "deployments",
        "list",
        "--name",
        "holocron-docs-reader",
      ]);
      const incumbentOut = `${incumbent.stdout ?? ""}`;
      expect(
        incumbent.status,
        `deployments list for holocron-docs-reader failed:\n${incumbent.stderr ?? ""}`,
      ).toBe(0);
      const incumbentVersions = [
        ...incumbentOut.matchAll(/Version\(s\):\s+\(100%\)\s+([0-9a-f-]{36})/g),
      ].map((match) => match[1]);
      expect(
        incumbentVersions.length,
        `holocron-docs-reader reported no deployed versions:\n${incumbentOut.slice(0, 800)}`,
      ).toBeGreaterThanOrEqual(1);
      expect(
        incumbentOut,
        "no pre-sprint deployment found for holocron-docs-reader (expected Created dates in 2026-08)",
      ).toMatch(/Created:\s+2026-08-\d{2}T/);

      // Read-only verb #3: this Worker's history includes AC-1's version.
      const ac1 = existsSync(AC1_EVIDENCE)
        ? JSON.parse(readFileSync(AC1_EVIDENCE, "utf8"))
        : null;
      expect(
        ac1?.deployVersionId,
        "AC-1 evidence missing — run AC-1 (the cutover deploy) first",
      ).toBeTruthy();
      const web = spawn("npx", [
        "wrangler",
        "deployments",
        "list",
        "--name",
        WORKER_NAME,
      ]);
      const webOut = `${web.stdout ?? ""}`;
      expect(
        web.status,
        `deployments list for ${WORKER_NAME} failed:\n${web.stderr ?? ""}`,
      ).toBe(0);
      expect(
        webOut,
        `${WORKER_NAME}'s history does not include AC-1's deployed version ${ac1.deployVersionId}`,
      ).toContain(ac1.deployVersionId);

      evidence("edge-007-ac4-rollback-armed.json", {
        incumbentRoutesDeclarationCount: 1,
        incumbentDomainSubstringCount: Number(rawSubstringCount),
        substringCountNote:
          "the gate's bare grep -c prints 2 on the unmodified file: ORIGIN_BASE_URL (origin-docs.holocrnlib.com) contains the substring; the routes declaration itself is exactly 1",
        incumbentVersionCount: incumbentVersions.length,
        incumbentLatestVersion: incumbentVersions[0] ?? null,
        webVersionFromAc1: ac1.deployVersionId,
        rollbackCommand: INCUMBENT_ROLLBACK,
        mutatingVerbsUsed: false,
      });
    },
    300_000,
  );
});
