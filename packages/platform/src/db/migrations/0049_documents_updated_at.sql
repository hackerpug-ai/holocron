-- 0049_documents_updated_at.sql
-- REDHAT CHG-001 — give documents a real mutation instant.
-- Hand-written (0045 house style; no drizzle-kit generate).
--
-- Sprint-04's public OG card keys a 1-year immutable cache URL on the
-- ArticleDoc's updatedAt (packages/web/lib/public-reader/unfurl.ts `?v=`).
-- PLAT-010 projected that instant as GREATEST(created_at, published_at) — but
-- the content-edit paths (MCP update_document, /api/documents/:id/import)
-- touch neither column, so an edited document kept serving its stale card for
-- up to a year. Report: .spec/reviews/red-hat-2026-09-09T2133-web-client-sprint-04.md
-- (F-001, four-seat finding).
--
-- A BEFORE UPDATE trigger maintains the column so every write path — including
-- future ones — bumps it by construction instead of by remembering to. The
-- publish/revoke UPDATE (is_public, share_token, published_at) therefore
-- re-mints the card URL on a re-share too.
ALTER TABLE "documents"
  ADD COLUMN IF NOT EXISTS "updated_at" timestamptz;

-- One-time backfill to the best instant each row already had, so no row's
-- version key jumps spuriously at migration time. (Same expression PLAT-010
-- projected, applied once.)
UPDATE "documents"
  SET "updated_at" = GREATEST("created_at", COALESCE("published_at", "created_at"));

ALTER TABLE "documents"
  ALTER COLUMN "updated_at" SET DEFAULT now(),
  ALTER COLUMN "updated_at" SET NOT NULL;

CREATE OR REPLACE FUNCTION documents_touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."updated_at" := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS documents_touch_updated_at ON "documents";
CREATE TRIGGER documents_touch_updated_at
  BEFORE UPDATE ON "documents"
  FOR EACH ROW EXECUTE FUNCTION documents_touch_updated_at();
--> statement-breakpoint
