/**
 * EDGE-006 — provisioning + first UNROUTED deploy, proven against REAL
 * Cloudflare services. No mocks anywhere: wrangler subprocesses hit the real
 * account (d5110b1895ee190e145c0c8756f49879), fetches hit the real
 * Access-protected tunnel and the real *.workers.dev edge, and the baseline
 * subprocess enumerates the real production corpus.
 *
 * Run (each AC is gated by the live-lane convention):
 *   CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-1"
 *
 * Sequencing (the task's FORCED ORDER — AC-4 is deliberately mutating):
 *   AC-4 creates the Worker and attaches the CF Access pair in the only order
 *   that cannot 502 (deploy FIRST, then secrets, then RE-DEPLOY). AC-5 needs
 *   AC-4's preview address and falls back to its own preview deploy when run
 *   standalone. Absence is probed ONLY with read-only verbs (`wrangler secret
 *   list`, `wrangler deployments list`) — never a mutating verb, which on a
 *   non-TTY stdin auto-creates the Worker with an empty secret (the planning
 *   incident this ordering exists to prevent).
 *
 * CF Access values come from process.env (bun auto-loads the repo-root .env)
 * and are NEVER printed — evidence artifacts carry names, statuses and
 * counts only.
 */

import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const SPRINT_TMP =
  "sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures";
const EVIDENCE_DIR = path.join(REPO_ROOT, ".tmp", SPRINT_TMP, "e2e-evidence");
const BASELINE_PATH = path.join(
  REPO_ROOT,
  ".tmp",
  SPRINT_TMP,
  "zone-baseline.json",
);

const PINNED_ACCOUNT_ID = "d5110b1895ee190e145c0c8756f49879";
const TUNNEL_ORIGIN = "https://origin-docs.holocrnlib.com";
const WORKER_NAME = "holocron-web";
const EXPECTED_SECRETS = ["CF_ACCESS_CLIENT_ID", "CF_ACCESS_CLIENT_SECRET"];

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
    timeout: 600_000,
    ...opts,
  });
}

function deployPreview() {
  return spawn("pnpm", ["--filter", "@holocron/web", "deploy:preview"], {
    timeout: 900_000,
  });
}

function previewUrlOf(deployRun) {
  const combined = `${deployRun.stdout ?? ""}\n${deployRun.stderr ?? ""}`;
  return (
    /https:\/\/holocron-web\.[a-z0-9-]+\.workers\.dev/i.exec(combined)?.[0] ??
    null
  );
}

/** Read-only: the Worker's secret names from the real control plane. */
function secretNames() {
  const run = spawn(
    "npx",
    ["wrangler", "secret", "list", "--name", WORKER_NAME],
    {
      timeout: 120_000,
    },
  );
  const combined = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
  const jsonStart = combined.indexOf("[");
  const jsonEnd = combined.lastIndexOf("]");
  if (run.status !== 0 || jsonStart < 0 || jsonEnd < jsonStart) {
    throw new Error(
      `wrangler secret list failed (exit ${run.status}):\n${combined.slice(0, 800)}`,
    );
  }
  return JSON.parse(combined.slice(jsonStart, jsonEnd + 1)).map(
    (entry) => entry.name,
  );
}

/** Read-only: x-holocron-cache header count on the live hostname (0 = the
 * incumbent holocron-docs-reader still owns docs.holocrnlib.com). */
function incumbentCacheHeaderCount() {
  const run = spawn(
    "curl",
    [
      "-sS",
      "-D",
      "-",
      "-o",
      "/dev/null",
      "--max-time",
      "30",
      `${TUNNEL_ORIGIN.replace("origin-", "")}/d/share-e2e-figures`,
    ],
    { timeout: 60_000 },
  );
  expect(
    run.status,
    `curl docs.holocrnlib.com failed:\n${run.stderr ?? ""}`,
  ).toBe(0);
  return (
    String(run.stdout)
      .toLowerCase()
      .match(/x-holocron-cache/g) ?? []
  ).length;
}

function requireAccessPair() {
  const clientId = process.env.CF_ACCESS_CLIENT_ID;
  const clientSecret = process.env.CF_ACCESS_CLIENT_SECRET;
  expect(
    clientId && clientSecret,
    "CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET missing from the environment (bun auto-loads the repo-root .env, or export them)",
  ).toBeTruthy();
  return { clientId, clientSecret };
}

describe("EDGE-006 — provision holocron-web, then prove the UNROUTED deploy on real edge", () => {
  itEdge(
    "EDGE-006 AC-1: the deploy principal can administer the account",
    () => {
      const run = spawn("npx", ["wrangler", "whoami"], { timeout: 180_000 });
      const out = String(run.stdout ?? "");

      expect(
        run.status,
        `wrangler whoami failed:\n${out}${run.stderr ?? ""}`,
      ).toBe(0);
      // An unauthenticated session prints no scope lines at all.
      const granted = /^- ([a-z_]+)(?: \((write|read|admin)\))?\s*$/gm;
      const scopes = new Map();
      for (const match of out.matchAll(granted)) {
        scopes.set(match[1], match[2] ?? "(none)");
      }
      // The whoami table uses Unicode box-drawing borders, so match the id
      // itself: whoami prints exactly one 32-hex account id.
      const accountIds = [
        ...new Set([...out.matchAll(/[0-9a-f]{32}/g)].map((m) => m[0])),
      ];
      const accountId = accountIds.length === 1 ? accountIds[0] : null;

      // Must observe: the pinned account and the write scopes this task and
      // EDGE-007's cutover need.
      expect(
        accountIds,
        `expected exactly the pinned account id in whoami output, got ${accountIds.length === 1 ? accountId : `${accountIds.length} candidates`}`,
      ).toEqual([PINNED_ACCOUNT_ID]);
      expect(
        scopes.size,
        "empty scope list — unauthenticated session",
      ).toBeGreaterThan(0);
      expect(scopes.get("workers")).toBe("write");
      expect(scopes.get("workers_scripts")).toBe("write");
      expect(scopes.get("workers_routes")).toBe("write");

      // Expected-but-unverified, recorded here and NOT remediated: zone is
      // read-only and ssl_certs is absent. Whether Zone:Read suffices to
      // REASSIGN the existing custom domain is settled only by EDGE-007's
      // attach attempt, which halts with INSUFFICIENT_ZONE_SCOPE if refused.
      const record = {
        zone: scopes.get("zone"),
        zoneWrite: scopes.get("zone") === "write",
        sslCertsPresent: scopes.has("ssl_certs"),
        note: "expected-but-unverified: EDGE-007 halts with INSUFFICIENT_ZONE_SCOPE if the attach is refused",
      };
      expect(record.zone).toBe("read");
      expect(record.zoneWrite).toBe(false);
      expect(record.sslCertsPresent).toBe(false);

      evidence("edge-006-ac1-whoami.json", {
        accountId,
        scopes: Object.fromEntries(scopes),
        expectedButUnverified: record,
      });
    },
    240_000,
  );

  itEdge(
    "EDGE-006 AC-2: the production corpus has a figure-bearing shared document",
    () => {
      const run = spawn(
        "bash",
        ["packages/web/scripts/capture-circulating-baseline.sh"],
        {
          timeout: 900_000,
        },
      );
      const out = String(run.stdout ?? "");
      const summary =
        /^baseline: (\d+) circulating tokens, (\d+) carry figures, gate token: (.*?), expected figures: (\d+)$/m.exec(
          out,
        );

      expect(
        summary,
        `no baseline summary line in:\n${out}${run.stderr ?? ""}`,
      ).not.toBeNull();
      expect(
        existsSync(BASELINE_PATH),
        `baseline artifact missing at ${BASELINE_PATH}`,
      ).toBe(true);
      const artifact = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));

      const circulating = Number(summary[1]);
      const figureBearing = Number(summary[2]);
      const gateToken = summary[3];
      const expectedFigures = Number(summary[4]);

      if (run.status !== 0) {
        // The contract's fail-closed branch. It must name the halt exactly —
        // and the corpus assertion below then fails, which IS the honest
        // signal: the production corpus does not satisfy the gate's
        // figure-bearing precondition today.
        expect(
          String(run.stderr ?? ""),
          "a non-zero baseline exit must name NO_FIGURE_BEARING_SHARED_DOCUMENT",
        ).toContain("NO_FIGURE_BEARING_SHARED_DOCUMENT");
      }

      // Must observe: a real circulating corpus, and at least one
      // figure-bearing shared document to gate on.
      expect(
        figureBearing,
        `baseline: ${out.trim().split("\n").at(-1)}`,
      ).toBeGreaterThanOrEqual(1);
      expect(
        circulating,
        "no circulating tokens found in the production corpus",
      ).toBeGreaterThan(0);
      expect(
        artifact.gateToken,
        "artifact gateToken must match the printed summary",
      ).toBe(gateToken === "(none)" ? null : gateToken);
      expect(artifact.expectedFigures).toBe(expectedFigures);
      // Must not observe: a locally-seeded token standing in for a real one.
      for (const entry of artifact.tokens ?? []) {
        expect(String(entry.token)).not.toMatch(/^share-e2e-/);
      }
      expect(artifact.tokens?.length ?? 0).toBe(circulating);
    },
    1_200_000,
  );

  itEdge(
    "EDGE-006 AC-3: the Access service token is accepted by the policy",
    async () => {
      const { clientId, clientSecret } = requireAccessPair();
      const target = `${TUNNEL_ORIGIN}/article/share-e2e-figures`;

      const [credentialed, anonymous] = await Promise.all([
        fetch(target, {
          headers: {
            "CF-Access-Client-Id": clientId,
            "CF-Access-Client-Secret": clientSecret,
          },
          signal: AbortSignal.timeout(30_000),
        }),
        fetch(target, { signal: AbortSignal.timeout(30_000) }),
      ]);
      // Drain both bodies (connection hygiene only — nothing is printed).
      await credentialed.text();
      await anonymous.text();

      // The 404-vs-403 split IS the pass signal: Access admitted the service
      // token and the origin then reported no such document (that token exists
      // only in the local seed). Never print a secret value or its length.
      expect(
        credentialed.status,
        "Access rejected the service token (403)",
      ).toBe(404);
      expect(
        anonymous.status,
        "anonymous request was not refused by Access",
      ).toBe(403);

      evidence("edge-006-ac3-access-split.json", {
        origin: TUNNEL_ORIGIN,
        credentialedStatus: credentialed.status,
        anonymousStatus: anonymous.status,
        secretValuesPrinted: false,
      });
    },
    90_000,
  );

  itEdge(
    "EDGE-006 AC-4: the Worker is created then credentialed in the forced order",
    () => {
      // 1. deploy:preview FIRST — creates the Worker (workers_dev: true, NO
      //    routes). docs.holocrnlib.com stays on the incumbent throughout.
      const create = deployPreview();
      const createOut = String(create.stdout ?? "");
      expect(
        create.status,
        `deploy:preview failed:\n${createOut}${create.stderr ?? ""}`.slice(
          0,
          2000,
        ),
      ).toBe(0);
      const previewUrl = previewUrlOf(create);
      expect(
        previewUrl,
        `deploy output named no workers.dev address:\n${createOut}`,
      ).toBeTruthy();
      // Must not observe: a route/custom-domain binding in this config.
      // (wrangler's bindings summary legitimately echoes the PUBLIC_DOCS_ORIGIN
      // var VALUE, so only the route phrasing is disqualifying here.)
      const createOutLower = createOut.toLowerCase();
      expect(createOutLower).not.toContain("custom domain");
      expect(createOutLower).not.toMatch(/\nroutes?\s*[:=]/);

      // 2 + 3. ONLY NOW the secrets — piped from process.env via stdin (never
      // /dev/null, which wrangler would auto-answer into an empty secret).
      for (const secretName of EXPECTED_SECRETS) {
        const value = process.env[secretName];
        expect(
          value,
          `${secretName} missing from the environment`,
        ).toBeTruthy();
        const put = spawn(
          "npx",
          ["wrangler", "secret", "put", secretName, "--name", WORKER_NAME],
          { input: value, timeout: 300_000 },
        );
        const putOut = `${put.stdout ?? ""}${put.stderr ?? ""}`;
        expect(
          put.status,
          `secret put ${secretName} failed (value never printed):\n${putOut.slice(0, 800)}`,
        ).toBe(0);
        expect(putOut, `secret put ${secretName} did not confirm`).toContain(
          "Success! Uploaded secret",
        );
      }

      // 4. READ-ONLY list confirms exactly the pair.
      const names = secretNames().sort();
      expect(names).toEqual([...EXPECTED_SECRETS].sort());

      // 5. RE-DEPLOY so the running version carries the secrets — a secret set
      //    after the last deploy is not live until the next one.
      const redeploy = deployPreview();
      expect(
        redeploy.status,
        `post-secret re-deploy failed:\n${redeploy.stdout ?? ""}${redeploy.stderr ?? ""}`.slice(
          0,
          2000,
        ),
      ).toBe(0);
      expect(previewUrlOf(redeploy)).toBe(previewUrl);
      expect(String(redeploy.stdout ?? "").toLowerCase()).not.toContain(
        "custom domain",
      );

      // 6. The incumbent is untouched: no x-holocron-cache on the live hostname.
      expect(incumbentCacheHeaderCount()).toBe(0);

      evidence("edge-006-ac4-provisioning.json", {
        previewUrl,
        worker: WORKER_NAME,
        secretNames: EXPECTED_SECRETS,
        secretValuesPrinted: false,
        incumbentCacheHeaderCount: 0,
      });
    },
    1_800_000,
  );

  itEdge(
    "EDGE-006 TC-5: docs.holocrnlib.com still answers from the incumbent",
    () => {
      expect(incumbentCacheHeaderCount()).toBe(0);
    },
    90_000,
  );

  itEdge(
    "EDGE-006 AC-5: the provisioned Worker serves real production data at a preview address",
    async () => {
      expect(
        existsSync(BASELINE_PATH),
        "zone-baseline.json missing — run AC-2's capture-circulating-baseline.sh first",
      ).toBe(true);
      const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));

      // The gate token from the baseline; when the corpus halt left none (no
      // figure-bearing shared document exists in production today), fall back
      // to the first REAL circulating token the baseline recorded so the
      // serving chain is still proven end-to-end — and keep the figure clause
      // as an explicit, failing assertion naming the halt.
      const halt =
        "NO_FIGURE_BEARING_SHARED_DOCUMENT: the production corpus contains no currently-shared document whose body carries an image reference, so the gate's 'with its figures loaded' clause cannot be observed on any real pre-rewrite token.";
      const gateToken =
        baseline.gateToken ?? baseline.tokens?.[0]?.token ?? null;
      const expected =
        baseline.tokens?.find((entry) => entry.token === gateToken)?.figures ??
        baseline.expectedFigures ??
        0;
      expect(
        gateToken,
        `the baseline recorded no circulating token at all — ${halt}`,
      ).toBeTruthy();

      // Preview address from AC-4's evidence, or a fresh preview deploy when
      // this AC runs standalone.
      const evidencePath = path.join(
        EVIDENCE_DIR,
        "edge-006-ac4-provisioning.json",
      );
      let previewUrl = existsSync(evidencePath)
        ? (JSON.parse(readFileSync(evidencePath, "utf8")).previewUrl ?? null)
        : null;
      if (!previewUrl) {
        const fresh = deployPreview();
        expect(
          fresh.status,
          `standalone deploy:preview failed:\n${fresh.stderr ?? ""}`,
        ).toBe(0);
        previewUrl = previewUrlOf(fresh);
      }
      expect(previewUrl).toBeTruthy();

      const response = await fetch(`${previewUrl}/d/${gateToken}`, {
        signal: AbortSignal.timeout(60_000),
      });
      const body = await response.text();
      const imgCount = (body.match(/<img /g) ?? []).length;
      const cacheControl = (
        response.headers.get("cache-control") ?? ""
      ).replace(/\s+/g, " ");

      // Independent provisioning proof (runs even when the document path is
      // blocked upstream): the asset route skips the /d/:token boundary and
      // its hop does not content-negotiate — a 404 here is the ORIGIN's own
      // not-found after the Access-protected hop, proving vars + CF Access
      // secrets are live on the edge. Missing bindings would render the
      // 502 unavailable shape instead.
      const assetProbe = await fetch(
        `${previewUrl}/d/${gateToken}/assets/00000000-0000-4000-8000-000000000000`,
        { signal: AbortSignal.timeout(60_000) },
      );
      await assetProbe.text();

      // Record the observed facts BEFORE asserting, so a failure leaves
      // evidence for the reviewer.
      const diagnosis =
        response.status === 404 && body.includes("1042")
          ? "1042: proxy.ts's cache-fill subrequest re-enters this same Worker on the same zone, which real-edge refuses (service binding or global_fetch_strictly_public are the remedies); local wrangler dev allows the loop-back, so local suites never see this"
          : response.status === 502
            ? "502: the document hop fail-closed on the origin's answer — the deployed production origin serves text/html to Accept: application/json (its JSON branch is not in the production image), so fetchPublicDocument correctly reports unavailable"
            : "";
      evidence("edge-006-ac5-preview-serve.json", {
        previewUrl,
        tokenPrefix: String(gateToken).slice(0, 5),
        status: response.status,
        xHolocronCache: response.headers.get("x-holocron-cache"),
        cacheControl,
        imgCount,
        expectedFigures: expected,
        gateTokenPresentInBaseline: baseline.gateToken !== null,
        bodyHead: body.slice(0, 120),
        diagnosis,
        assetProbeStatus: assetProbe.status,
        assetProbeMeans:
          "404 = origin hop live (vars + secrets bound); 502 = bindings missing",
      });

      expect(
        response.status,
        `preview fetch returned ${response.status}${diagnosis ? ` — ${diagnosis}` : ""}: ${body.slice(0, 300)}`,
      ).toBe(200);
      expect(
        response.headers.get("x-holocron-cache"),
        "no x-holocron-cache header — the rewritten Worker did not answer",
      ).toBeTruthy();
      expect(cacheControl).toBe("public, max-age=60, s-maxage=60");
      // Identity: the served figure count must MATCH the baseline's own
      // recorded expectation for this token — never just "some images exist".
      expect(
        imgCount,
        `served ${imgCount} <img>, baseline expected ${expected} for ${gateToken}`,
      ).toBe(expected);
      // The figure-bearing clause of the gate: fails today by corpus fact.
      expect(expected, halt).toBeGreaterThanOrEqual(1);
    },
    600_000,
  );
});
