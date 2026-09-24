-- 0052_documents_share_token_unique.sql
-- PLAT12-001 — one live share link per token.
-- Hand-written (0048/0051 house style; no drizzle-kit generate).
--
-- documents.share_token is a bare nullable text column
-- (0000_groovy_stellaris.sql). selectPublicArticle and
-- selectPublicArticleAsset authorize a stranger with
-- `WHERE share_token = $1 AND is_public = true LIMIT 1`
-- (packages/platform/src/http/article.ts). Two rows carrying one token
-- make that LIMIT 1 serve an arbitrary document and raise no error.
-- Ordered by TASK-PLAT12-001 (sprint-12-one-document-one-link-verified-before-it-is-sent).
--
-- Verified pre-flight on this sprint's private cluster (127.0.0.1:55412,
-- database holocron_nonprod) after seed:e2e --reset at seed version 19,
-- before this file existed: 19 documents, 0 NULL share_token values, and
-- 0 share_token values held by more than one document. All 19 seeded
-- tokens are distinct and non-null by construction (seed-e2e.ts
-- E2E_RETOKENED_SHARE_TOKENS and e2eDerivedShareToken, lines 194-238).
-- drizzle_migrations held 52 rows (0000 through 0051) and
-- documents_share_token_live_unique did not exist.
--
-- This file is a refusal plus one partial unique index. It does not
-- rewrite, NULL, or delete a row. A corpus that already holds a duplicate
-- live token fails closed; unshare the wrong rows through the real
-- platform API. The pre-check raises before CREATE UNIQUE INDEX so the
-- refusal names document ids and a count, never a share_token value —
-- Postgres's own duplicate-key DETAIL would print the token.

DO $$
DECLARE
  duplicated_values integer;
  colliding_ids text;
BEGIN
  SELECT count(*)::integer,
         string_agg(doc_ids, ',' ORDER BY doc_ids)
    INTO duplicated_values, colliding_ids
  FROM (
    SELECT string_agg(id::text, ',' ORDER BY id::text) AS doc_ids
    FROM documents
    WHERE share_token IS NOT NULL
    GROUP BY share_token
    HAVING count(*) > 1
  ) collisions;

  IF COALESCE(duplicated_values, 0) > 0 THEN
    RAISE EXCEPTION
      'MIGRATION_0052_DUPLICATE_SHARE_TOKEN: % duplicated share_token value(s) are held by document ids [%]. Unshare the wrong rows through the real platform API; this migration never rewrites data.',
      duplicated_values,
      colliding_ids;
  END IF;
END
$$;
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "documents_share_token_live_unique"
  ON "documents" ("share_token")
  WHERE "share_token" IS NOT NULL;
