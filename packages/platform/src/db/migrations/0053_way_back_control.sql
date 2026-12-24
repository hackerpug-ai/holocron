-- This file also prepares an eight-table snapshot without a migration ledger.
CREATE TABLE IF NOT EXISTS public.way_back_control (
  id integer PRIMARY KEY CHECK (id = 1),
  system_id uuid NOT NULL DEFAULT gen_random_uuid(),
  paused_at timestamptz
);
INSERT INTO public.way_back_control (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.revoked_client_keys (
  key_hash text PRIMARY KEY CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  client_id text NOT NULL,
  name text NOT NULL,
  revoked_at timestamptz NOT NULL
);

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'holocron_app') THEN
    REVOKE ALL ON public.way_back_control, public.revoked_client_keys FROM holocron_app;
    GRANT SELECT ON public.way_back_control, public.revoked_client_keys TO holocron_app;
  END IF;
END;
$$;

-- FOR SHARE takes a ROW SHARE table lock through commit, pairing with the
-- pause's EXCLUSIVE lock on this singleton table. Its row lock also rejects
-- stale repeatable-read snapshots. The owner can take both without granting
-- UPDATE to the app.
CREATE OR REPLACE FUNCTION public.way_back_check_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- Snapshots retain triggers but drop this table after restoring the schema.
  IF to_regclass('public.way_back_control') IS NULL THEN
    RETURN NULL;
  END IF;

  -- SECURITY DEFINER is for the row lock only. Do not hide a caller's loss
  -- of SELECT, including connections that use SET ROLE.
  IF NOT has_table_privilege(
    COALESCE(NULLIF(current_setting('role'), 'none'), session_user),
    'public.way_back_control', 'SELECT'
  ) THEN
    RAISE EXCEPTION 'ARCHIVE_STATE_UNREADABLE';
  END IF;

  -- Only lock an open gate. During reconciliation other transactions still
  -- see the paused row and must fail immediately, without waiting on its lock.
  PERFORM 1 FROM public.way_back_control WHERE id = 1 AND paused_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT FROM public.way_back_control WHERE id = 1) THEN
      RAISE EXCEPTION 'ARCHIVE_STATE_UNREADABLE';
    END IF;
    RAISE EXCEPTION 'ARCHIVE_PAUSED';
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER way_back_write_fence
  BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.documents
  FOR EACH STATEMENT EXECUTE FUNCTION public.way_back_check_write();
CREATE OR REPLACE TRIGGER way_back_write_fence
  BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.document_assets
  FOR EACH STATEMENT EXECUTE FUNCTION public.way_back_check_write();
CREATE OR REPLACE TRIGGER way_back_write_fence
  BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.file_objects
  FOR EACH STATEMENT EXECUTE FUNCTION public.way_back_check_write();
