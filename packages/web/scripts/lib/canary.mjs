/**
 * RDR-001 — the one canary page the holocron health watch judges by content.
 *
 * The watch must not call a page healthy on a 200 alone (UC-ARCH-05 AC-4,
 * T-ARCH-022, and the holocron-monitor row of `02-system-components.md`). The
 * canary is the page whose body carries `CANARY_MARKER` while it is healthy, so
 * one literal is the whole contract: MON-001 copies `CANARY_MARKER` into its
 * own var, and `canary-page.mjs` puts it in the page and takes it out again.
 *
 * `readCanary` is the reader half, and it is read-only by construction: it
 * issues one GET of the PUBLIC page and never touches the write door. That is
 * what makes it safe for a probe to depend on, and it is why `readCanary` takes
 * optional request headers — RDR-003 judges a candidate Worker by asking the
 * same question through `Cloudflare-Workers-Version-Overrides` and reading
 * `version` back.
 */

/** The single literal that means "this page is serving its content". */
export const CANARY_MARKER = "holocron-canary-serving";

/** The live public reader, the one origin every canary driver judges a page on. */
export const DEFAULT_PUBLIC_ORIGIN = "https://docs.holocrnlib.com";

/**
 * The public reader's origin, normalised once.
 *
 * `PUBLIC_DOCS_ORIGIN` is an operator override, so it is trimmed and a blank
 * value falls back to `DEFAULT_PUBLIC_ORIGIN`. Trailing slashes are stripped so
 * every page URL is `${origin}/d/${token}` and never `${origin}//d/${token}`.
 *
 * @param {Record<string, string | undefined>} [env] where to read the override from
 * @returns {string} the origin, without a trailing slash
 */
export function publicOrigin(env = process.env) {
  return (env.PUBLIC_DOCS_ORIGIN?.trim() || DEFAULT_PUBLIC_ORIGIN).replace(
    /\/+$/,
    "",
  );
}

/** One reader round trip is a slow page, not a hung probe. */
const READ_TIMEOUT_MS = 10_000;

/**
 * Read the public canary page once.
 *
 * `markerPresent` is true only for an HTTP 200 whose body carries
 * `CANARY_MARKER`: a 404 (withdrawn or never minted) and a 200 rendering the
 * wrong content are both a failed open, so neither can read as healthy.
 * `version` is the response's `x-holocron-version` header, or `null` when the
 * Worker answering does not stamp one.
 *
 * @param {string} origin the public reader's origin, e.g. `https://docs.holocrnlib.com`
 * @param {string} token the canary's share token, `/d/<token>`
 * @param {Record<string, string>} [headers] extra request headers (a version override)
 * @returns {Promise<{ status: number, markerPresent: boolean, version: string | null }>}
 */
export async function readCanary(origin, token, headers = {}) {
  const res = await fetch(`${origin.replace(/\/+$/, "")}/d/${token}`, {
    // Never follow a redirect: a reader that bounces the link somewhere else is
    // not serving this page, and the status must say so.
    redirect: "manual",
    signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    headers,
  });
  const body = await res.text();
  return {
    status: res.status,
    markerPresent: res.status === 200 && body.includes(CANARY_MARKER),
    version: res.headers.get("x-holocron-version"),
  };
}
