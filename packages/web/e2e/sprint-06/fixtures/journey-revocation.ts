import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * READ06-003 — the j-cold-forward journey's REAL revocation fixture.
 *
 * The journey withdraws its OWN subject (the long-form document 18, token
 * share-e2e-long) through MCP-005's targetable revoke driver — the real
 * platform API, never a navigation to a pre-dead token, never a direct DB
 * write. This module owns the invocation so the spec carries only
 * assertions:
 *
 *   - `JOURNEY_SHARE_TOKEN` / `JOURNEY_DOCUMENT_ID` — the journey's seeded
 *     subject (documents row 18 / token share-e2e-long, seed v19).
 *   - `resolveOriginBaseUrl()` — the platform origin for the privileged hops
 *     (E2E_ORIGIN_URL repoints it in run commands only; this module reads
 *     it, never assigns it).
 *   - `revokeJourneyDocumentViaDriver()` — spawns
 *     `node packages/web/scripts/revoke-e2e-shared-document.mjs
 *     --document-id <id> --token share-e2e-long` as a REAL child process,
 *     which drives `initialize` then `tools/call unshare_document` over
 *     POST /mcp with `Bearer $HOLO_KEY_MCP`, prints its pre/post origin GETs
 *     and dies non-zero on anything but success. This module fails closed on
 *     a missing key BEFORE spawning, and throws with the driver's captured
 *     output unless the run printed its `revoke-e2e-shared-document: PASS`
 *     record. This file NEVER writes the driver — MCP-005 owns it; the four
 *     printed tail lines are a contract consumed verbatim.
 *   - `restoreJourneyCorpusViaSeed()` — FIX-GATE06-2: spawns the real
 *     `holo seed:e2e --reset --json` entrypoint (the same command harness
 *     Gate 10 runs) so the journey's teardown puts share-e2e-long back
 *     without writing a single row itself. It throws with the seed's own
 *     errors and the DATABASE_URL remedy unless the report says "ok": true.
 *
 * The journey's revocation destroys shared seeded state; the journey's own
 * teardown restores it on every run through `restoreJourneyCorpusViaSeed()`,
 * and the managed harness still re-seeds after its journey pass (Gate 10).
 */

/** The journey's seeded subject: the long-form document's public token. */
export const JOURNEY_SHARE_TOKEN = "share-e2e-long";
/** The document id the MCP unshare_document tool looks up. */
export const JOURNEY_DOCUMENT_ID = "00000000-0000-4000-8000-b00000000012";

/** Absolute repo root (packages/web/e2e/sprint-06/fixtures → five up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
  "..",
);

/** MCP-005's driver, consumed verbatim — never written by this sprint. */
const DRIVER_PATH = path.join(
  "packages",
  "web",
  "scripts",
  "revoke-e2e-shared-document.mjs",
);

/** The driver's terminal PASS record, parsed verbatim from its stdout. */
export const DRIVER_PASS_RECORD = "revoke-e2e-shared-document: PASS";

const MCP_KEY_EXPORT_REMEDY = "export HOLO_KEY_MCP=e2e-revoke-mcp-key";
const DRIVER_TIMEOUT_MS = 120_000;

/** The corpus restore entrypoint — byte-identical to harness Gate 10's. */
const RESTORE_ARGS = [
  "packages/platform/src/cli/holo.ts",
  "seed:e2e",
  "--reset",
  "--json",
];
export const RESTORE_COMMAND = `bun ${RESTORE_ARGS.join(" ")}`;
const RESTORE_DATABASE_REMEDY =
  "set DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod";
const RESTORE_TIMEOUT_MS = 300_000;

/** The platform origin base (E2E_ORIGIN_URL repoints it in run commands only). */
export function resolveOriginBaseUrl(): string {
  return (process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111").replace(
    /\/+$/,
    "",
  );
}

/** Last non-empty lines of a child's output, joined for an error message. */
function outputTail(output: string | null | undefined): string {
  return (output ?? "").split("\n").filter(Boolean).slice(-6).join(" / ");
}

export type DriverReceipt = {
  /** Always true on return — the driver exited 0 and printed its PASS record. */
  revoked: true;
  /** The driver's full stdout, including its pre/post origin GET records. */
  driverStdout: string;
  /** The status the driver's own pre-revocation GET printed (null if absent). */
  preStatus: number | null;
  /** The status the driver's own post-revocation GET printed (null if absent). */
  postStatus: number | null;
};

/** Parse `<phase>-revocation GET /article/<token> -> <status>` from the driver. */
function driverStatus(stdout: string, phase: "pre" | "post"): number | null {
  const match = new RegExp(
    `${phase}-revocation GET /article/${JOURNEY_SHARE_TOKEN} -> (\\d{3})`,
  ).exec(stdout);
  return match ? Number(match[1]) : null;
}

/**
 * Drive MCP-005's targetable revoke driver against the journey's document —
 * a real child process over the real MCP wire. Throws (never skips) on a
 * missing run-scoped key, a non-zero driver exit, or a stdout missing the
 * `revoke-e2e-shared-document: PASS` record.
 */
export function revokeJourneyDocumentViaDriver(): DriverReceipt {
  const mcpKey = process.env.HOLO_KEY_MCP?.trim() ?? "";
  if (!mcpKey) {
    throw new Error(
      `READ06-003 journey fixture: no run-scoped MCP key in the environment — refusing to skip the revoke. Set it and re-run: ${MCP_KEY_EXPORT_REMEDY}`,
    );
  }

  const result = spawnSync(
    "node",
    [
      DRIVER_PATH,
      "--document-id",
      JOURNEY_DOCUMENT_ID,
      "--token",
      JOURNEY_SHARE_TOKEN,
    ],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: DRIVER_TIMEOUT_MS,
      killSignal: "SIGKILL",
      maxBuffer: 16 * 1024 * 1024,
      env: {
        ...process.env,
        HOLO_KEY_MCP: mcpKey,
        VERIFY_ORIGIN_URL: resolveOriginBaseUrl(),
      },
    },
  );

  const driverStdout = result.stdout ?? "";
  if (result.error) {
    throw new Error(
      `READ06-003 journey fixture: the revoke driver could not be spawned (${result.error.message})`,
    );
  }
  if (result.status !== 0) {
    throw new Error(
      `READ06-003 journey fixture: the revoke driver exited ${result.status} (wanted 0)\n` +
        `stdout tail: ${outputTail(driverStdout)}\n` +
        `stderr tail: ${outputTail(result.stderr)}`,
    );
  }
  if (!driverStdout.includes(DRIVER_PASS_RECORD)) {
    throw new Error(
      `READ06-003 journey fixture: the driver stdout does not carry the PASS record\n` +
        `stdout tail: ${outputTail(driverStdout)}`,
    );
  }
  return {
    revoked: true,
    driverStdout,
    preStatus: driverStatus(driverStdout, "pre"),
    postStatus: driverStatus(driverStdout, "post"),
  };
}

/** The fields of the seed's `--json` report the restore record carries. */
export type RestoreReceipt = {
  ok: true;
  database: string;
  seed_version: number;
  documents: number;
  document_assets: number;
};

/**
 * FIX-GATE06-2 — restore the corpus the journey's revocation destroyed,
 * through the real seed entrypoint only (never a row write from a test).
 * HOLO_E2E_ORIGIN_BASE_URL pins document 12's absolute figure URLs to the
 * serving origin, exactly as harness Gate 10 does. Throws — naming the
 * DATABASE_URL remedy — on a spawn error, a non-zero exit, or any report
 * that does not say "ok": true (a refused database included).
 */
export function restoreJourneyCorpusViaSeed(): RestoreReceipt {
  const result = spawnSync("bun", RESTORE_ARGS, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: RESTORE_TIMEOUT_MS,
    killSignal: "SIGKILL",
    maxBuffer: 16 * 1024 * 1024,
    env: {
      ...process.env,
      HOLO_E2E_ORIGIN_BASE_URL: resolveOriginBaseUrl(),
    },
  });

  const stdout = result.stdout ?? "";
  let report:
    | (Omit<RestoreReceipt, "ok"> & { ok?: unknown; errors?: string[] })
    | null = null;
  try {
    report = JSON.parse(
      stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1),
    );
  } catch {
    report = null;
  }
  if (result.error || result.status !== 0 || !report || report.ok !== true) {
    throw new Error(
      `FIX-GATE06-2 journey restore: \`${RESTORE_COMMAND}\` did not report "ok": true ` +
        `(exit ${result.status}${result.error ? `, ${result.error.message}` : ""}) — share-e2e-long stays revoked, ` +
        `so every links flow played after this journey sees a 404. ` +
        `If the seed refused the database, ${RESTORE_DATABASE_REMEDY} and re-run.\n` +
        `seed errors: ${report?.errors?.join(" / ") || "(no JSON report)"}\n` +
        `stdout tail: ${outputTail(stdout)}\n` +
        `stderr tail: ${outputTail(result.stderr)}`,
    );
  }
  return {
    ok: true,
    database: report.database,
    seed_version: report.seed_version,
    documents: report.documents,
    document_assets: report.document_assets,
  };
}
