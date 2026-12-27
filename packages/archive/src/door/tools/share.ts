/**
 * DOOR-012 — `share_document` and `unshare_document`, served from D1.
 *
 * The pre-split device answered these two tools from Postgres in
 * `packages/platform/src/mcp/executor.ts` (share_document :1936-1990,
 * unshare_document :1990-2001): a first share mints `mcp-<uuid>`, a second
 * share keeps the stored token, an unshare clears `is_public` and the token,
 * and an unknown id is `NOT_FOUND`. This module ports the same answers onto
 * the archive's D1 schema (`migrations/0001_door_v1.sql`) with the one ruling
 * the sprint record freezes (task NOTES, TOKEN RULE): the archive keeps any
 * live token on a second share — imported production tokens stay verbatim
 * (03-data-schema.md) and public addresses are frozen (01-scope.md) — where
 * the device re-minted over a token that lacked the `mcp-<uuid>` form.
 *
 * The rules this module keeps:
 *
 * - A share is ONE `UPDATE … RETURNING`. In SQLite the right-hand side of
 *   `SET` reads the values from before the update, so "already public with a
 *   live token" and "mint" are decided and written together: two shares that
 *   race on a private document end with one token, and a miss is the absence
 *   of a returned row — never a read followed by a separate write.
 * - An unshare is ONE `UPDATE … RETURNING` that clears `is_public` and sets
 *   `share_token` to NULL. A token is never reused after an unshare: the next
 *   share's CASE sees a NULL token and mints a fresh `mcp-<uuid>`.
 * - Neither statement names `writer_client_id`, the title or the content: a
 *   share state change never touches the creation writer (03-data-schema.md).
 * - `shareUrl` is built only from the door's `PUBLIC_DOCS_ORIGIN` var
 *   (DOOR-002, read into the tool context by `endpoint.ts`), then `/d/`, then
 *   the token — the frozen URL shape (`packages/platform/src/public-docs.ts`).
 *   It is never derived from a request host, and `share.ts` hardcodes no
 *   origin.
 * - The deprecated `isPublic: false` input keeps the device's refusal —
 *   `INVALID_ARGUMENT: revoke a public link with unshare_document` — and
 *   writes nothing. `isPublic: true` is accepted and ignored, exactly as the
 *   device ignored it.
 * - An expected failure is a `toolFailure(refusal(...))` result, never a
 *   thrown error (`errors.ts`), so a refusal reaches the caller as
 *   `isError: true` with a named code.
 */
import { z } from 'zod';
import { archiveFenceFailure } from '../archive-state';
import { namedRefusal } from '../errors';
import type { DoorToolContext } from './documents';

/** `share_document` input: the device's single-id shape with the deprecated flag. */
export const shareDocumentInputSchema = z.object({
  documentId: z.string().min(1),
  isPublic: z.boolean().optional(),
});

/** `unshare_document` input: the device's single-id shape. */
export const unshareDocumentInputSchema = z.object({
  documentId: z.string().min(1),
});

/**
 * The one UPDATE a share runs. The CASE reads the row's PRE-update values, so
 * a public row with a non-empty token keeps that token and every other row —
 * private, public with an empty token, or tokenless — stores the freshly
 * minted `mcp-<uuid>` bound as ?2. The live-token unique index
 * (`documents_share_token_live_unique`) would reject a colliding mint before
 * it could ever be answered.
 */
export const SHARE_DOCUMENT_SQL = `UPDATE documents
  SET is_public = 1,
      share_token = CASE
        WHEN is_public = 1 AND share_token IS NOT NULL AND share_token <> '' THEN share_token
        ELSE ?2 END,
      updated_at = ?3
  WHERE id = ?1
  RETURNING share_token AS shareToken`;

/**
 * The one UPDATE an unshare runs: the link is withdrawn for good.
 *
 * `updated_at` moves and `revision` does not: a share state change is not a
 * content change, so it must not retire the document's vectors.
 */
export const UNSHARE_DOCUMENT_SQL =
  'UPDATE documents SET is_public = 0, share_token = NULL, updated_at = ?2 WHERE id = ?1 RETURNING id AS documentId';

/** The miss both tools answer: the UPDATE matched no row. */
function notFound(tool: string): unknown {
  return namedRefusal(
    'NOT_FOUND',
    'document does not exist',
    `Send the documentId a store_document answer carried; get_document confirms an id before ${tool}.`
  );
}

/** `share_document`: one deciding UPDATE, the frozen URL shape, or a named refusal. */
export async function shareDocument(input: unknown, ctx: DoorToolContext): Promise<unknown> {
  const parsed = shareDocumentInputSchema.safeParse(input);
  if (!parsed.success) {
    return namedRefusal(
      'INVALID_ARGUMENT',
      `share_document needs a documentId: ${parsed.error.message}`,
      'Send {documentId} as a non-empty string; isPublic is deprecated and true is ignored.'
    );
  }
  // The device's exact refusal for the deprecated revoke attempt: an unshare
  // is the only way down, and this call writes nothing.
  if (parsed.data.isPublic === false) {
    return namedRefusal(
      'INVALID_ARGUMENT',
      'revoke a public link with unshare_document',
      'Call unshare_document with the documentId to revoke a public link.'
    );
  }

  let row: { shareToken: string } | null;
  try {
    row = await ctx.db
      .prepare(SHARE_DOCUMENT_SQL)
      .bind(parsed.data.documentId, `mcp-${crypto.randomUUID()}`, new Date().toISOString())
      .first<{ shareToken: string }>();
  } catch (error) {
    return shareFailure(error);
  }
  if (row === null || row === undefined) {
    return notFound('sharing it');
  }

  return {
    documentId: parsed.data.documentId,
    isPublic: true as const,
    shareToken: row.shareToken,
    shareUrl: `${ctx.publicDocsOrigin}/d/${row.shareToken}`,
  };
}

/** `unshare_document`: one clearing UPDATE, exactly two answer keys, or a named refusal. */
export async function unshareDocument(input: unknown, ctx: DoorToolContext): Promise<unknown> {
  const parsed = unshareDocumentInputSchema.safeParse(input);
  if (!parsed.success) {
    return namedRefusal(
      'INVALID_ARGUMENT',
      `unshare_document needs a documentId: ${parsed.error.message}`,
      'Send {documentId} as a non-empty string.'
    );
  }

  let row: { documentId: string } | null;
  try {
    row = await ctx.db
      .prepare(UNSHARE_DOCUMENT_SQL)
      .bind(parsed.data.documentId, new Date().toISOString())
      .first<{ documentId: string }>();
  } catch (error) {
    return shareFailure(error);
  }
  if (row === null || row === undefined) {
    return notFound('revoking its link');
  }

  return { documentId: row.documentId, isPublic: false as const };
}

function shareFailure(error: unknown) {
  const fenced = archiveFenceFailure(error);
  if (fenced) return fenced;
  throw error;
}
