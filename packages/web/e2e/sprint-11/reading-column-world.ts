import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Page } from "@playwright/test";

import { databaseUrl, psqlRows, signIn } from "../sprint-10/library-world";

export { psqlRows, signIn };

/**
 * LIB11-004 — shared world for the sprint-11 flow-1 gate lane
 * `UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str`.
 *
 * Everything the lane needs to stay honest, fail-closed:
 *   - readReadingWorld(): the default-world check, straight from the seeded
 *     Postgres over DATABASE_URL (SELECT only). Computes every number and
 *     compares it with the gate's pins; any mismatch THROWS naming
 *     `E2E_SEED_MODE=full` and the observed values, so a wrong world can
 *     never be measured;
 *   - openRowDocument(page, rowIndex, documentId): the row is identified by
 *     data-document-id AND index (documents 12 and 18 share one title, so a
 *     row is never picked by title alone); the title link's href is bound to
 *     the row's own document id before the click; every wait is bounded at
 *     15s so a red run dies at the named locator instead of riding the test
 *     timeout;
 *   - signIn and psqlRows re-exported from sprint-10's library-world (the
 *     real-form sign-in; the read-only psql reader). Sprint-10 files are
 *     imported, never edited.
 */

/** The locked flow id — the spec's test title, byte-for-byte. */
export const FLOW_ID =
  "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str";

/** Absolute repo root (packages/web/e2e/sprint-11 → four levels up). */
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

/** The locked flow's declared evidence directory (human-flows.json). */
export const FLOW_ARTIFACT_DIR = path.join(
  REPO_ROOT,
  ".tmp",
  "sprint-11-the-operator-s-reading-column-is-the-stranger-s-page",
  "e2e-evidence",
);

/** The locked flow's declared artifact path (human-flows.json). */
export const FLOW_ARTIFACT_PATH = path.join(
  FLOW_ARTIFACT_DIR,
  "UC-LIB-03-the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str.json",
);

/** The locked screenshot path beside the artifact (gate step 35). */
export const FLOW_PNG_PATH = path.join(
  FLOW_ARTIFACT_DIR,
  "UC-LIB-03-the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str.png",
);

/** Document 12 — rendered row 8, the five-figure reading-column target. */
export const DOC_12 = "00000000-0000-4000-8000-b0000000000c";

/** Document 18 — same title as document 12; carries the 14 headings. */
export const DOC_18 = "00000000-0000-4000-8000-b00000000012";

/** The one authored full-bleed figure's file object (the #wide chart). */
export const CHART_FILE_OBJECT_ID = "00000000-0000-77cf-a990-297acca9f8ce";

/** The strangers' URL for document 12 (the public half of the parity flow). */
export const PUBLIC_PATH = "/d/share-e2e-figures";

/** The shared row title (informational only — rows are never picked by it). */
export const DOC_12_TITLE = "Edge Inference Cost Curves";

export type ReadingWorld = {
  totalDocuments: number;
  totalDocumentAssets: number;
  doc12ImageNodes: number;
  doc12AssetRows: number;
  doc18Headings: number;
  doc18Citations: number;
  doc18CitationTitle: string;
  doc18CitationUrl: string;
};

/**
 * The pinned default world (the gate's own literals, SPRINT.md gate steps
 * 4-6). The lane COMPUTES these numbers from Postgres at run time and
 * compares them against these pins; the pins are never a substitute for the
 * live read.
 */
const PINNED_READING_WORLD = {
  documents: 19,
  documentAssets: 6,
  doc12ImageNodes: 5,
  doc12AssetRows: 3,
  doc18Headings: 14,
  doc18Citations: 1,
} as const;

/**
 * The fail-closed default-world check. Computes every number from the real
 * seeded database; any mismatch throws naming `E2E_SEED_MODE=full`, the
 * observed value, and the required pin — a wrong world proves nothing.
 */
export function readReadingWorld(): ReadingWorld {
  const db = databaseUrl();
  const single = (sqlText: string): string[] => psqlRows(db, sqlText)[0] ?? [];
  const world: ReadingWorld = {
    totalDocuments: Number(single("SELECT count(*) FROM documents")[0]),
    totalDocumentAssets: Number(
      single("SELECT count(*) FROM document_assets")[0],
    ),
    doc12ImageNodes: Number(
      single(
        `SELECT regexp_count(content, chr(33) || '\\[') FROM documents WHERE id::text = '${DOC_12}'`,
      )[0],
    ),
    doc12AssetRows: Number(
      single(
        `SELECT count(*) FROM document_assets WHERE document_id = '${DOC_12}'`,
      )[0],
    ),
    doc18Headings: Number(
      single(
        `SELECT regexp_count(content, '^## ', 1, 'n') FROM documents WHERE id::text = '${DOC_18}'`,
      )[0],
    ),
    doc18Citations: Number(
      single(
        `SELECT count(*) FROM citations WHERE document_id::text = '${DOC_18}'`,
      )[0],
    ),
    doc18CitationTitle:
      single(
        `SELECT min(source_title) FROM citations WHERE document_id::text = '${DOC_18}'`,
      )[0] ?? "",
    doc18CitationUrl:
      single(
        `SELECT min(source_url) FROM citations WHERE document_id::text = '${DOC_18}'`,
      )[0] ?? "",
  };

  const problems: string[] = [];
  const mismatch = (name: string, observed: number, expected: number) => {
    if (observed !== expected) {
      problems.push(
        `observed ${name} = ${observed}, the default world requires ${expected}`,
      );
    }
  };
  mismatch(
    "document count",
    world.totalDocuments,
    PINNED_READING_WORLD.documents,
  );
  mismatch(
    "document_assets rows",
    world.totalDocumentAssets,
    PINNED_READING_WORLD.documentAssets,
  );
  mismatch(
    "document 12 image nodes",
    world.doc12ImageNodes,
    PINNED_READING_WORLD.doc12ImageNodes,
  );
  mismatch(
    "document 12 asset rows",
    world.doc12AssetRows,
    PINNED_READING_WORLD.doc12AssetRows,
  );
  mismatch(
    "document 18 headings",
    world.doc18Headings,
    PINNED_READING_WORLD.doc18Headings,
  );
  mismatch(
    "document 18 citations",
    world.doc18Citations,
    PINNED_READING_WORLD.doc18Citations,
  );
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
  return world;
}

/**
 * Open one Library row's document: the row is identified by index AND its
 * own data-document-id (never by title — documents 12 and 18 share one);
 * the title link's href must name that same id before the click; the URL
 * wait lands on /library/<documentId>. Every wait is bounded at 15s so a
 * red run dies here with the named locator instead of riding the timeout.
 */
export async function openRowDocument(
  page: Page,
  rowIndex: number,
  documentId: string,
): Promise<void> {
  const row = page.getByTestId("library-row").nth(rowIndex);
  const renderedId = await row.getAttribute("data-document-id", {
    timeout: 15_000,
  });
  if (renderedId !== documentId) {
    throw new Error(
      `library row ${rowIndex + 1} renders data-document-id ` +
        `${JSON.stringify(renderedId)}, expected ${JSON.stringify(documentId)} ` +
        "— rows are identified by data-document-id and index, never by " +
        "title (fail-closed)",
    );
  }
  const link = row.getByRole("link", { name: DOC_12_TITLE, exact: true });
  const href = await link.getAttribute("href", { timeout: 15_000 });
  if (href !== `/library/${documentId}`) {
    throw new Error(
      `row ${rowIndex + 1}'s title link carries href ` +
        `${JSON.stringify(href)}, expected /library/${documentId} — the ` +
        "click is bound to the row's own document id (fail-closed)",
    );
  }
  await link.click({ timeout: 15_000 });
  await page.waitForURL((url) => url.pathname === `/library/${documentId}`, {
    timeout: 15_000,
  });
}
