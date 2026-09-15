// SHELL07-009 / PLAT-017 — the real Worker→device MCP first-contact lane.
//
// PRD risks 17/18 demand ONE real Worker-to-device MCP call over the real
// JSON-RPC wire under the run-scoped web key before any BFF code depends on
// the path. Every case here speaks the REAL wire: raw status probes plus
// mcpCallTool (packages/web/scripts/lib/platform-mcp-call.mjs — initialize
// before tools/call, SSE data: + application/json envelopes, die/throw on
// failure, keyFingerprint-only logging). No MCP SDK, no re-implemented
// envelope handling, no direct database reads — the ONLY read path is the
// MCP tool.
//
// The lane runs against the harness-held stack (gate step 1's held Worker +
// origin), never against a stack this file boots itself:
//
//   # hold the stack from the repo root (pin E2E_ORIGIN_URL/E2E_BASE_URL to
//   # free ports when 4111/8788 are occupied by another worker and record the
//   # substitution):
//   (sleep 7200) | DATABASE_URL=<run-scoped Postgres> \
//     E2E_ORIGIN_URL=http://127.0.0.1:4111 pnpm e2e:web --hold
//
//   # the full unfiltered lane (gate step 11's command) — MUST be the last
//   # artifact-writing run after any filtered -t verify:
//   E2E_ORIGIN_URL=http://127.0.0.1:4111 E2E_HOLO_KEY_WEB=e2e-web-bff-key \
//     bun test packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs
//
// Evidence ordering (the SHELL07-002 lesson): the shared artifact
// web-scope-first-contact.json is last-writer-wins. Each filtered -t verify is
// an INTERMEDIATE check; a process that captured no real AC-1 response writes
// NOTHING (a filtered run can never clobber the complete artifact with a
// probes-empty one), and the full unfiltered lane's write carries the
// five-block `blocks` manifest (AC-1, AC-2, TC-1, TC-2, TC-3) — the
// detectable full-lane signature the orchestrator protocol and Gate 3 assert.

import { afterAll, describe, expect, it } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEV_VARS_FILE_NAME,
  isHarnessProvisioningShape,
  provisioningBody,
  provisionWorkerDevVars,
} from "../../../../scripts/lib/e2e-web/devvars.mjs";
import {
  keyFingerprint,
  mcpCallTool,
} from "../../scripts/lib/platform-mcp-call.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/web/e2e/sprint-07 → repo root: four levels up.
const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const ARTIFACT_PATH = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-07-the-operator-signs-in-once-and-reaches-his-own-library",
  "e2e-evidence",
  "web-scope-first-contact.json",
);

// The pinned loopback origin for the live lanes; overridable because the
// harness relocates ports when 4111 is occupied by a parallel worker.
const ORIGIN_URL =
  process.env.E2E_ORIGIN_URL?.trim() || "http://127.0.0.1:4111";

// The driver's key resolution — E2E_HOLO_KEY_WEB (the harness Playwright-env
// export / gate step 11) wins, then ambient HOLO_KEY_WEB, else the sprint's
// pinned default. The harness's own two seams (origin boot env, .dev.vars
// provisioning) resolve `env.HOLO_KEY_WEB?.trim() || "e2e-web-bff-key"` —
// the same default, so the driver and the origin always agree (TC-3 proves
// the no-env leg end to end).
function resolveWebKey() {
  return (
    process.env.E2E_HOLO_KEY_WEB?.trim() ||
    process.env.HOLO_KEY_WEB?.trim() ||
    "e2e-web-bff-key"
  );
}

/** The SHELL07-002 probe convention: a real initialize body over the wire. */
function initializeBody() {
  return {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "plat-017-first-contact", version: "1" },
    },
  };
}

function mcpHeaders(key) {
  return {
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
}

// Run-scoped lane state. AC-1 captures the REAL parsed response; every
// describe that runs registers its block id; the file-scope afterAll writes
// the artifact ONLY when this process actually captured a response.
const lane = {
  blocks: new Set(),
  initializeProbe: null,
  firstContact: null,
  containment: null,
  origin: ORIGIN_URL,
};

afterAll(() => {
  if (!lane.firstContact) return; // nothing real captured — never clobber the artifact
  const key = resolveWebKey();
  const artifact = {
    task: "SHELL07-009",
    origin: lane.origin,
    captured_at: new Date().toISOString(),
    key_fingerprint: keyFingerprint(key),
    initialize: lane.firstContact.initialize,
    list_documents: {
      documents: lane.firstContact.documents.length,
      document_ids: lane.firstContact.documents.map((doc) => doc.id),
      hasMore: lane.firstContact.hasMore,
      nextCursor: lane.firstContact.nextCursor,
    },
    containment: lane.containment,
    blocks: [...lane.blocks],
  };
  const serialized = JSON.stringify(artifact, null, 2);
  // Leak bound: exactly 0 occurrences of any key VALUE (fingerprint only; the
  // pinned default may appear in logs, never in the artifact).
  for (const forbidden of [key, "x-web-ambient"]) {
    if (forbidden && serialized.includes(forbidden)) {
      throw new Error(
        `the web key value leaked into the evidence artifact — refusing to write it`,
      );
    }
  }
  fs.mkdirSync(path.dirname(ARTIFACT_PATH), { recursive: true });
  fs.writeFileSync(ARTIFACT_PATH, `${serialized}\n`);
  console.log(
    `[plat-017] artifact written (${path.relative(REPO_ROOT, ARTIFACT_PATH)}) — blocks: ${artifact.blocks.join(", ")}`,
  );
});

describe("SHELL07-009 AC-1: real Worker-to-device MCP first contact under the web key", () => {
  it("SHELL07-009 AC-1 — initialize answers exactly 200 under the web key (raw status probe, real wire)", async () => {
    lane.blocks.add("SHELL07-009 AC-1");
    const key = resolveWebKey();
    console.log(
      `[plat-017] origin ${ORIGIN_URL}; web key fingerprint ${keyFingerprint(key)}`,
    );
    const res = await fetch(`${ORIGIN_URL}/mcp`, {
      method: "POST",
      headers: mcpHeaders(key),
      body: JSON.stringify(initializeBody()),
      signal: AbortSignal.timeout(15_000),
    });
    // A 401 here is the pre-wiring start signature (origin booted without
    // HOLO_KEY_WEB — the RED state this lane was watched fail against); a
    // 404 means the wrong base URL (the local Worker instead of the origin).
    expect(res.status).toBe(200);
    // Drain the body so the socket is returned cleanly.
    await res.text();
    lane.initializeProbe = {
      status: res.status,
      protocolVersion: "2025-03-26",
    };
  }, 60_000);

  it("SHELL07-009 AC-1 — tools/call list_documents returns exactly 19 documents with nextCursor null", async () => {
    const key = resolveWebKey();
    // The shared helper: initialize then tools/call, both framings handled,
    // throws (never a silent skip) on any transport/HTTP/envelope/isError
    // failure. throwOnError keeps the failure reportable inside the runner.
    const { text } = await mcpCallTool({
      originUrl: ORIGIN_URL,
      mcpKey: key,
      name: "list_documents",
      args: {},
      throwOnError: true,
    });
    const payload = JSON.parse(text);
    expect(Array.isArray(payload.documents)).toBe(true);
    // The seeded archive's single page (holo seed:e2e --reset: 19 documents;
    // executor.ts:1629-1638 returns the terminal shape when hasMore is false).
    expect(payload.documents).toHaveLength(19);
    expect(payload.nextCursor).toBe(null);
    expect(payload.hasMore).toBe(false);
    lane.firstContact = {
      initialize: lane.initializeProbe ?? {
        status: 200,
        note: "raw probe skipped",
      },
      documents: payload.documents,
      hasMore: payload.hasMore,
      nextCursor: payload.nextCursor,
    };
    console.log(
      `[plat-017] first contact over the wire: documents=${payload.documents.length} nextCursor=${payload.nextCursor}`,
    );
  }, 60_000);
});

describe("SHELL07-009 AC-2: harness wiring carries the run-scoped web key on every seam", () => {
  it("SHELL07-009 AC-2 — provisioningBody carries the pinned default HOLO_KEY_WEB line, extending the SHELL07-005 shape", () => {
    lane.blocks.add("SHELL07-009 AC-2");
    const prevAmbient = process.env.HOLO_KEY_WEB;
    delete process.env.HOLO_KEY_WEB; // no ambient — the pinned-default leg
    try {
      const body = provisioningBody("http://127.0.0.1:4223");
      // The new line, exactly once, pinned default (same resolution as the
      // origin boot env). Pre-task this count was 0 — the start signature.
      expect(body).toContain("\nHOLO_KEY_WEB=e2e-web-bff-key\n");
      expect(body.split("HOLO_KEY_WEB").length - 1).toBe(1);
      // The SHELL07-005 lines survive — the shape is EXTENDED, not replaced.
      expect(body).toContain("BETTER_AUTH_URL=http://127.0.0.1:8788");
      expect(body).toContain("AUTH_ALLOW_BOOTSTRAP=1");
      expect(body).toContain(
        "BETTER_AUTH_SECRET=local-e2e-web-better-auth-secret-0123456789abcdef",
      );
    } finally {
      if (prevAmbient === undefined) delete process.env.HOLO_KEY_WEB;
      else process.env.HOLO_KEY_WEB = prevAmbient;
    }
  });

  it("SHELL07-009 AC-2 — the content gate adopts both stale provisioning generations and still refuses operator files fail-closed", () => {
    const HEAD =
      "ORIGIN_BASE_URL=http://127.0.0.1:4311\n" +
      "CF_ACCESS_CLIENT_ID=local-e2e-web-client-id\n" +
      "CF_ACCESS_CLIENT_SECRET=local-e2e-web-client-secret\n";
    const DOCS = "PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com\n";
    const AUTH =
      "BETTER_AUTH_SECRET=local-e2e-web-better-auth-secret-0123456789abcdef\n" +
      "BETTER_AUTH_URL=http://127.0.0.1:8788\n" +
      "AUTH_ALLOW_BOOTSTRAP=1\n";
    // The historical on-disk stale forms a hard-killed prior run can leave.
    const moduleThreeLine = HEAD;
    const pre005 = `${HEAD}${DOCS}`;
    const era005 = `${HEAD}${DOCS}${AUTH}`; // 005-era: BETTER_AUTH_* shape, NO HOLO_KEY_WEB
    expect(isHarnessProvisioningShape(moduleThreeLine)).toBe(true);
    expect(isHarnessProvisioningShape(pre005)).toBe(true);
    expect(isHarnessProvisioningShape(era005)).toBe(true); // adopted — never a wedge
    const post009 = provisioningBody("http://127.0.0.1:4223");
    expect(isHarnessProvisioningShape(post009)).toBe(true);

    // provisionWorkerDevVars against a temp webDir: an operator-foreign file
    // is refused fail-closed with the exact remedy, BEFORE any write; a stale
    // 005-era file is adopted and re-provisioned.
    const webDir = fs.mkdtempSync(path.join(os.tmpdir(), "s009-devvars-"));
    try {
      const operatorBody =
        "ORIGIN_BASE_URL=https://operator.example\nSOME_OPERATOR_BINDING=keep-me\n";
      fs.writeFileSync(path.join(webDir, DEV_VARS_FILE_NAME), operatorBody);
      let refusal = null;
      try {
        provisionWorkerDevVars({ webDir, originUrl: "http://127.0.0.1:4223" });
      } catch (error) {
        refusal = error;
      }
      expect(refusal).not.toBeNull();
      expect(refusal.message).toContain("non-harness content already exists");
      expect(refusal.message).toContain(
        "refuses to overwrite an operator-provisioned file",
      );
      // The refusal fired before any write: byte-identical operator file.
      expect(
        fs.readFileSync(path.join(webDir, DEV_VARS_FILE_NAME), "utf8"),
      ).toBe(operatorBody);

      fs.writeFileSync(path.join(webDir, DEV_VARS_FILE_NAME), era005);
      const adopted = provisionWorkerDevVars({
        webDir,
        originUrl: "http://127.0.0.1:4223",
      });
      expect(adopted.adopted).toBe(true);
      expect(
        fs.readFileSync(path.join(webDir, DEV_VARS_FILE_NAME), "utf8"),
      ).toBe(post009);
      expect(adopted.remove()).toBe(true);
    } finally {
      fs.rmSync(webDir, { recursive: true, force: true });
    }
  });

  it("SHELL07-009 AC-2 — ambient HOLO_KEY_WEB wins identically on the dev-vars line and the origin-boot expression", () => {
    const prevAmbient = process.env.HOLO_KEY_WEB;
    process.env.HOLO_KEY_WEB = "x-web-ambient";
    try {
      const body = provisioningBody("http://127.0.0.1:4223");
      expect(body).toContain("\nHOLO_KEY_WEB=x-web-ambient\n");
      expect(body).not.toContain("e2e-web-bff-key"); // a divergent default would show here
      const devVarsLine = body.match(/^HOLO_KEY_WEB=(\S+)$/m)?.[1];
      // The origin-boot resolution expression (the harness.mjs seam) — the
      // two seams must be ===-equal under the ambient override.
      const originBootResolved =
        process.env.HOLO_KEY_WEB?.trim() || "e2e-web-bff-key";
      expect(devVarsLine).toBe(originBootResolved);
    } finally {
      if (prevAmbient === undefined) delete process.env.HOLO_KEY_WEB;
      else process.env.HOLO_KEY_WEB = prevAmbient;
    }
  });
});

describe("SHELL07-009 TC-1: web-scope containment negatives over the real origin wire", () => {
  it("SHELL07-009 TC-1 — an unknown bearer's initialize answers 401 and the web key on GET /api/documents answers 403", async () => {
    lane.blocks.add("SHELL07-009 TC-1");
    const key = resolveWebKey();
    // (a) unknown bearer on POST /mcp initialize → 401 (the scoped-key gate
    // rejects unknown keys before any path check).
    const init = await fetch(`${ORIGIN_URL}/mcp`, {
      method: "POST",
      headers: mcpHeaders("e2e-web-totally-unknown-bearer"),
      body: JSON.stringify(initializeBody()),
      signal: AbortSignal.timeout(15_000),
    });
    await init.text();
    expect(init.status).toBe(401);
    // (b) the web key itself on GET /api/documents → 403 (the web scope
    // reaches /mcp ONLY — SHELL07-002's branch, driven programmatically).
    const api = await fetch(`${ORIGIN_URL}/api/documents`, {
      headers: { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15_000),
    });
    await api.text();
    expect(api.status).toBe(403);
    lane.containment = {
      unknown_bearer_initialize: init.status,
      web_key_api_documents: api.status,
    };
  }, 60_000);
});

describe("SHELL07-009 TC-2: the evidence artifact round-trips from disk", () => {
  it("SHELL07-009 TC-2 — the on-disk artifact parses and recomputes documents 19 / nextCursor null", () => {
    lane.blocks.add("SHELL07-009 TC-2");
    if (!fs.existsSync(ARTIFACT_PATH)) {
      throw new Error(
        `evidence artifact missing (${path.relative(REPO_ROOT, ARTIFACT_PATH)}) — run the AC-1 lane first (its documented verify command), then TC-2`,
      );
    }
    const raw = fs.readFileSync(ARTIFACT_PATH, "utf8");
    const parsed = JSON.parse(raw);
    expect(parsed.list_documents.documents).toBe(19);
    expect(parsed.list_documents.document_ids).toHaveLength(19); // recomputed from the file
    expect(parsed.list_documents.nextCursor).toBe(null);
    expect(typeof parsed.key_fingerprint).toBe("string");
    expect(parsed.key_fingerprint).not.toContain("e2e-web-bff-key"); // fingerprint-only rendering
    expect(raw.includes(resolveWebKey())).toBe(false); // zero key-value occurrences on disk
  });
});

describe("SHELL07-009 TC-3: pinned-default resolution authenticates with no key env at all", () => {
  it("SHELL07-009 TC-3 — with neither E2E_HOLO_KEY_WEB nor HOLO_KEY_WEB exported, the pinned default authenticates over the wire", async () => {
    lane.blocks.add("SHELL07-009 TC-3");
    const prevE2e = process.env.E2E_HOLO_KEY_WEB;
    const prevAmbient = process.env.HOLO_KEY_WEB;
    delete process.env.E2E_HOLO_KEY_WEB;
    delete process.env.HOLO_KEY_WEB;
    try {
      const key = resolveWebKey();
      expect(key).toBe("e2e-web-bff-key"); // the internal pinned-default resolution
      // The harness-booted origin carries the same pinned default (the
      // origin-env seam) — authenticating proves the two resolve identically.
      const { text } = await mcpCallTool({
        originUrl: ORIGIN_URL,
        mcpKey: key,
        name: "list_documents",
        args: {},
        throwOnError: true,
      });
      const payload = JSON.parse(text);
      expect(payload.documents).toHaveLength(19);
      expect(payload.nextCursor).toBe(null);
    } finally {
      if (prevE2e === undefined) delete process.env.E2E_HOLO_KEY_WEB;
      else process.env.E2E_HOLO_KEY_WEB = prevE2e;
      if (prevAmbient === undefined) delete process.env.HOLO_KEY_WEB;
      else process.env.HOLO_KEY_WEB = prevAmbient;
    }
  }, 60_000);
});
