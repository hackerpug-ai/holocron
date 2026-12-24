// node --test packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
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
import { after, before, describe, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import {
  experimental_readRawConfig,
  getPlatformProxy,
  unstable_dev,
} from "wrangler";
import { createLocalArchive } from "../../../archive/tests/harness/door-harness.ts";

const web = resolve(import.meta.dirname, "../..");
const archive = resolve(web, "../archive");
const cwd = mkdtempSync(resolve(web, "../../.tmp/withdrawn-cache-"));
const server = join(cwd, "dist/server");
const registry = process.env.WRANGLER_REGISTRY_PATH;
const local = {
  local: true,
  port: 0,
  logLevel: "error",
  experimental: { disableExperimentalWarning: true, forceLocal: true },
};
let state, platform, origin, target, bound, db;

before(async () => {
  process.env.WRANGLER_REGISTRY_PATH = join(cwd, ".wrangler/registry");
  // Isolate the build from both previous bundles and local credentials.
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
  const { packageManager } = JSON.parse(
    readFileSync(resolve(web, "../../package.json")),
  );
  execFileSync("corepack", [packageManager, "run", "build:worker"], {
    cwd,
    timeout: 600_000,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      CLOUDFLARE_ENV: "rehearsal",
      NEXT_TELEMETRY_DISABLED: "1",
      WRANGLER_SEND_METRICS: "false",
    },
  });
  target = JSON.parse(readFileSync(join(server, "wrangler.json")));
  assert.equal(target.name, "holocron-web-rehearsal");
  const binding = target.services.find((s) => s.binding === "ARCHIVE");
  assert.equal(binding.entrypoint, "PublicReader");
  assert.ok(
    target.services.some(
      (s) => s.binding === "SELF" && s.service === target.name,
    ),
  );

  // Until the page uses ARCHIVE directly, its SELF render needs an HTTP
  // origin. Both transports reach the same real PublicReader and private D1.
  // A read per visit rules out a hidden hit inside vinext as well.
  state = await createLocalArchive();
  const config = join(cwd, "archive.json");
  const { d1_databases } = experimental_readRawConfig({
    config: join(archive, "wrangler.jsonc"),
  }).rawConfig;
  writeFileSync(
    config,
    JSON.stringify({
      name: binding.service,
      compatibility_date: target.compatibility_date,
      d1_databases,
    }),
  );
  // Under the archive's name this D1 helper hides PublicReader from ARCHIVE.
  const helperConfig = join(cwd, "d1-helper.json");
  writeFileSync(
    helperConfig,
    JSON.stringify({
      name: "withdrawn-cache-d1-helper",
      compatibility_date: target.compatibility_date,
      d1_databases,
    }),
  );
  platform = await getPlatformProxy({
    configPath: helperConfig,
    persist: { path: join(state.persistTo, "v3") },
    remoteBindings: false,
  });
  db = platform.env.DB;
  await db.exec("CREATE TABLE visits (path TEXT)");
  const entry = join(cwd, "article.js");
  writeFileSync(
    entry,
    `
    import { PublicReader as reader } from ${JSON.stringify(join(archive, "src/door/public-reader.ts"))};
    export const PublicReader = {
      async fetch(request, env) {
        await env.DB.prepare("INSERT INTO visits VALUES (?)").bind(new URL(request.url).pathname).run();
        return reader.fetch(request, env);
      }
    };
    export default PublicReader;
  `,
  );
  origin = await unstable_dev(entry, {
    ...local,
    config,
    persistTo: state.persistTo,
  });

  // Read the actual versioned Cache API entry and the bare page key in
  // the same workerd. Only the temporary build exposes this probe.
  writeFileSync(
    join(server, "observe.js"),
    `
    import reader from ${JSON.stringify(`./${target.main}`)};
    export default {
      async fetch(request, env, ctx) {
        const url = new URL(request.url);
        if (url.pathname !== "/inspect") return reader.fetch(request, env, ctx);
        const path = url.searchParams.get("path");
        const version = env.CF_VERSION_METADATA?.id;
        const prefix = "/__public-cache" + (version ? "/" + encodeURIComponent(version) : "");
        const lookup = async key => {
          const hit = await caches.default.match(env.PUBLIC_DOCS_ORIGIN + key);
          if (!hit) return null;
          await hit.body?.cancel();
          return hit.status;
        };
        return Response.json({ edge: await lookup(prefix + path), page: await lookup(path) });
      }
    };
  `,
  );
});

after(async () => {
  await origin?.stop();
  await platform?.dispose();
  state?.dispose();
  if (registry === undefined) delete process.env.WRANGLER_REGISTRY_PATH;
  else process.env.WRANGLER_REGISTRY_PATH = registry;
  rmSync(cwd, { recursive: true, force: true });
});

function startReader(services) {
  const config = join(server, "local.json");
  writeFileSync(
    config,
    JSON.stringify({ ...target, main: "observe.js", services }),
  );
  return unstable_dev(join(server, "observe.js"), {
    ...local,
    config,
    persist: false,
    vars: {
      ORIGIN_BASE_URL: `http://127.0.0.1:${origin.port}`,
      CF_ACCESS_CLIENT_ID: randomUUID(),
      CF_ACCESS_CLIENT_SECRET: randomUUID(),
    },
  });
}

async function share(live) {
  const token = randomUUID();
  await db
    .prepare(
      "INSERT INTO documents (id, created_at, share_token, is_public, title, content) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(
      randomUUID(),
      new Date().toISOString(),
      token,
      Number(live),
      "A live document",
      "Reader test",
    )
    .run();
  return token;
}

function reads(token) {
  return db
    .prepare("SELECT count(*) AS n FROM visits WHERE path = ?")
    .bind(`/article/${token}`)
    .first("n");
}

async function inspect(reader, token, edge) {
  // Allow the proxy's waitUntil(cache.put) to settle before checking absence.
  await delay(1000);
  const result = await reader.fetch(`/inspect?path=/d/${token}`);
  assert.deepEqual(await result.json(), { edge, page: null });
}

async function visit(reader, token, status, stamp, method = "GET") {
  const res = await reader.fetch(`/d/${token}`, {
    method,
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
    headers: { "x-holocron-origin": reader === bound ? "device" : "archive" },
  });
  const body = await res.text();
  assert.equal(res.status, status);
  const h = res.headers;
  assert.equal(
    h.get("cache-control"),
    status === 502 ? "no-store" : "public, max-age=60, s-maxage=60",
  );
  assert.equal(
    h.get("cloudflare-cdn-cache-control"),
    stamp ? "max-age=60" : status === 404 ? "no-store" : null,
  );
  assert.equal(h.get("x-holocron-cache"), stamp);
  assert.equal(h.get("cf-cache-status"), stamp);
  assert.ok(h.get("x-holocron-version"));
  assert.equal(h.get("set-cookie"), null);
  assert.equal(h.get("vary"), null);
  if (method === "HEAD") assert.equal(body, "");
  else if (status === 404)
    assert.match(body, /This document is no longer shared\./);
  else if (status === 200) assert.match(body, /A live document/);
  return body;
}

async function cached(reader, token, status) {
  const first = await visit(reader, token, status, "MISS");
  await inspect(reader, token, status);
  assert.equal(await visit(reader, token, status, "HIT"), first);
  await visit(reader, token, status, "HIT", "HEAD");
  assert.equal(await reads(token), 1);
}

describe("archive-backed reader", () => {
  before(async () => {
    bound = await startReader(target.services);
  });
  after(async () => bound?.stop());

  test("AC-1 archive GET, GET and HEAD each render the withdrawn page", async () => {
    const token = await share(false);
    const first = await visit(bound, token, 404, null);
    await inspect(bound, token, null);
    assert.equal(await visit(bound, token, 404, null), first);
    await visit(bound, token, 404, null, "HEAD");
    await inspect(bound, token, null);
    assert.equal(await reads(token), 3);
    const unknown = randomUUID();
    assert.equal(await visit(bound, unknown, 404, null), first);
    await inspect(bound, unknown, null);
  });

  test("AC-2 the same link serves a newly public document immediately", async () => {
    const token = await share(false);
    const first = await bound.fetch(`/d/${token}`);
    assert.equal(first.status, 404);
    await first.text();
    await delay(1000);
    await db
      .prepare("UPDATE documents SET is_public = 1 WHERE share_token = ?")
      .bind(token)
      .run();
    await visit(bound, token, 200, "MISS");
    assert.equal(await reads(token), 2);
  });

  test("AC-3 live pages cache, a failed render retries and recovers", async () => {
    const token = await share(true);
    await db.exec("ALTER TABLE documents RENAME TO offline_documents");
    try {
      await visit(bound, token, 502, null);
      await visit(bound, token, 502, null);
      await inspect(bound, token, null);
      assert.equal(await reads(token), 2);
    } finally {
      await db.exec("ALTER TABLE offline_documents RENAME TO documents");
    }
    await visit(bound, token, 200, "MISS");
    await cached(bound, await share(true), 200);
  });
});

test("AC-4 removing only ARCHIVE preserves live and withdrawn caching", async () => {
  const device = await startReader(
    target.services.filter((s) => s.binding !== "ARCHIVE"),
  );
  try {
    await cached(device, await share(true), 200);
    await cached(device, await share(false), 404);
  } finally {
    await device.stop();
  }
});
