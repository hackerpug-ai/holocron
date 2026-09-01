/**
 * FIX-SUITE-DB-HYGIENE — the harness's exclusive nonprod-database lock.
 *
 * Root cause 4 of the suite's red: parallel gate runners raced the SHARED
 * nonprod database (DES-002-R2 vs DES-004 live collision) — two concurrent
 * `pnpm e2e:web` runs both seed/reset the same holocron_nonprod and boot two
 * origins and two Workers over one body of shared rows, so neither run's
 * assertions can hold.
 *
 * The fix is a cross-process, cross-runner exclusion on the seed-adjacent
 * database for the whole harness lifetime: a Postgres SESSION-scoped advisory
 * lock held by a dedicated psql session the harness owns. Session-scoped
 * means crash-safe — a killed harness (SIGKILL included) releases the lock
 * when its session dies, so a stale holder can never wedge future runs
 * behind a manual cleanup. The lock is acquired fail-closed: if another
 * process holds it, the run refuses to start and names the holder.
 *
 * This is a lock, not a queue: concurrent gate runners must serialize at the
 * runner level. The failure message says exactly that.
 */

import { execFileSync, spawn } from "node:child_process";

/**
 * The advisory-lock key (arbitrary int64; documented here so an operator can
 * find the holder: SELECT * FROM pg_locks WHERE locktype='advisory' AND
 * objid = 736251480912).
 */
export const E2E_WEB_DB_LOCK_KEY = 736251480912;

/** Application name stamped onto the lock session for pg_stat_activity. */
const LOCK_APPLICATION_NAME = "e2e-web-harness (exclusive nonprod lock)";

const ACQUIRE_DEADLINE_MS = 15_000;

/** Best-effort description of whoever currently holds the advisory lock. */
export function describeLockHolders(databaseUrl, key = E2E_WEB_DB_LOCK_KEY) {
  try {
    const out = execFileSync(
      "psql",
      [
        databaseUrl,
        "--tuples-only",
        "--no-align",
        "--field-separator",
        " | ",
        "--command",
        `SELECT pid, coalesce(nullif(application_name, ''), '(unnamed)'), coalesce(client_addr::text, 'local'), coalesce(query, '')
         FROM pg_stat_activity
         WHERE pid IN (SELECT pid FROM pg_locks WHERE locktype = 'advisory'
           AND classid = (${key} >> 32) AND objid = (${key} & 4294967295))`,
      ],
      { encoding: "utf8", timeout: 10_000 },
    );
    const holders = out
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    return holders.length > 0 ? holders.join(" ; ") : "unknown holder";
  } catch (error) {
    return `unavailable (${error?.message ?? "query failed"})`;
  }
}

/**
 * Acquire the exclusive session-scoped advisory lock on `databaseUrl`.
 *
 * Resolves to { acquired: true, release } on success — release() terminates
 * the lock session (and is idempotent). Resolves to { acquired: false,
 * holder } when another process holds the lock. Rejects only when the lock
 * cannot even be evaluated (psql missing, unreachable database).
 */
export async function acquireExclusiveDbLock({ databaseUrl }) {
  // No -c: psql must stay alive reading stdin for the whole run (a -c command
  // would exit after executing, releasing the session lock immediately).
  // -t (tuples-only) keeps the answer line bare: exactly "t" or "f".
  const child = spawn(
    "psql",
    [databaseUrl, "-X", "-q", "-t", "-v", "ON_ERROR_STOP=1"],
    { stdio: ["pipe", "pipe", "pipe"] },
  );

  let stderrTail = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderrTail = `${stderrTail}${chunk}`.slice(-2000);
  });

  const release = () => {
    if (child.exitCode === null && !child.killed) {
      // Terminating the session releases the advisory lock server-side.
      child.removeAllListeners("exit");
      child.kill("SIGTERM");
    }
  };

  const answer = await new Promise((resolve) => {
    let buffer = "";
    let settled = false;
    const finish = (value) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    const timer = setTimeout(
      () => finish({ kind: "timeout" }),
      ACQUIRE_DEADLINE_MS,
    );
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      const answerLine = buffer
        .split("\n")
        .map((l) => l.trim())
        .find((l) => l === "t" || l === "f");
      if (answerLine) {
        clearTimeout(timer);
        finish({ kind: "answer", acquired: answerLine === "t" });
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      finish({ kind: "exit", code });
    });
    child.stdin.write(
      `SET application_name = '${LOCK_APPLICATION_NAME}';\nSELECT pg_try_advisory_lock(${E2E_WEB_DB_LOCK_KEY});\n`,
    );
    // stdin stays open until release(), keeping the lock session alive for
    // the whole harness lifetime.
  });

  if (answer.kind === "answer" && answer.acquired) {
    child.on("exit", () => {
      // A dead lock session must never outlive its purpose; nothing to do —
      // the lock is released server-side when the session dies.
    });
    return { acquired: true, release };
  }

  // Not acquired: tear the probe session down and report the holder.
  try {
    child.kill("SIGKILL");
  } catch {
    // Already gone.
  }
  if (answer.kind === "answer") {
    return { acquired: false, holder: describeLockHolders(databaseUrl) };
  }
  if (answer.kind === "exit") {
    throw new Error(
      `the exclusive nonprod database lock could not be evaluated (psql exited ${answer.code})` +
        `${stderrTail ? `: ${stderrTail.trim().split("\n").slice(-2).join(" / ")}` : ""}`,
    );
  }
  throw new Error(
    `the exclusive nonprod database lock did not answer within ${ACQUIRE_DEADLINE_MS}ms` +
      `${stderrTail ? `: ${stderrTail.trim().split("\n").slice(-2).join(" / ")}` : ""}`,
  );
}
