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
 *
 * The journey's revocation destroys shared seeded state; the managed harness
 * schedules the journey LAST and re-seeds afterwards (READ06-003 AC-2), and
 * every documented direct invocation is followed by
 * `pnpm seed:e2e --reset`.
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

/** The platform origin base (E2E_ORIGIN_URL repoints it in run commands only). */
export function resolveOriginBaseUrl(): string {
  return (process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111").replace(
    /\/+$/,
    "",
  );
}

export type DriverReceipt = {
  /** Always true on return — the driver exited 0 and printed its PASS record. */
  revoked: true;
  /** The driver's full stdout, including its pre/post origin GET records. */
  driverStdout: string;
};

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
        `stdout tail: ${driverStdout.split("\n").filter(Boolean).slice(-6).join(" / ")}\n` +
        `stderr tail: ${(result.stderr ?? "").split("\n").filter(Boolean).slice(-6).join(" / ")}`,
    );
  }
  if (!driverStdout.includes(DRIVER_PASS_RECORD)) {
    throw new Error(
      `READ06-003 journey fixture: the driver stdout does not carry the PASS record\n` +
        `stdout tail: ${driverStdout.split("\n").filter(Boolean).slice(-6).join(" / ")}`,
    );
  }
  return { revoked: true, driverStdout };
}
