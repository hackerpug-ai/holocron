import path from "node:path";
import { fileURLToPath } from "node:url";

import { databaseUrl, psqlRows, signIn } from "../sprint-10/library-world";

export { databaseUrl, psqlRows, signIn };

/**
 * E2E12-001 — shared world for the sprint-12 share lane.
 *
 * readShareWorld() is the start-of-run preflight. It computes every number
 * and the three committed tokens with SELECT-only psql, then compares them
 * to the gate's pins. Any mismatch throws naming E2E_SEED_MODE=full and the
 * observed values. readShareToken() is the SELECT-only token oracle the
 * flows use after the product mints or clears a token. Sprint-10's
 * library-world is imported, never edited.
 */

/** Core locked flow id — the spec title, byte-for-byte. */
export const FLOW_ID_CORE =
  "UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page";

/** Edge locked flow id — the spec title, byte-for-byte. */
export const FLOW_ID_EDGE =
  "UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable";

/** Absolute repo root (packages/web/e2e/sprint-12 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const EVIDENCE_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-12-one-document-one-link-verified-before-it-is-sent",
  "e2e-evidence",
);

export const FLOW_ARTIFACT_CORE = path.join(
  EVIDENCE_DIR,
  "UC-SHARE-01-publish-copy-and-see-the-recipient-s-actual-page.json",
);
export const FLOW_RED_PROOF_CORE = path.join(
  EVIDENCE_DIR,
  "UC-SHARE-01-publish-copy-and-see-the-recipient-s-actual-page.red.log",
);
export const FLOW_PNG_CORE = path.join(
  EVIDENCE_DIR,
  "UC-SHARE-01-publish-copy-and-see-the-recipient-s-actual-page.png",
);
export const FLOW_ARTIFACT_EDGE = path.join(
  EVIDENCE_DIR,
  "UC-SHARE-01-one-document-one-link-and-nothing-else-is-shareable.json",
);
export const FLOW_RED_PROOF_EDGE = path.join(
  EVIDENCE_DIR,
  "UC-SHARE-01-one-document-one-link-and-nothing-else-is-shareable.red.log",
);
export const FLOW_PNG_EDGE = path.join(
  EVIDENCE_DIR,
  "UC-SHARE-01-one-document-one-link-and-nothing-else-is-shareable.png",
);

/** Document 7 — the core flow's subject. Committed token share-e2e-legacy. */
export const DOC_7 = "00000000-0000-4000-8000-b00000000007";

/** Document 12 — committed token share-e2e-figures. Not a flow subject. */
export const DOC_12 = "00000000-0000-4000-8000-b0000000000c";

/** Document 19 — the edge flow's sacrificial row. Token share-e2e-revoked. */
export const DOC_19 = "00000000-0000-4000-8000-b00000000013";

/**
 * Canonical minted URL: https://docs.holocrnlib.com/d/mcp-<uuid>.
 * Committed seed tokens (share-e2e-*) do not match; a re-share does.
 */
export const CANONICAL_SHARE_URL_RE =
  /^https:\/\/docs\.holocrnlib\.com\/d\/mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Pathname half of the canonical URL: /d/mcp-<uuid>. */
export const CANONICAL_SHARE_PATH_RE =
  /^\/d\/mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function canonicalShareUrl(token: string): string {
  return `https://docs.holocrnlib.com/d/${token}`;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ShareWorld = {
  totalDocuments: number;
  totalDocumentAssets: number;
  doc7ImageNodes: number;
  doc7Token: string;
  doc12Token: string;
  doc19Token: string;
};

const PINNED_SHARE_WORLD = {
  database: "holocron_nonprod",
  port: "55412",
  documents: 19,
  documentAssets: 6,
  doc7ImageNodes: 3,
  doc7Token: "share-e2e-legacy",
  doc12Token: "share-e2e-figures",
  doc19Token: "share-e2e-revoked",
} as const;

function imageNodeSql(documentId: string): string {
  return `SELECT regexp_count(content, chr(33) || '\\[') FROM documents WHERE id::text = '${documentId}'`;
}

function tokenSql(documentId: string): string {
  // Two columns so a NULL token is still a non-empty psql row (psqlRows
  // drops blank lines). Column 1 is the NULL flag; column 2 is the token.
  return `SELECT (share_token IS NULL), coalesce(share_token, '') FROM documents WHERE id::text = '${documentId}'`;
}

/**
 * Fail-closed default-world check. Every number and token is a live SELECT.
 * A mismatch throws; the pins are never returned in place of the read.
 */
export function readShareWorld(): ShareWorld {
  const db = databaseUrl();
  const problems: string[] = [];

  const cell = (sqlText: string, label: string): string | null => {
    const rows = psqlRows(db, sqlText);
    const raw = rows[0]?.[0];
    if (rows.length !== 1 || raw === undefined) {
      problems.push(`observed ${label} = none (SELECT returned no row)`);
      return null;
    }
    return raw;
  };

  const count = (sqlText: string, label: string): number => {
    const raw = cell(sqlText, label);
    if (raw === null || raw === "") return Number.NaN;
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      problems.push(`observed ${label} = ${JSON.stringify(raw)}, not a number`);
      return Number.NaN;
    }
    return value;
  };

  const databaseName = cell("SELECT current_database()", "database");
  const port = cell("SELECT current_setting('port')", "port");
  const totalDocuments = count(
    "SELECT count(*) FROM documents",
    "document count",
  );
  const totalDocumentAssets = count(
    "SELECT count(*) FROM document_assets",
    "document_assets rows",
  );
  const doc7ImageNodes = count(imageNodeSql(DOC_7), "document 7 image nodes");
  const tokenOf = (documentId: string, label: string): string | null => {
    const rows = psqlRows(db, tokenSql(documentId));
    if (rows.length !== 1) {
      problems.push(`observed ${label} = none (SELECT returned no row)`);
      return null;
    }
    return rows[0][0] === "t" ? "" : (rows[0][1] ?? "");
  };
  const doc7Token = tokenOf(DOC_7, "doc7 token");
  const doc12Token = tokenOf(DOC_12, "doc12 token");
  const doc19Token = tokenOf(DOC_19, "doc19 token");

  if (databaseName !== PINNED_SHARE_WORLD.database) {
    problems.push(
      `observed database = ${databaseName ?? "none"}, the default world requires ${PINNED_SHARE_WORLD.database}`,
    );
  }
  if (port !== PINNED_SHARE_WORLD.port) {
    problems.push(
      `observed port = ${port ?? "none"}, the default world requires ${PINNED_SHARE_WORLD.port}`,
    );
  }
  const mismatch = (name: string, observed: number, expected: number) => {
    if (!Number.isFinite(observed)) return;
    if (observed !== expected) {
      problems.push(
        `observed ${name} = ${observed}, the default world requires ${expected}`,
      );
    }
  };
  mismatch("document count", totalDocuments, PINNED_SHARE_WORLD.documents);
  mismatch(
    "document_assets rows",
    totalDocumentAssets,
    PINNED_SHARE_WORLD.documentAssets,
  );
  mismatch(
    "document 7 image nodes",
    doc7ImageNodes,
    PINNED_SHARE_WORLD.doc7ImageNodes,
  );
  const tokenMismatch = (
    name: string,
    observed: string | null,
    expected: string,
  ) => {
    if (observed === null || observed === expected) return;
    problems.push(
      `observed ${name} = ${observed === "" ? "none" : observed}, the default world requires ${expected}`,
    );
  };
  tokenMismatch("doc7 token", doc7Token, PINNED_SHARE_WORLD.doc7Token);
  tokenMismatch("doc12 token", doc12Token, PINNED_SHARE_WORLD.doc12Token);
  tokenMismatch("doc19 token", doc19Token, PINNED_SHARE_WORLD.doc19Token);

  if (problems.length > 0) {
    throw new Error(
      "the held world is not the gate's default seed (E2E_SEED_MODE=full on " +
        "the private holocron_nonprod cluster): " +
        `${problems.join("; ")} — re-seed with E2E_SEED_MODE=full ` +
        "pnpm e2e:web --no-playwright --hold (the seed gate must print " +
        "documents=19 document_assets=6) before re-running (fail-closed: " +
        "a wrong world proves nothing)",
    );
  }

  return {
    totalDocuments,
    totalDocumentAssets,
    doc7ImageNodes,
    doc7Token: doc7Token ?? "",
    doc12Token: doc12Token ?? "",
    doc19Token: doc19Token ?? "",
  };
}

/**
 * SELECT-only share_token oracle. null means the column is NULL. A missing
 * document throws — an absent row is not an unshared document.
 */
export function readShareToken(documentId: string): string | null {
  if (!UUID_RE.test(documentId)) {
    throw new Error(
      `readShareToken refuses document id ${JSON.stringify(documentId)} — uuid only (fail-closed)`,
    );
  }
  const rows = psqlRows(databaseUrl(), tokenSql(documentId));
  if (rows.length !== 1) {
    throw new Error(
      `readShareToken observed ${rows.length} rows for ${documentId} (fail-closed)`,
    );
  }
  return rows[0][0] === "t" ? null : (rows[0][1] ?? "");
}
