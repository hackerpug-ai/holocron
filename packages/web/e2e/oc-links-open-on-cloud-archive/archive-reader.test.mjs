// node --test packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs
// Device cases use the local e2e-web Hono origin (seed:e2e, E2E_ORIGIN_URL).
import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer, request } from "node:http";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { TRY_AGAIN_PAGE } from "../../lib/public-reader/try-again-page.ts";

const web = resolve(import.meta.dirname, "../..");
const root = resolve(web, "../..");
const cwd = mkdtempSync(join(root, ".tmp/archive-reader-"));
const server = join(cwd, "dist/server");
const archiveConfig = join(cwd, "archive.json");
const persistTo = join(cwd, "state");
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  CI: "1",
  NEXT_TELEMETRY_DISABLED: "1",
  WRANGLER_SEND_METRICS: "false",
  WRANGLER_REGISTRY_PATH: join(cwd, "registry"),
};
const publicCache = "public, max-age=60, s-maxage=60";
const deviceToken = "share-e2e-figures";
const png = readFileSync(
  join(root, "packages/platform/src/db/fixtures/e2e-figure-a-1200x800.png"),
);
let target, platform, bound, db, files, browser;

before(async () => {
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
    readFileSync(join(root, "package.json")),
  );
  execFileSync("corepack", [packageManager, "run", "build:worker"], {
    cwd,
    env: { ...env, CLOUDFLARE_ENV: "rehearsal" },
    timeout: 600_000,
  });
  target = JSON.parse(readFileSync(join(server, "wrangler.json")));
  assert.equal(target.name, "holocron-web-rehearsal");
  assert.equal(target.vars.ORIGIN_BASE_URL, undefined);
  const binding = target.services.find((s) => s.binding === "ARCHIVE");
  assert.equal(binding.entrypoint, "PublicReader");
  assert.equal(binding.service, "holocron-archive-rehearsal");

  browser = await chromium.launch();

  // Run the archive entry as a separate Worker, with only local storage.
  const config = archiveConfig;
  writeFileSync(
    config,
    JSON.stringify({
      name: binding.service,
      main: join(root, "packages/archive/src/index.ts"),
      compatibility_date: target.compatibility_date,
      d1_databases: [
        {
          binding: "DB",
          database_name: "reader-test",
          database_id: randomUUID(),
          migrations_dir: join(root, "packages/archive/migrations"),
        },
      ],
      r2_buckets: [{ binding: "FILES", bucket_name: "reader-test" }],
    }),
  );
  execFileSync(
    join(root, "node_modules/.bin/wrangler"),
    [
      "d1",
      "migrations",
      "apply",
      "DB",
      "--config",
      config,
      "--local",
      "--persist-to",
      persistTo,
    ],
    { cwd, env },
  );
  const { getPlatformProxy } = await import("wrangler");
  platform = await getPlatformProxy({
    configPath: config,
    persist: { path: join(persistTo, "v3") },
    remoteBindings: false,
  });
  db = platform.env.DB;
  files = platform.env.FILES;
  bound = await reader();
});

after(async () => {
  await browser?.close();
  await bound?.stop();
  await platform?.dispose();
  rmSync(cwd, { recursive: true, force: true });
});

// One Wrangler process loads both real Worker configs. Its multi-Worker mode
// resolves named entrypoints directly, without the cross-process dev registry.
async function reader(
  vars = {},
  services = target.services,
  workers = [archiveConfig],
) {
  // A focused run can leave the first reader watching its configuration.
  const config = join(server, `local-${randomUUID()}.json`);
  writeFileSync(
    config,
    JSON.stringify({ ...target, services, vars: { ...target.vars, ...vars } }),
    { mode: 0o600 },
  );
  const child = fork(
    join(root, "node_modules/wrangler/bin/wrangler.js"),
    [
      "dev",
      "--local",
      "--ip",
      "127.0.0.1",
      "--port",
      "0",
      "--inspector-port",
      "0",
      "--persist-to",
      persistTo,
      "--log-level",
      "error",
      ...[config, ...workers].flatMap((path) => ["--config", path]),
    ],
    { cwd, env, execArgv: [] },
  );
  const done = once(child, "exit");
  const stop = async () => {
    child.kill();
    await done;
  };
  try {
    const ready = once(child, "message", {
      signal: AbortSignal.timeout(60000),
    });
    const [message] = await Promise.race([ready, done]);
    const { event, port } = JSON.parse(message);
    assert.equal(event, "DEV_SERVER_READY");
    const url = new URL(`http://127.0.0.1:${port}`);
    return {
      port,
      stop,
      fetch: (path, init) => fetch(new URL(path, url), init),
    };
  } catch (error) {
    await stop();
    throw error;
  }
}

async function share({
  token = `mcp-${randomUUID()}`,
  title = "Island records",
  content = "Rising tides",
  category = "Coast",
  date = "2026-12-02",
} = {}) {
  const id = randomUUID();
  await db
    .prepare(
      "INSERT INTO documents (id, created_at, share_token, is_public, title, content, category, date) VALUES (?, ?, ?, 1, ?, ?, ?, ?)",
    )
    .bind(
      id,
      new Date(date).toISOString(),
      token,
      title,
      content,
      category,
      date,
    )
    .run();
  return { id, token, title, content, category, date };
}

async function attach(doc, bytes, type, id = randomUUID()) {
  const hash = createHash("sha256").update(bytes).digest("hex");
  await files.put(hash, bytes);
  await db.batch([
    db
      .prepare(
        "INSERT OR IGNORE INTO file_objects (id, content_hash, r2_key, mime_type, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(id, hash, hash, type, doc.date),
    db
      .prepare(
        "INSERT INTO document_assets (document_id, file_object_id, created_at) VALUES (?, ?, ?)",
      )
      .bind(doc.id, id, doc.date),
  ]);
  return { id, hash, type, size: bytes.length };
}

async function card(reader, token, hero) {
  const res = await reader.fetch(`/d/${token}/opengraph-image`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.equal(res.headers.get("x-holocron-hero"), hero);
  assert.equal(res.headers.get("x-holocron-origin"), null);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(bytes.readUInt32BE(16), 1200);
  assert.equal(bytes.readUInt32BE(20), 630);
  return bytes;
}

const smallId = randomUUID();

// A real shared row with an unusable date makes the archive answer with an
// invalid article. Restore that same row to recover without clearing caches.
async function unreadableShare() {
  const doc = await share();
  const setDate = (date) =>
    db
      .prepare("UPDATE documents SET created_at=? WHERE id=?")
      .bind(date, doc.id)
      .run();
  await setDate("invalid");
  return {
    ...doc,
    url: `http://127.0.0.1:${bound.port}/d/${doc.token}?view=original`,
    recover: () => setDate(new Date(doc.date).toISOString()),
  };
}

test("AWR-001 AC-2 two unreadable links give identical anonymous bytes", async () => {
  const first = await unreadableShare();
  const second = await unreadableShare();
  const answers = [];
  for (const doc of [first, second]) {
    const res = await fetch(doc.url);
    assert.equal(res.status, 502);
    const bytes = Buffer.from(await res.arrayBuffer());
    for (const value of [doc.token, doc.title, doc.content, doc.id])
      assert.ok(!bytes.includes(value));
    assert.doesNotMatch(
      bytes.toString(),
      /render failed|error code|holocron|origin|device|owner|archive|https?:|\/d\//i,
    );
    answers.push(bytes);
  }
  assert.deepEqual(answers[0], answers[1]);
});

for (const javaScriptEnabled of [false, true]) {
  test(`AWR-001 AC-3 Try again reopens the same address with JS ${javaScriptEnabled ? "on" : "off"}`, async (t) => {
    const doc = await unreadableShare();
    const page = await browser.newPage({ javaScriptEnabled });
    t.after(() => page.close());
    const failure = await page.goto(doc.url);
    assert.equal(failure.status(), 502);
    assert.equal(failure.headers()["cache-control"], "no-store");
    const retry = page.getByRole("link", { name: "Try again", exact: true });
    assert.equal(await retry.count(), 1);
    await doc.recover();
    const [reopened] = await Promise.all([
      page.waitForResponse(doc.url),
      retry.click(),
    ]);
    assert.equal(reopened.status(), 200);
    assert.equal(reopened.headers()["x-holocron-cache"], "MISS");
    assert.equal(page.url(), doc.url);
    assert.equal(await page.locator("h1").textContent(), doc.title);
    assert.ok(
      (await page.locator("article").innerText()).includes(doc.content),
    );
  });
}

test("AWR-001 AC-5 temporary and withdrawn pages at phone and desktop widths", async () => {
  const doc = await unreadableShare();
  const withdrawn = `http://127.0.0.1:${bound.port}/d/${randomUUID()}`;
  for (const width of [375, 1280]) {
    const colours = [];
    for (const colorScheme of ["light", "dark"]) {
      const page = await browser.newPage({
        javaScriptEnabled: false,
        viewport: { width, height: 800 },
        isMobile: width === 375,
        colorScheme,
      });
      const capture = (name) =>
        page.screenshot({
          path: join(
            root,
            ".tmp/AWR-001",
            `${width}-${colorScheme}-${name}.png`,
          ),
        });
      try {
        const resources = [];
        page.on("request", (req) => resources.push(req.resourceType()));
        assert.equal((await page.goto(doc.url)).status(), 502);
        assert.deepEqual(resources, ["document"]);
        assert.equal(await page.title(), "Try again shortly");
        assert.equal(
          await page.locator("h1").innerText(),
          "This page can't be opened right now.",
        );
        assert.equal(
          await page.locator("p").innerText(),
          "This is a temporary problem. Please try again shortly.",
        );
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth),
          width,
        );
        colours.push(
          await page.evaluate(() => getComputedStyle(document.body).color),
        );
        await capture("temporary");
        assert.equal((await page.goto(withdrawn)).status(), 404);
        assert.equal(
          await page.locator("h1").innerText(),
          "This document is no longer shared.",
        );
        assert.equal(
          await page.locator("p").innerText(),
          "The author has withdrawn it from public sharing.",
        );
        await capture("withdrawn");
      } finally {
        await page.close();
      }
    }
    assert.notEqual(colours[0], colours[1]);
  }
});

test("AC-1 anonymous documents and previews use their own archive text and first figure", async (t) => {
  const illustrated = await share({
    content: `Rising tides\n\n![Map](${smallId})`,
  });
  await attach(illustrated, png, "image/png", smallId);
  const plain = await share({
    title: "Sky notes",
    content: "Cloud study",
    category: "Weather",
    date: "2026-11-07",
  });
  t.after(async () => {
    await browser.close();
    browser = undefined;
  });
  const page = await browser.newPage({ javaScriptEnabled: false });
  for (const doc of [illustrated, plain]) {
    const path = `/d/${doc.token}`;
    const res = await page.goto(`http://127.0.0.1:${bound.port}${path}`);
    assert.equal(res.status(), 200);
    assert.equal(await page.locator("h1").textContent(), doc.title);
    const article = page.locator("article");
    for (const text of [doc.content.split("\n")[0], doc.category]) {
      const field = article.getByText(text, { exact: true });
      assert.equal(await field.count(), 1);
      assert.ok(await field.isVisible());
    }
    assert.equal(
      await page.locator("time").getAttribute("datetime"),
      new Date(doc.date).toISOString(),
    );
    const images = await page
      .locator("article img")
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("src")));
    assert.equal(images.length > 0, doc === illustrated);
    assert.ok(images.every((src) => src === `${path}/assets/${smallId}`));
    const hero = doc === plain ? "none" : smallId;
    const first = await card(bound, doc.token, hero);
    // A new address with identical content but a changed title must change the PNG.
    const other = await share({
      ...doc,
      token: randomUUID(),
      title: "Other observations",
    });
    if (doc === illustrated) await attach(other, png, "image/png", smallId);
    assert.ok(!first.equals(await card(bound, other.token, hero)));
  }
});

test("AC-2 small and slow 24 MiB figures retain the catalog type, size and SHA-256", async () => {
  const doc = await share();
  const small = await attach(doc, png, "image/png", smallId);
  const large = await attach(
    doc,
    Buffer.alloc(24 * 1024 * 1024, 37),
    "image/webp",
  );
  for (const asset of [small, large]) {
    const res = await bound.fetch(`/d/${doc.token}/assets/${asset.id}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), asset.type);
    assert.equal(res.headers.get("cache-control"), publicCache);
    assert.equal(res.headers.get("x-holocron-origin"), null);
    const hash = createHash("sha256");
    let length = 0;
    for await (const chunk of res.body) {
      if (!length && asset === large) {
        assert.ok(chunk.length < asset.size);
        await delay(10_500);
      }
      length += chunk.length;
      hash.update(chunk);
    }
    assert.equal(length, asset.size);
    assert.equal(hash.digest("hex"), asset.hash);
  }
});

test("AC-3 private, cleared, unknown and malformed links have identical withdrawals", async () => {
  const kept = await share();
  const cleared = await share();
  for (const doc of [kept, cleared])
    await attach(doc, png, "image/png", smallId);
  await db
    .prepare("UPDATE documents SET is_public=0 WHERE id=?")
    .bind(kept.id)
    .run();
  await db
    .prepare("UPDATE documents SET is_public=0, share_token=NULL WHERE id=?")
    .bind(cleared.id)
    .run();
  let withdrawn, neutral;
  for (const token of [kept.token, cleared.token, randomUUID(), "malformed"]) {
    const res = await bound.fetch(`/d/${token}`);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("cache-control"), publicCache);
    assert.equal(res.headers.get("cloudflare-cdn-cache-control"), "no-store");
    assert.equal(res.headers.get("x-holocron-cache"), null);
    assert.equal(res.headers.get("cf-cache-status"), null);
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.ok(bytes.includes("This document is no longer shared."));
    assert.ok(!bytes.includes(token) && !bytes.includes(kept.title));
    withdrawn ??= bytes;
    assert.ok(withdrawn.equals(bytes));
    const asset = await bound.fetch(`/d/${token}/assets/${smallId}`);
    assert.equal(asset.status, 404);
    assert.equal(asset.headers.get("cache-control"), publicCache);
    assert.equal((await asset.arrayBuffer()).byteLength, 0);
    if (token !== "malformed") {
      const image = await card(bound, token, "none");
      neutral ??= image;
      assert.ok(neutral.equals(image));
    }
  }
});

// Forward to a real seeded Hono origin. Count requests before forwarding, so
// even an unexpected, unauthenticated fallback would fail the archive tests.
async function device(t) {
  const origin = process.env.E2E_ORIGIN_URL ?? "http://127.0.0.1:4111";
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const calls = [];
  const vars = {
    CF_ACCESS_CLIENT_ID: randomUUID(),
    CF_ACCESS_CLIENT_SECRET: randomUUID(),
  };
  const relay = createServer((req, res) => {
    calls.push({
      authenticated:
        req.headers["cf-access-client-id"] === vars.CF_ACCESS_CLIENT_ID &&
        req.headers["cf-access-client-secret"] === vars.CF_ACCESS_CLIENT_SECRET,
      json: req.headers.accept === "application/json",
    });
    const upstream = request(
      origin + req.url,
      { headers: req.headers },
      (answer) => {
        res.writeHead(answer.statusCode, answer.headers);
        answer.pipe(res);
      },
    );
    upstream.on("error", () => res.destroy());
    req.pipe(upstream);
  });
  await new Promise((resolve) => relay.listen(0, "127.0.0.1", resolve));
  const stop = () => {
    relay.close();
    relay.closeAllConnections();
  };
  t.after(stop);
  vars.ORIGIN_BASE_URL = `http://127.0.0.1:${relay.address().port}`;
  const live = await fetch(`${vars.ORIGIN_BASE_URL}/article/${deviceToken}`, {
    headers: { accept: "application/json" },
  });
  assert.equal(live.status, 200);
  const article = await live.json();
  const id = article.content.match(/\]\(([0-9a-f-]{36})/)[1];
  assert.equal(calls.length, 1);
  calls.length = 0;
  return { calls, vars, stop, id, title: article.title };
}

function assertTryAgain(res, body) {
  assert.equal(res.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(body, TRY_AGAIN_PAGE);
  assert.doesNotMatch(
    body,
    /Island records|Rising tides|no longer shared|withdrawn/,
  );
}

async function outage(worker, suffix = "", method = "GET") {
  const res = await worker.fetch(`/d/${deviceToken}${suffix}`, {
    method,
    headers: { "x-holocron-origin": "spoofed" },
  });
  assert.equal(res.status, 502);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("x-holocron-cache"), null);
  const body = await res.text();
  if (suffix || method === "HEAD") assert.equal(body.length, 0);
  else assertTryAgain(res, body);
  assert.ok(
    !body.includes(deviceToken) &&
      !/archive_unavailable|figure_bytes_missing|127\.0\.0\.1|\.invalid|no longer shared/.test(
        body,
      ),
  );
  return res.headers.get("x-holocron-origin");
}

async function allOutages(worker, id) {
  await Promise.all(
    ["", "/opengraph-image", `/assets/${id}`].map((suffix) =>
      outage(worker, suffix),
    ),
  );
}

test("AC-4 missing bytes, unusable articles and unavailable D1 stay failures with a live device", async (t) => {
  await bound.stop();
  bound = undefined;
  const { vars, calls, id } = await device(t);
  const worker = await reader(vars);
  t.after(() => worker.stop());
  const doc = await share({ token: deviceToken, content: `![Map](${id})` });
  const missing = await attach(doc, Buffer.from("missing"), "image/png", id);
  await files.delete(missing.hash);
  await outage(worker, `/assets/${id}`);
  await card(worker, deviceToken, "none");
  // An invalid stored timestamp makes PublicReader return 200 with a
  // null createdAt. A versioned card still needs a usable article.
  await db
    .prepare("UPDATE documents SET created_at='invalid' WHERE id=?")
    .bind(doc.id)
    .run();
  try {
    await outage(worker);
    await outage(worker, "/opengraph-image?v=invalid");
  } finally {
    await db
      .prepare("UPDATE documents SET created_at=? WHERE id=?")
      .bind(doc.date, doc.id)
      .run();
  }
  await db.exec("ALTER TABLE documents RENAME TO offline_documents");
  try {
    await outage(worker);
    await outage(worker, `/assets/${id}`);
    await outage(worker, "/opengraph-image?v=offline");
  } finally {
    await db.exec("ALTER TABLE offline_documents RENAME TO documents");
  }
  const recovered = await worker.fetch(`/d/${deviceToken}`);
  assert.equal(recovered.status, 200);
  assert.ok((await recovered.text()).includes(doc.title));
  assert.equal(calls.length, 0);
});

// Delay real PublicReader responses either before headers or after five
// bytes. The control URL lets us resume without restarting or clearing caches.
async function slowReader(vars, control) {
  const config = join(cwd, "slow.json");
  const entry = join(cwd, "slow.js");
  const upstream = target.services.find((s) => s.binding === "ARCHIVE");
  const service = "slow-archive";
  writeFileSync(
    config,
    JSON.stringify({
      name: service,
      main: entry,
      vars: { CONTROL: control },
      compatibility_date: target.compatibility_date,
      services: [{ ...upstream, binding: "UPSTREAM" }],
    }),
  );
  writeFileSync(
    entry,
    `
    import { WorkerEntrypoint } from "cloudflare:workers";
    export class PublicReader extends WorkerEntrypoint {
      async fetch(request) {
        const answer = await this.env.UPSTREAM.fetch(request);
        const hold = () => new Promise(resolve => setTimeout(resolve, 15000));
        if (!this.env.CONTROL) {
          await hold();
          return answer;
        }
        const kind = new URL(request.url).pathname.includes("/assets/") ? "figure" : "document";
        if (answer.status !== 200 || (await (await fetch(this.env.CONTROL)).text()) !== kind) {
          return answer;
        }
        const { readable, writable } = new TransformStream();
        this.ctx.waitUntil((async () => {
          const bytes = new Uint8Array(await answer.arrayBuffer());
          const writer = writable.getWriter();
          await writer.write(bytes.slice(0, 5));
          await hold();
          await writer.write(bytes.slice(5));
          await writer.close();
        })().catch(() => {})); // The reader may have cancelled by now.
        return new Response(readable, answer);
      }
    }
    export default PublicReader;
  `,
  );
  return reader(
    vars,
    target.services.map((s) => (s === upstream ? { ...s, service } : s)),
    [config, archiveConfig],
  );
}

test("AC-4 late archive bodies time out on documents and degrade only the preview figure", async (t) => {
  const { vars, calls } = await device(t);
  let hold = "document";
  const control = createServer((_, res) => res.end(hold));
  await new Promise((resolve) => control.listen(0, "127.0.0.1", resolve));
  t.after(() => control.close());
  const worker = await slowReader(
    vars,
    `http://127.0.0.1:${control.address().port}`,
  );
  t.after(() => worker.stop());
  const doc = await share({ content: `![Map](${smallId})` });
  await attach(doc, png, "image/png", smallId);
  const path = `/d/${doc.token}`;
  const paths = [path, `${path}/opengraph-image?v=1`];
  await (await worker.fetch("/d/malformed")).arrayBuffer();
  await t.test(
    "page and versioned preview reject a late document without storing it",
    async () => {
      const start = Date.now();
      const answers = await Promise.all(paths.map((url) => worker.fetch(url)));
      const elapsed = Date.now() - start;
      assert.deepEqual(
        answers.map((res) => res.status),
        [502, 502],
      );
      assert.ok(
        elapsed >= 9800 && elapsed < 14900,
        `answers took ${elapsed} ms`,
      );
      for (const res of answers) {
        assert.equal(res.headers.get("cache-control"), "no-store");
        assert.equal(res.headers.get("x-holocron-cache"), null);
        if (res === answers[0]) assertTryAgain(res, await res.text());
        else assert.equal((await res.arrayBuffer()).byteLength, 0);
      }
      hold = "";
      const [page, preview] = await Promise.all(
        paths.map((url) => worker.fetch(url)),
      );
      for (const res of [page, preview]) {
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("x-holocron-cache"), "MISS");
      }
      assert.ok((await page.text()).includes(doc.title));
      assert.equal(preview.headers.get("x-holocron-hero"), smallId);
      assert.ok((await preview.arrayBuffer()).byteLength > 0);
    },
  );
  await t.test(
    "a late figure gives a live card without the figure",
    async () => {
      hold = "figure";
      const start = Date.now();
      const bytes = await card(worker, doc.token, "none");
      const elapsed = Date.now() - start;
      assert.ok(
        elapsed >= 9800 && elapsed < 14900,
        `preview took ${elapsed} ms`,
      );
      const plain = await share({ title: doc.title });
      assert.ok(bytes.equals(await card(worker, plain.token, "none")));
    },
  );
  assert.equal(calls.length, 0);
});

test("AC-4 slow and disconnected archive bindings never reach a healthy device", async (t) => {
  const { vars, calls, id } = await device(t);
  const worker = await slowReader(vars);
  try {
    await (await worker.fetch("/d/malformed")).arrayBuffer();
    const start = Date.now();
    await allOutages(worker, id);
    const elapsed = Date.now() - start;
    assert.ok(elapsed >= 9800 && elapsed < 14900, `answer took ${elapsed} ms`);
  } finally {
    await worker.stop();
  }
  const disconnected = await reader(vars, target.services, []);
  t.after(() => disconnected.stop());
  await allOutages(disconnected, id);
  assert.equal(calls.length, 0);
});

// Exercise the render binding itself. A failing origin alone always goes
// through the reader's normal render and its error-boundary marker.
test("AWR-001 AC-4 a failed SELF request and unusable renders give the same page on both readers", async () => {
  const service = "failed-render";
  const config = join(cwd, "failed-render.json");
  const entry = join(cwd, "failed-render.js");
  writeFileSync(
    config,
    JSON.stringify({
      name: service,
      main: entry,
      compatibility_date: target.compatibility_date,
    }),
  );
  writeFileSync(
    entry,
    `
    import { WorkerEntrypoint } from "cloudflare:workers";
    export class Render extends WorkerEntrypoint {
      fetch(request) {
        const mode = new URL(request.url).searchParams.get("mode");
        if (mode === "throw") throw new Error("render unavailable");
        if (mode === "302") return new Response(null, { status: 302, headers: { location: "/other" } });
        return new Response("error code: 1042", {
          status: Number(mode),
          headers: mode === "503"
            ? { "content-type": "text/html", "content-encoding": "gzip" }
            : { "content-type": "text/plain" },
        });
      }
    }
    export default Render;
  `,
  );
  for (const source of ["archive", "device"]) {
    const services = target.services
      .filter((s) => source === "archive" || s.binding !== "ARCHIVE")
      .map((s) =>
        s.binding === "SELF" ? { ...s, service, entrypoint: "Render" } : s,
      );
    const worker = await reader(
      {},
      services,
      source === "archive" ? [config, archiveConfig] : [config],
    );
    try {
      const path = `/d/${randomUUID()}`;
      for (const mode of ["throw", 200, 404, 503]) {
        for (const method of ["GET", "HEAD"]) {
          const res = await worker.fetch(`${path}?mode=${mode}`, { method });
          assert.equal(
            res.status,
            mode === 503 ? 503 : 502,
            `${source} ${method} ${mode}`,
          );
          assert.equal(res.headers.get("x-holocron-origin"), source);
          assert.equal(res.headers.get("cache-control"), "no-store");
          assert.equal(res.headers.get("x-holocron-cache"), null);
          assert.equal(
            res.headers.get("content-type"),
            "text/html; charset=utf-8",
          );
          const body = await res.text();
          if (method === "HEAD") assert.equal(body, "");
          else assertTryAgain(res, body);
        }
      }
      const redirect = await worker.fetch(`${path}?mode=302`, {
        redirect: "manual",
      });
      assert.equal(redirect.status, 302);
      assert.equal(redirect.headers.get("location"), "/other");
      const denied = await worker.fetch(`${path}?mode=403`);
      assert.equal(denied.status, 403);
      assert.equal(await denied.text(), "error code: 1042");
    } finally {
      await worker.stop();
    }
  }
});

async function documentAnswer(worker, source, token, status, method, cache) {
  const res = await worker.fetch(`/d/${token}`, {
    method,
    headers: {
      "x-holocron-origin": source === "archive" ? "device" : "archive",
    },
  });
  assert.equal(res.status, status);
  assert.equal(res.headers.get("x-holocron-origin"), source);
  assert.equal(res.headers.get("x-holocron-cache"), cache);
  assert.equal(res.headers.get("cache-control"), publicCache);
  const body = await res.text();
  if (method === "HEAD") assert.equal(body.length, 0);
  else if (status === 404)
    assert.ok(body.includes("This document is no longer shared."));
  return body;
}

for (const source of ["archive", "device"]) {
  test(`AC-5/6 ${source} GET and HEAD identify the binding on misses, hits, withdrawals and failures`, async (t) => {
    const { vars, calls, stop, id, title } = await device(t);
    const isArchive = source === "archive";
    const services = target.services.filter(
      (s) => isArchive || s.binding !== "ARCHIVE",
    );
    const worker = await reader(
      vars,
      services,
      isArchive ? [archiveConfig] : [],
    );
    t.after(() => worker.stop());
    const live = isArchive ? await share() : { token: deviceToken, title };
    const withdrawn = await share();
    await db
      .prepare("UPDATE documents SET is_public=0 WHERE id=?")
      .bind(withdrawn.id)
      .run();
    for (const method of ["GET", "HEAD"]) {
      const html = await documentAnswer(
        worker,
        source,
        live.token,
        200,
        method,
        method === "GET" ? "MISS" : "HIT",
      );
      if (method === "GET") assert.ok(html.includes(live.title));
      await delay(600);
      await documentAnswer(worker, source, live.token, 200, method, "HIT");
    }
    assert.deepEqual(
      calls,
      isArchive ? [] : [{ authenticated: true, json: true }],
    );
    for (const token of [withdrawn.token, randomUUID(), "malformed"]) {
      await documentAnswer(
        worker,
        source,
        token,
        404,
        "GET",
        isArchive ? null : "MISS",
      );
      await delay(600);
      await documentAnswer(
        worker,
        source,
        token,
        404,
        "HEAD",
        isArchive ? null : "HIT",
      );
    }
    if (isArchive) {
      await db.exec("ALTER TABLE documents RENAME TO offline_documents");
    } else {
      const asset = await worker.fetch(`/d/${deviceToken}/assets/${id}`);
      assert.equal(asset.status, 200);
      assert.equal(asset.headers.get("x-holocron-origin"), null);
      const expected = await fetch(
        `${vars.ORIGIN_BASE_URL}/article/${deviceToken}/assets/${id}`,
        {
          headers: {
            "cf-access-client-id": vars.CF_ACCESS_CLIENT_ID,
            "cf-access-client-secret": vars.CF_ACCESS_CLIENT_SECRET,
          },
        },
      );
      assert.equal(expected.status, 200);
      assert.ok(
        Buffer.from(await asset.arrayBuffer()).equals(
          Buffer.from(await expected.arrayBuffer()),
        ),
      );
      await card(worker, deviceToken, id);
      assert.ok(calls.every((c) => c.authenticated));
      stop();
    }
    try {
      // Use an uncached document address while the origin is unavailable.
      for (const method of ["GET", "HEAD"]) {
        const res = await worker.fetch(`/d/${randomUUID()}`, {
          method,
          headers: { "x-holocron-origin": "spoofed" },
        });
        assert.equal(res.status, 502);
        assert.equal(res.headers.get("cache-control"), "no-store");
        assert.equal(res.headers.get("x-holocron-origin"), source);
        assert.equal(res.headers.get("x-holocron-cache"), null);
        const body = await res.text();
        if (method === "HEAD") assert.equal(body, "");
        else assertTryAgain(res, body);
      }
    } finally {
      if (isArchive)
        await db.exec("ALTER TABLE offline_documents RENAME TO documents");
    }
    if (isArchive) assert.equal(calls.length, 0);
  });
}
