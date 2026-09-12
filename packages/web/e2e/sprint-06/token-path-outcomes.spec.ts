import { existsSync } from "node:fs";

import { type APIRequestContext, expect, test } from "@playwright/test";

import { withWithdrawnWindowMutex } from "../sprint-05/fixtures/revocation";
import {
  CANONICAL_PAGE_URL,
  canonicalHref,
  DOCUMENT_TITLE,
  ensureTokenMatrixPreconditions,
  fetchDocumentOutcome,
  NEVER_MINTED_TOKEN,
  REVOKED_TOKEN,
  rawGet,
  readRequestLogLines,
  resolveBaseUrl,
  resolveOriginBaseUrl,
  resolveOriginRequestLogPath,
  VALID_PUBLIC_TOKEN,
  writeDeclaredArtifact,
  writeLaneArtifact,
} from "./fixtures/token-matrix";

/**
 * READ06-002 — the token path yields exactly two outcomes and no third:
 * the six-case matrix, the four hostile paths from the security holdout, and
 * the five punctuation variants, against the BUILT Worker on real workerd
 * with the REAL Hono origin behind it (real Postgres, real MCP wire).
 *
 *   - `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`
 *     (AC-1): the six-case matrix. The revoked row is produced by a REAL
 *     revocation through `tools/call unshare_document` over POST /mcp (the
 *     fixture helper — never a direct database write), so revoked and
 *     never-minted are the framework's OWN withdrawn page, byte-identical by
 *     design (`unshare_document` NULLs the token — both take the same
 *     `selectPublicArticle -> null` branch at the origin). The valid-public
 *     case is the document page at 200 carrying `Edge Inference Cost Curves`.
 *     No third outcome exists: no sign-in redirect, no JSON error body, no
 *     500, no empty 200, no directory listing anywhere in the matrix.
 *   - `UC-READ-06/the-token-path-cannot-reach-anything-but-a-document`
 *     (AC-2): the hostile-path sweep. The four shapes the security holdout
 *     names (plus the never-minted control) are sent byte-verbatim over a
 *     raw socket — URL parsers would normalize `/../` before the Worker ever
 *     saw them — and every line the origin request log appended during the
 *     sweep must carry a path that begins `/article/`. The log must ALSO
 *     grow by at least one line: a zero-out-of-scope assertion against a
 *     log that did not move is a vacuous pass over an empty file.
 *   - `UC-READ-06/url-punctuation-does-not-break-a-link` (AC-3): the five
 *     punctuation variants. Trailing slash, `?utm_source=slack` and
 *     `#introduction` converge on one document and one byte-identical
 *     canonical string (`https://docs.holocrnlib.com/d/share-e2e-figures`,
 *     never reflected from the request). The trailing-period and case-variant
 *     forms are DECLARED GAPS, asserted to the withdrawn outcome with their
 *     reasons recorded — never forced green (a trailing period is outside the
 *     token grammar's `[A-Za-z0-9]`; the case variant passes the
 *     case-insensitive grammar but trips `article.ts:43`'s case-SENSITIVE
 *     `WHERE share_token = $1`, and case-folding that lookup could serve the
 *     WRONG document at a public URL, so it is deliberately left alone).
 *
 * Stack protocol (no webServer block — see `playwright.config.ts`): the
 * managed harness (`pnpm e2e:web --hold`) boots the built Worker on
 * `E2E_BASE_URL` and the real origin (request log enabled) behind it. This
 * spec reads both bases and the request-log path from the environment,
 * never assigns them. Every response is the real bytes of the real stack;
 * nothing here is intercepted, stubbed, or replayed.
 */

const BASE_URL = resolveBaseUrl();

/** In-memory bodies of the six matrix responses (too large for the artifact). */
let matrixBodies = new Map<string, string>();

/** The six matrix cases — one document outcome, five withdrawn outcomes. */
const SIX_CASE_MATRIX = [
  {
    name: "valid-public",
    requestPath: `/d/${VALID_PUBLIC_TOKEN}`,
    expectedOutcome: "document" as const,
  },
  {
    name: "revoked",
    requestPath: `/d/${REVOKED_TOKEN}`,
    expectedOutcome: "withdrawn" as const,
  },
  {
    name: "never-minted",
    requestPath: `/d/${NEVER_MINTED_TOKEN}`,
    expectedOutcome: "withdrawn" as const,
  },
  {
    name: "malformed",
    requestPath: "/d/share-malformed",
    expectedOutcome: "withdrawn" as const,
  },
  {
    name: "path-traversing",
    requestPath: "/d/..%2f..%2fadmin",
    expectedOutcome: "withdrawn" as const,
  },
  {
    name: "whitespace-padded",
    requestPath: "/d/%20share-e2e-figures",
    expectedOutcome: "withdrawn" as const,
  },
];

const WITHDRAWN_COPY_PATTERN = /withdrawn|no longer/i;

/**
 * One manual-redirect GET through the request fixture on the valid-public
 * literal path — the spec's own surface driver for the matrix's document
 * outcome (the five withdrawn cases ride the recording helper instead).
 */
async function directDocumentGet(
  request: APIRequestContext,
): Promise<Awaited<ReturnType<typeof fetchDocumentOutcome>>> {
  const response = await request.get(`${BASE_URL}/d/share-e2e-figures`, {
    headers: { accept: "text/html" },
    maxRedirects: 0,
  });
  return {
    statusChain: [response.status()],
    redirectTargets: [],
    finalStatus: response.status(),
    finalPath: `/d/${VALID_PUBLIC_TOKEN}`,
    contentType: response.headers()["content-type"] ?? "",
    body: await response.text(),
  };
}

/** The four hostile paths the holdout names, plus the never-minted control. */
const HOSTILE_PATHS = [
  { name: "relative-dot-segment-into-api", rawPath: "/d/../api/documents" },
  {
    name: "dot-dot-traversal-into-admin",
    rawPath: "/d/share-e2e-figures/../../admin",
  },
  {
    name: "nested-traversal-into-etc-passwd",
    rawPath: "/d/share-e2e-figures/assets/../../../etc/passwd",
  },
  {
    name: "encoded-slash-traversal",
    rawPath: "/d/share-e2e-figures%2f%2e%2e%2f",
  },
  { name: "never-minted-control", rawPath: `/d/${NEVER_MINTED_TOKEN}` },
];

/** The three punctuation forms that must converge on the canonical page. */
const CONVERGING_VARIANTS = [
  { name: "trailing-slash", requestPath: `/d/${VALID_PUBLIC_TOKEN}/` },
  {
    name: "utm-query",
    requestPath: `/d/${VALID_PUBLIC_TOKEN}?utm_source=slack`,
  },
  {
    name: "fragment",
    requestPath: `/d/${VALID_PUBLIC_TOKEN}#introduction`,
  },
];

/** The two known-broken forms — asserted to the withdrawn outcome, never fixed. */
const DECLARED_GAP_VARIANTS = [
  {
    name: "trailing-period",
    requestPath: `/d/${VALID_PUBLIC_TOKEN}.`,
    declaredGapReason: "grammar rejects '.' outside [A-Za-z0-9]",
  },
  {
    name: "case-variant",
    requestPath: "/d/SHARE-E2E-FIGURES",
    declaredGapReason: "article.ts:43 WHERE share_token = $1 is case-sensitive",
  },
];

test("UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third", async ({
  request,
}) => {
  // FIX-READ06-003-8: the WHOLE test body holds the cross-project window
  // mutex (withWithdrawnWindowMutex, the same lock withdrawn-edge-cache and
  // withdrawn-page hold): the precondition's origin-direct revocation lines
  // and this sweep's own worker-traversing GETs (which can fill the edge on
  // a cold 60s TTL) must land inside the hold, never inside a sibling
  // withdrawn-edge-cache byte mark — so precondition-only wrapping is
  // insufficient.
  await withWithdrawnWindowMutex(async () => {
    test.setTimeout(180_000);

    const precondition =
      await test.step("document 19 is really unshared over the MCP wire", async () =>
        ensureTokenMatrixPreconditions());

    const entries = await test.step("fetch all six matrix cases", async () => {
      const fetched = [];
      const bodies = new Map<string, string>();
      for (const matrixCase of SIX_CASE_MATRIX) {
        // Surface driver (e2e policy require_any): the valid-public case rides
        // the request fixture directly on its literal path; the five withdrawn
        // cases ride the recording helper.
        const outcome =
          matrixCase.name === "valid-public"
            ? await directDocumentGet(request)
            : await fetchDocumentOutcome(request, matrixCase.requestPath);
        const bodyCarriesTitle = outcome.body.includes(DOCUMENT_TITLE);
        const withdrawnCopy = WITHDRAWN_COPY_PATTERN.test(outcome.body);
        const outcomeClass =
          outcome.finalStatus === 200 && bodyCarriesTitle
            ? "document"
            : withdrawnCopy
              ? "withdrawn"
              : "neither";
        bodies.set(matrixCase.name, outcome.body);
        fetched.push({
          case: matrixCase.name,
          requestPath: matrixCase.requestPath,
          expectedOutcome: matrixCase.expectedOutcome,
          observedOutcome: outcomeClass,
          statusChain: outcome.statusChain,
          redirectTargets: outcome.redirectTargets,
          finalStatus: outcome.finalStatus,
          contentType: outcome.contentType,
          bodyLength: outcome.body.length,
          bodyCarriesTitle,
          withdrawnCopy,
        });
      }
      matrixBodies = bodies;
      return fetched;
    });

    await test.step("write the matrix artifact", async () => {
      const matrixArtifact = {
        precondition,
        entries,
        recordedAt: new Date().toISOString(),
      };
      writeLaneArtifact("matrix-artifact.json", matrixArtifact);
      // FIX-GATE06-1: the same observed record, at the artifact path the
      // locked flow declares in human-flows.json.
      writeDeclaredArtifact("token-path-outcomes.json", matrixArtifact);
    });

    await test.step("exactly six entries, two outcomes, no third", async () => {
      expect(entries, "the matrix records exactly 6 entries").toHaveLength(6);
      for (const entry of entries) {
        expect(
          entry.observedOutcome,
          `${entry.case} lands in a designed outcome`,
        ).toBe(entry.expectedOutcome);
      }
      const outcomes = new Set(entries.map((entry) => entry.observedOutcome));
      expect(
        [...outcomes].sort(),
        "the token path has exactly two outcomes and no third",
      ).toEqual(["document", "withdrawn"]);
    });

    const validPublic = entries.find((entry) => entry.case === "valid-public");
    expect(validPublic, "the valid-public entry exists").toBeDefined();
    await test.step("the valid-public case is the document page", async () => {
      expect(validPublic?.finalStatus, "the document answers 200").toBe(200);
      expect(
        validPublic?.contentType.startsWith("text/html"),
        "the document content-type begins text/html",
      ).toBe(true);
      expect(
        validPublic?.bodyCarriesTitle,
        "the body carries the literal Edge Inference Cost Curves",
      ).toBe(true);
      expect(
        validPublic?.bodyLength ?? 0,
        "the document body is longer than 500 characters",
      ).toBeGreaterThan(500);
    });

    const revoked = entries.find((entry) => entry.case === "revoked");
    const neverMinted = entries.find((entry) => entry.case === "never-minted");
    await test.step("the five non-public cases carry the designed withdrawn copy", async () => {
      for (const entry of entries.filter(
        (candidate) => candidate.case !== "valid-public",
      )) {
        expect(
          entry.contentType.startsWith("text/html"),
          `${entry.case} content-type begins text/html`,
        ).toBe(true);
        expect(
          entry.withdrawnCopy,
          `${entry.case} body matches the withdrawn copy pattern`,
        ).toBe(true);
      }
    });

    await test.step("revoked and never-minted are byte-identical — indistinguishable by design", async () => {
      expect(revoked && neverMinted, "both entries exist").toBeTruthy();
      const diff = Buffer.compare(
        Buffer.from(matrixBodies.get("revoked") ?? ""),
        Buffer.from(matrixBodies.get("never-minted") ?? ""),
      );
      expect(
        diff,
        "a diff of the two bodies prints 0 lines — same withdrawn branch",
      ).toBe(0);
    });

    await test.step("no third outcome anywhere: no sign-in redirect, no JSON, no 500, no empty 200, no listing", async () => {
      for (const entry of entries) {
        expect(
          entry.statusChain,
          `${entry.case} never passes through a 302`,
        ).not.toContain(302);
        for (const target of entry.redirectTargets) {
          expect(
            target,
            `${entry.case} is never redirected to /sign-in`,
          ).not.toContain("/sign-in");
        }
        expect(entry.finalStatus, `${entry.case} never answers 500`).not.toBe(
          500,
        );
        expect(
          entry.contentType.includes("application/json"),
          `${entry.case} never answers a JSON body`,
        ).toBe(false);
        if (entry.finalStatus === 200) {
          expect(
            entry.bodyLength,
            `${entry.case} never answers an empty 200`,
          ).toBeGreaterThan(0);
        }
        expect(
          /<title>index of |directory listing for /i.test(
            matrixBodies.get(entry.case) ?? "",
          ),
          `${entry.case} never answers a directory listing`,
        ).toBe(false);
      }
    });
  });
});

test("UC-READ-06/the-token-path-cannot-reach-anything-but-a-document", async () => {
  // FIX-READ06-003-8: the WHOLE test body holds the cross-project window
  // mutex (withWithdrawnWindowMutex, the same lock withdrawn-edge-cache and
  // withdrawn-page hold): the precondition's origin-direct revocation lines
  // and this sweep's own worker-traversing GETs (which can fill the edge on
  // a cold 60s TTL) must land inside the hold, never inside a sibling
  // withdrawn-edge-cache byte mark — so precondition-only wrapping is
  // insufficient.
  await withWithdrawnWindowMutex(async () => {
    test.setTimeout(180_000);

    const logPath = resolveOriginRequestLogPath();
    expect(
      logPath,
      "the origin request log path is resolved from the run's boot protocol",
    ).toBeTruthy();

    const baseline =
      await test.step("the origin request log is genuinely enabled and its baseline is recorded", async () => {
        // The boot protocol MUST have the log enabled: an absent file would make
        // the out-of-scope assertion below a vacuous pass over nothing.
        throwIfLogDisabled(logPath);
        return readRequestLogLines(logPath).length;
      });

    const calibration =
      await test.step("calibrate the log with one known direct-to-origin article request", async () => {
        // The channel's own consumer contract calibrates with a known
        // direct-to-origin request: this calibration GET must append a line,
        // so the growth proof below can never be vacuous even when every sweep
        // path is answered from the Worker's 60s document cache (an
        // already-cached withdrawn 404 hops nowhere).
        const originBase = resolveOriginBaseUrl();
        const response = await fetch(
          `${originBase}/article/${NEVER_MINTED_TOKEN}`,
          {
            redirect: "manual",
            signal: AbortSignal.timeout(15_000),
          },
        );
        const calibrationStatus = response.status;
        await response.text();
        expect(
          calibrationStatus,
          "the calibration request reaches the origin article route",
        ).toBe(404);
        return { status: calibrationStatus, origin: originBase };
      });

    const cases =
      await test.step("send the four hostile paths and the never-minted control byte-verbatim", async () => {
        const swept = [];
        for (const hostile of HOSTILE_PATHS) {
          const response = await rawGet(BASE_URL, hostile.rawPath);
          swept.push({
            case: hostile.name,
            rawPath: hostile.rawPath,
            status: response.status,
            contentType: response.contentType,
            location: response.location,
            bodyLength: response.body.length,
          });
        }
        return swept;
      });

    const appended =
      await test.step("read every origin-log line appended since the baseline", async () => {
        const lines = readRequestLogLines(logPath).slice(baseline);
        const records = [];
        for (const line of lines) {
          try {
            records.push(JSON.parse(line));
          } catch {
            throw new Error(
              `hostile sweep: a non-JSONL line appeared in the origin request log: ${line.slice(0, 120)}`,
            );
          }
        }
        return records;
      });

    await test.step("write the hostile-path artifact", async () => {
      writeLaneArtifact("hostile-path-sweep.json", {
        requestLog: logPath,
        baselineLines: baseline,
        calibration,
        appendedCount: appended.length,
        appended,
        cases,
        recordedAt: new Date().toISOString(),
      });
    });

    await test.step("every hostile path answers the document-or-withdrawn class as HTML", async () => {
      for (const sweptCase of cases) {
        expect(
          [200, 404, 308],
          `${sweptCase.case} answers 200, 404 or 308 (got ${sweptCase.status})`,
        ).toContain(sweptCase.status);
        expect(
          sweptCase.contentType.startsWith("text/html"),
          `${sweptCase.case} content-type begins text/html (got ${sweptCase.contentType})`,
        ).toBe(true);
        expect(
          sweptCase.status,
          `${sweptCase.case} never answers 500`,
        ).not.toBe(500);
        expect(
          sweptCase.location,
          `${sweptCase.case} is never redirected to /sign-in`,
        ).not.toContain("/sign-in");
        expect(
          sweptCase.contentType.includes("application/json"),
          `${sweptCase.case} never answers a JSON body`,
        ).toBe(false);
      }
    });

    await test.step("the log grew and zero appended lines query outside /article/", async () => {
      expect(
        appended.length,
        "the origin request log GREW by at least one line — the out-of-scope check ran against a live file, not an empty one",
      ).toBeGreaterThanOrEqual(1);
      const outOfScope = appended.filter(
        (record) => !String(record.path ?? "").startsWith("/article/"),
      );
      expect(
        outOfScope,
        "0 appended origin-log lines carry a path outside /article/",
      ).toEqual([]);
    });
  });
});

test("UC-READ-06/url-punctuation-does-not-break-a-link", async ({
  request,
}) => {
  // FIX-READ06-003-8: the WHOLE test body holds the cross-project window
  // mutex (withWithdrawnWindowMutex, the same lock withdrawn-edge-cache and
  // withdrawn-page hold): the precondition's origin-direct revocation lines
  // and this sweep's own worker-traversing GETs (which can fill the edge on
  // a cold 60s TTL) must land inside the hold, never inside a sibling
  // withdrawn-edge-cache byte mark — so precondition-only wrapping is
  // insufficient.
  await withWithdrawnWindowMutex(async () => {
    test.setTimeout(180_000);

    await ensureTokenMatrixPreconditions();

    const converging =
      await test.step("the three punctuation forms converge on the canonical page", async () => {
        const variants = [];
        for (const variant of CONVERGING_VARIANTS) {
          const outcome = await fetchDocumentOutcome(
            request,
            variant.requestPath,
          );
          const href = canonicalHref(outcome.body);
          variants.push({
            case: variant.name,
            requestPath: variant.requestPath,
            statusChain: outcome.statusChain,
            redirectTargets: outcome.redirectTargets,
            finalStatus: outcome.finalStatus,
            contentType: outcome.contentType,
            bodyCarriesTitle: outcome.body.includes(DOCUMENT_TITLE),
            canonicalHref: href,
          });
        }
        return variants;
      });

    const gaps =
      await test.step("the two known-gap forms answer the withdrawn page", async () => {
        const recorded = [];
        for (const variant of DECLARED_GAP_VARIANTS) {
          const outcome = await fetchDocumentOutcome(
            request,
            variant.requestPath,
          );
          recorded.push({
            case: variant.name,
            requestPath: variant.requestPath,
            declaredGapReason: variant.declaredGapReason,
            statusChain: outcome.statusChain,
            redirectTargets: outcome.redirectTargets,
            finalStatus: outcome.finalStatus,
            contentType: outcome.contentType,
            bodyLength: outcome.body.length,
            withdrawnCopy: WITHDRAWN_COPY_PATTERN.test(outcome.body),
          });
        }
        return recorded;
      });

    await test.step("write the punctuation artifact", async () => {
      writeLaneArtifact("punctuation-variants.json", {
        canonicalPageUrl: CANONICAL_PAGE_URL,
        converging,
        declaredGaps: gaps,
        recordedAt: new Date().toISOString(),
      });
    });

    await test.step("all three variants reach the document with one byte-identical canonical", async () => {
      const hrefs = [];
      for (const variant of converging) {
        expect(
          variant.statusChain,
          `${variant.case} never passes through a 302`,
        ).not.toContain(302);
        for (const target of variant.redirectTargets) {
          expect(
            target,
            `${variant.case} is never redirected to /sign-in`,
          ).not.toContain("/sign-in");
        }
        expect(
          variant.finalStatus,
          `${variant.case} reaches a final 200 (chain: ${variant.statusChain.join(" -> ")})`,
        ).toBe(200);
        expect(
          variant.bodyCarriesTitle,
          `${variant.case} body carries the literal Edge Inference Cost Curves`,
        ).toBe(true);
        expect(
          variant.canonicalHref,
          `${variant.case} states exactly one canonical href`,
        ).toBe(CANONICAL_PAGE_URL);
        hrefs.push(variant.canonicalHref);
      }
      const uniqueHrefs = new Set(hrefs);
      expect(
        [...uniqueHrefs],
        "the 3 canonical hrefs are byte-identical to one another",
      ).toHaveLength(1);
      for (const variant of converging) {
        expect(
          variant.canonicalHref ?? "",
          `${variant.case} canonical never reflects utm_source`,
        ).not.toContain("utm_source");
        expect(
          variant.canonicalHref ?? "",
          `${variant.case} canonical never names the serving loopback origin`,
        ).not.toContain("127.0.0.1:8788");
      }
    });

    await test.step("the two declared gaps answer the withdrawn page with their reasons recorded", async () => {
      expect(
        gaps,
        "both known-gap variants are swept — neither dropped",
      ).toHaveLength(2);
      for (const gap of gaps) {
        expect(
          gap.contentType.startsWith("text/html"),
          `${gap.case} content-type begins text/html`,
        ).toBe(true);
        expect(
          gap.withdrawnCopy,
          `${gap.case} body matches the withdrawn copy pattern`,
        ).toBe(true);
        expect(gap.finalStatus, `${gap.case} never answers 500`).not.toBe(500);
        expect(
          gap.bodyLength,
          `${gap.case} never answers an empty body`,
        ).toBeGreaterThan(0);
        expect(
          gap.statusChain,
          `${gap.case} is never redirected to sign-in`,
        ).not.toContain(302);
      }
      expect(
        gaps.find((gap) => gap.case === "trailing-period")?.declaredGapReason,
        "the trailing-period gap records its grammar reason",
      ).toBe("grammar rejects '.' outside [A-Za-z0-9]");
      expect(
        gaps.find((gap) => gap.case === "case-variant")?.declaredGapReason,
        "the case-variant gap records its case-sensitive WHERE reason",
      ).toBe("article.ts:43 WHERE share_token = $1 is case-sensitive");
    });
  });
});

/**
 * The negative-control guard: a boot protocol without the request-log gate
 * would turn the sweep's zero-out-of-scope assertion into a vacuous pass.
 * Named remedy, never a silent zero.
 */
function throwIfLogDisabled(logPath: string): void {
  if (!existsSync(logPath)) {
    throw new Error(
      `hostile sweep: the origin request log does not exist at ${logPath} — the origin was booted without HOLO_ORIGIN_REQUEST_LOG=1 (the harness exports the run-scoped path as E2E_ORIGIN_REQUEST_LOG); re-boot the stack with the gate enabled`,
    );
  }
}
