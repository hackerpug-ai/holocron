#!/usr/bin/env node
/**
 * UI-003 — public-reader server-only boundary guard (deterministic, source-level).
 *
 * Makes the zero-client-JavaScript public-reader boundary executable: a future
 * shadcn/ui or AI Elements import cannot silently hydrate `/d/[token]` without
 * this guard failing the run. Scans the REAL repository tree
 * `packages/web/app/(public)/**` — no fixtures, no snapshots, no allowlist
 * beyond the single boundary the PRD licenses.
 *
 *   -- client directive  `error.tsx` must be the ONLY file under
 *                        `app/(public)` carrying a leading `"use client"`
 *                        directive (`10-routing.md`: Next.js requires error
 *                        boundaries to be client components; nothing else in
 *                        the public tree is). The directive is detected in its
 *                        ES prologue position only — a comment that merely
 *                        mentions `"use client"` (e.g. `not-found.tsx`'s
 *                        explanation) is not a client exception.
 *   -- loading boundary  no `loading.{tsx,ts,jsx,js}` anywhere under
 *                        `app/(public)` and no Suspense-loading boundary
 *                        (`Suspense` import or `<Suspense>`/`React.Suspense`
 *                        usage) in the document route subtree `d/[token]/**`.
 *                        The public reader renders whole documents server-side;
 *                        a spinner shell would be a hydration-only experience.
 *
 * Runtime half of the boundary (the built Worker serving five figures to a
 * JavaScript-disabled browser and to a raw anonymous fetch) is proven by
 * `pnpm e2e:web` against `packages/web/e2e/public-reader-server-only.spec.ts`
 * — the verify chain runs both. This guard never talks to the network: it is
 * the deterministic source-level half, reproducible in any checkout.
 *
 * Exit codes: 0 = boundary holds, 1 = violation found, 2 = usage/environment
 * error (e.g. the public tree is missing).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const PUBLIC_DIR = path.join(WEB_ROOT, "app", "(public)");

/** Repo-relative posix path of the ONE licensed client file. */
const ALLOWED_CLIENT_FILE = "packages/web/app/(public)/d/[token]/error.tsx";
/** Subtree whose route files must not introduce a Suspense-loading boundary. */
const DOCUMENT_ROUTE_SUBTREE = "d/[token]";

const SOURCE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
]);
const LOADING_BASENAMES = new Set([
  "loading.tsx",
  "loading.ts",
  "loading.jsx",
  "loading.js",
]);

/** `Suspense` as an import binding, JSX element, or React namespace usage. */
const SUSPENSE_PATTERN =
  /(import\s[^;]*\bSuspense\b)|(<\s*Suspense\b)|(React\.Suspense)/;

function print(line) {
  process.stdout.write(`${line}\n`);
}

function printError(line) {
  process.stderr.write(`${line}\n`);
}

/** Collect every source file under `dir` as {abs, relPosix (from PUBLIC_DIR)}. */
function collectSourceFiles(dir, base = dir, out = []) {
  for (const entry of fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(abs, base, out);
    } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      out.push({
        abs,
        relPosix: path.relative(base, abs).split(path.sep).join("/"),
      });
    }
  }
  return out;
}

/**
 * True when the file's directive PROLOGUE declares `"use client"`.
 *
 * ES module directives are string-literal expression statements at the top of
 * the module, before any other statement. React's bundler only honors a
 * leading directive in that position, so the guard detects exactly that:
 * skip whitespace and comments, then read directive string literals
 * (`"use client"`, `"use strict"`, …) until a non-directive token appears.
 * A mention inside a comment or a nested string is never a client exception.
 */
function declaresUseClient(source) {
  let index = 0;
  const length = source.length;
  for (;;) {
    while (index < length && /\s/.test(source[index])) index += 1;
    // Line comment.
    if (source.startsWith("//", index)) {
      const end = source.indexOf("\n", index);
      if (end === -1) return false;
      index = end + 1;
      continue;
    }
    // Block comment.
    if (source.startsWith("/*", index)) {
      const end = source.indexOf("*/", index + 2);
      if (end === -1) return false;
      index = end + 2;
      continue;
    }
    break;
  }
  // Directive prologue: consecutive string-literal statements.
  for (;;) {
    while (index < length && /\s/.test(source[index])) index += 1;
    if (index >= length) return false;
    const quote = source[index];
    if (quote !== '"' && quote !== "'") return false;
    let cursor = index + 1;
    let literal = "";
    while (cursor < length && source[cursor] !== quote) {
      if (source[cursor] === "\\") cursor += 1; // skip escaped char
      literal += source[cursor];
      cursor += 1;
    }
    if (cursor >= length) return false; // unterminated — not a directive
    if (literal === "use client") return true;
    // Consume the closing quote and the statement's optional semicolon, then
    // keep scanning the prologue for a later directive.
    cursor += 1;
    while (cursor < length && /\s/.test(source[cursor])) cursor += 1;
    if (source[cursor] === ";") cursor += 1;
    index = cursor;
    // A non-directive statement ends the prologue; re-loop once to confirm
    // the next token is not another directive-shaped string.
    const nextReal = source.slice(cursor).search(/\S/);
    if (nextReal === -1) return false;
    const probe = cursor + nextReal;
    const probeQuote = source[probe];
    if (probeQuote !== '"' && probeQuote !== "'") return false;
  }
}

function main() {
  print("public-tree guard: scanning packages/web/app/(public)");
  if (!fs.existsSync(PUBLIC_DIR)) {
    printError(
      "public-tree guard: FAILED — packages/web/app/(public) does not exist in this checkout",
    );
    process.exit(2);
  }

  const files = collectSourceFiles(PUBLIC_DIR);
  print(`public-tree guard: scanned ${files.length} source files`);

  const failures = [];

  // ── Client-directive boundary ────────────────────────────────────────────
  const clientFiles = files.filter((file) =>
    declaresUseClient(fs.readFileSync(file.abs, "utf8")),
  );
  const allowedRelPosix = ALLOWED_CLIENT_FILE.replace(
    "packages/web/app/(public)/",
    "",
  );
  const unexpected = clientFiles.filter(
    (file) => file.relPosix !== allowedRelPosix,
  );
  for (const file of unexpected) {
    failures.push(
      `unexpected client file: packages/web/app/(public)/${file.relPosix}`,
    );
    printError(
      `use client violation: packages/web/app/(public)/${file.relPosix} declares a client exception outside the licensed error boundary`,
    );
  }
  const allowedPresent = clientFiles.some(
    (file) => file.relPosix === allowedRelPosix,
  );
  if (!allowedPresent) {
    failures.push(
      `allowed client file missing: ${ALLOWED_CLIENT_FILE} must exist and declare the boundary's single "use client"`,
    );
  }
  print(`allowed client files: ${clientFiles.length}`);
  for (const file of clientFiles) {
    print(`  packages/web/app/(public)/${file.relPosix}`);
  }
  print(
    `allowed_client_files: ${unexpected.length === 0 && allowedPresent ? 1 : clientFiles.length}`,
  );
  print(`  ${ALLOWED_CLIENT_FILE}`);

  // ── Loading boundaries ───────────────────────────────────────────────────
  const loadingFiles = files.filter((file) =>
    LOADING_BASENAMES.has(path.basename(file.relPosix)),
  );
  for (const file of loadingFiles) {
    failures.push(
      `loading.tsx found: packages/web/app/(public)/${file.relPosix} introduces a loading boundary in the server-rendered public tree`,
    );
    printError(
      `loading boundary violation: packages/web/app/(public)/${file.relPosix}`,
    );
  }
  print(`loading_boundaries: ${loadingFiles.length}`);

  // ── Suspense-loading boundaries on the document route ────────────────────
  const suspenseFiles = files.filter(
    (file) =>
      file.relPosix.startsWith(`${DOCUMENT_ROUTE_SUBTREE}/`) &&
      SUSPENSE_PATTERN.test(fs.readFileSync(file.abs, "utf8")),
  );
  for (const file of suspenseFiles) {
    failures.push(
      `Suspense boundary found: packages/web/app/(public)/${file.relPosix} introduces a Suspense-loading boundary on the document route`,
    );
    printError(
      `suspense-loading violation: packages/web/app/(public)/${file.relPosix}`,
    );
  }
  print(`suspense_loading_boundaries: ${suspenseFiles.length}`);

  if (failures.length > 0) {
    printError("public-tree guard: FAILED");
    for (const failure of failures) printError(`  - ${failure}`);
    process.exit(1);
  }
  print("public-tree guard: passed");
  process.exit(0);
}

main();
