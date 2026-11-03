#!/usr/bin/env node
/**
 * BFF-001 — hold the seeded device stack for another process.
 *
 * Boots a run-scoped PRIVATE Postgres 18 cluster (its own loopback port —
 * never the shared :5432 instance), seeds it with the REAL `holo seed:e2e
 * --reset --json` entrypoint, and starts the REAL Hono origin
 * (`packages/platform/src/index.ts`) under a run-scoped web key minted
 * here. It prints ONE JSON line first on stdout — `mcpUrl` (ending `/mcp`),
 * `key`, `seed` — because DOOR-001 and the contract lane parse exactly that.
 *
 * Then it holds. Closing stdin exits 0; SIGTERM exits 143. Both paths stop the
 * origin and Postgres process groups with `shutdownServices`, so after either
 * exit nothing of the run is listening on either port.
 *
 * BFF-101 — `--search-corpus` switches the world the script boots: database
 * `holocron_test_origin_contract` (the corpus seed refuses non-`holocron_test*`
 * names), the seed's `--search-corpus` flag (200 documents, every passage
 * embedded through the local fleet's embed role), `HOLO_DANGEROUS_ALLOW_PROD_DB=1`
 * on the origin (the hybrid_search DB-name guard's sanctioned override for a
 * non-shared database), and a fleet preflight FIRST — without an embed model
 * listed at http://127.0.0.1:4545/v1/models the script fails closed naming
 * `fleet-start`, never substituting a vector or skipping the embed. With no
 * flag the world, the printed line and the exit codes stay as BFF-001 left
 * them.
 *
 * Lifted from packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs
 * (boot steps 1, 2 and 4: private cluster, real seed, real origin) and reuses
 * the harness's own processes/readiness helpers. The corpus world follows
 * packages/web/e2e/sprint-09/bff-009-search.test.mjs (fleet preflight,
 * database-name rule, seed command, origin env).
 *
 * Env (all optional): BFF_001_PG18_BIN (the postgresql@18 bin dir),
 * BFF_001_KEEP_LANE_DIR=1 (keep the temp lane dir for a post-mortem).
 */

import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import {
  shutdownServices,
  spawnService,
} from "../../../../scripts/lib/e2e-web/procs.mjs";
import { waitForOrigin } from "../../../../scripts/lib/e2e-web/readiness.mjs";

const CONTRACTS_DIR = import.meta.dirname;
const WEB_ROOT = path.resolve(CONTRACTS_DIR, "..", "..");
const REPO_ROOT = path.resolve(WEB_ROOT, "..", "..");

const RESERVED_PORTS = new Set([5432, 55411, 55412, 8788, 14112]);
const EXPECTED_SEED = { documents: 19, document_assets: 6 };
const POSTGRES_BOOT_DEADLINE_MS = 60_000;
const SEED_DEADLINE_MS = 300_000;
const ORIGIN_BOOT_DEADLINE_MS = 180_000;

// ── BFF-101 — the search-corpus world (--search-corpus) ──────────────────
const SEARCH_CORPUS = process.argv.includes("--search-corpus");
const FLEET_MODELS_URL = "http://127.0.0.1:4545/v1/models";
const SEARCH_DB_NAME = "holocron_test_origin_contract";
const EXPECTED_SEARCH_SEED = {
  documents: 200,
  document_assets: 6,
  nullEmbeddingCount: 0,
};
/** 200 documents' passages embedded through the fleet take minutes. */
const SEARCH_SEED_DEADLINE_MS = 600_000;

/** PostgreSQL 18 — the platform's pgvector migration needs it (bff-003). */
function pg18Bin(name) {
  if (process.env.BFF_001_PG18_BIN) {
    return path.join(process.env.BFF_001_PG18_BIN, name);
  }
  const brewPrefix = spawnSync("brew", ["--prefix", "postgresql@18"], {
    encoding: "utf8",
  });
  const base =
    brewPrefix.status === 0
      ? brewPrefix.stdout.trim()
      : "/opt/homebrew/opt/postgresql@18";
  return path.join(base, "bin", name);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One free loopback port, never one of the reserved shared ports. */
function allocatePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => {
        if (!port || RESERVED_PORTS.has(port)) {
          allocatePort().then(resolve, reject);
          return;
        }
        resolve(port);
      });
    });
  });
}

function laneLog(name) {
  return path.join(laneDir, name);
}

function runOnce(label, command, args, options) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  if (result.status !== 0) {
    const detail = `${result.stderr ?? ""}${result.stdout ?? ""}`.trim();
    throw new Error(
      `${label} failed (status ${result.status}, signal ${result.signalCode}): ${detail.slice(-1200)}`,
    );
  }
  return result;
}

let laneDir;
const services = [];
let stopping = false;

/** Stop both process groups, then the lane dir. Nothing of the run survives. */
async function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  try {
    await shutdownServices([...services].reverse());
  } catch (error) {
    console.error(
      `BFF-001 hold: service shutdown reported ${error?.message ?? error}`,
    );
  }
  if (laneDir && process.env.BFF_001_KEEP_LANE_DIR !== "1") {
    fs.rmSync(laneDir, { recursive: true, force: true });
  }
  process.exit(exitCode);
}

async function boot() {
  laneDir = fs.mkdtempSync(path.join(os.tmpdir(), "bff001-hold-"));

  // 0. BFF-101 corpus world: fleet preflight FIRST — the corpus seed AND
  //    every query-time embedding go through the local fleet, so a
  //    fleet-down run fails closed here, naming the remedy, instead of
  //    dying mid-seed with an opaque embed error.
  if (SEARCH_CORPUS) {
    const fleet = await fetch(FLEET_MODELS_URL, {
      signal: AbortSignal.timeout(5_000),
    }).then(
      (res) => res.json(),
      () => {
        throw new Error(
          `fleet preflight failed: ${FLEET_MODELS_URL} is not answering — run fleet-start (the search-corpus seed embeds every passage through the fleet)`,
        );
      },
    );
    const embedModels = (fleet?.data ?? [])
      .map((model) => String(model?.id ?? ""))
      .filter((id) => /embed/i.test(id));
    if (embedModels.length === 0) {
      throw new Error(
        `fleet preflight failed: no embed model listed at ${FLEET_MODELS_URL} — run fleet-start (the search-corpus seed embeds every passage through the fleet)`,
      );
    }
  }

  // 1. Private Postgres 18 cluster — never the shared :5432 nonprod instance.
  const pgPort = await allocatePort();
  const originPort = await allocatePort();
  const pgData = path.join(laneDir, "pgdata");
  const originUrl = `http://127.0.0.1:${originPort}`;
  const blobRoot = path.join(laneDir, "holocron-blobs");
  // The corpus world's database name: the seed refuses holocron_nonprod in
  // corpus mode, and the hybrid_search executor refuses any name but
  // holocron_nonprod unless HOLO_DANGEROUS_ALLOW_PROD_DB=1 — a run-scoped
  // private holocron_test* database is the sanctioned intersection.
  const dbName = SEARCH_CORPUS ? SEARCH_DB_NAME : "holocron_nonprod";

  runOnce("initdb", pg18Bin("initdb"), [
    "-D",
    pgData,
    "-U",
    "postgres",
    "-A",
    "trust",
  ]);

  services.push(
    spawnService({
      name: "postgres",
      command: pg18Bin("postgres"),
      args: [
        "-D",
        pgData,
        "-p",
        String(pgPort),
        "-k",
        laneDir,
        "-c",
        "listen_addresses=127.0.0.1",
        "-c",
        "fsync=off",
        "-c",
        "synchronous_commit=off",
        "-c",
        "full_page_writes=off",
      ],
      cwd: REPO_ROOT,
      env: process.env,
      logFilePath: laneLog("postgres.log"),
    }),
  );

  const pgDeadline = Date.now() + POSTGRES_BOOT_DEADLINE_MS;
  for (;;) {
    const ready = spawnSync(
      pg18Bin("pg_isready"),
      ["-h", "127.0.0.1", "-p", String(pgPort), "-U", "postgres"],
      { encoding: "utf8" },
    );
    if (ready.status === 0) break;
    if (Date.now() > pgDeadline) {
      throw new Error(
        `postgres did not accept connections: ${(ready.stdout ?? "").trim()}`,
      );
    }
    await sleep(200);
  }

  runOnce(
    "createdb",
    pg18Bin("createdb"),
    ["-h", "127.0.0.1", "-p", String(pgPort), "-U", "postgres", dbName],
    {},
  );

  const databaseUrl = `postgres://postgres@127.0.0.1:${pgPort}/${dbName}`;

  // 2. The REAL seed entrypoint against the private cluster. Corpus mode
  //    adds --search-corpus (200 documents, real fleet embeddings) and the
  //    600-second deadline that seed needs.
  const seedArgs = [
    "packages/platform/src/cli/holo.ts",
    "seed:e2e",
    "--reset",
    ...(SEARCH_CORPUS ? ["--search-corpus"] : []),
    "--json",
  ];
  const seedRun = runOnce("seed:e2e", "bun", seedArgs, {
    cwd: REPO_ROOT,
    timeout: SEARCH_CORPUS ? SEARCH_SEED_DEADLINE_MS : SEED_DEADLINE_MS,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      HOLO_E2E_ORIGIN_BASE_URL: originUrl,
      HOLO_BLOB_ROOT: blobRoot,
    },
  });

  const seedStdout = seedRun.stdout ?? "";
  const reportStart = seedStdout.indexOf("{");
  const reportEnd = seedStdout.lastIndexOf("}");
  if (reportStart === -1 || reportEnd <= reportStart) {
    throw new Error(
      `seed:e2e printed no JSON report; stdout tail: ${seedStdout.slice(-800)}`,
    );
  }
  const seedReport = JSON.parse(seedStdout.slice(reportStart, reportEnd + 1));
  const seedWorldMatches =
    SEARCH_CORPUS &&
    seedReport.documents === EXPECTED_SEARCH_SEED.documents &&
    seedReport.document_assets === EXPECTED_SEARCH_SEED.document_assets &&
    seedReport.nullEmbeddingCount === EXPECTED_SEARCH_SEED.nullEmbeddingCount;
  if (
    SEARCH_CORPUS
      ? !seedWorldMatches
      : !(
          seedReport.documents === EXPECTED_SEED.documents &&
          seedReport.document_assets === EXPECTED_SEED.document_assets
        )
  ) {
    throw new Error(
      `seed report does not carry the ${SEARCH_CORPUS ? "search-corpus" : "default"} world: ${JSON.stringify(seedReport)}`,
    );
  }

  // 3. The REAL Hono origin under a run-scoped web key minted here. The
  //    corpus world needs the DB-name guard's sanctioned override: its
  //    database is holocron_test_origin_contract, not the shared nonprod one.
  const key = `bff-001-hold-${randomUUID()}`;
  services.push(
    spawnService({
      name: "origin",
      command: "bun",
      args: ["packages/platform/src/index.ts"],
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        PORT: String(originPort),
        HOLO_BIND_HOST: "127.0.0.1",
        HOLO_KEY_WEB: key,
        HOLO_BLOB_ROOT: blobRoot,
        ...(SEARCH_CORPUS ? { HOLO_DANGEROUS_ALLOW_PROD_DB: "1" } : {}),
      },
      logFilePath: laneLog("origin.log"),
    }),
  );

  const health = await waitForOrigin(originUrl, {
    deadlineMs: ORIGIN_BOOT_DEADLINE_MS,
  });
  if (!health.ready) {
    const log = fs.existsSync(laneLog("origin.log"))
      ? fs.readFileSync(laneLog("origin.log"), "utf8").slice(-1500)
      : "(no origin log)";
    throw new Error(`origin never became ready: ${health.detail}\n${log}`);
  }

  // One JSON object, first line of stdout — the contract DOOR-001 parses.
  const banner = {
    mcpUrl: `${originUrl}/mcp`,
    key,
    seed: {
      documents: seedReport.documents,
      document_assets: seedReport.document_assets,
    },
    originUrl,
    postgresPort: pgPort,
  };
  process.stdout.write(`${JSON.stringify(banner)}\n`);
}

async function main() {
  try {
    await boot();
  } catch (error) {
    console.error(`BFF-001 hold: ${error?.message ?? error}`);
    await stop(1);
    return;
  }

  process.on("SIGTERM", () => {
    void stop(143);
  });
  process.on("SIGINT", () => {
    void stop(130);
  });

  // Hold while stdin is open; a closed stdin ends the run cleanly.
  process.stdin.resume();
  process.stdin.on("end", () => {
    void stop(0);
  });
  process.stdin.on("close", () => {
    void stop(0);
  });
}

void main();
