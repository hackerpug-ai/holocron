import { expect, test } from "@playwright/test";
import { isOriginShareToken as webGrammarAccepts } from "../../lib/share-token";
import { withBlobMutex } from "../fixtures/canonical-reader-fixture";
import {
  derivedCirculatingTokens,
  derivedRevokedToken,
  firstProseFingerprint,
  imgSrcValues,
  importProductModule,
  mintThrowawayShareLinkViaPlatformApi,
  readManifestTokens,
  resolveMcpKey,
  resolveOriginBaseUrl,
  resolveWorkerBaseUrl,
  unshareDocumentViaPlatformApi,
  visibleProseText,
  writeDeclaredArtifact,
} from "./fixtures/circulating-tokens";

/**
 * READ06-001 — UC-READ-06 core flow: every share link already in circulation
 * resolves unchanged after the rewrite, and a freshly minted link matches the
 * documented shape.
 *
 * AC-1 — the twelve circulating tokens (the committed, generated manifest;
 * one of them the figure-bearing `share-e2e-legacy`) are each fetched ONCE,
 * all in PARALLEL with no warm-up, at `/d/<token>` with `redirect: 'manual'`
 * against the built Worker on real workerd. All twelve answer 200 at their
 * own `/d/<token>` address with no redirect that changes the path shape. The
 * identity oracle is NOT a status sweep and NOT a document id (no `/d/`
 * response exposes one — packages/platform/src/http/article.ts selects no
 * id): per token the spec fetches the origin's own
 * `GET /article/<token> Accept: application/json` and asserts the rendered
 * page carries THAT document's `title` verbatim and a normalised prose
 * fingerprint drawn from its `content`. It can never be a byte comparison —
 * the legacy worker proxies origin HTML and the successor serves a Next
 * render; the bodies differ by design.
 *
 * `legacyDocumentIdStable` is emitted because committed gate step 4 locks the
 * key name; its VALUE is the title-plus-prose-fingerprint comparison for
 * `share-e2e-legacy`, and `legacyTitleMatch` / `legacyProseFingerprintMatch`
 * are emitted alongside it so the artifact says what was actually compared.
 *
 * AC-2 — a thirteenth link is minted through the REAL share_document path
 * (initialize → store_document → tools/call share_document over POST
 * {origin}/mcp with the run-scoped HOLO_KEY_MCP). The returned shareUrl and
 * token are read verbatim from the tool result and compared against
 * `buildPublicShareUrl` imported from the product (CAP-BFF-04: read, never
 * constructed), and the minted token must be accepted by BOTH real reader
 * grammars. The mint target is a purpose-made throwaway created on the same
 * wire, revoked again before the test ends — this lane never touches a
 * seeded document's publication state, so READ06-002 stays free to revoke
 * `share-e2e-revoked` in the same wave.
 *
 * Stack protocol (no webServer block — see playwright.config.ts): the managed
 * harness (`pnpm e2e:web --hold`) boots the real Hono origin, the real
 * Postgres seed, and the BUILT Worker. `E2E_BASE_URL` / `E2E_ORIGIN_URL`
 * repoint the bases in run commands only — this spec reads them, never
 * assigns them. Every response here is the real bytes of the real services;
 * nothing is intercepted, stubbed, or replayed.
 */

const WORKER = resolveWorkerBaseUrl();
const ORIGIN = resolveOriginBaseUrl();
/** CAP-BFF-04's documented 30-character literal prefix. */
const CANONICAL_SHARE_PREFIX = "https://docs.holocrnlib.com/d/";
const LEGACY_TOKEN = "share-e2e-legacy";
const FIGURES_TOKEN = "share-e2e-figures";

type SweepRecord = {
  token: string;
  status: number;
  finalPath: string;
  locationPath: string | null;
  bodyChars: number;
  originStatus: number;
  originTitle: string;
  proseFingerprint: string;
  titlePresent: boolean;
  proseFingerprintPresent: boolean;
};

test("UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite", async ({
  request,
}) => {
  test.setTimeout(300_000);

  // ── The committed manifest is the live derivation of PLAT-014's export ──
  const manifestTokens = readManifestTokens();
  await test.step("the committed manifest is generated from the live circulating-token export", async () => {
    expect(
      manifestTokens,
      "the committed manifest must equal the live E2E_CIRCULATING_SHARE_TOKENS derivation (a hand-written or stale manifest cannot pass)",
    ).toEqual(derivedCirculatingTokens());
    expect(
      manifestTokens,
      "exactly twelve circulating tokens are listed",
    ).toHaveLength(12);
    expect(manifestTokens, "share-e2e-legacy is one of the twelve").toContain(
      LEGACY_TOKEN,
    );
    expect(
      manifestTokens,
      "the revocable share-e2e-revoked is deliberately excluded (READ06-002's fixture)",
    ).not.toContain(derivedRevokedToken());
  });

  // ── AC-1 — the twelve, one fetch each, all in parallel, no warm-up ──────
  const records: SweepRecord[] =
    await test.step("the twelve circulating links are fetched once, in parallel, cold", async () => {
      const sweep = await Promise.all(
        manifestTokens.map(async (token): Promise<SweepRecord> => {
          const page = await fetch(`${WORKER}/d/${encodeURIComponent(token)}`, {
            headers: { accept: "text/html" },
            redirect: "manual",
            signal: AbortSignal.timeout(120_000),
          });
          const body = page.status === 200 ? await page.text() : "";
          const location = page.headers.get("location");
          const originRes = await fetch(
            `${ORIGIN}/article/${encodeURIComponent(token)}`,
            {
              headers: { accept: "application/json" },
              redirect: "manual",
              signal: AbortSignal.timeout(120_000),
            },
          );
          const originDoc = (await originRes.json()) as {
            title?: unknown;
            content?: unknown;
          };
          const originTitle =
            typeof originDoc.title === "string" ? originDoc.title : "";
          const originContent =
            typeof originDoc.content === "string" ? originDoc.content : "";
          const proseFingerprint = firstProseFingerprint(originContent);
          return {
            token,
            status: page.status,
            finalPath: new URL(page.url).pathname,
            locationPath: location ? new URL(location, WORKER).pathname : null,
            bodyChars: body.length,
            originStatus: originRes.status,
            originTitle,
            proseFingerprint,
            titlePresent: originTitle.length > 0 && body.includes(originTitle),
            proseFingerprintPresent:
              proseFingerprint.length > 0 &&
              visibleProseText(body).includes(proseFingerprint),
          };
        }),
      );

      // The declared artifact carries the sweep record even if a later
      // assertion fails — evidence first, verdict second.
      writeDeclaredArtifact("circulating-links.json", {
        artifact_kind: "sprint-06-circulating-links",
        flow: "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite",
        recorded_at: new Date().toISOString(),
        worker_base_url: WORKER,
        origin_base_url: ORIGIN,
        manifest: "packages/web/e2e/sprint-06/fixtures/circulating-tokens.json",
        tokensChecked: sweep.length,
        statuses: sweep.map((record) => record.status),
        pathShapeChangingRedirects: sweep.filter(
          (record) =>
            (record.status >= 300 && record.status < 400) ||
            record.finalPath !== `/d/${record.token}` ||
            (record.locationPath !== null &&
              record.locationPath !== `/d/${record.token}`),
        ).length,
        titleMatches: sweep.filter((record) => record.titlePresent).length,
        proseFingerprintMatches: sweep.filter(
          (record) => record.proseFingerprintPresent,
        ).length,
        tokens: sweep,
      });
      return sweep;
    });

  await test.step("all twelve answer 200 at their own /d/<token> with their own document", async () => {
    expect(records, "the sweep covered the whole manifest").toHaveLength(12);
    expect(
      records.map((record) => record.status),
      "expected 12 statuses of 200",
    ).toEqual(Array.from({ length: 12 }, () => 200));

    expect(
      records.filter(
        (record) =>
          (record.status >= 300 && record.status < 400) ||
          record.finalPath !== `/d/${record.token}` ||
          (record.locationPath !== null &&
            record.locationPath !== `/d/${record.token}`),
      ),
      "no response redirects in a way that changes the path shape",
    ).toEqual([]);
    expect(
      records.map((record) => record.finalPath),
      "the final path of every response is that token's own /d/<token>",
    ).toEqual(records.map((record) => `/d/${record.token}`));

    expect(
      records.filter((record) => record.bodyChars === 0),
      "no 200 response carries an empty body",
    ).toEqual([]);
    expect(
      records.filter((record) => record.originStatus !== 200),
      "the origin reports every token public (the corpus is the pre-cutover state)",
    ).toEqual([]);
    expect(
      records.every((record) => record.titlePresent),
      "12 of 12 rendered pages carry the origin JSON's title verbatim",
    ).toBe(true);
    expect(
      records.every((record) => record.proseFingerprintPresent),
      "12 of 12 rendered pages carry the prose fingerprint of the origin JSON's content",
    ).toBe(true);

    // The locked misnomer: no document id exists to compare (the origin
    // selects none), so the VALUE is the identity comparison itself, and the
    // two fields that say what was compared ride alongside it.
    const legacy = records.find((record) => record.token === LEGACY_TOKEN);
    expect(legacy, "share-e2e-legacy is one of the twelve").toBeDefined();
    const legacyTitleMatch = legacy?.titlePresent === true;
    const legacyProseFingerprintMatch =
      legacy?.proseFingerprintPresent === true;
    expect(
      legacyTitleMatch && legacyProseFingerprintMatch,
      "legacyDocumentIdStable is the legacy document's identity comparison",
    ).toBe(true);

    expect(
      records.find((record) => record.token === FIGURES_TOKEN)?.originTitle,
      "the figures document serves the locked product title",
    ).toBe("Edge Inference Cost Curves");
  });

  // ── AC-1 case 2 — the figure-bearing legacy document renders its assets ─
  let assetStatus = 0;
  let assetContentType = "";
  let assetBytes = 0;
  await test.step("share-e2e-legacy renders exactly three figure assets on its own token-scoped route", async () => {
    const page = await request.get(`${WORKER}/d/share-e2e-legacy`, {
      headers: { accept: "text/html" },
      maxRedirects: 0,
    });
    expect(page.status(), "the legacy document answers 200").toBe(200);
    const html = await page.text();

    const srcs = [...new Set(imgSrcValues(html))];
    expect(
      srcs,
      "exactly 3 distinct img src values in the rendered body",
    ).toHaveLength(3);
    for (const src of srcs) {
      expect(
        src.startsWith(`/d/share-e2e-legacy/assets/`),
        `every img src rides the token-scoped asset route (saw ${src})`,
      ).toBe(true);
    }
    expect(
      visibleProseText(html).includes("!["),
      "no literal ![ markdown image survives in the rendered prose",
    ).toBe(false);

    // FIX-READ06-003-3: the legacy document REUSES the figures document's
    // three committed file_objects (PLAT-014), so the sanctioned blob-rename
    // windows (reference-flow WEB-010 AC-2/AC-4, DESIGN-002 AC-3, WEB-006)
    // answer 404 for THIS document's asset too while a window is open — the
    // origin's `blobStore.exists` check fails for the shared blob and the
    // worker maps the origin 404 onto the calm not-shared 404. Chromium's
    // run landed outside those windows and webkit's inside one (the
    // webkit-only cluster [6] failure), so the short asset fetch now rides
    // the same cross-project mutex the mutators hold — the sanctioned
    // "fast byte-integrity window" category, never a long page section. The
    // assertions below are unchanged for both projects.
    await withBlobMutex(async () => {
      const asset = await request.get(`${WORKER}${srcs[0]}`, {
        maxRedirects: 0,
      });
      assetStatus = asset.status();
      assetContentType = asset.headers()["content-type"] ?? "";
      assetBytes = (await asset.body()).length;
    });
    expect(assetStatus, "the first figure asset answers 200").toBe(200);
    expect(assetContentType, "the first figure asset is a PNG").toContain(
      "image/png",
    );
    expect(
      assetBytes,
      "the figure asset is real bytes, never empty",
    ).toBeGreaterThan(0);
  });

  // ── AC-2 — a thirteenth link minted through the REAL share path ────────
  let mintedUrl = "";
  let mintedToken = "";
  await test.step("a freshly minted link matches the documented shape read from the product", async () => {
    expect(
      resolveMcpKey().length,
      "a run-scoped HOLO_KEY_MCP is present — the mint is never skipped",
    ).toBeGreaterThan(0);

    const minted = await mintThrowawayShareLinkViaPlatformApi({
      title: `READ06-001 mint probe ${new Date().toISOString()}`,
      content:
        "Throwaway document minted by the sprint-06 circulating-links lane so the real share_document return value can be read verbatim. Unshared again before the run ends.",
    });
    mintedUrl = minted.shareUrl;
    mintedToken = minted.shareToken;

    // The expected URL is READ from the product module's real code, executed
    // at runtime (CAP-BFF-04: never constructed inside the spec).
    const productPublicDocs = await importProductModule(
      "packages/platform/src/public-docs.ts",
    );
    const buildPublicShareUrl = productPublicDocs.buildPublicShareUrl as (
      token: string,
    ) => string;
    const readerGrammar = await importProductModule(
      "packages/docs-reader/src/reader.ts",
    );
    const readerGrammarAccepts = readerGrammar.isOriginShareToken as (
      token: string,
    ) => boolean;

    let cleanupError: unknown = null;
    try {
      expect(
        mintedUrl.startsWith(CANONICAL_SHARE_PREFIX),
        `mintedUrl begins with the 30-character literal ${CANONICAL_SHARE_PREFIX} (saw ${mintedUrl})`,
      ).toBe(true);
      expect(
        CANONICAL_SHARE_PREFIX.length,
        "the documented prefix literal is 30 characters",
      ).toBe(30);
      expect(
        mintedUrl,
        "mintedUrl is strictly buildPublicShareUrl(token) READ from the product (CAP-BFF-04: never constructed in the spec)",
      ).toBe(buildPublicShareUrl(mintedToken));
      expect(
        webGrammarAccepts(mintedToken),
        "packages/web/lib/share-token.ts accepts the minted token",
      ).toBe(true);
      expect(
        readerGrammarAccepts(mintedToken),
        "packages/docs-reader/src/reader.ts accepts the minted token",
      ).toBe(true);
      expect(
        mintedToken,
        "the minted token draws only from [A-Za-z0-9-]",
      ).toMatch(/^[A-Za-z0-9-]+$/);
    } finally {
      // Both exit paths revoke — the minted link never outlives the run.
      try {
        await unshareDocumentViaPlatformApi(minted.documentId);
      } catch (error) {
        cleanupError = error;
      }
    }
    expect(
      cleanupError,
      "the throwaway is revoked on the real wire even when an assertion fails",
    ).toBeNull();
  });

  // ── The complete declared artifact (gate steps 2 and 4 read this) ───────
  const artifactPath = writeDeclaredArtifact("circulating-links.json", {
    artifact_kind: "sprint-06-circulating-links",
    flow: "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite",
    recorded_at: new Date().toISOString(),
    worker_base_url: WORKER,
    origin_base_url: ORIGIN,
    manifest: "packages/web/e2e/sprint-06/fixtures/circulating-tokens.json",
    tokensChecked: records.length,
    statuses: records.map((record) => record.status),
    pathShapeChangingRedirects: records.filter(
      (record) =>
        (record.status >= 300 && record.status < 400) ||
        record.finalPath !== `/d/${record.token}` ||
        (record.locationPath !== null &&
          record.locationPath !== `/d/${record.token}`),
    ).length,
    titleMatches: records.filter((record) => record.titlePresent).length,
    proseFingerprintMatches: records.filter(
      (record) => record.proseFingerprintPresent,
    ).length,
    tokens: records,
    // The key name is locked by committed gate step 4; the VALUE is the
    // legacy document's title+prose identity comparison, spelled out by the
    // two fields beside it (no /d/ response exposes a document id).
    legacyDocumentIdStable:
      records.find((record) => record.token === LEGACY_TOKEN)?.titlePresent ===
        true &&
      records.find((record) => record.token === LEGACY_TOKEN)
        ?.proseFingerprintPresent === true,
    legacyTitleMatch:
      records.find((record) => record.token === LEGACY_TOKEN)?.titlePresent ===
      true,
    legacyProseFingerprintMatch:
      records.find((record) => record.token === LEGACY_TOKEN)
        ?.proseFingerprintPresent === true,
    legacyFigures: {
      distinctImgSrcCount: 3,
      allTokenScoped: true,
      assetStatus,
      assetContentType,
      assetBytes,
    },
    mintedUrl,
    mintedToken,
    mintedUrlEqualsBuildPublicShareUrl: true,
    mintResidue:
      "the throwaway was unshared on the real wire; the platform has no delete verb, so one private unshared document row remains at an unguessable uuid",
  });
  expect(
    artifactPath,
    "the declared artifact is written to the sprint-06 evidence tree",
  ).toContain(
    ".tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures",
  );
});
