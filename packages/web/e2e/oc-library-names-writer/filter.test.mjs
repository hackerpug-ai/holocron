// From packages/web after build:worker:
// node --import tsx --test e2e/oc-library-names-writer/filter.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { expect } from "@playwright/test";
import {
  filterTrigger,
  formatCount,
  pickFilter,
  readRenderedIds,
} from "../sprint-10/library-world.ts";
import { search, withAnswerCases } from "./answer-cases.mjs";
import { withHomeOrigin } from "./home-stack.mjs";
import { beforeSplit, documents, withLocalArchive } from "./local-stack.mjs";

const writer = (page) => filterTrigger(page, "Writer");
const count = (page) => page.getByTestId("library-result-count");
const clear = (page) => page.getByTestId("library-clear-filters");
const more = (page) => page.getByTestId("library-show-more");
const publicCount = { limit: 1, filters: { isPublic: true } };
const byFulcrum = { writer: "fulcrum" };

// q-libw-002-category-and-clear-fixture. No MCP tool sets these columns.
// Keep the door's ids, writers, status and share state intact.
async function seed(archive) {
  const fulcrumIds = [];
  const research = [];
  for (let i = 0; i < 60; i++) {
    const client = i % 10 === 1 ? archive.laptop : archive.fulcrum;
    const { documentId } = await client("store_document", {
      title: `Library note ${i}`,
      content: `Inference findings ${i}`,
    });
    if (client === archive.fulcrum) fulcrumIds.push(documentId);
    if (i < 6) research.push(documentId);
    if (i < 3) await client("share_document", { documentId });
  }
  await archive.setResearch(research);
  const answer = await archive.read("list_documents", {
    filters: { category: "research", researchType: "report" },
  });
  assert.deepEqual(
    new Set(answer.documents.map((doc) => doc.id)),
    new Set(research.slice(0, 4)),
  );
  assert.deepEqual(
    new Set(answer.documents.map((doc) => doc.writer)),
    new Set(["laptop", "fulcrum"]),
  );
  return fulcrumIds;
}

async function checkRows(page, ids, total = ids.length) {
  await expect(count(page)).toHaveText(formatCount(ids.length, total));
  await expect.poll(() => readRenderedIds(page)).toEqual(ids);
  await expect(more(page)).toHaveCount(ids.length < total ? 1 : 0);
}

async function checkList(page, read, filters, expected) {
  const answer = await read("list_documents", { limit: 50, filters });
  assert.equal(answer.totalCount, expected);
  await checkRows(
    page,
    answer.documents.map((doc) => doc.id),
    expected,
  );
  await expect(page.getByTestId("library-filter-share-summary")).toHaveText(
    "3 public",
  );
}

// The browser can begin its public count after the first networkidle.
// Observe both the server and browser reads before inspecting or changing answers.
async function waitForPublicCounts(page, cases) {
  await expect
    .poll(
      () =>
        cases.lists.filter(
          ({ args }) => args.limit === 1 && args.filters?.isPublic === true,
        ).length,
      { timeout: 15_000 },
    )
    .toBe(2);
  await page.waitForLoadState("networkidle");
}

async function openAndCheck(page, cases, url, input) {
  cases.lists.length = 0;
  const response = url ? await page.goto(url) : await page.reload();
  const html = await response.text();
  assert.equal((html.match(/data-testid="library-row"/g) ?? []).length, 50);
  await waitForPublicCounts(page, cases);
  // TanStack keeps a hydrated suspense page fresh for at least one second.
  // A slower hydration can trigger one background check of that same page.
  const requests = cases.lists.map((call) => call.args);
  assert.deepEqual(
    requests.slice(0, 2),
    input.filters?.writer ? [publicCount, input] : [input, publicCount],
  );
  const pages = requests.filter((call) => call.limit === 50);
  const first = cases.lists.find((call) => call.args.limit === 50).answer;
  assert.deepEqual(
    Array.from(
      html.matchAll(/data-document-id="([^"]+)"/g),
      (match) => match[1],
    ),
    first.documents.map((doc) => doc.id),
  );
  assert.ok(html.includes(formatCount(50, first.totalCount)));
  assert.ok(pages.length === 1 || pages.length === 2);
  for (const args of pages) assert.deepEqual(args, input);
  assert.equal(requests.length, pages.length + 2);
  assert.deepEqual(
    requests.filter((call) => call.limit === 1),
    [publicCount, publicCount],
  );
}

test("Writer on a signed-in Library backed by the local archive", async (t) => {
  await withLocalArchive(async (archive) => {
    const { read } = archive;
    await withAnswerCases(archive, null, async (page, cases) => {
      page.setDefaultTimeout(15000);
      await t.test(
        "AC-5 an empty writer vocabulary still supports filtering",
        async () => {
          const onlyOld = await read("list_documents");
          assert.deepEqual(onlyOld.facets.writer, []);
          assert.equal(onlyOld.totalCount, 1);
          await page.goto("/library?writer=fulcrum");
          await checkRows(page, []);
          await expect(writer(page)).toHaveText("fulcrum");
          await expect(
            page.getByText("Nothing matches these filters."),
          ).toBeVisible();
          await clear(page).click();
          await checkRows(page, [onlyOld.documents[0].id]);
          await expect(writer(page)).toHaveCount(0);
        },
      );
      const saved = await seed(archive);

      await t.test(
        "AC-1 selection, every cursor, reload, and a new tab use the door's list",
        async () => {
          await openAndCheck(page, cases, "/library?status=draft", {
            limit: 50,
            filters: { status: "draft" },
          });
          await openAndCheck(page, cases, "/library", { limit: 50 });
          await expect(writer(page)).toBeVisible();
          cases.lists.length = 0;
          await pickFilter(page, "Writer", "fulcrum");
          const url = "/library?writer=fulcrum";
          await expect(page).toHaveURL(url);
          const input = { limit: 50, filters: byFulcrum };
          const ids = [];
          let cursor;
          do {
            const args = cursor ? { ...input, cursor } : input;
            const answer = await read("list_documents", args);
            assert.equal(answer.totalCount, saved.length);
            assert.ok(
              answer.documents.every((doc) => doc.writer === "fulcrum"),
            );
            ids.push(...answer.documents.map((doc) => doc.id));
            if (cursor) await more(page).click();
            await checkRows(page, ids, saved.length);
            await expect(writer(page)).toHaveText("fulcrum");
            const calls = cases.lists.filter(
              (call) => call.args.limit === 50 && call.args.cursor === cursor,
            );
            assert.ok(calls.length > 0);
            for (const call of calls) {
              assert.deepEqual(call.args, args);
              assert.deepEqual(call.answer, answer);
            }
            cursor = answer.nextCursor;
          } while (cursor);
          assert.equal(ids.length, saved.length);
          assert.deepEqual(new Set(ids), new Set(saved));
          await expect(page).toHaveURL(url);
          await openAndCheck(page, cases, null, input);
          await checkRows(page, ids.slice(0, 50), saved.length);
          await expect(writer(page)).toHaveText("fulcrum");
          const tab = await page.context().newPage();
          try {
            await openAndCheck(tab, cases, url, input);
            await checkRows(tab, ids.slice(0, 50), saved.length);
            await expect(writer(tab)).toHaveText("fulcrum");
          } finally {
            await tab.close();
          }
        },
      );

      await t.test(
        "AC-2 combine all four filters, then clear Writer alone and together",
        async () => {
          await page.goto("/library?writer=fulcrum");
          await checkList(page, read, byFulcrum, 54);
          const filters = { ...byFulcrum };
          for (const [group, label, key, value, total] of [
            ["Category", "research", "category", "research", 5],
            ["Research type", "report", "researchType", "report", 3],
            ["Status", "Draft", "status", "draft", 3],
            ["Share state", "Unshared", "isPublic", false, 1],
            ["Share state", "Shared", "isPublic", true, 2],
          ]) {
            await pickFilter(page, group, label);
            filters[key] = value;
            await expect(filterTrigger(page, group)).toHaveAttribute(
              "data-active",
              "true",
            );
            await checkList(page, read, filters, total);
            await expect(writer(page)).toHaveText("fulcrum");
          }
          await writer(page).click();
          await page
            .getByRole("button", { name: "Clear", exact: true })
            .click();
          delete filters.writer;
          await checkList(page, read, filters, 3);
          await page.keyboard.press("Escape");
          assert.deepEqual(
            Object.fromEntries(new URL(page.url()).searchParams),
            {
              category: "research",
              type: "report",
              status: "draft",
              share: "shared",
            },
          );
          await pickFilter(page, "Writer", "fulcrum");
          await checkList(page, read, { ...filters, ...byFulcrum }, 2);
          await clear(page).click();
          await expect(page).toHaveURL("/library");
          await checkList(page, read, {}, 61);
          await expect(clear(page)).toHaveCount(0);
        },
      );

      await t.test(
        "AC-3 use the archive vocabulary, first value and honest empty states",
        async () => {
          const { facets } = await read("list_documents");
          assert.deepEqual(facets.writer, ["fulcrum", "laptop"]);
          for (const suffix of ["", "?writer=laptop", "?category=history"]) {
            await page.goto(`/library${suffix}`);
            await expect(writer(page)).toBeVisible();
            await writer(page).click();
            await expect(page.getByRole("option")).toHaveText(facets.writer);
            await page.keyboard.press("Escape");
          }
          await page.goto("/library?writer=nobody");
          await checkRows(page, []);
          await expect(writer(page)).toHaveText("nobody");
          await expect(
            page.getByText("Nothing matches these filters."),
          ).toBeVisible();
          await clear(page).click();
          await checkList(page, read, {}, 61);
          await page.goto("/library?share=shared&writer=nobody");
          await checkRows(page, []);
          await expect(
            page.getByText("No matches", { exact: true }),
          ).toBeVisible();
          for (const suffix of ["", "%20", "&writer=fulcrum"]) {
            await page.goto(`/library?writer=${suffix}`);
            await checkList(page, read, {}, 61);
            await expect(writer(page)).toHaveText("Writer");
            await expect(clear(page)).toHaveCount(0);
          }
          await page.goto("/library?writer=%20laptop%20&writer=fulcrum");
          await checkList(page, read, { writer: "laptop" }, 6);
          await expect(writer(page)).toHaveText("laptop");
          await page.goBack();
          await checkList(page, read, {}, 61);
          await expect(clear(page)).toHaveCount(0);
          await page.goForward();
          await checkList(page, read, { writer: "laptop" }, 6);
          await expect(writer(page)).toHaveText("laptop");
        },
      );

      await t.test(
        "AC-4 send real searches without writer and clear the recorded results",
        async () => {
          const field = page.getByTestId("library-search-input");
          await page.goto("/library?writer=fulcrum&category=research");
          await expect(field).toBeEnabled();
          for (const direct of [false, true]) {
            cases.queries.length = 0;
            if (direct)
              await page.goto(
                "/library?q=inference&writer=laptop&category=research",
              );
            else {
              await field.fill("inference");
              await field.press("Enter");
            }
            await expect(page.getByTestId("library-row")).toHaveCount(
              search.structuredContent.results.length,
            );
            await expect(page).toHaveURL(/(?:\?|&)q=inference(?:&|$)/);
            if (!direct)
              assert.equal(
                new URL(page.url()).searchParams.has("writer"),
                false,
              );
            await expect(writer(page)).toHaveCount(0);
            await expect(filterTrigger(page, "Category")).toHaveText(
              "research",
            );
            const request = {
              query: "inference",
              scope: "documents",
              limit: 20,
              filters: { category: "research" },
            };
            assert.ok(cases.queries.length > 0);
            for (const args of cases.queries) assert.deepEqual(args, request);
            await page.getByRole("button", { name: "Clear search" }).click();
            await expect(page).toHaveURL("/library?category=research");
            await checkList(page, read, { category: "research" }, 6);
            await expect(writer(page)).toHaveText("Writer");
          }
          const before = cases.queries.length;
          const bad = await documents(page, "search", {
            query: "inference",
            filters: byFulcrum,
          });
          assert.equal(bad.error?.data.code, "BAD_REQUEST");
          assert.equal(cases.queries.length, before);
        },
      );

      await t.test(
        "AC-5 malformed writer facets fail the list and the capability read",
        async () => {
          cases.lists.length = 0;
          await page.goto("/library");
          await waitForPublicCounts(page, cases);
          for (const value of [null, "laptop", ["fulcrum", 1]]) {
            cases.badWriters = value;
            const result = await documents(page, "list", {});
            assert.equal(result.error?.data.code, "BAD_GATEWAY");
          }
          cases.lists.length = 0;
          await page.goto("/library?writer=fulcrum");
          await expect(page.getByTestId("device-retry")).toBeVisible();
          await expect(page.getByTestId("library-row")).toHaveCount(0);
          assert.deepEqual(
            cases.lists.map((call) => call.args),
            [publicCount],
          );
        },
      );
    });
  }, beforeSplit);
});

test("AC-5 home platform never receives or displays a writer filter", async () => {
  await withHomeOrigin(async (origin) => {
    await withAnswerCases(origin, null, async (page, cases) => {
      await page.goto("/library");
      const docs = (await documents(page, "list", {})).result.data.documents;
      assert.equal(docs.length, 19);
      for (const shared of [false, true]) {
        await page.goto(
          `/library?writer=fulcrum${shared ? "&share=shared" : ""}`,
        );
        await checkRows(
          page,
          docs.filter((doc) => !shared || doc.isPublic).map((doc) => doc.id),
        );
        await expect(writer(page)).toHaveCount(0);
        await expect(page.getByTestId("device-unreachable-banner")).toHaveCount(
          0,
        );
        await expect(page.getByText("No matches", { exact: true })).toHaveCount(
          0,
        );
        await expect(clear(page)).toHaveCount(shared ? 1 : 0);
      }
      await pickFilter(page, "Category", "ai-roi");
      await expect(page).toHaveURL("/library?share=shared&category=ai-roi");
      await checkRows(
        page,
        docs
          .filter((doc) => doc.isPublic && doc.category === "ai-roi")
          .map((doc) => doc.id),
      );
      await page.waitForLoadState("networkidle");
      assert.ok(
        cases.lists.some(({ args }) => args.filters?.category === "ai-roi"),
      );
      assert.ok(
        cases.lists.every(
          ({ args }) => !Object.hasOwn(args.filters ?? {}, "writer"),
        ),
      );
    });
  });
});
