/**
 * SHR-001 — the share-link check for the move.
 *
 * A count cannot tell a link that arrived unchanged from one that went wrong: a
 * re-minted token, a token moved to another document, a live link made private
 * or a withdrawn link brought back all leave both sides holding the same number
 * of links. So this module holds two read-only statements — one per store — and
 * one comparison, and it calls a link identical only when its token bytes, its
 * document id and its live state all match.
 *
 * Read-only by construction: both statements are SELECTs, and nothing here
 * writes to either store.
 *
 * A full share token never leaves this module. A difference carries its first
 * eight characters followed by `…` (U+2026), nine characters in all, because
 * the object is printed into `holo migrate parity --json` and gate steps 28 and
 * 29 read that length.
 *
 * The five change codes are the whole vocabulary; MOVE-006 turns each into a
 * human sentence and prints them — this module returns codes only.
 *
 * - `missing`             the source holds this link, the archive does not
 * - `token_changed`       the document is there, its link address is different
 * - `other_document`      the token is there, it opens a different document
 * - `live_state_changed`  the link is live on one side and private on the other
 * - `not_on_source`       the archive holds a token no source row holds
 *
 * The device drops a withdrawn link's token (`unshare_document` sets
 * `share_token = NULL`), so neither store keeps a row for one: 'withdrawn stays
 * withdrawn' is enforced here as `not_on_source` (no archive token the source
 * lacks) and `live_state_changed` (no private link made live).
 */

/** One share link from the device, the restored snapshot or the archive. */
export interface ShareLinkRow {
  readonly id: string;
  readonly share_token: string;
  /** Postgres hands back a boolean; D1 hands back INTEGER 0/1. */
  readonly is_public: boolean | number | null;
}

export type ShareLinkChange =
  | 'missing'
  | 'token_changed'
  | 'other_document'
  | 'live_state_changed'
  | 'not_on_source';

export interface ShareLinkDifference {
  readonly document_id: string;
  /** The token's first 8 characters and `…`; never the token itself. */
  readonly token: string;
  readonly change: ShareLinkChange;
}

export interface ShareLinkComparison {
  /** How many links the source holds. */
  readonly source: number;
  /** How many links the archive holds. */
  readonly destination: number;
  /** Source links whose token, document id and live state all match the archive. */
  readonly identical: number;
  /** How many of those links are live on each side. */
  readonly live: { readonly source: number; readonly destination: number };
  /** One entry per changed link, in source order then archive-only links. */
  readonly differences: ShareLinkDifference[];
  /** True exactly when `differences` is empty. */
  readonly matches: boolean;
}

/**
 * The device/snapshot side. `id::text` is required: a Postgres uuid and the same
 * id stored as D1 TEXT must compare byte for byte, and the private-with-token
 * row is kept (`WHERE share_token IS NOT NULL` only) so it cannot be turned live
 * or dropped by a `WHERE is_public` filter.
 */
export const SOURCE_SHARE_LINKS_SQL =
  'SELECT id::text AS id, share_token, is_public FROM documents WHERE share_token IS NOT NULL ORDER BY id';

/** The archive side. Starts with SELECT: `d1Rows` refuses anything else. */
export const DESTINATION_SHARE_LINKS_SQL =
  'SELECT id, share_token, is_public FROM documents WHERE share_token IS NOT NULL ORDER BY id';

/** How many characters of a token a difference may carry. */
const TOKEN_PREVIEW_LENGTH = 8;
/** U+2026, the one character that follows them. */
const ELLIPSIS = '\u2026';

/** The only place a token is shortened; a difference never holds more than this. */
function shortenToken(token: string): string {
  return `${token.slice(0, TOKEN_PREVIEW_LENGTH)}${ELLIPSIS}`;
}

/**
 * A link's live state, normalized: Postgres `true` and D1 `1` are the same live
 * link, and a row with no live value is private.
 */
function isLive(row: ShareLinkRow): boolean {
  return row.is_public === true || row.is_public === 1;
}

/**
 * Compares the two stores' share links.
 *
 * Everything is keyed by token first, because that is the address a reader
 * holds: a link is identical only when the same token sits on the same document
 * in the same live state on both sides. A document whose token changed is one
 * `token_changed` — never a `missing` plus a `not_on_source` — and two swapped
 * tokens are two `other_document` differences, one per source document.
 */
export function compareShareLinks(
  source: readonly ShareLinkRow[],
  destination: readonly ShareLinkRow[]
): ShareLinkComparison {
  const destByToken = new Map(destination.map((row) => [row.share_token, row]));
  const destByDocument = new Map(destination.map((row) => [row.id, row]));
  const sourceTokens = new Set(source.map((row) => row.share_token));
  const sourceDocuments = new Set(source.map((row) => row.id));

  const differences: ShareLinkDifference[] = [];
  let identical = 0;

  for (const from of source) {
    const sameToken = destByToken.get(from.share_token);
    const sameDocument = destByDocument.get(from.id);

    if (sameToken !== undefined && sameToken.id !== from.id) {
      // The token is there but it opens another document.
      differences.push({
        document_id: from.id,
        token: shortenToken(from.share_token),
        change: 'other_document',
      });
    } else if (sameToken !== undefined && isLive(sameToken) !== isLive(from)) {
      differences.push({
        document_id: from.id,
        token: shortenToken(from.share_token),
        change: 'live_state_changed',
      });
    } else if (sameToken !== undefined) {
      identical += 1;
    } else if (sameDocument !== undefined && !sourceTokens.has(sameDocument.share_token)) {
      // The document is there under a token this source never issued.
      differences.push({
        document_id: from.id,
        token: shortenToken(sameDocument.share_token),
        change: 'token_changed',
      });
    } else {
      differences.push({
        document_id: from.id,
        token: shortenToken(from.share_token),
        change: 'missing',
      });
    }
  }

  for (const to of destination) {
    if (sourceTokens.has(to.share_token) || sourceDocuments.has(to.id)) continue;
    differences.push({
      document_id: to.id,
      token: shortenToken(to.share_token),
      change: 'not_on_source',
    });
  }

  return {
    source: source.length,
    destination: destination.length,
    identical,
    live: {
      source: source.filter(isLive).length,
      destination: destination.filter(isLive).length,
    },
    differences,
    matches: differences.length === 0,
  };
}
