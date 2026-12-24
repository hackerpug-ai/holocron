// Build with pnpm -C packages/web run build:worker before running these lanes.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { shutdownServices } from "../../../../scripts/lib/e2e-web/procs.mjs";
import {
  connectClient,
  createLocalArchive,
  startDoor,
} from "../../../archive/tests/harness/door-harness.ts";
import { holo } from "../../../archive/tests/harness/holo-cli.ts";

const web = path.resolve(import.meta.dirname, "../..");
const loopback = "127.0.0.1";

export const oldId = "00000000-0000-4000-8000-000000000001";

export function beforeSplit(persistTo) {
  // q-libw-surface-policy-insert permits exactly one local row without a client.
  const sql = `INSERT INTO documents (id, title, content, category, research_type, status, created_at, writer_client_id)
    VALUES ('${oldId}', 'Old notes', 'Original', 'history', 'report', 'archived', '2020-01-01T00:00:00.000Z', NULL)`;
  executeLocalSql(persistTo, sql);
}

function executeLocalSql(persistTo, sql) {
  execFileSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "DB",
      "--local",
      "--persist-to",
      persistTo,
      "--command",
      sql,
    ],
    {
      cwd: path.resolve(import.meta.dirname, "../../../archive"),
      timeout: 60_000,
    },
  );
}

function issue(persistTo, name, scopes) {
  const result = holo(
    ["clients", "issue", name, "--scopes", scopes, "--local"],
    {
      persistTo,
    },
  );
  assert.equal(result.status, 0, `issue ${name}`);
  const key = /^secret: (holo_\S+)$/m.exec(result.stdout)?.[1];
  assert.ok(key, `No key for ${name}`);
  return key;
}

export async function withLocalArchive(run, prepare) {
  assert.ok(
    !process.env.DOOR_TARGET_URL,
    "Only a private local door may be seeded",
  );
  const state = await createLocalArchive();
  const { persistTo } = state;
  const clients = [];
  let door;
  try {
    await prepare?.(persistTo);
    const key = issue(persistTo, "tablet-reader", "archive:read");
    const writes = "archive:read,archive:write,share:manage";
    const laptop = issue(persistTo, "laptop", writes);
    const fulcrum = issue(persistTo, "fulcrum", writes);
    // startDoor reaps the group named by this file. Leave other runs alone.
    assert.ok(
      !existsSync(path.join(tmpdir(), "holocron-archive-door-8791.pid")),
    );
    door = await startDoor({ persistTo });
    assert.equal(door.persistTo, persistTo);
    async function connect(secret) {
      const client = await connectClient(door.url, secret);
      clients.push(client);
      return async (name, args = {}) => {
        const result = await client.callTool({ name, arguments: args });
        assert.ok(!result.isError && result.structuredContent, name);
        return result.structuredContent;
      };
    }
    return await run({
      originUrl: new URL(door.url).origin,
      key,
      read: await connect(key),
      laptop: await connect(laptop),
      fulcrum: await connect(fulcrum),
    });
  } finally {
    await Promise.allSettled(clients.map((client) => client.close()));
    try {
      await door?.stop();
    } finally {
      state.dispose();
    }
  }
}

async function freePort() {
  const socket = createServer().listen(0, loopback);
  await once(socket, "listening");
  const { port } = socket.address();
  socket.close();
  await once(socket, "close");
  return port;
}

async function signIn(page, baseURL, password) {
  const email = "operator@holocron.local";
  const signup = await fetch(`${baseURL}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: baseURL },
    body: JSON.stringify({ email, password, name: "Library operator" }),
  });
  assert.ok(signup.ok, `Operator bootstrap failed (${signup.status})`);
  await page.goto("/sign-in");
  const form = page.getByTestId("sign-in-form");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname === "/chats");
}

// Supply the archive and a read-only key independently of the local seeding lane.
export async function withCockpit({ originUrl, key }, run) {
  assert.ok(
    existsSync(path.join(web, "dist/server/wrangler.json")),
    "Build the Worker first",
  );
  const port = await freePort();
  const baseURL = `http://${loopback}:${port}`;
  const state = mkdtempSync(path.join(tmpdir(), "library-cockpit-"));
  const persist = ["--local", "--persist-to", state];
  const vars = path.join(state, "bindings");
  let worker;
  let browser;
  try {
    execFileSync(
      "pnpm",
      ["exec", "wrangler", "d1", "migrations", "apply", "DB", ...persist],
      { cwd: web, timeout: 60_000, stdio: "ignore" },
    );
    writeFileSync(
      vars,
      [
        `HOLO_KEY_WEB=${key}`,
        `BETTER_AUTH_SECRET=${randomUUID()}`,
        `CF_ACCESS_CLIENT_ID=${randomUUID()}`,
        `CF_ACCESS_CLIENT_SECRET=${randomUUID()}`,
      ].join("\n"),
      { mode: 0o600 },
    );
    worker = spawn(
      new URL("./bin/wrangler.js", import.meta.resolve("wrangler/package.json"))
        .pathname,
      [
        "dev",
        ...persist,
        "--ip",
        loopback,
        "--port",
        String(port),
        "--inspector-port",
        "0",
        "--env-file",
        vars,
        "--var",
        `ORIGIN_BASE_URL:${originUrl}`,
        "--var",
        `BETTER_AUTH_URL:${baseURL}`,
        "--var",
        `PUBLIC_DOCS_ORIGIN:${baseURL}`,
        "--var",
        "AUTH_ALLOW_BOOTSTRAP:1",
      ],
      { cwd: web, detached: true, stdio: "ignore" },
    );
    const deadline = Date.now() + 60_000;
    while (true) {
      assert.ok(
        worker.exitCode === null && Date.now() < deadline,
        "Cockpit did not start",
      );
      const response = await fetch(`${baseURL}/sign-in`, {
        signal: AbortSignal.timeout(3000),
      }).catch(() => null);
      if (response?.ok) break;
      await delay(250);
    }
    browser = await chromium.launch();
    const page = await browser.newPage({ baseURL });
    const password = randomUUID();
    await signIn(page, baseURL, password);
    return await run({ browser, page, baseURL, password });
  } finally {
    try {
      await browser?.close();
    } finally {
      if (worker?.pid) await shutdownServices([{ pid: worker.pid }]);
      rmSync(state, { recursive: true, force: true });
    }
  }
}
