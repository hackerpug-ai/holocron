import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { databaseUrl, psqlRows, signIn } from "../sprint-10/library-world";

export { databaseUrl, psqlRows, signIn };

/**
 * E2E13-001 — shared world for the sprint-13 share-audit lane.
 *
 * readShareAuditWorld() is the start-of-run preflight. It computes every
 * number with SELECT-only psql, then compares it to the R5 pins (200 / 26 /
 * 174, cell 35 with the seven public ids, document 200 at f|NULL). Any other
 * world throws naming `share-audit world` and `E2E_SEED_MODE=search`. The
 * function returns a promise so a psql failure rejects into the caller's
 * `.then` instead of escaping it. Sprint-10's library-world is imported,
 * never edited. Nothing here writes.
 */

/** Absolute repo root (packages/web/e2e/sprint-13 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const SPRINT_SLUG =
  "sprint-13-what-is-public-under-his-name-is-answerable-by-scanning";

/** Document 200 — private, no token. The lane's subject row. */
const SUBJECT_ID = "00000000-0000-4000-8000-b000000000c8";

const PINNED = {
  documents: 200,
  public: 26,
  private: 174,
  cellTotal: 35,
  cellPublicIds: [
    "00000000-0000-4000-8000-b00000000014",
    "00000000-0000-4000-8000-b00000000016",
    "00000000-0000-4000-8000-b0000000001c",
    "00000000-0000-4000-8000-b00000000028",
    "00000000-0000-4000-8000-b0000000002e",
    "00000000-0000-4000-8000-b00000000034",
    "00000000-0000-4000-8000-b0000000003a",
  ],
  subject: "f|NULL",
} as const;

const HOLD =
  "hold E2E_SEED_MODE=search on 127.0.0.1:55413/holocron_test_s13_gate (fail-closed)";

export type ShareAuditWorld = {
  documents: number;
  public: number;
  private: number;
  worldPublicIds: string[];
  cellTotal: number;
  cellPublicIds: string[];
  subject: string;
};

/**
 * Frozen artifact path from human-flows.json: `.tmp/<sprint>/e2e-evidence/`
 * plus the flow id with `/` replaced by `-`.
 */
export function evidencePath(flowId: string): string {
  return path.join(
    REPO_ROOT,
    ".tmp",
    SPRINT_SLUG,
    "e2e-evidence",
    `${flowId.replaceAll("/", "-")}.json`,
  );
}

/**
 * Append one evidence record. A relative path is repo-root relative, the
 * same root evidencePath uses. One line, `"k": v` pairs joined by `, `.
 */
export function appendRecord(
  file: string,
  fields: Record<string, unknown>,
): void {
  const target = path.isAbsolute(file) ? file : path.join(REPO_ROOT, file);
  mkdirSync(path.dirname(target), { recursive: true });
  const parts: string[] = [];
  for (const [key, value] of Object.entries(fields)) {
    const encoded = JSON.stringify(value);
    if (encoded === undefined) {
      throw new Error(
        `appendRecord refuses ${JSON.stringify(key)}: value is not JSON-serializable (fail-closed)`,
      );
    }
    parts.push(`${JSON.stringify(key)}: ${encoded}`);
  }
  appendFileSync(target, `${parts.join(", ")}\n`, "utf8");
}

function mismatch(field: string, expected: string, observed: string): string {
  return `share-audit world mismatch: ${field} expected ${expected} observed ${observed} — ${HOLD}`;
}

function readRows(db: string, sqlText: string): string[][] {
  try {
    return psqlRows(db, sqlText);
  } catch (error) {
    const observed = error instanceof Error ? error.message : String(error);
    throw new Error(
      mismatch("psql", "a documents read", JSON.stringify(observed)),
    );
  }
}

function oneRow(rows: string[][], field: string): string[] {
  const row = rows[0];
  if (rows.length !== 1 || row === undefined) {
    throw new Error(
      mismatch(field, "1 row", `${rows.length} rows ${JSON.stringify(rows)}`),
    );
  }
  return row;
}

function splitIds(raw: string | undefined): string[] {
  if (raw === undefined || raw.length === 0) return [];
  return raw.split(",");
}

function loadShareAuditWorld(db: string): ShareAuditWorld {
  const problems: string[] = [];
  const check = (field: string, expected: string, observed: string) => {
    if (expected !== observed)
      problems.push(mismatch(field, expected, observed));
  };

  const worldRow = oneRow(
    readRows(
      db,
      "SELECT (SELECT count(*) FROM documents)::text, " +
        "(SELECT count(*) FILTER (WHERE is_public) FROM documents)::text, " +
        "(SELECT count(*) FILTER (WHERE NOT is_public) FROM documents)::text, " +
        "(SELECT coalesce(string_agg(id::text, ',' ORDER BY id), '') FROM documents WHERE is_public)",
    ),
    "world",
  );
  const documents = worldRow[0] ?? "";
  const publicCount = worldRow[1] ?? "";
  const privateCount = worldRow[2] ?? "";
  const worldPublicIds = splitIds(worldRow[3]);

  const cellRow = oneRow(
    readRows(
      db,
      "SELECT (SELECT count(*) FROM documents WHERE category = 'research' AND research_type = 'deep' AND status = 'published')::text, " +
        "(SELECT coalesce(string_agg(id::text, ',' ORDER BY id), '') FROM documents WHERE category = 'research' AND research_type = 'deep' AND status = 'published' AND is_public)",
    ),
    "cell",
  );
  const cellTotal = cellRow[0] ?? "";
  const cellPublicIds = splitIds(cellRow[1]);

  const subjectRow = oneRow(
    readRows(
      db,
      `SELECT is_public, coalesce(share_token, 'NULL') FROM documents WHERE id = '${SUBJECT_ID}'::uuid`,
    ),
    "subject",
  );
  const subject = `${subjectRow[0] ?? ""}|${subjectRow[1] ?? ""}`;

  check("documents", String(PINNED.documents), documents);
  check("public", String(PINNED.public), publicCount);
  check("private", String(PINNED.private), privateCount);
  check("worldPublicIds", String(PINNED.public), String(worldPublicIds.length));
  if (new Set(worldPublicIds).size !== worldPublicIds.length) {
    problems.push(
      mismatch(
        "worldPublicIds",
        `${worldPublicIds.length} distinct`,
        `${new Set(worldPublicIds).size} distinct`,
      ),
    );
  }
  check("cellTotal", String(PINNED.cellTotal), cellTotal);
  check(
    "cellPublicIds",
    PINNED.cellPublicIds.join(","),
    cellPublicIds.join(","),
  );
  check("subject", PINNED.subject, subject);

  if (problems.length > 0) {
    throw new Error(problems.join("\n"));
  }

  return {
    documents: Number(documents),
    public: Number(publicCount),
    private: Number(privateCount),
    worldPublicIds,
    cellTotal: Number(cellTotal),
    cellPublicIds,
    subject,
  };
}

/**
 * Fail-closed R5 read. Pass a database URL to probe a world other than
 * DATABASE_URL; the default is the held gate database. Resolves only when
 * every pin matches the live SELECT.
 */
export async function readShareAuditWorld(
  db: string = databaseUrl(),
): Promise<ShareAuditWorld> {
  return loadShareAuditWorld(db);
}
