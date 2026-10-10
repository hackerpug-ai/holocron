import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { listenerPids, procInfo } from "./procs.mjs";

export const SPRINT14_POSTGRES_PORT = 55414;
export const SPRINT14_GATE_DATABASE = "holocron_test_s14_gate";
export const SPRINT14_PLATFORM_DATABASE = "holocron_test_s14_revoke";
export const SPRINT14_LEGACY_DATABASE = "holocron_nonprod";

export function databaseUrl(database) {
  return `postgres://127.0.0.1:${SPRINT14_POSTGRES_PORT}/${database}`;
}

function executable(dir, name) {
  const candidate = path.join(dir, name);
  return fs.existsSync(candidate) ? candidate : null;
}

export function resolvePg18Bin(env = process.env) {
  const candidates = [
    env.PG18,
    "/opt/homebrew/opt/postgresql@18/bin",
    "/usr/local/opt/postgresql@18/bin",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (executable(candidate, "psql") && executable(candidate, "pg_ctl") && executable(candidate, "initdb")) {
      return path.resolve(candidate);
    }
  }
  throw new Error("PostgreSQL 18 binaries were not found (set PG18 to its bin directory)");
}

function run(pgBin, name, args, options = {}) {
  const result = spawnSync(path.join(pgBin, name), args, {
    encoding: "utf8",
    timeout: options.timeoutMs ?? 120_000,
    env: { ...process.env, PATH: `${pgBin}:${process.env.PATH ?? ""}` },
  });
  if (result.status !== 0) {
    throw new Error(
      `${name} ${args.join(" ")} failed (${result.status}): ${(result.stderr || result.stdout || "no output").trim().slice(-2000)}`,
    );
  }
  return (result.stdout ?? "").trim();
}

export function psqlScalar(pgBin, url, sql) {
  return run(pgBin, "psql", [url, "-X", "-v", "ON_ERROR_STOP=1", "-Atc", sql], {
    timeoutMs: 15_000,
  });
}

export function initializeSharedRoot(root) {
  if (!path.isAbsolute(root)) throw new Error("SC_SPRINT14_CHECK_ROOT must be an absolute path");
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(root);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error(`SC_SPRINT14_CHECK_ROOT must be a real directory: ${root}`);
  }
  if (typeof process.getuid === "function" && stat.uid !== process.getuid()) {
    throw new Error(`SC_SPRINT14_CHECK_ROOT is owned by uid ${stat.uid}, expected ${process.getuid()}`);
  }
  const markerPath = path.join(root, ".sc-sprint14-check-root.json");
  if (fs.existsSync(markerPath)) {
    const marker = JSON.parse(fs.readFileSync(markerPath, "utf8"));
    if (marker?.version !== 1 || marker?.kind !== "holocron-sprint14-check-root") {
      throw new Error(`shared root marker is not recognized: ${markerPath}`);
    }
  } else {
    try {
      fs.writeFileSync(
        markerPath,
        `${JSON.stringify({ version: 1, kind: "holocron-sprint14-check-root" }, null, 2)}\n`,
        { mode: 0o600, flag: "wx" },
      );
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      const marker = JSON.parse(fs.readFileSync(markerPath, "utf8"));
      if (marker?.version !== 1 || marker?.kind !== "holocron-sprint14-check-root") {
        throw new Error(`shared root marker is not recognized: ${markerPath}`);
      }
    }
  }
  fs.mkdirSync(path.join(root, "receipts"), { recursive: true, mode: 0o700 });
  return root;
}

function expectedDataDir(root) {
  return path.join(root, "data");
}

function realOrResolved(value) {
  try {
    return fs.realpathSync(value);
  } catch {
    return path.resolve(value);
  }
}

function validateExistingCluster(pgBin, root, pids) {
  const commands = pids.map((pid) => procInfo(pid)?.command ?? `pid ${pid} unreadable`);
  const expected = realOrResolved(expectedDataDir(root));
  const observed = psqlScalar(
    pgBin,
    databaseUrl("postgres"),
    "select current_setting('port') || '|' || current_setting('data_directory')",
  );
  const [port, dataDir] = observed.split("|");
  if (port !== String(SPRINT14_POSTGRES_PORT) || realOrResolved(dataDir) !== expected) {
    throw new Error(
      `port ${SPRINT14_POSTGRES_PORT} has an unknown owner (${commands.join(" | ")}); observed data directory ${dataDir}, expected ${expected}; refusing without signaling it`,
    );
  }
  if (!commands.some((command) => command.includes("postgres") && command.includes(expectedDataDir(root)))) {
    throw new Error(
      `port ${SPRINT14_POSTGRES_PORT} answers from the expected data directory but listener identity is not the owned postgres command (${commands.join(" | ")})`,
    );
  }
  return { pid: pids[0], adopted: true, dataDir: expected };
}

function expectedFixtureKind(name) {
  if (name === SPRINT14_GATE_DATABASE) return "gate200";
  if (name === SPRINT14_PLATFORM_DATABASE) return "platform19";
  if (name === SPRINT14_LEGACY_DATABASE) return "legacy19";
  throw new Error(`unknown Sprint 14 fixture database: ${name}`);
}

function inspectFixtureState(pgBin, name) {
  const url = databaseUrl(name);
  const hasDocuments = psqlScalar(pgBin, url, "select to_regclass('public.documents') is not null");
  if (hasDocuments === "f") {
    const unrelatedTables = psqlScalar(
      pgBin,
      url,
      "select coalesce(string_agg(tablename,',' order by tablename),'') from pg_tables where schemaname='public' and tablename<>'sc_sprint14_fixture_owner'",
    );
    return {
      recognized: unrelatedTables === "",
      state: unrelatedTables === "" ? "empty-uninitialized" : "foreign-empty-schema",
      unrelatedTables,
    };
  }
  if (hasDocuments !== "t") throw new Error(`cannot inspect documents table in ${name}: ${hasDocuments}`);
  const hasAssets = psqlScalar(pgBin, url, "select to_regclass('public.document_assets') is not null");
  const assets = hasAssets === "t" ? "(select count(*) from document_assets)" : "0";
  const counts = psqlScalar(
    pgBin,
    url,
    `select count(*), count(*) filter (where is_public), count(*) filter (where not is_public), ${assets} from documents`,
  );
  const documentIds = psqlScalar(pgBin, url, "select md5(string_agg(id::text,',' order by id)) from documents");
  const assetIds =
    hasAssets === "t"
      ? psqlScalar(
          pgBin,
          url,
          "select md5(string_agg(document_id::text||'|'||file_object_id::text,',' order by document_id,file_object_id)) from document_assets",
        )
      : null;
  if (name === SPRINT14_GATE_DATABASE && counts === "200|26|174|6") {
    const subject = psqlScalar(
      pgBin,
      url,
      "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'",
    );
    return {
      recognized:
        subject === "f|NULL" &&
        documentIds === "5d12e15c0bb7e97c5875307f0df34316" &&
        assetIds === "542e90c5530fab2384c329df91ac2590",
      state: "gate200",
      counts,
      subject,
      documentIds,
      assetIds,
    };
  }
  if (
    (name === SPRINT14_PLATFORM_DATABASE || name === SPRINT14_LEGACY_DATABASE) &&
    counts === "19|19|0|6"
  ) {
    const subjects = psqlScalar(
      pgBin,
      url,
      "select id || '|' || is_public || '|' || coalesce(share_token,'NULL') from documents where id in ('00000000-0000-4000-8000-b0000000000c','00000000-0000-4000-8000-b00000000013') order by id",
    );
    const expected =
      "00000000-0000-4000-8000-b0000000000c|true|share-e2e-figures\n" +
      "00000000-0000-4000-8000-b00000000013|true|share-e2e-revoked";
    return {
      recognized:
        subjects === expected &&
        documentIds === "9d92a3bda184652ef6c190afd08fab25" &&
        assetIds === "542e90c5530fab2384c329df91ac2590",
      state: expectedFixtureKind(name),
      counts,
      subjects,
      documentIds,
      assetIds,
    };
  }
  return { recognized: false, state: "foreign-or-damaged", counts, documentIds, assetIds };
}

export function assertSprint14FixtureOwnership(pgBin, name, { adopt = false } = {}) {
  const url = databaseUrl(name);
  const expectedKind = expectedFixtureKind(name);
  const markerTable = psqlScalar(
    pgBin,
    url,
    "select to_regclass('public.sc_sprint14_fixture_owner') is not null",
  );
  const state = inspectFixtureState(pgBin, name);
  if (!state.recognized) {
    throw new Error(
      `database ${name}:${SPRINT14_POSTGRES_PORT} has an unrecognized fixture before reset; refusing to write: ${JSON.stringify(state)}`,
    );
  }
  if (markerTable === "t") {
    const marker = psqlScalar(
      pgBin,
      url,
      "select marker || '|' || version || '|' || database_name || '|' || fixture_kind from sc_sprint14_fixture_owner",
    );
    const expected = `holocron-sprint14-check|1|${name}|${expectedKind}`;
    if (marker !== expected) {
      throw new Error(`database ${name}:${SPRINT14_POSTGRES_PORT} has an unknown ownership marker: ${marker}`);
    }
    return { marker, fixtureState: state.state, adopted: false };
  }
  if (markerTable !== "f") {
    throw new Error(`cannot inspect Sprint 14 ownership marker in ${name}: ${markerTable}`);
  }
  if (!adopt) {
    throw new Error(`database ${name}:${SPRINT14_POSTGRES_PORT} lacks the required Sprint 14 ownership marker`);
  }
  psqlScalar(
    pgBin,
    url,
    `create table sc_sprint14_fixture_owner (marker text primary key, version integer not null, database_name text not null, fixture_kind text not null); insert into sc_sprint14_fixture_owner values ('holocron-sprint14-check', 1, '${name}', '${expectedKind}')`,
  );
  return {
    marker: `holocron-sprint14-check|1|${name}|${expectedKind}`,
    fixtureState: state.state,
    adopted: true,
  };
}

function ensureDatabase(pgBin, name) {
  const adminUrl = databaseUrl("postgres");
  const exists = psqlScalar(
    pgBin,
    adminUrl,
    `select count(*) from pg_database where datname='${name}'`,
  );
  if (exists === "0") {
    run(pgBin, "createdb", ["-h", "127.0.0.1", "-p", String(SPRINT14_POSTGRES_PORT), name]);
  } else if (exists !== "1") {
    throw new Error(`database identity query for ${name} returned ${JSON.stringify(exists)}`);
  }
  const identity = psqlScalar(
    pgBin,
    databaseUrl(name),
    "select current_database() || ':' || current_setting('port')",
  );
  if (identity !== `${name}:${SPRINT14_POSTGRES_PORT}`) {
    throw new Error(`database identity mismatch for ${name}: ${identity}`);
  }
  return assertSprint14FixtureOwnership(pgBin, name, { adopt: true });
}

export function ensureSprint14Postgres({ root, env = process.env }) {
  initializeSharedRoot(root);
  const pgBin = resolvePg18Bin(env);
  const dataDir = expectedDataDir(root);
  const logPath = path.join(root, "pg.log");
  const occupants = listenerPids(SPRINT14_POSTGRES_PORT);
  let cluster;
  if (occupants.length > 0) {
    cluster = validateExistingCluster(pgBin, root, occupants);
  } else {
    if (!fs.existsSync(path.join(dataDir, "PG_VERSION"))) {
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
      run(pgBin, "initdb", ["-D", dataDir, "-U", os.userInfo().username, "-A", "trust"], {
        timeoutMs: 180_000,
      });
    }
    run(
      pgBin,
      "pg_ctl",
      [
        "-D",
        dataDir,
        "-o",
        `-p ${SPRINT14_POSTGRES_PORT} -h 127.0.0.1 -k ${root}`,
        "-l",
        logPath,
        "-w",
        "-t",
        "60",
        "start",
      ],
      { timeoutMs: 90_000 },
    );
    const pids = listenerPids(SPRINT14_POSTGRES_PORT);
    if (pids.length === 0) throw new Error(`owned Postgres did not listen on ${SPRINT14_POSTGRES_PORT}`);
    cluster = validateExistingCluster(pgBin, root, pids);
    cluster.adopted = false;
  }
  const databases = {};
  try {
    for (const name of [SPRINT14_GATE_DATABASE, SPRINT14_PLATFORM_DATABASE, SPRINT14_LEGACY_DATABASE]) {
      databases[name] = ensureDatabase(pgBin, name);
    }
  } catch (error) {
    if (!cluster.adopted) {
      const cleanup = stopSprint14Postgres({ ...cluster, pgBin, root, logPath });
      if (!cleanup.stopped) {
        throw new Error(`${error.message}; newly started PostgreSQL cleanup failed: ${JSON.stringify(cleanup)}`);
      }
    }
    throw error;
  }
  return { ...cluster, pgBin, root, logPath, databases };
}

export function stopSprint14Postgres(cluster) {
  if (!cluster || cluster.adopted) {
    return { stopped: false, preserved: true, reason: "cluster predated this check" };
  }
  try {
    run(cluster.pgBin, "pg_ctl", ["-D", cluster.dataDir, "-w", "-t", "60", "stop", "-m", "fast"], {
      timeoutMs: 90_000,
    });
    return { stopped: listenerPids(SPRINT14_POSTGRES_PORT).length === 0, preserved: false };
  } catch (error) {
    return { stopped: false, preserved: false, error: error.message };
  }
}

