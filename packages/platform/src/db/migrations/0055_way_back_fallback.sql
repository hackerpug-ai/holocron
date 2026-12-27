-- Like 0053, this file stands alone and may run again: restoreOldSide applies it
-- to a snapshot, which has no migration ledger.

-- Which side is the truth. No row means the old system. The pause is not kept
-- here; it is in way_back_control.
CREATE TABLE IF NOT EXISTS public.way_back_state (
  id integer PRIMARY KEY CHECK (id = 1),
  side text NOT NULL CHECK (side IN ('old-system', 'archive')),
  window_id uuid NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

-- What each document brought back, and what it replaced.
CREATE TABLE IF NOT EXISTS public.way_back_documents (
  document_id uuid NOT NULL,
  window_id uuid NOT NULL,
  through_seq bigint NOT NULL,
  -- Without its text. Keeps the writers and updated_at, which have no column here.
  archive_row jsonb NOT NULL,
  -- The whole earlier old-side row. Null for a new document.
  displaced_row jsonb,
  -- Digest of the old-side row as the reconcile left it. A row that still
  -- matches has not been edited on the old side since.
  written_sha256 text NOT NULL,
  returned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (document_id, window_id)
);

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'holocron_app') THEN
    REVOKE ALL ON public.way_back_state, public.way_back_documents FROM holocron_app;
    GRANT SELECT ON public.way_back_state, public.way_back_documents TO holocron_app;
  END IF;
END;
$$;
