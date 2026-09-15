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
 *   - BETTER_AUTH_SECRET    SHELL07-005's fixed local dev secret (never a
 *                           production-secret shape; the deployed Worker gets
 *                           its real secret only via `wrangler secret put`,
 *                           SHELL07-013)
 *   - BETTER_AUTH_URL       pinned to the default harness base URL —
 *                           lib/auth.ts's trustedOrigins pin the operator
 *                           surface to 127.0.0.1:8788 (SHELL07-001)
 *   - AUTH_ALLOW_BOOTSTRAP  opens /api/auth/sign-up/email for exactly this
 *                           run (the bootstrap guard in lib/auth.ts
 *                           hooks.before)
 *   - HOLO_KEY_WEB          SHELL07-009's run-scoped web-scope key, resolved
 *                           by resolveE2eWebKey (the ONE ambient-wins
 *                           expression shared with the harness's origin-boot
 *                           env and Playwright export seams)
 *
 * The file is written 0600, and removal on every terminal path removes ONLY
 * byte-identical harness provisioning — an operator file that appears (or is
 * swapped) mid-run is never deleted. An operator-provisioned `.dev.vars` at
 * provision time is refused fail-closed with the exact remedy, never
 * overwritten.
 *
 * Adoption contract: `isHarnessProvisioningShape` recognizes EVERY provisioning
 * generation this harness lineage has ever written (including the historical
 * appends EDGE-005's PUBLIC_DOCS_ORIGIN line and SHELL07-005's BETTER_AUTH_*
 * block), so a `.dev.vars` left by a hard-killed prior run is adopted instead
 * of wedging every later boot behind a manual rm.
 */

import fs from "node:fs";
import path from "node:path";

export const DEV_VARS_FILE_NAME = ".dev.vars";

/** Non-secret local placeholder tuple (REGATE-WEB-006 precedent). */
export const LOCAL_CF_ACCESS_CLIENT_ID = "local-e2e-web-client-id";
export const LOCAL_CF_ACCESS_CLIENT_SECRET = "local-e2e-web-client-secret";

/** EDGE-005: the canonical public docs origin binding (routing, not secret). */
export const PUBLIC_DOCS_ORIGIN_BINDING = "https://docs.holocrnlib.com";

/**
 * SHELL07-005: the BETTER_AUTH_SECRET the run-scoped .dev.vars carries
 * locally. A FIXED local dev value, deliberately not a production-secret
 * shape, padded past BetterAuth's 32-char minimum — the deployed Worker
 * receives its real secret only via `wrangler secret put` (SHELL07-013).
 * These exact provisioning bytes are SHELL07-009's adoption contract
 * (isHarnessProvisioningShape) — keep them stable.
 */
export const LOCAL_BETTER_AUTH_SECRET = "local-e2e-web-better-auth-secret-0123456789abcdef";

/**
 * SHELL07-005: pinned to the default harness base URL — lib/auth.ts's
 * trustedOrigins pin the operator surface to 127.0.0.1:8788 (SHELL07-001).
 */
export const BETTER_AUTH_URL_BINDING = "http://127.0.0.1:8788";

/** The sprint's pinned run-scoped e2e web key (the PLAT-013 HOLO_KEY_MCP precedent). */
export const E2E_WEB_KEY_DEFAULT = "e2e-web-bff-key";

/**
 * SHELL07-009: the ONE ambient-wins resolution expression for the run-scoped
 * web key, shared by all three harness seams — the origin boot env, the
 * .dev.vars provisioning line, and the Playwright-env export (as
 * E2E_HOLO_KEY_WEB): an operator-exported HOLO_KEY_WEB is authoritative,
 * else the sprint's pinned default. Run-scoped only — NEVER committed to
 * root .env, .env.example, or secrets.yaml (a committed key changes what
 * the public surface can be driven to do).
 */
export function resolveE2eWebKey(env = process.env) {
  return env.HOLO_KEY_WEB?.trim() || E2E_WEB_KEY_DEFAULT;
}

/**
 * The exact bytes the harness writes. Removal is content-gated on this, so a
 * stale or foreign file is never deleted by a harness exit.
 */
export function provisioningBody(originUrl) {
  return [
    `ORIGIN_BASE_URL=${originUrl}`,
    `CF_ACCESS_CLIENT_ID=${LOCAL_CF_ACCESS_CLIENT_ID}`,
    `CF_ACCESS_CLIENT_SECRET=${LOCAL_CF_ACCESS_CLIENT_SECRET}`,
    `BETTER_AUTH_SECRET=${LOCAL_BETTER_AUTH_SECRET}`,
    `BETTER_AUTH_URL=${BETTER_AUTH_URL_BINDING}`,
    "AUTH_ALLOW_BOOTSTRAP=1",
    `HOLO_KEY_WEB=${resolveE2eWebKey()}`,
    "",
  ].join("\n");
}

/**
 * Harness provisioning shape — every generation this lineage has written:
 *
 *   gen0  head                                (module 3-line, pre-EDGE-005)
 *   gen1  head + PUBLIC_DOCS_ORIGIN           (EDGE-005)
 *   gen2  head + PUBLIC_DOCS_ORIGIN + auth    (SHELL07-005 — no HOLO_KEY_WEB)
 *   gen3  head + auth + HOLO_KEY_WEB          (SHELL07-009 provisioningBody)
 *   gen4  head + auth + HOLO_KEY_WEB + docs   (this run's on-disk file: the
 *                                              harness appends the docs line
 *                                              after the module provisioning)
 *
 * Any ORIGIN_BASE_URL / HOLO_KEY_WEB value is still harness provisioning (a
 * previous run booted on a relocated port or under an ambient key); every
 * other byte is an exact harness literal. Anything else is an operator file
 * and is refused fail-closed by provisionWorkerDevVars.
 */
export function isHarnessProvisioningShape(content) {
  const re = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const head =
    "ORIGIN_BASE_URL=\\S+\n" +
    `CF_ACCESS_CLIENT_ID=${re(LOCAL_CF_ACCESS_CLIENT_ID)}\n` +
    `CF_ACCESS_CLIENT_SECRET=${re(LOCAL_CF_ACCESS_CLIENT_SECRET)}\n`;
  const docs = `PUBLIC_DOCS_ORIGIN=${re(PUBLIC_DOCS_ORIGIN_BINDING)}\n`;
  const auth =
    `BETTER_AUTH_SECRET=${re(LOCAL_BETTER_AUTH_SECRET)}\n` +
    `BETTER_AUTH_URL=${re(BETTER_AUTH_URL_BINDING)}\n` +
    "AUTH_ALLOW_BOOTSTRAP=1\n";
  const key = "HOLO_KEY_WEB=\\S+\n";
  const generations = [
    `${head}`,
    `${head}${docs}`,
    `${head}${docs}${auth}`,
    `${head}${auth}${key}`,
    `${head}${auth}${key}${docs}`,
  ];
  return new RegExp(`^(?:${generations.join("|")})$`).test(content);
}

/**
 * Write the run-scoped .dev.vars for this run's origin URL.
 *
 * An existing file that already carries a known harness provisioning shape
 * (any generation — see isHarnessProvisioningShape) is ADOPTED (overwritten
 * with this run's provisioning) — a hard-killed prior harness cannot run its
 * own cleanup, and refusing would wedge every subsequent managed boot behind
 * a manual rm. Any other existing content is an operator file and is refused
 * fail-closed; the harness never clobbers it.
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
