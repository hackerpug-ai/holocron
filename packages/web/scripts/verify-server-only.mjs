#!/usr/bin/env node
/**
 * WEB-003 — prove `import "server-only"` on `lib/env.server.ts` is a real
 * client-zone fence, not a comment-only marker.
 *
 * Two canaries, both restored/deleted before exit:
 *
 *   1. Vinext/worker build: inject a live `"use client"` import of
 *      `lib/env.server.ts` (and a side-effect `import "server-only"`) into
 *      the licensed public-tree error boundary and run `vinext build`.
 *      Vinext currently resolves the `react-server` export (`empty.js`) even
 *      from client files, so this half may succeed — that is recorded, not
 *      faked as a fail.
 *
 *   2. Client-condition bundle: esbuild a throwaway client entry that imports
 *      `lib/env.server.ts` with the DEFAULT `server-only` export (no
 *      `react-server` condition, `cloudflare:workers` stubbed). Executing
 *      that bundle MUST throw the `server-only` Client Component error.
 *      That is the fence that would fire in any client bundler that does not
 *      lie about the export condition.
 *
 * Exit: 0 = the client-condition canary threw; 1 = the fence did not hold
 * or a canary file was left behind.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";

const WEB_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const ERROR_PATH = path.join(
  WEB_ROOT,
  "app",
  "(public)",
  "d",
  "[token]",
  "error.tsx",
);
const ENV_SERVER = path.join(WEB_ROOT, "lib", "env.server.ts");
function print(line) {
  process.stdout.write(`${line}\n`);
}

function printError(line) {
  process.stderr.write(`${line}\n`);
}

function run(command, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks = [];
    const collect = (stream) => {
      stream.setEncoding("utf8");
      stream.on("data", (chunk) => chunks.push(chunk));
    };
    collect(child.stdout);
    collect(child.stderr);
    child.on("exit", (code) => {
      resolve({ code: code ?? 1, output: chunks.join("") });
    });
  });
}

const original = fs.readFileSync(ERROR_PATH, "utf8");
if (!original.startsWith('"use client"')) {
  printError("verify-server-only: FAILED — error.tsx is not a client module");
  process.exit(1);
}

let restored = false;
const restoreError = () => {
  if (restored) return;
  fs.writeFileSync(ERROR_PATH, original);
  restored = true;
};
process.on("exit", restoreError);
process.on("SIGINT", () => {
  restoreError();
  process.exit(130);
});
process.on("SIGTERM", () => {
  restoreError();
  process.exit(143);
});

const injected = original
  .replace(
    '"use client";\n',
    `"use client";\nimport "server-only";\nimport { getOriginAccessHeaders } from "@/lib/env.server";\n`,
  )
  .replace(
    "export default function PublicReaderError",
    "void getOriginAccessHeaders();\nexport default function PublicReaderError",
  );
if (injected === original) {
  printError("verify-server-only: FAILED — could not inject the canary import");
  process.exit(1);
}
fs.writeFileSync(ERROR_PATH, injected);
print("verify-server-only: injected client-zone import of lib/env.server.ts");

const vinext = await run("pnpm", ["run", "build:worker"], WEB_ROOT);
restoreError();
if (fs.readFileSync(ERROR_PATH, "utf8") !== original) {
  printError("verify-server-only: FAILED — error.tsx was not restored");
  process.exit(1);
}
print("verify-server-only: restored error.tsx (no canary remains)");
print(`verify-server-only: vinext build exit=${vinext.code}`);
const vinextFence =
  vinext.code !== 0 &&
  /server-only|Client Component|cannot be imported/i.test(vinext.output);
print(
  vinextFence
    ? "verify-server-only: vinext/worker build failed on the server-only fence"
    : "verify-server-only: vinext/worker build did not fail the fence (react-server empty export); client-condition canary is authoritative",
);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "server-only-canary-"));
const entry = path.join(tmp, "canary-client.mjs");
const outfile = path.join(tmp, "canary-client.bundle.mjs");
const workersStub = path.join(tmp, "cloudflare-workers-stub.mjs");
fs.writeFileSync(
  workersStub,
  "export const env = {};\nexport default { env: {} };\n",
);
fs.writeFileSync(
  entry,
  `import { getOriginAccessHeaders } from ${JSON.stringify(ENV_SERVER)};\nvoid getOriginAccessHeaders();\n`,
);

try {
  await esbuild({
    absWorkingDir: WEB_ROOT,
    bundle: true,
    platform: "node",
    format: "esm",
    entryPoints: [entry],
    outfile,
    logLevel: "silent",
    conditions: ["browser"],
    alias: {
      "cloudflare:workers": workersStub,
    },
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (/server-only|Client Component|cannot be imported/i.test(message)) {
    print(
      "verify-server-only: PASS (esbuild client-condition bundle failed on server-only)",
    );
    fs.rmSync(tmp, { recursive: true, force: true });
    process.exit(0);
  }
  printError(
    `verify-server-only: FAILED — esbuild error was not the server-only fence: ${message}`,
  );
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(1);
}

const executed = await run(process.execPath, [outfile], tmp);
fs.rmSync(tmp, { recursive: true, force: true });
print(`verify-server-only: client-condition execute exit=${executed.code}`);
const tail = executed.output.split("\n").filter(Boolean).slice(-12);
for (const line of tail) print(`  ${line}`);

const clientFence =
  executed.code !== 0 &&
  /This module cannot be imported from a Client Component module/i.test(
    executed.output,
  );
if (!clientFence) {
  printError(
    "verify-server-only: FAILED — client-condition bundle of env.server.ts did not throw the server-only error",
  );
  process.exit(1);
}

print(
  "verify-server-only: PASS (client-zone import of env.server.ts throws the server-only Client Component error)",
);
process.exit(0);
