import assert from "node:assert/strict";
import test from "node:test";
import { expect } from "@playwright/test";
import {
  filterTrigger,
  pickFilter,
  readRenderedIds,
} from "../sprint-10/library-world.ts";
import { withAnswerCases } from "./answer-cases.mjs";
import { documents, withLocalArchive } from "./local-stack.mjs";

const search = { query: "orchard", scope: "documents", limit: 20 };
const asleep = (page) => page.getByTestId("device-unreachable-banner");
const writer = (page) => filterTrigger(page, "Writer");

async function checkRequests(cases, expected) {
  await expect.poll(() => cases.queries.length).toBeGreaterThan(0);
  for (const args of cases.queries) assert.deepEqual(args, expected);
}

async function checkSearchRows(page, ids) {
  await expect
    .poll(async () => ({
      ids: await readRenderedIds(page),
      asleep: await asleep(page).isVisible(),
    }))
    .toEqual({ ids, asleep: false });
  await expect(page.getByTestId("library-result-count")).toHaveText(
    "2 documents",
  );
}

test("S9 V-2 search categories in a signed-in Library", async (t) => {
  await withLocalArchive(async (archive) => {
    const orchard = await archive.fulcrum("store_document", {
      title: "Orchard",
      content: "Orchard edited across clients.",
    });
    const winter = await archive.laptop("store_document", {
      title: "Winter report",
      content: "Winter report edited across clients.",
    });
    // Replay the rank and scores observed at the S9 archive, using the real local
    // saves for the row data. Local Workers AI cannot produce the hybrid answer.
    const ids = [orchard.documentId, winter.documentId];
    const scores = [0.03278688524590164, 0.016129032258064516];
    const saved = await Promise.all(
      ids.map((documentId) => archive.read("get_document", { documentId })),
    );
    assert.deepEqual(
      saved.map(({ writer }) => writer),
      ["fulcrum", "laptop"],
    );
    assert.deepEqual(
      saved.map(({ category }) => category),
      [null, null],
    );
    const results = saved.map((row, index) => ({
      _id: row.documentId,
      documentId: row.documentId,
      title: row.title,
      content: row.content,
      score: scores[index],
      status: row.status,
      isPublic: row.isPublic,
      updatedAt: row.updatedAt ?? row.createdAt,
    }));

    await withAnswerCases(archive, null, async (page, cases) => {
      cases.searchContent = {
        results,
        totalResults: results.length,
        searchMethod: "hybrid",
        facets: { category: [], researchType: [], status: ["draft"] },
      };

      await t.test("omitted category preserves both ranked hits", async () => {
        await page.goto("/library");
        await pickFilter(page, "Writer", "fulcrum");
        await expect(page).toHaveURL("/library?writer=fulcrum");
        await expect
          .poll(() => readRenderedIds(page))
          .toEqual([orchard.documentId]);
        const field = page.getByTestId("library-search-input");
        await field.fill(search.query);
        await field.press("Enter");
        await expect(page).toHaveURL("/library?q=orchard");
        await expect(writer(page)).toHaveCount(0);
        await checkRequests(cases, search);
        await checkSearchRows(page, ids);
      });

      await t.test(
        "categorized rows retain category through search and clear",
        async () => {
          await archive.setResearch(ids);
          const { documents: rows } = await archive.read("list_documents", {
            filters: { category: "research" },
          });
          const byId = new Map(rows.map((row) => [row.id, row]));
          cases.searchContent.results = results.map((row) => ({
            ...row,
            category: byId.get(row.documentId).category,
            researchType: byId.get(row.documentId).researchType,
          }));
          cases.searchContent.facets.category = ["research"];
          cases.searchContent.facets.researchType = ["report"];
          cases.queries.length = 0;
          await page.goto(
            "/library?q=orchard&writer=fulcrum&category=research",
          );
          await checkSearchRows(page, ids);
          await expect(writer(page)).toHaveCount(0);
          await expect(filterTrigger(page, "Category")).toHaveText("research");
          await checkRequests(cases, {
            ...search,
            filters: { category: "research" },
          });
          await page.getByRole("button", { name: "Clear search" }).click();
          await expect(page).toHaveURL("/library?category=research");
          await expect(writer(page)).toHaveText("Writer");
        },
      );

      await t.test(
        "malformed category and required fields still fail closed",
        async () => {
          const [first, second] = results.map((row) => ({
            ...row,
            category: "research",
          }));
          for (const damaged of [
            { category: 42 },
            { category: null },
            { title: null },
            { updatedAt: null },
          ]) {
            cases.searchContent.results = [{ ...first, ...damaged }, second];
            const response = await documents(page, "search", {
              query: search.query,
            });
            assert.equal(
              response.error?.data.code,
              "BAD_GATEWAY",
              JSON.stringify(damaged),
            );
          }
          await page.goto("/library?q=orchard");
          await expect(asleep(page)).toBeVisible();
          await expect(page.getByTestId("library-row")).toHaveCount(0);
        },
      );
    });
  });
});
