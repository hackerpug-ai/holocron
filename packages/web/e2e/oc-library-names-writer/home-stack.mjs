import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { createInterface } from "node:readline";
import { withCockpit } from "./local-stack.mjs";

// The platform's hold script owns its isolated PostgreSQL cluster until EOF.
export async function withHomeOrigin(run) {
  const device = spawn(
    process.execPath,
    [path.resolve(import.meta.dirname, "../contracts/hold-device-stack.mjs")],
    { stdio: ["pipe", "pipe", "ignore"] },
  );
  const closed = once(device, "close");
  const lines = createInterface({ input: device.stdout });
  try {
    const { value } = await lines[Symbol.asyncIterator]().next();
    assert.ok(value, "Device did not start. Check BFF_001_PG18_BIN");
    const origin = JSON.parse(value);
    assert.equal(origin.seed.documents, 19);
    return await run(origin);
  } finally {
    lines.close();
    device.stdin.end();
    await closed;
  }
}

export function withHomeCockpit(run) {
  return withHomeOrigin((origin) => withCockpit(origin, run));
}
