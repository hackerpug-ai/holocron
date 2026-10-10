/**
 * MCP-005 — the share-link drivers, proven by real subprocesses.
 *
 * No mocks anywhere: every case spawns the ACTUAL driver script over the REAL
 * Hono origin on 127.0.0.1:4111 (POST /mcp, Bearer <run-scoped key>) against
 * real Postgres, and asserts its real stdout and exit status. The one opt-in
 * production lane (AC-7/TC-9) is skipped unless PLATFORM_IT=1 AND
 * VERIFY_ORIGIN_URL names the production origin — CI never depends on the
 * live zone.
 *
 * Run:
 *   PLATFORM_IT=1 bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-4"
 *   PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com \
 *     bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-7"
 *
 * Freshness recipe (AC-5): the Sprint-05 parser it spawns pins the FRESH
 * baseline (`2 article line(s)`), which only holds on the FIRST driver run
 * after a fresh origin boot — boot the origin immediately before this case
 * (HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun
 * packages/platform/src/index.ts). This file checks the log and names the
 * remedy instead of failing opaquely.
 */

import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mcpCallTool } from "../../scripts/lib/platform-mcp-call.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-06 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const MINT_REL = "packages/web/scripts/mint-e2e-share-link.mjs";
const REVOKE_REL = "packages/web/scripts/revoke-e2e-shared-document.mjs";
const SPRINT05_PARSER_REL =
  "packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs";
const ORIGIN_REQUEST_LOG =
  process.env.VERIFY_ORIGIN_REQUEST_LOG?.trim() ||
  path.join(REPO_ROOT, "packages/platform/.origin-request-log.jsonl");

const PLATFORM_IT = process.env.PLATFORM_IT === "1";
const itLive = PLATFORM_IT ? it : it.skip;

// The Sprint fixture pair (PLAT-012, seed v19).
const DOC_REVOKED = "00000000-0000-4000-8000-b00000000013";
const TOKEN_REVOKED = "share-e2e-revoked";
const DOC_LONG = "00000000-0000-4000-8000-b00000000012";
const TOKEN_LONG = "share-e2e-long";
// A well-formed UUID that is genuinely ABSENT from the corpus (TC-5): the
// probe really 404s against the real origin — no database is touched to
// manufacture the condition.
const DOC_ABSENT = "00000000-0000-4000-8000-ffffffffffff";

// The pinned loopback origin for every local case. Deliberately PINNED, not
// inherited: a stray production VERIFY_ORIGIN_URL in the developer shell must
// never reach a driver case that really revokes or mints.
const LOOPBACK_ORIGIN = "http://127.0.0.1:4111";
const RUN_KEY = "e2e-revoke-mcp-key";
const ORIGIN_BOOT_REMEDY =
  "HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=e2e-revoke-mcp-key bun packages/platform/src/index.ts";

const PRODUCTION_ORIGIN_HOST = "origin-docs.holocrnlib.com";
const ACCESS_403_HALT =
  "FAIL: the CF Access service token is not accepted by the Access policy " +
  "(403, identical to an anonymous request). Re-issue it and confirm it is " +
  "added to the Access application for origin-docs.holocrnlib.com.";

function assertLoopbackPinned() {
  const hostname = new URL(LOOPBACK_ORIGIN).hostname;
  const loopback =
    hostname === "127.0.0.1" ||
    hostname === "localhost" ||
    hostname === "::1" ||
    hostname === "[::1]";
  expect(
    loopback,
    `refusing to spawn a revoking/minting driver against non-loopback origin ${LOOPBACK_ORIGIN}`,
  ).toBe(true);
  return LOOPBACK_ORIGIN;
}

function localDriverEnv() {
  assertLoopbackPinned();
  return {
    ...process.env,
    HOLO_KEY_MCP: RUN_KEY,
    VERIFY_ORIGIN_URL: LOOPBACK_ORIGIN,
  };
}

function spawnNode(relPath, argv, env, timeoutMs) {
  return spawnSync("node", [path.join(REPO_ROOT, relPath), ...argv], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: timeoutMs,
    env,
  });
}

function detail(result) {
  return `--- exit ${result.status} ---\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`;
}

function seedCorpus() {
  // The documented corpus reset (the ONLY sanctioned write outside /mcp —
  // it is the platform's own seed CLI, never a direct driver SQL write).
  // Retried: the truncate can deadlock transiently against the running
  // origin's connection pool.
  let last = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    last = spawnSync("pnpm", ["seed:e2e", "--reset", "--json"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 300_000,
      env: process.env,
    });
    if (last.status === 0 && (last.stdout ?? "").includes('"ok": true')) {
      return last;
    }
    Bun.sleepSync(2_000 * attempt);
  }
  expect(
    last?.stdout ?? "",
    `seed:e2e --reset --json did not print ok:true after 3 attempts\n${detail(last ?? {})}`,
  ).toContain('"ok": true');
  return last;
}

function originLogMentions(token) {
  if (!fs.existsSync(ORIGIN_REQUEST_LOG)) return 0;
  return fs
    .readFileSync(ORIGIN_REQUEST_LOG, "utf8")
    .split("\n")
    .filter((line) => line.includes(`/article/${token}`)).length;
}

describe("MCP-005 — share-link drivers (real subprocesses, real stack)", () => {
  itLive(
    "MCP-005 AC-4: the mint driver drives the real MCP wire from a spawned shell and prints the no-drift verdict",
    () => {
      const run = spawnNode(MINT_REL, [], localDriverEnv(), 90_000);
      const out = run.stdout ?? "";

      expect(run.status, detail(run)).toBe(0);
      expect(out, detail(run)).toContain(
        "description origin == shareUrl origin -> https://docs.holocrnlib.com (no drift)",
      );
      expect(out, detail(run)).toContain(
        "AC-2 shape ^https://docs\\.holocrnlib\\.com/d/[A-Za-z0-9_-]+$ -> MATCH",
      );
      expect(out, detail(run)).toContain(
        "acceptance packages/web/lib/share-token.ts -> yes",
      );
      expect(out, detail(run)).toContain(
        "acceptance packages/docs-reader/src/reader.ts -> yes",
      );
      expect(out, detail(run)).toMatch(
        /shareUrl: https:\/\/docs\.holocrnlib\.com\/d\/\S+/,
      );
      expect(
        out.trimEnd().endsWith("mint-e2e-share-link: PASS"),
        detail(run),
      ).toBe(true);

      // Must-not-observe: the key value, a raw NOT_FOUND, or an unexplained run.
      expect(out, detail(run)).not.toContain(RUN_KEY);
      expect(out, detail(run)).not.toContain("NOT_FOUND");
      expect(out, detail(run)).toContain("served description: ");
      expect(run.stderr ?? "", detail(run)).not.toContain("FAIL:");
    },
    120_000,
  );

  itLive(
    "MCP-005 TC-5: with its target document absent the mint driver dies naming the seed remedy, never a raw NOT_FOUND",
    () => {
      const run = spawnNode(
        MINT_REL,
        ["--document-id", DOC_ABSENT],
        localDriverEnv(),
        90_000,
      );
      const err = run.stderr ?? "";

      expect(run.status, detail(run)).toBe(1);
      expect(err, detail(run)).toContain(
        `FAIL: document ${DOC_ABSENT} does not exist — run: pnpm seed:e2e --reset --json`,
      );
      expect(err, detail(run)).not.toContain("NOT_FOUND");
      // The probe precedes any mint: nothing was shared, no URL came back.
      expect(run.stdout ?? "", detail(run)).not.toContain("shareUrl:");
      expect(run.stdout ?? "", detail(run)).not.toContain(
        "tools/call share_document",
      );
    },
    120_000,
  );

  itLive(
    "MCP-005 AC-5: the default revoke run still satisfies the Sprint-05 verbatim parser, 0 cases skipped",
    () => {
      // Precondition: the Sprint-05 fixture must be PUBLIC with its seeded
      // token (the parser's first case pins pre-revocation 200) — restored
      // unconditionally over the seed CLI, the sanctioned reset path. The
      // origin request log must also be FRESH (the parser's baseline pin is
      // `2 article line(s)`, satisfied only on the first driver run after a
      // fresh origin boot).
      seedCorpus();
      const priorLines = originLogMentions(TOKEN_REVOKED);
      expect(
        priorLines,
        `origin request log already has ${priorLines} /article/${TOKEN_REVOKED} line(s) — ` +
          `the Sprint-05 parser pins the fresh baseline (2). Reboot the origin: ${ORIGIN_BOOT_REMEDY}`,
      ).toBe(0);

      // The UNTOUCHED Sprint-05 parser spawns the real driver with NO flags
      // and reads the four records verbatim.
      const parser = spawnSync("bun", ["test", SPRINT05_PARSER_REL], {
        cwd: REPO_ROOT,
        encoding: "utf8",
        timeout: 300_000,
        env: localDriverEnv(),
      });
      const parserOut = `${parser.stdout ?? ""}\n${parser.stderr ?? ""}`;
      expect(parser.status, `--- parser run ---\n${parserOut}`).toBe(0);
      // All four Sprint-05 cases really ran and passed under PLATFORM_IT=1 —
      // the summary, not a silent empty spawn, is the evidence.
      expect(parserOut, `--- parser run ---\n${parserOut}`).toContain(
        " 4 pass",
      );
      expect(parserOut, parserOut).toContain(" 0 fail");
      // Bun omits the summary skip line entirely when nothing is skipped, so
      // "0 skipped" is asserted negatively: any `N skip` summary or `(skip)`
      // case line is a FAILURE, not a pass.
      expect(
        parserOut,
        `a skipped live case is a FAILURE, not a pass:\n${parserOut}`,
      ).not.toMatch(/\d+ skip/);
      expect(parserOut, parserOut).not.toContain("(skip)");

      // Direct record evidence from THIS repo's driver (the fixture is now
      // revoked, so this is the idempotent replay: the same TOOL_CALL and
      // POST_404 records Sprint 05 shipped, byte for byte).
      const replay = spawnNode(REVOKE_REL, [], localDriverEnv(), 90_000);
      const out = replay.stdout ?? "";
      expect(replay.status, detail(replay)).toBe(0);
      expect(out, detail(replay)).toContain(
        `tools/call unshare_document via POST /mcp -> {"documentId":"${DOC_REVOKED}","isPublic":false}`,
      );
      expect(out, detail(replay)).toContain(
        `post-revocation GET /article/${TOKEN_REVOKED} -> 404`,
      );
      expect(out, detail(replay)).toMatch(
        new RegExp(
          `origin-log baseline for ${TOKEN_REVOKED}: \\d+ article line\\(s\\)`,
        ),
      );
      expect(
        out.trimEnd().endsWith("revoke-e2e-shared-document: PASS"),
        detail(replay),
      ).toBe(true);
    },
    420_000,
  );

  itLive(
    "MCP-005 AC-6: the targeted revoke withdraws share-e2e-long over the real wire and restores the corpus",
    () => {
      try {
        const run = spawnNode(
          REVOKE_REL,
          ["--document-id", DOC_LONG, "--token", TOKEN_LONG],
          localDriverEnv(),
          90_000,
        );
        const out = run.stdout ?? "";

        expect(run.status, detail(run)).toBe(0);
        expect(out, detail(run)).toContain(
          `tools/call unshare_document via POST /mcp -> {"documentId":"${DOC_LONG}","isPublic":false}`,
        );
        expect(out, detail(run)).toContain(
          `post-revocation GET /article/${TOKEN_LONG} -> 404`,
        );
        expect(
          out.trimEnd().endsWith("revoke-e2e-shared-document: PASS"),
          detail(run),
        ).toBe(true);
        // The flags, not the Sprint-05 defaults, named the target.
        expect(out, detail(run)).toContain(
          `pre-revocation GET /article/${TOKEN_LONG} ->`,
        );
        expect(out, detail(run)).not.toContain(DOC_REVOKED);
      } finally {
        // finally-equivalent: the corpus returns to 19 seeded documents even
        // when the assertions above fail.
        seedCorpus();
      }
    },
    420_000,
  );

  itLive(
    "MCP-005 AC-7 preflight: --fetch-live at a non-production origin fails at the deliberate preflight halt, never at the corpus probe",
    () => {
      // Cycle-3 regression for the reviewer's finding: fetchLive mode must not
      // run the LOCAL corpus-fixture probe/share against its (production)
      // origin. Pointed at a non-production origin it dies at the FORCED
      // preflight origin guard — before tools/list, before the corpus probe,
      // before any document exists.
      const run = spawnNode(
        MINT_REL,
        ["--fetch-live"],
        localDriverEnv(),
        90_000,
      );
      const err = run.stderr ?? "";
      expect(run.status, detail(run)).toBe(1);
      expect(err, detail(run)).toContain(
        "--fetch-live mints on the PRODUCTION origin only",
      );
      // Nothing entered the mint section: no tools/list print, no corpus
      // probe, no creation of any kind.
      const out = run.stdout ?? "";
      expect(out, detail(run)).not.toContain("served description:");
      expect(out, detail(run)).not.toContain("store_document");
      expect(out, detail(run)).not.toContain("shareUrl:");
      expect(out, detail(run)).not.toContain("does not exist");

      // The throwaway is the only shareable target in fetchLive mode: the
      // corpus-targeting flag is rejected outright.
      const flagged = spawnNode(
        MINT_REL,
        ["--fetch-live", "--document-id", DOC_REVOKED],
        localDriverEnv(),
        90_000,
      );
      expect(flagged.status, detail(flagged)).toBe(1);
      expect(flagged.stderr ?? "", detail(flagged)).toContain(
        "--fetch-live mints a PURPOSE-MADE throwaway",
      );
      expect(flagged.stdout ?? "", detail(flagged)).not.toContain("shareUrl:");
    },
    120_000,
  );

  // --- FIX-GATE06-3 AC-9: the opt-in production lane, restructured. Skipped
  // unless PLATFORM_IT=1 AND VERIFY_ORIGIN_URL names the production origin.
  // CI never touches the zone.
  const verifyOriginUrl = process.env.VERIFY_ORIGIN_URL?.trim() ?? "";
  let productionOrigin = false;
  try {
    productionOrigin =
      new URL(verifyOriginUrl).hostname === PRODUCTION_ORIGIN_HOST;
  } catch {
    productionOrigin = false;
  }
  const itProd = PLATFORM_IT && productionOrigin ? it : it.skip;

  // The test parses its expected values from the DRIVER'S OWN stdout — never
  // from literal placeholder text (FIX-GATE06-3 AC-9 point 5).
  function parseShareUrl(out) {
    return /^shareUrl: (\S+)$/m.exec(out)?.[1] ?? "";
  }
  function parseThrowawayId(out) {
    return /tools\/call store_document via POST \/mcp -> \{"documentId":"([0-9a-f-]{36})"/i.exec(
      out,
    )?.[1];
  }
  // Key-order-insensitive: parse the driver's printed unshare confirmation
  // JSON and compare BOTH identity fields (the wire's key order is an
  // implementation detail; the parsed comparison is strictly stronger than a
  // positional regex).
  function unshareConfirmed(out, throwawayId) {
    const line = out
      .split("\n")
      .find((candidate) =>
        candidate.startsWith("tools/call unshare_document via POST /mcp -> "),
      );
    if (!line) return false;
    try {
      const payload = JSON.parse(
        line.slice("tools/call unshare_document via POST /mcp -> ".length),
      );
      return payload.documentId === throwawayId && payload.isPublic === false;
    } catch {
      return false;
    }
  }

  itProd(
    "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked",
    () => {
      const env = {
        ...process.env,
        HOLO_KEY_MCP: process.env.HOLO_KEY_MCP?.trim() || RUN_KEY,
      };
      const run = spawnNode(MINT_REL, ["--fetch-live"], env, 240_000);
      const out = run.stdout ?? "";

      // Parse BEFORE asserting anything else (AC-9 point 5).
      const shareUrl = parseShareUrl(out);
      const throwawayId = parseThrowawayId(out);
      const cacheHeader = /x-holocron-cache: (.*)/.exec(out)?.[1] ?? "ABSENT";
      const confirmed = unshareConfirmed(out, throwawayId);
      const cleanupFailed = out.includes("CLEANUP FAILED");

      // The evidence write lands BEFORE the assertions so the artifact exists
      // fresh on every run, success or failure (AC-9 point 6).
      fs.mkdirSync(path.join(REPO_ROOT, ".tmp", "MCP-005"), {
        recursive: true,
      });
      fs.writeFileSync(
        path.join(REPO_ROOT, ".tmp", "MCP-005", "mcp-005-fetch-live.json"),
        `${JSON.stringify(
          {
            at: new Date().toISOString(),
            status: run.status,
            cacheHeader,
            throwawayId,
            unshareConfirmed: confirmed,
            cleanupFailed,
          },
          null,
          2,
        )}\n`,
      );

      // expectedBase is computed INDEPENDENTLY from the same default point 4
      // gives the driver, so a driver regression that silently reverted to
      // the wrong origin is still caught.
      const expectedBase =
        process.env.GATE06_LIVE_FETCH_BASE?.trim() ||
        "https://docs.holocrnlib.com";
      const livePath = shareUrl ? new URL(shareUrl).pathname : "";

      expect(out, detail(run)).toContain(
        `live GET ${expectedBase}${livePath} -> 200`,
      );
      expect(out, detail(run)).toContain(
        "live body carries the throwaway title -> yes",
      );
      expect(out, detail(run)).toMatch(/x-holocron-cache: (HIT|MISS)/);
      expect(
        confirmed,
        `no real unshare confirmation for ${throwawayId}:\n${detail(run)}`,
      ).toBe(true);
      expect(out, detail(run)).not.toContain("CLEANUP FAILED");
      expect(run.status, detail(run)).toBe(0);
    },
    300_000,
  );

  itProd(
    "MCP-005 TC-9c: a forced failure AFTER the share still revokes the throwaway — the finally is unconditional",
    () => {
      const env = {
        ...process.env,
        HOLO_KEY_MCP: process.env.HOLO_KEY_MCP?.trim() || RUN_KEY,
        GATE06_FORCE_SHARE_FAILURE: "1",
      };
      const run = spawnNode(MINT_REL, ["--fetch-live"], env, 240_000);
      const out = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;

      // The real id is still known for cleanup even though the share call
      // itself was corrupted.
      const throwawayId = parseThrowawayId(run.stdout ?? "");
      expect(
        throwawayId,
        `no real throwawayId in the store line:\n${detail(run)}`,
      ).toMatch(/^[0-9a-f-]{36}$/i);

      // Either outcome is genuinely possible here: the unshare confirmation
      // for the REAL id OR the CLEANUP FAILED remedy naming it — never
      // silence.
      const revoked = unshareConfirmed(out, throwawayId);
      const namedRemedy =
        out.includes("CLEANUP FAILED") && out.includes(throwawayId);
      expect(
        revoked || namedRemedy,
        `neither revocation nor a named cleanup remedy for ${throwawayId}:\n${detail(run)}`,
      ).toBe(true);
      expect(run.status, detail(run)).not.toBe(0);
    },
    300_000,
  );

  itProd(
    "MCP-005 TC-9d: a failed cleanup after a fully successful live fetch never grades green",
    async () => {
      const env = {
        ...process.env,
        HOLO_KEY_MCP: process.env.HOLO_KEY_MCP?.trim() || RUN_KEY,
        GATE06_FORCE_UNSHARE_FAILURE: "1",
      };
      const run = spawnNode(MINT_REL, ["--fetch-live"], env, 240_000);
      const out = run.stdout ?? "";
      const throwawayId = parseThrowawayId(out);

      // The live fetch itself succeeded on the REAL throwaway.
      expect(out, detail(run)).toContain(
        "live body carries the throwaway title -> yes",
      );
      expect(out, detail(run)).toMatch(/x-holocron-cache: (HIT|MISS)/);
      // The corrupted cleanup is plainly named — and the run is NOT a pass.
      expect(out, detail(run)).toContain("CLEANUP FAILED");
      expect(throwawayId, detail(run)).toMatch(/^[0-9a-f-]{36}$/i);
      expect(out, detail(run)).toContain(throwawayId);
      expect(run.status, detail(run)).not.toBe(0);
      expect(out, detail(run)).not.toContain(
        "mint-e2e-share-link --fetch-live: PASS",
      );

      // The forced run leaves the throwaway PUBLIC by design — revoke it for
      // real over the same tailnet MCP wire the driver itself uses, and fail
      // the test if even this cleanup cannot run (never leave a known leak
      // behind silently).
      const cleanup = await mcpCallTool({
        originUrl:
          process.env.ORIGIN_MCP_URL?.trim() ||
          "https://holocron.tail011a51.ts.net:44111",
        mcpKey: process.env.HOLO_KEY_MCP?.trim() || RUN_KEY,
        name: "unshare_document",
        args: { documentId: throwawayId },
        throwOnError: true,
      });
      let revoked;
      try {
        revoked = JSON.parse(cleanup.text);
      } catch {
        revoked = null;
      }
      expect(
        revoked?.documentId === throwawayId && revoked?.isPublic === false,
        `cleanup of the forced-leak throwaway ${throwawayId} failed:\n${cleanup.text.slice(0, 200)}`,
      ).toBe(true);
    },
    300_000,
  );

  itProd(
    "MCP-005 TC-9: a real 403 from the production Access policy halts the live run BEFORE anything is created",
    () => {
      // Strip the Access service token so the production origin really
      // answers 403 (identical to an anonymous request).
      const env = { ...process.env };
      delete env.CF_ACCESS_CLIENT_ID;
      delete env.CF_ACCESS_CLIENT_SECRET;
      const run = spawnNode(MINT_REL, ["--fetch-live"], env, 120_000);
      const err = run.stderr ?? "";

      expect(run.status, detail(run)).toBe(1);
      expect(err, detail(run)).toContain(ACCESS_403_HALT);
      // Nothing was created: the halt precedes the first tools/call.
      expect(run.stdout ?? "", detail(run)).not.toContain("store_document");
      expect(run.stdout ?? "", detail(run)).not.toContain("shareUrl:");
    },
    180_000,
  );
});
