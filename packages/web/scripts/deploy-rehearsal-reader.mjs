import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { unstable_convertConfigBindingsToStartWorkerBindings as bindings } from "wrangler";

const web = resolve(import.meta.dirname, "..");
const worker = "holocron-web-rehearsal";
const origin = `https://${worker}.justin-d51.workers.dev`;
const archive = "holocron-archive-rehearsal";
const account = "d5110b1895ee190e145c0c8756f49879";

// Report every mismatch together. Values from an untrusted build must never
// reach the terminal, even when a credential was accidentally added to vars.
function wrongSettings(config) {
  const wrong = [];
  const { services, vars, assets, version_metadata, ...rest } = config;
  if (config.targetEnvironment !== "rehearsal") wrong.push("targetEnvironment");
  if (config.name !== worker) wrong.push("name");
  if (config.account_id !== account) wrong.push("account_id");
  if (config.workers_dev !== true) wrong.push("workers_dev");
  if (config.preview_urls !== false) wrong.push("preview_urls");
  if ("route" in config) wrong.push("route");
  if (!Array.isArray(config.routes) || config.routes.length)
    wrong.push("routes");
  if (config.keep_vars) wrong.push("keep_vars");
  if (assets?.binding !== "ASSETS") wrong.push("assets.binding (ASSETS)");
  if (version_metadata?.binding !== "CF_VERSION_METADATA") {
    wrong.push("version_metadata.binding (CF_VERSION_METADATA)");
  }
  if (vars?.PUBLIC_DOCS_ORIGIN !== origin)
    wrong.push("vars.PUBLIC_DOCS_ORIGIN");
  for (const key of Object.keys(vars ?? {})) {
    if (key !== "PUBLIC_DOCS_ORIGIN") wrong.push(`vars.${key}`);
  }

  function checkService(binding, service, entrypoint) {
    const matches = services.filter((item) => item.binding === binding);
    if (matches.length !== 1) {
      wrong.push(binding);
      return;
    }
    const [item] = matches;
    if (item.service !== service) wrong.push(`${binding}.service`);
    if (item.entrypoint !== entrypoint) wrong.push(`${binding}.entrypoint`);
    if ("environment" in item) wrong.push(`${binding}.environment`);
  }
  if (Array.isArray(services)) {
    checkService("SELF", worker);
    checkService("ARCHIVE", archive, "PublicReader");
    if (services.length !== 2) wrong.push("services");
  } else {
    wrong.push("services", "SELF", "ARCHIVE");
  }

  // The flattened config contains empty defaults for many binding types.
  // Ask Wrangler which remaining fields actually introduce bindings.
  if (config.d1_databases?.length) wrong.push("d1_databases");
  if (config.r2_buckets?.length) wrong.push("r2_buckets");
  for (const name of Object.keys(bindings(rest))) wrong.push(`binding ${name}`);
  return wrong;
}

function run(command, args, env) {
  // Both tools can echo configuration values in diagnostics.
  const result = spawnSync(command, args, {
    cwd: web,
    env,
    stdio: "ignore",
    timeout: 1_200_000,
  });
  return result.status === 0;
}

function main(args) {
  if (args.length > 1 || (args.length === 1 && args[0] !== "--dry-run")) {
    console.error(
      "Usage: pnpm -C packages/web run deploy:rehearsal [--dry-run]",
    );
    return 1;
  }
  const dryRun = args.includes("--dry-run");
  const buildEnv = { ...process.env, CLOUDFLARE_ENV: "rehearsal" };
  for (const key of [
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_API_KEY",
    "CF_API_TOKEN",
    "CF_API_KEY",
  ]) {
    delete buildEnv[key];
  }
  console.log("Building the rehearsal reader…");
  if (!run("vinext", ["build"], buildEnv)) {
    console.error("Rehearsal refused. vinext build failed.");
    return 1;
  }

  // Both environments overwrite dist and the Wrangler redirect. Pin the
  // checked config and its relative assets together for this invocation.
  const snapshot = mkdtempSync(join(tmpdir(), "holocron-rehearsal-"));
  try {
    cpSync(join(web, "dist"), snapshot, {
      recursive: true,
      filter: (path) => !path.endsWith("/.dev.vars"),
    });
    const path = join(snapshot, "server/wrangler.json");
    const wrong = wrongSettings(JSON.parse(readFileSync(path, "utf8")));
    if (wrong.length) {
      console.error(`Rehearsal refused. Check ${wrong.join(", ")}.`);
      return 1;
    }
    console.log(`Worker ${worker} at ${origin}`);
    console.log(
      `SELF → ${worker}, ARCHIVE → ${archive}#PublicReader, ASSETS, CF_VERSION_METADATA`,
    );
    console.log("No routes, preview URLs, ORIGIN_BASE_URL, D1 or R2.");
    // The Vite plugin has already resolved the environment. Wrangler must
    // use this exact file without applying another environment or CLI overrides.
    const deployArgs = ["deploy", "--config", path];
    if (dryRun) deployArgs.push("--dry-run");
    if (
      !run("wrangler", deployArgs, {
        ...(dryRun ? buildEnv : process.env),
        CLOUDFLARE_ENV: "",
        CLOUDFLARE_ACCOUNT_ID: account,
      })
    ) {
      console.error("Wrangler failed for the rehearsal reader.");
      return 1;
    }
    console.log(
      dryRun ? "Dry run complete, no upload." : "Rehearsal reader deployed.",
    );
    return 0;
  } catch {
    console.error(
      "Rehearsal refused. Cannot check the built dist/server/wrangler.json.",
    );
    return 1;
  } finally {
    rmSync(snapshot, { recursive: true, force: true });
  }
}

process.exitCode = main(process.argv.slice(2));
