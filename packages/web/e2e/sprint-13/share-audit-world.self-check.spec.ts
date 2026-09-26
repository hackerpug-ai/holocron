/*
 * E2E13-001 — sprint-13 lane self-check.
 *
 * Proves the fail-closed R5 reader against the held search world, the
 * evidence writer's read-back, and that E2E_SHARE_AUDIT_GATED is the only
 * flag that collects sprint-13 (chromium and webkit).
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import {
  appendRecord,
  databaseUrl,
  evidencePath,
  psqlRows,
  readShareAuditWorld,
  signIn,
} from "./share-audit-world";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);
const FLOWS_PATH = path.join(
  REPO_ROOT,
  ".spec/prds/web-client/tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/human-flows.json",
);
const SUBJECT_ID = "00000000-0000-4000-8000-b000000000c8";
const CELL_PUBLIC_IDS = [
  "00000000-0000-4000-8000-b00000000014",
  "00000000-0000-4000-8000-b00000000016",
  "00000000-0000-4000-8000-b0000000001c",
  "00000000-0000-4000-8000-b00000000028",
  "00000000-0000-4000-8000-b0000000002e",
  "00000000-0000-4000-8000-b00000000034",
  "00000000-0000-4000-8000-b0000000003a",
];
const RECORD_PATH = ".tmp/E2E13-001/self-check.json";
const NOT_THE_WORLD = "postgres://127.0.0.1:55413/postgres";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 180_000 });

type FlowFile = {
  flows: Array<{ id: string; artifact: string }>;
};

function text(value: string | Uint8Array | null | undefined): string {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return Buffer.from(value).toString("utf8");
}

function processOutput(result: ReturnType<typeof spawnSync>): string {
  return `${text(result.stdout)}\n${text(result.stderr)}`;
}

function listLane(options: {
  gated: boolean;
  project: "chromium" | "webkit";
}): ReturnType<typeof spawnSync> {
  const env = { ...process.env };
  if (options.gated) {
    env.E2E_SHARE_AUDIT_GATED = "1";
  } else {
    delete env.E2E_SHARE_AUDIT_GATED;
  }
  return spawnSync(
    "pnpm",
    [
      "--filter",
      "@holocron/web",
      "exec",
      "playwright",
      "test",
      "packages/web/e2e/sprint-13/share-audit-world.self-check.spec.ts",
      "--project",
      options.project,
      "--list",
    ],
    {
      cwd: REPO_ROOT,
      env,
      encoding: "utf8",
      timeout: 120_000,
    },
  );
}

test("E2E13-001 AC-1 the reader returns the R5 world and the evidence writer reads back byte-identical", async ({
  page,
}) => {
  const world = await readShareAuditWorld();
  console.log(`E2E13-001 AC-1 world ${JSON.stringify(world)}`);

  const totals = psqlRows(
    databaseUrl(),
    "select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents",
  )[0];
  expect(world.documents).toBe(Number(totals?.[0]));
  expect(world.public).toBe(Number(totals?.[1]));
  expect(world.private).toBe(Number(totals?.[2]));
  expect(world.documents).toBe(200);
  expect(world.public).toBe(26);
  expect(world.private).toBe(174);
  expect(world.documents).not.toBe(19);

  const livePublic = psqlRows(
    databaseUrl(),
    "select id from documents where is_public order by id",
  ).map((row) => row[0] ?? "");
  expect(world.worldPublicIds).toEqual(livePublic);
  expect(new Set(world.worldPublicIds).size).toBe(26);

  const cellTotal = Number(
    psqlRows(
      databaseUrl(),
      "select count(*) from documents where category = 'research' and research_type = 'deep' and status = 'published'",
    )[0]?.[0],
  );
  const cellPublic = psqlRows(
    databaseUrl(),
    "select id from documents where category = 'research' and research_type = 'deep' and status = 'published' and is_public order by id",
  ).map((row) => row[0] ?? "");
  expect(world.cellTotal).toBe(cellTotal);
  expect(world.cellTotal).toBe(35);
  expect(world.cellPublicIds).toEqual(CELL_PUBLIC_IDS);
  expect(world.cellPublicIds).toEqual(cellPublic);
  expect(world.cellPublicIds).not.toHaveLength(0);

  const subjectRow = psqlRows(
    databaseUrl(),
    `select is_public, coalesce(share_token, 'NULL') from documents where id = '${SUBJECT_ID}'`,
  )[0];
  expect(world.subject).toBe(`${subjectRow?.[0]}|${subjectRow?.[1]}`);
  expect(world.subject).toBe("f|NULL");

  const flows = JSON.parse(readFileSync(FLOWS_PATH, "utf8")) as FlowFile;
  expect(flows.flows.length).toBeGreaterThan(0);
  for (const flow of flows.flows) {
    expect(evidencePath(flow.id)).toBe(path.join(REPO_ROOT, flow.artifact));
  }

  appendRecord(RECORD_PATH, {
    documents: world.documents,
    public: world.public,
    private: world.private,
  });
  const record = readFileSync(path.join(REPO_ROOT, RECORD_PATH), "utf8");
  expect(record.trim().length).toBeGreaterThan(0);
  expect(record.trimEnd().split("\n").at(-1)).toBe(
    '"documents": 200, "public": 26, "private": 174',
  );

  await signIn(page);
  await page.goto("/library");
  await expect(page.getByTestId("library-row").first()).toBeVisible({
    timeout: 30_000,
  });
  const renderedId = await page
    .getByTestId("library-row")
    .first()
    .getAttribute("data-document-id");
  console.log(`E2E13-001 AC-1 first library-row ${renderedId}`);
  expect(renderedId).toBe(SUBJECT_ID);
});

test("E2E13-001 AC-2 the sprint-13 collection gate releases the lane only under E2E_SHARE_AUDIT_GATED=1", () => {
  test.setTimeout(300_000);

  const ungated = listLane({ gated: false, project: "chromium" });
  const ungatedOut = processOutput(ungated);
  console.log(
    `E2E13-001 AC-2 ungated chromium status=${ungated.status}\n${ungatedOut}`,
  );
  expect(text(ungated.stdout).trim().length).toBeGreaterThan(0);
  expect(ungatedOut).toContain("No tests found");
  expect(ungated.status).not.toBe(0);
  expect(ungatedOut).not.toContain("Total: 3 tests");

  const gated = listLane({ gated: true, project: "chromium" });
  const gatedOut = processOutput(gated);
  console.log(
    `E2E13-001 AC-2 gated chromium status=${gated.status}\n${gatedOut}`,
  );
  expect(text(gated.stdout).trim().length).toBeGreaterThan(0);
  expect(gated.status).toBe(0);
  expect(gatedOut).toContain("Total: 3 tests in 1 file");
  expect(gatedOut).not.toContain("No tests found");

  const webkit = listLane({ gated: false, project: "webkit" });
  const webkitOut = processOutput(webkit);
  console.log(
    `E2E13-001 AC-2 ungated webkit status=${webkit.status}\n${webkitOut}`,
  );
  expect(text(webkit.stdout).trim().length).toBeGreaterThan(0);
  expect(webkitOut).toContain("No tests found");
  expect(webkit.status).not.toBe(0);
  expect(webkitOut).not.toContain("Total: 3 tests");
});

test("E2E13-001 AC-3 the reader fails closed on a database that is not the R5 world", async () => {
  const message = await readShareAuditWorld(NOT_THE_WORLD).then(
    () => "resolved",
    (error: unknown) =>
      error instanceof Error ? error.message : String(error),
  );
  console.log(`E2E13-001 AC-3 rejection: ${message}`);
  expect(message).not.toBe("resolved");
  expect(message).toContain("share-audit world");
  expect(message).toContain("E2E_SEED_MODE=search");
  expect(message.trim().length).toBeGreaterThan(0);
  expect(message).not.toContain("documents: 0");
});
