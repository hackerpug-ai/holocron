#!/usr/bin/env node
/**
 * SHELL07-005 — idempotent operator bootstrap through BetterAuth's REAL
 * sign-up endpoint.
 *
 * The operator credential exists ONLY through this script's POST to
 * /api/auth/sign-up/email against a running Worker (the local harness Worker
 * with AUTH_ALLOW_BOOTSTRAP provisioned, or the deployed zone with the flag
 * temporarily set — SHELL07-013's put-flag / bootstrap / delete-flag
 * sequence). There is no SQL here and no other write path: a hand-inserted
 * hash row is exactly what this script exists to make unnecessary (a stubbed
 * seed would leave a row the real scrypt verify cannot open).
 *
 * Idempotent by contract: local D1 persists across harness runs while
 * Postgres resets, so re-running against a D1 that already holds the exact
 * operator probes sign-in first and reports already-present with exit 0 —
 * already-present is a success path, never an error.
 *
 * The password is accepted on argv (local-dev credential / operator-supplied
 * production value) and never printed, logged, or echoed by this script.
 */

const SIGN_UP_PATH = "/api/auth/sign-up/email";
const SIGN_IN_PATH = "/api/auth/sign-in/email";
/** Matches the name SHELL07-001's landed fixture created. */
const OPERATOR_NAME = "Operator";

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(arg);
    }
  }
  return args;
}

function usage() {
  return [
    "usage: node packages/web/scripts/auth-bootstrap.mjs \\",
    "         --base-url http://127.0.0.1:8788 \\",
    "         --email operator@holocron.local \\",
    "         --password <local-dev or operator-supplied password>",
  ].join("\n");
}

function fail(message) {
  process.stderr.write(`auth-bootstrap: FAILED — ${message}\n`);
  process.exit(1);
}

/**
 * POST a JSON auth payload. The explicit Origin (derived from --base-url) is
 * the honest browser-shaped request: it passes BetterAuth's origin check on
 * the deployed zone, and locally wrangler's custom-domain route rewrite
 * carries it the rest of the way (lib/auth.ts TRUSTED_ORIGINS).
 */
async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: new URL(url).origin,
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Non-JSON body (e.g. an HTML error page) — the status line still names it.
  }
  return { response, json };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const baseUrl = args["base-url"];
  const email = args.email;
  const password = args.password;
  if (!baseUrl || !email || !password || password === true) {
    process.stderr.write(usage());
    process.exit(2);
  }
  let origin;
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    fail(`--base-url "${baseUrl}" is not a parseable URL`);
  }

  // 1. Idempotency probe: if the exact credential already signs in, the
  //    operator is present — report and exit 0. (This also proves the stored
  //    scrypt hash opens with this password; a hand-inserted row would not.)
  const signIn = await postJson(`${origin}${SIGN_IN_PATH}`, {
    email,
    password,
  });
  if (signIn.response.status === 200) {
    process.stdout.write(
      `auth-bootstrap: already-present — ${email} signs in via POST ${SIGN_IN_PATH} (HTTP 200) against ${origin}\n`,
    );
    return;
  }
  if (signIn.response.status === 429) {
    fail(
      `the sign-in probe was rate-limited (HTTP 429; lib/auth.ts caps /sign-in/email at 10/min) — wait and re-run`,
    );
  }

  // 2. Create through the REAL sign-up endpoint.
  const signUp = await postJson(`${origin}${SIGN_UP_PATH}`, {
    name: OPERATOR_NAME,
    email,
    password,
  });
  if (signUp.response.status === 200) {
    const userId =
      typeof signUp.json?.user?.id === "string"
        ? ` (user id ${signUp.json.user.id})`
        : "";
    process.stdout.write(
      `auth-bootstrap: created — ${email} created via POST ${SIGN_UP_PATH} (HTTP 200) against ${origin}${userId}\n`,
    );
    return;
  }
  const code = typeof signUp.json?.code === "string" ? signUp.json.code : "";
  const message =
    typeof signUp.json?.message === "string" ? signUp.json.message : "";
  if (signUp.response.status === 403) {
    fail(
      `sign-up was refused (HTTP 403${message ? `: ${message}` : ""}) — AUTH_ALLOW_BOOTSTRAP is absent on the target Worker; set it for this bootstrap only (local: the harness .dev.vars provisioning; deployed: \`wrangler secret put AUTH_ALLOW_BOOTSTRAP\`, then delete it after)`,
    );
  }
  if (code === "USER_ALREADY_EXISTS" || /already exists/i.test(message)) {
    fail(
      `${email} already exists with a DIFFERENT password (sign-up answered ${code || "USER_ALREADY_EXISTS"}) — the credential in D1 does not match the one supplied; resolve the stored credential before re-running`,
    );
  }
  const bodyExcerpt =
    message ||
    (signUp.json
      ? JSON.stringify(signUp.json).slice(0, 200)
      : "(non-JSON body)");
  fail(
    `POST ${SIGN_UP_PATH} answered HTTP ${signUp.response.status} — ${bodyExcerpt}`,
  );
}

try {
  await main();
} catch (error) {
  fail(
    `the request to the target Worker failed — ${error?.message ?? String(error)} (is the Worker serving the --base-url?)`,
  );
}
