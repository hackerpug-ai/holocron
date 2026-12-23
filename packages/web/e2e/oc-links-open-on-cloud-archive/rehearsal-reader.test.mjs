// node --test packages/web/e2e/oc-links-open-on-cloud-archive/rehearsal-reader.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { experimental_readRawConfig, unstable_dev } from "wrangler";

const web = resolve(import.meta.dirname, "../..");
const { packageManager } = JSON.parse(
  readFileSync(resolve(web, "../../package.json"), "utf8"),
);
const worker = "holocron-web-rehearsal";
const address = "https://holocron-web-rehearsal.justin-d51.workers.dev";
const archive = "holocron-archive-rehearsal";
const source = experimental_readRawConfig({
  config: join(web, "wrangler.jsonc"),
}).rawConfig;

// Build the actual package in isolation. Negative cases change only this copy,
// and neither a developer's .dev.vars nor a prior build can enter the proof.
const cwd = mkdtempSync(resolve(web, "../../.tmp/rehearsal-reader-"));
const config = join(cwd, "dist/server/wrangler.json");
after(() => rmSync(cwd, { recursive: true, force: true }));
before(() => {
  cpSync(web, cwd, {
    recursive: true,
    filter: (path) =>
      !/\/(?:node_modules|dist|\.next|\.wrangler|\.vinext|\.env.*|\.dev\.vars.*)$/.test(
        path,
      ),
  });
  if (existsSync(join(web, "node_modules"))) {
    symlinkSync(join(web, "node_modules"), join(cwd, "node_modules"), "dir");
  }
});

function run(...args) {
  const result = spawnSync("corepack", [packageManager, "run", ...args], {
    cwd,
    env: {
      PATH: process.env.PATH,
      GOMAXPROCS: process.env.GOMAXPROCS,
      RAYON_NUM_THREADS: process.env.RAYON_NUM_THREADS,
      HOME: process.env.HOME,
      CI: "1",
      NEXT_TELEMETRY_DISABLED: "1",
      WRANGLER_SEND_METRICS: "false",
    },
    encoding: "utf8",
    timeout: 600_000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return { status: result.status, output: result.stdout + result.stderr };
}

function built() {
  return JSON.parse(readFileSync(config, "utf8"));
}

test("AC-3 default build and both production commands retain their targets", () => {
  const { scripts } = JSON.parse(
    readFileSync(join(cwd, "package.json"), "utf8"),
  );
  assert.equal(scripts.deploy, "node scripts/promote-web-version.mjs");
  assert.equal(scripts["deploy:preview"], "vinext build && wrangler deploy");
  const result = run("build:worker");
  assert.equal(result.status, 0, result.output);
  const target = built();
  assert.equal(target.name, "holocron-web");
  assert.equal(target.workers_dev, false);
  assert.deepEqual(target.routes, [
    { pattern: "docs.holocrnlib.com", custom_domain: true },
  ]);
  assert.deepEqual(target.services, [
    { binding: "SELF", service: "holocron-web" },
  ]);
  assert.deepEqual(target.d1_databases, [
    {
      binding: "DB",
      database_name: "holocron-web-auth",
      database_id: "9e0da5da-0fdf-4610-9bf3-2ef7e02d236c",
      migrations_dir: "../../migrations",
    },
  ]);
  assert.deepEqual(target.r2_buckets, []);
  assert.equal(target.assets.binding, "ASSETS");
  assert.equal(target.version_metadata.binding, "CF_VERSION_METADATA");
  assert.deepEqual(target.vars, {
    ORIGIN_BASE_URL: "https://origin-docs.holocrnlib.com",
    PUBLIC_DOCS_ORIGIN: "https://docs.holocrnlib.com",
    BETTER_AUTH_URL: "https://docs.holocrnlib.com",
  });
});

test("AC-1/4 dry run rebuilds for rehearsal and workerd serves the withdrawn page", async () => {
  const { status, output } = run("deploy:rehearsal", "--dry-run");
  assert.equal(status, 0, output);
  for (const label of [
    worker,
    address,
    "SELF",
    "ARCHIVE",
    archive,
    "PublicReader",
    "routes",
    "ORIGIN_BASE_URL",
    "D1",
    "R2",
    "no upload",
  ]) {
    assert.ok(output.includes(label), label);
  }
  const target = built();
  assert.equal(target.name, worker);
  assert.equal(target.workers_dev, true);
  assert.equal(target.preview_urls, false);
  assert.equal(target.route, undefined);
  assert.deepEqual(target.routes, []);
  assert.deepEqual(target.services, [
    { binding: "SELF", service: worker },
    { binding: "ARCHIVE", service: archive, entrypoint: "PublicReader" },
  ]);
  assert.deepEqual(target.vars, { PUBLIC_DOCS_ORIGIN: address });
  assert.deepEqual(target.d1_databases, []);
  assert.deepEqual(target.r2_buckets, []);
  assert.equal(target.assets.binding, "ASSETS");
  assert.equal(target.version_metadata.binding, "CF_VERSION_METADATA");
  assert.equal(existsSync(join(cwd, "dist/server/.dev.vars")), false);

  // An empty registry lets ARCHIVE stay disconnected. Disabling the registry
  // entirely makes Wrangler require every service to be in this process.
  const previousRegistry = process.env.WRANGLER_REGISTRY_PATH;
  process.env.WRANGLER_REGISTRY_PATH = join(cwd, ".wrangler/registry");
  let server;
  try {
    server = await unstable_dev(join(cwd, "dist/server", target.main), {
      config,
      local: true,
      port: 0,
      persist: false,
      logLevel: "error",
      experimental: { disableExperimentalWarning: true },
    });
    const response = await server.fetch("/d/malformed", {
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
    assert.equal(response.status, 404);
    assert.match(response.headers.get("content-type"), /text\/html/);
    const page = await response.text();
    assert.match(page, /<h1[^>]*>This document is no longer shared\.<\/h1>/);
    assert.match(page, /The author has withdrawn it from public sharing\./);
  } finally {
    if (previousRegistry === undefined)
      delete process.env.WRANGLER_REGISTRY_PATH;
    else process.env.WRANGLER_REGISTRY_PATH = previousRegistry;
    await server?.stop();
  }
});

function refused(rehearsal, settings) {
  writeFileSync(
    join(cwd, "wrangler.jsonc"),
    JSON.stringify({
      ...source,
      env: { rehearsal },
    }),
  );
  const { status, output } = run("deploy:rehearsal", "--dry-run");
  assert.equal(status, 1);
  assert.match(output, /refused/i);
  for (const setting of settings) assert.ok(output.includes(setting), setting);
  assert.ok(!output.includes("must-stay-private"));
  assert.doesNotMatch(output, /Total Upload|Uploaded |Deployed /);
}

test("AC-2 refuses inherited production routes and names every misdirected setting", () => {
  const rehearsal = {
    ...source.env.rehearsal,
    name: source.name,
    workers_dev: false,
    preview_urls: true,
    services: [
      { binding: "SELF", service: source.name, entrypoint: "Other" },
      { binding: "ARCHIVE", service: "holocron-archive", entrypoint: "Other" },
    ],
    vars: {
      ...source.vars,
      CF_ACCESS_CLIENT_ID: "must-stay-private",
      CF_ACCESS_CLIENT_SECRET: "must-stay-private",
      HOLO_KEY_WEB: "must-stay-private",
    },
    d1_databases: source.d1_databases,
    r2_buckets: [{ binding: "FILES", bucket_name: "holocron-files" }],
  };
  delete rehearsal.routes;
  refused(rehearsal, [
    "name",
    "routes",
    "workers_dev",
    "preview_urls",
    "SELF.service",
    "SELF.entrypoint",
    "ARCHIVE.service",
    "ARCHIVE.entrypoint",
    ...Object.keys(rehearsal.vars),
    "d1_databases",
    "r2_buckets",
  ]);
  assert.deepEqual(built().routes, source.routes);
});

test("AC-2 refuses missing bindings and origin on an otherwise rehearsal build", () => {
  const { name, workers_dev, preview_urls, routes } = source.env.rehearsal;
  refused({ name, workers_dev, preview_urls, routes }, [
    "SELF",
    "ARCHIVE",
    "CF_VERSION_METADATA",
    "PUBLIC_DOCS_ORIGIN",
  ]);
});

test("AC-2 never forwards a command-line target override to Wrangler", () => {
  const { status, output } = run(
    "deploy:rehearsal",
    "--dry-run",
    "--name",
    "holocron-web",
  );
  assert.equal(status, 1);
  assert.match(output, /Usage: .*deploy:rehearsal \[--dry-run\]/);
  assert.doesNotMatch(output, /Building the rehearsal reader/);
});
