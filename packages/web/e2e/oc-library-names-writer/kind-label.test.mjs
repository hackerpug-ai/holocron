import assert from "node:assert/strict";
import test from "node:test";
import { expect } from "@playwright/test";
import {
  filterTrigger,
  formatCount,
  pickFilter,
  readRenderedIds,
} from "../sprint-10/library-world.ts";
import { withAnswerCases } from "./answer-cases.mjs";
import { executeLocalSql, withLocalArchive } from "./local-stack.mjs";

const search = { query: "orchard", scope: "documents", limit: 20 };
const scores = [0.03278688524590164, 0.016129032258064516];

const scenarios = [
  {
    name: "omitted",
    categories: [null, null],
    kinds: ["research", "research"],
  },
  {
    name: "unknown fixture",
    categories: ["fixture", "fixture"],
    kinds: ["research", "research"],
  },
  {
    name: "explicit",
    categories: ["transcript", "digest"],
    kinds: ["transcript", "digest"],
  },
];

async function checkRows(page, ids, total = ids.length) {
  await expect.poll(() => readRenderedIds(page)).toEqual(ids);
  await expect(page.getByTestId("library-result-count")).toHaveText(
    formatCount(ids.length, total),
  );
}

function visibleBadges(page) {
  return page
    .getByTestId("library-row")
    .locator('[data-slot="badge"]:visible')
    .allTextContents();
}

async function checkCategoryOptions(page, categories) {
  await filterTrigger(page, "Category").click();
  await expect(page.getByRole("option")).toHaveText(categories);
  await page.keyboard.press("Escape");
}

test("S9 V-3 identifies document kinds in Library list and search", async (t) => {
  let persistTo;
  await withLocalArchive(
    async (archive) => {
      const orchard = await archive.fulcrum("store_document", {
        title: "Orchard",
        content: "Orchard edited across clients.",
      });
      const winter = await archive.laptop("store_document", {
        title: "Winter report",
        content: "Winter report edited across clients.",
      });
      const control = await archive.laptop("store_document", {
        title: "Category control",
        content: "A document with the stored research category.",
      });
      await archive.setResearch([control.documentId]);
      const searchIds = [orchard.documentId, winter.documentId];

      await withAnswerCases(archive, null, async (page, cases) => {
        const writer = filterTrigger(page, "Writer");
        for (const { name, categories, kinds } of scenarios) {
          await t.test(name, async () => {
            // The save door does not set category. Change only the two saved
            // fixtures in this test's private D1 and read them back via MCP.
            if (categories[0] !== null) {
              await executeLocalSql(
                persistTo,
                `UPDATE documents SET category = CASE title
                  WHEN 'Orchard' THEN '${categories[0]}' ELSE '${categories[1]}' END
                  WHERE title IN ('Orchard', 'Winter report')`,
              );
            }
            const saved = await Promise.all(
              searchIds.map((documentId) =>
                archive.read("get_document", { documentId }),
              ),
            );
            assert.deepEqual(
              saved.map((row) => row.category),
              categories,
            );
            assert.deepEqual(
              saved.map((row) => row.writer),
              ["fulcrum", "laptop"],
            );

            const list = await archive.read("list_documents", { limit: 50 });
            const listIds = list.documents.map((row) => row.id);
            const categoryMatch = await archive.read("list_documents", {
              limit: 50,
              filters: { category: "research" },
            });
            assert.deepEqual(
              categoryMatch.documents.map((row) => row.id),
              [control.documentId],
            );

            // Local Workers AI is unavailable. Replay the hosted S9 rank and
            // scores at the MCP boundary with fields from the real local saves.
            cases.searchContent = {
              results: saved.map((row, index) => ({
                _id: row.documentId,
                documentId: row.documentId,
                title: row.title,
                content: row.content,
                score: scores[index],
                status: row.status,
                isPublic: row.isPublic,
                updatedAt: row.updatedAt ?? row.createdAt,
                ...(row.category === null ? {} : { category: row.category }),
              })),
              totalResults: searchIds.length,
              searchMethod: "hybrid",
              facets: {
                category: list.facets.category,
                researchType: list.facets.researchType,
                status: list.facets.status,
              },
            };

            await page.goto("/library");
            await checkRows(page, listIds, list.totalCount);
            const listBadges = await visibleBadges(page);
            await checkCategoryOptions(page, list.facets.category);
            await pickFilter(page, "Category", "research");
            await expect(page).toHaveURL("/library?category=research");
            await checkRows(
              page,
              [control.documentId],
              categoryMatch.totalCount,
            );
            await page.getByTestId("library-clear-filters").click();
            await checkRows(page, listIds, list.totalCount);

            await pickFilter(page, "Writer", "fulcrum");
            await expect(page).toHaveURL("/library?writer=fulcrum");
            await checkRows(page, [orchard.documentId]);

            cases.queries.length = 0;
            const field = page.getByTestId("library-search-input");
            await field.fill(search.query);
            await field.press("Enter");
            await expect(page).toHaveURL("/library?q=orchard");
            await expect(writer).toHaveCount(0);
            await checkRows(page, searchIds);
            const searchBadges = await visibleBadges(page);
            assert.ok(
              cases.queries.length > 0,
              "Expected an Archive search request",
            );
            for (const args of cases.queries) assert.deepEqual(args, search);
            await checkCategoryOptions(page, list.facets.category);

            await page.getByRole("button", { name: "Clear search" }).click();
            await expect(page).toHaveURL("/library");
            await checkRows(page, listIds, list.totalCount);
            await expect(writer).toHaveText("Writer");

            const labels = new Map(
              searchIds.map((id, index) => [id, `Kind: ${kinds[index]}`]),
            );
            labels.set(control.documentId, "Kind: research");
            assert.deepEqual(
              { list: listBadges, search: searchBadges },
              {
                list: listIds.map((id) => labels.get(id)),
                search: searchIds.map((id) => labels.get(id)),
              },
              "Both Library routes visibly label document kinds",
            );
          });
        }
      });
    },
    (state) => {
      persistTo = state;
    },
  );
});
