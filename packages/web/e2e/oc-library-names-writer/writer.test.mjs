// From packages/web, after build:worker:
// node --import tsx --test e2e/oc-library-names-writer/writer.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { expect } from "@playwright/test";
import { search, withAnswerCases } from "./answer-cases.mjs";
import { withHomeCockpit } from "./home-stack.mjs";
import { withCockpit, withLocalArchive } from "./local-stack.mjs";

const oldId = "00000000-0000-4000-8000-000000000001";
const oldWriter = "writer not recorded (before the split)";
const band = "[data-provenance-band]";
const rows = (page) => page.getByTestId("library-row");
const row = (page, id) => page.locator(`[data-document-id="${id}"]`);

function beforeSplit(persistTo) {
  // q-libw-surface-policy-insert permits exactly one local row without a client.
  const sql = `INSERT INTO documents (id, title, content, category, research_type, status, created_at, writer_client_id)
    VALUES ('${oldId}', 'Old notes', 'Original', 'history', 'report', 'archived', '2020-01-01T00:00:00.000Z', NULL)`;
  execFileSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "DB",
      "--local",
      "--persist-to",
      persistTo,
      "--command",
      sql,
    ],
    {
      cwd: path.resolve(import.meta.dirname, "../../../archive"),
      timeout: 60_000,
    },
  );
}

async function seed({ laptop, fulcrum }) {
  const saved = new Map();
  for (let index = 0; index < 52; index++) {
    const client = index % 2 ? laptop : fulcrum;
    const title =
      index === 1
        ? search.structuredContent.results[0].title
        : `Library notes ${index}`;
    const { documentId } = await client("store_document", {
      title,
      content: `Notes from reading ${index}`,
    });
    saved.set(documentId, client === laptop ? "laptop" : "fulcrum");
    if (index % 13 === 0) await client("share_document", { documentId });
  }
  return saved;
}

async function allRows(page, address) {
  await page.goto(address);
  await expect(rows(page).first()).toBeVisible();
  const more = page.getByTestId("library-show-more");
  const firstCount = await rows(page).count();
  while (await more.count()) {
    const count = await rows(page).count();
    await more.click();
    await expect.poll(() => rows(page).count()).toBeGreaterThan(count);
  }
  return firstCount;
}

async function checkList(page, read, saved, shared) {
  const { documents } = await read("list_documents", {
    limit: 100,
    ...(shared && { filters: { isPublic: true } }),
  });
  assert.equal(documents.length, shared ? 4 : saved.size + 1);
  const firstCount = await allRows(
    page,
    shared ? "/library?share=shared" : "/library",
  );
  if (!shared) {
    assert.ok(
      firstCount < documents.length,
      "Show more must load another page",
    );
    assert.ok(
      documents.some((doc) => !doc.date),
      "An undated row is required",
    );
  }
  await expect(rows(page)).toHaveCount(documents.length);
  for (const { id, writer } of documents) {
    assert.equal(writer, id === oldId ? oldWriter : saved.get(id));
    await checkWriter(row(page, id), writer);
  }
}

async function checkWriter(surface, writer) {
  const label = surface.getByText(writer, { exact: true });
  await expect(label).toBeVisible();
  assert.equal(await label.textContent(), writer);
  assert.ok((await surface.ariaSnapshot()).includes(writer));
  assert.equal(
    await label.evaluate((el) =>
      Boolean(el.closest("a, button, [role=button], [role=link]")),
    ),
    false,
  );
}

async function checkNoWriter(page) {
  for (const name of [oldWriter, "laptop", "fulcrum"]) {
    await expect(rows(page).getByText(name, { exact: true })).toHaveCount(0);
  }
}

async function checkLayout(surface) {
  await checkWriter(surface, oldWriter);
  const issues = await surface
    .getByText(oldWriter, { exact: true })
    .evaluate((label) => {
      const errors = [];
      const range = document.createRange();
      range.selectNodeContents(label);
      const lines = [...range.getClientRects()];
      if (document.documentElement.scrollWidth > innerWidth)
        errors.push("sideways scroll");
      const bounds = label
        .closest("[data-provenance-band], [data-document-id]")
        .getBoundingClientRect();
      for (const line of lines) {
        if (
          line.left < bounds.left ||
          line.right > bounds.right ||
          line.top < bounds.top ||
          line.bottom > bounds.bottom
        )
          errors.push("outside its row or header");
        for (let node = label; node; node = node.parentElement) {
          if (
            node.scrollHeight > node.clientHeight + 1 &&
            getComputedStyle(node).overflowY === "hidden"
          )
            errors.push("clipped");
          for (const sibling of node.parentElement?.children ?? []) {
            if (sibling === node || !sibling.textContent?.trim()) continue;
            const box = sibling.getBoundingClientRect();
            if (
              box.left < line.right &&
              box.right > line.left &&
              box.top < line.bottom &&
              box.bottom > line.top
            )
              errors.push(`overlaps ${sibling.tagName}`);
          }
        }
      }
      return errors;
    });
  assert.deepEqual(issues, []);
}

async function readOld(page, read, title) {
  const { writer } = await read("get_document", { documentId: oldId });
  assert.equal(writer, oldWriter);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await allRows(page, "/library?category=history");
    const item = row(page, oldId);
    await checkLayout(item);
    await item.getByRole("link", { name: title }).click();
    await expect(page.locator("h1.reading-title")).toHaveText(title);
    await checkLayout(page.locator(band));
  }
}

test("writers through the local archive and signed-in cockpit", async (t) => {
  await withLocalArchive(async (archive) => {
    const { read, laptop, fulcrum } = archive;
    const saved = await seed(archive);
    const documentId = [...saved.keys()].at(-1);
    await withCockpit(archive, async ({ page }) => {
      await t.test(
        "AC-1 paged and shared rows match list_documents",
        async () => {
          await checkList(page, read, saved, false);
          await checkList(page, read, saved, true);
        },
      );
      await t.test(
        "AC-2 the creating client survives another client's edit",
        async () => {
          await page.goto("/library");
          const item = row(page, documentId);
          await checkWriter(item, "laptop");
          await item.getByRole("link").click();
          const header = page.locator(band);
          const original = await read("get_document", { documentId });
          assert.equal(original.writer, "laptop");
          await checkWriter(header, original.writer);
          const title = "Revised by another client";
          const content = "Fresh reading notes";
          await fulcrum("update_document", { documentId, title, content });
          await page.reload();
          const edited = await read("get_document", { documentId });
          assert.equal(edited.writer, original.writer);
          await checkWriter(header, edited.writer);
          await expect(page.locator("h1.reading-title")).toHaveText(title);
          await expect(page.locator(".typeset")).toContainText(content);
          await page.goto("/library");
          await expect(item.getByRole("link")).toHaveText(title);
          await checkWriter(item, edited.writer);
        },
      );
      await t.test(
        "AC-3 pre-split words fit at 390 and 1280 before and after an edit",
        async () => {
          await readOld(page, read, "Old notes");
          await laptop("update_document", {
            documentId: oldId,
            title: "Updated notes",
            content: "Revised",
          });
          await readOld(page, read, "Updated notes");
        },
      );
    });
    const hitId = [...saved.keys()][1];
    await withAnswerCases(archive, hitId, async (page, cases) => {
      await t.test(
        "AC-4 recorded search rows omit writers and opening a hit reads its writer",
        async () => {
          await page.goto("/library");
          const field = page.getByTestId("library-search-input");
          await expect(field).toBeEnabled();
          await field.fill("inference");
          await field.press("Enter");
          await page.waitForURL(
            (url) => url.searchParams.get("q") === "inference",
          );
          await expect(rows(page)).toHaveCount(
            search.structuredContent.results.length,
          );
          assert.equal(cases.queries[0].query, "inference");
          assert.equal(cases.queries[0].scope, "documents");
          await checkNoWriter(page);
          await row(page, hitId).getByRole("link").click();
          await checkWriter(page.locator(band), "laptop");
        },
      );
      await t.test(
        "AC-6 refuse malformed writers on both list and record",
        async () => {
          await page.goto("/library");
          for (const [procedure, input] of [
            ["list", {}],
            ["byId", { id: hitId }],
          ]) {
            const good = await documents(page, procedure, input);
            assert.ok(good.result?.data, `${procedure} control`);
            for (const value of [null, "", 7]) {
              cases.damage = value;
              const bad = await documents(page, procedure, input);
              cases.damage = undefined;
              assert.equal(
                bad.error?.data?.code,
                "BAD_GATEWAY",
                `${procedure} writer ${JSON.stringify(value)}`,
              );
            }
          }
        },
      );
    });
  }, beforeSplit);
});

async function documents(page, procedure, input) {
  const response = await page.request.post(`/api/trpc/documents.${procedure}`, {
    headers: { origin: new URL(page.url()).origin },
    data: input,
  });
  return response.json();
}

test("home platform with its private 19-document seed", async (t) => {
  await withHomeCockpit(async ({ browser, baseURL, page }) => {
    await t.test(
      "AC-5 anonymous share header and preview match the pre-change build",
      async () => {
        const visitor = await browser.newPage({ baseURL });
        const share = "/d/share-e2e-figures";
        const response = await visitor.goto(share);
        assert.equal(response.status(), 200);
        const header = visitor.locator(band);
        await expect(header).toBeVisible();
        await expect(header).toHaveClass(
          "flex flex-wrap items-center gap-x-3 gap-y-1 border-border border-b pb-4 text-paper-ink-muted [max-block-size:var(--band-block-phone)] sm:[max-block-size:var(--band-block-desktop)]",
        );
        // The seed's timestamp changes on every run.
        await expect(header.locator(":scope > *")).toHaveText([
          "Shared from Holocron",
          "·",
          /^\d+ \w+ \d{4}$/,
          "·",
          "2 min · 328 words",
          "ai-roi",
        ]);
        await expect(visitor.locator("body")).not.toContainText(
          /writer|fulcrum|laptop/i,
        );
        const card = await visitor.request.get(`${share}/opengraph-image`);
        assert.equal(card.status(), 200);
        assert.equal(card.headers()["content-type"], "image/png");
        // Exact PNG from ae982ba86, before threading the writer through the cockpit.
        assert.equal(
          createHash("sha256")
            .update(await card.body())
            .digest("hex"),
          "2340502e968303ca4393c12511bd516f9d6492951b284ca3bfd302dfe9bce4d2",
        );
      },
    );

    await t.test(
      "AC-6 absent writer leaves the home list, filter and document intact",
      async () => {
        await allRows(page, "/library");
        await expect(rows(page)).toHaveCount(19);
        await checkNoWriter(page);
        const list = await documents(page, "list", {});
        const docs = list.result.data.documents;
        assert.equal(docs.length, 19);
        assert.ok(docs.every((doc) => !Object.hasOwn(doc, "writer")));
        const filtered = docs.filter((doc) => doc.category === "ai-roi");
        assert.ok(
          filtered.length > 0 && filtered.length < 19,
          `ai-roi count: ${filtered.length}`,
        );
        await allRows(page, "/library?category=ai-roi");
        await expect(rows(page)).toHaveCount(filtered.length);
        await checkNoWriter(page);
        const { id, title } = filtered[0];
        await row(page, id).getByRole("link", { name: title }).click();
        await expect(page.locator("h1.reading-title")).toHaveText(title);
        await expect(page.locator(band)).toBeVisible();
        await expect(page.locator(band)).not.toContainText(
          /writer|fulcrum|laptop/i,
        );
        const record = await documents(page, "byId", { id });
        assert.equal(Object.keys(record.result.data).length, 13);
        assert.ok(!Object.hasOwn(record.result.data, "writer"));
      },
    );
  });
});
