-- 0046_fulcrum_sources_byte_safe_hash.sql
-- FIX-FUL-PLAT-028-2 — replace 0042's `sources_content_hash_binds_text`
-- CHECK with a byte-safe UTF-8 formulation.
--
-- 0042 defines content_hash = encode(sha256(normalized_text::bytea), 'hex').
-- Casting TEXT directly to BYTEA invokes Postgres's legacy `escape` format
-- parser, which raises 22P02 (invalid input syntax for type bytea) on any
-- normalized_text containing a backslash that is not a valid bytea escape
-- sequence — e.g. a markdown table row's escaped pipe (`\|`). This blocks
-- importing real source fixtures that contain such text.
--
-- convert_to(normalized_text, 'UTF8') always succeeds and yields the exact
-- UTF-8 byte sequence being hashed, with no escape-parser involved.
--
-- 0042 is an already-applied historical migration and is not edited in
-- place (house rule) — this migration drops and re-adds the constraint
-- instead. Hand-written (mirrors 0042/0044/0045 house style; no
-- drizzle-kit generate).

DO $hash_check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sources_content_hash_binds_text'
  ) THEN
    ALTER TABLE "sources" DROP CONSTRAINT "sources_content_hash_binds_text";
  END IF;

  -- Re-added without NOT VALID: Postgres validates every existing row
  -- against the new CHECK as part of this ALTER TABLE, inside this
  -- migration's own transaction (see applyMigrations in
  -- packages/platform/src/db/migrate.ts). Any historical row whose hash
  -- doesn't match the byte-safe formula fails the whole migration loudly
  -- instead of silently admitting a bad row. No historical row should
  -- fail this: SHA-256 hex over the string's bytes was already required,
  -- and for the ASCII text every row hashed under the old formula, the
  -- ::bytea escape-cast and convert_to(..., 'UTF8') byte sequences are
  -- identical.
  ALTER TABLE "sources"
    ADD CONSTRAINT "sources_content_hash_binds_text"
    CHECK (content_hash = encode(sha256(convert_to(normalized_text, 'UTF8')), 'hex'));
END
$hash_check$;
