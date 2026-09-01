/**
 * FIX-E2E-HARNESS-BOOT — run-scoped `.dev.vars` provisioning for the
 * e2e-web harness's managed Worker boot.
 *
 * `wrangler dev` derives Worker runtime bindings only from `wrangler.jsonc`
 * `vars` / `.dev.vars`. The public reader resolves `ORIGIN_BASE_URL` and the
 * CF Access tuple purely from those bindings (packages/web/lib/env.server.ts),
 * so a harness boot without provisioning fails every /d/* origin hop closed
 * (502 outage / asleep boundary) — exactly the REGATE-WEB-006 turnkey gap.
 *
 * The harness provisions a run-scoped `.dev.vars` into packages/web/ before
 * booting the built Worker:
 *
 *   - ORIGIN_BASE_URL       the booted Hono origin URL (routing, not secret)
 *   - CF_ACCESS_CLIENT_ID   local placeholder — the local origin does not
 *                           validate CF Access service tokens; the tuple only
 *                           exercises the boundary shape (same precedent as
 *                           REGATE-WEB-006's local dev-vars.env)
 *   - CF_ACCESS_CLIENT_SECRET  local placeholder, never a real value
 *
 * The file is written 0600, and removal on every terminal path removes ONLY
 * byte-identical harness provisioning — an operator file that appears (or is
 * swapped) mid-run is never deleted. An operator-provisioned `.dev.vars` at
 * provision time is refused fail-closed with the exact remedy, never
 * overwritten.
 */

import fs from "node:fs";
import path from "node:path";

export const DEV_VARS_FILE_NAME = ".dev.vars";

/** Non-secret local placeholder tuple (REGATE-WEB-006 precedent). */
export const LOCAL_CF_ACCESS_CLIENT_ID = "local-e2e-web-client-id";
export const LOCAL_CF_ACCESS_CLIENT_SECRET = "local-e2e-web-client-secret";

/**
 * The exact bytes the harness writes. Removal is content-gated on this, so a
 * stale or foreign file is never deleted by a harness exit.
 */
export function provisioningBody(originUrl) {
  return [
    `ORIGIN_BASE_URL=${originUrl}`,
    `CF_ACCESS_CLIENT_ID=${LOCAL_CF_ACCESS_CLIENT_ID}`,
    `CF_ACCESS_CLIENT_SECRET=${LOCAL_CF_ACCESS_CLIENT_SECRET}`,
    "",
  ].join("\n");
}

/**
 * Harness provisioning shape (any ORIGIN_BASE_URL value — a previous run's
 * origin URL is still harness provisioning, e.g. left by a SIGKILLed run,
 * which is why removal cannot run on that path).
 */
export function isHarnessProvisioningShape(content) {
  return new RegExp(
    `^ORIGIN_BASE_URL=(\\S+)\\nCF_ACCESS_CLIENT_ID=${LOCAL_CF_ACCESS_CLIENT_ID}\\nCF_ACCESS_CLIENT_SECRET=${LOCAL_CF_ACCESS_CLIENT_SECRET}\\n$`,
  ).test(content);
}

/**
 * Write the run-scoped .dev.vars for this run's origin URL.
 *
 * An existing file that already carries the exact harness provisioning shape
 * is ADOPTED (overwritten with this run's origin URL) — a hard-killed prior
 * harness cannot run its own cleanup, and refusing would wedge every
 * subsequent managed boot behind a manual rm. Any other existing content is
 * an operator file and is refused fail-closed; the harness never clobbers it.
 */
export function provisionWorkerDevVars({ webDir, originUrl }) {
  const devVarsPath = path.join(webDir, DEV_VARS_FILE_NAME);
  let adopted = false;
  if (fs.existsSync(devVarsPath)) {
    const existing = fs.readFileSync(devVarsPath, "utf8");
    if (!isHarnessProvisioningShape(existing)) {
      throw new Error(
        `a ${DEV_VARS_FILE_NAME} with non-harness content already exists in ${webDir} — the harness provisions its own ` +
          `run-scoped bindings and refuses to overwrite an operator-provisioned file; remove it first if the harness ` +
          `should manage bindings for this run`,
      );
    }
    adopted = true;
  }
  const body = provisioningBody(originUrl);
  fs.writeFileSync(devVarsPath, body, { mode: 0o600 });
  let removed = false;
  return {
    path: devVarsPath,
    originUrl,
    adopted,
    /**
     * Remove the provisioning — only if the file on disk is still byte-for-byte
     * what this run wrote (a foreign file is left untouched, loudly).
     */
    remove() {
      if (removed) return true;
      try {
        if (fs.existsSync(devVarsPath) && fs.readFileSync(devVarsPath, "utf8") !== body) {
          return false;
        }
        fs.rmSync(devVarsPath, { force: true });
        removed = true;
        return true;
      } catch {
        return false;
      }
    },
  };
}
