/** Public Cloudflare reader origin. Must stay in lockstep with app/zero/platform.ts. */
export const PUBLIC_DOCS_ORIGIN = 'https://docs.holocrnlib.com';

/**
 * share_document's tool description. Derived from PUBLIC_DOCS_ORIGIN so the URL
 * the tool promises over tools/list is the same value buildPublicShareUrl returns.
 * @holocron/mcp-unified keeps a lockstep twin in src/tools/storage.ts (it cannot
 * import this package); parity is asserted in tests/unit/public-share-mcp-tools.test.ts.
 */
export const SHARE_DOCUMENT_DESCRIPTION = `Share a document at ${PUBLIC_DOCS_ORIGIN}/d/<token>. Returns shareUrl. Revoke with unshare_document.`;

export function buildPublicShareUrl(shareToken: string): string {
  return `${PUBLIC_DOCS_ORIGIN}/d/${shareToken}`;
}
