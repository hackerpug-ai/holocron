/**
 * Public-tree share-token grammar — a verbatim lift of the incumbent origin
 * validator.
 *
 * Source of truth: `packages/docs-reader/src/reader.ts` (`ORIGIN_SHARE_TOKEN_RE`
 * and `isOriginShareToken`). The retiring standalone reader and this public
 * tree MUST accept exactly the same token shapes:
 *
 *   1. `mcp-<uuid>`      — production minted shape (`share_document`)
 *   2. `<uuid>`          — bare UUID
 *   3. `share-<uuid>`    — app-publish minted shape
 *   4. `share-<segment>-<segment>` — the existing readable form
 *
 * DO NOT widen this grammar — not even to rescue stale e2e fixture names such
 * as `e2e-share-token-*`. A widened web-only grammar would either reject
 * production links the origin serves or accept hostile path text before a
 * privileged origin URL can be formed.
 *
 * A valid token is NOT authorization: this check only decides whether the
 * origin client may attempt the document fetch. Only the origin client
 * attaches Access credentials, and only after this check passes.
 */

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ORIGIN_SHARE_TOKEN_RE = new RegExp(
  `^(?:mcp-|share-)?${UUID}$|^share-[A-Za-z0-9]+-[A-Za-z0-9]+$`,
  "i",
);

export function isOriginShareToken(token: string): boolean {
  return ORIGIN_SHARE_TOKEN_RE.test(token);
}
