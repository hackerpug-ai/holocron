-- Also replayed directly on a restored content snapshot with no ledger.
-- Absence of a serving decision means the old system still serves.
CREATE TABLE IF NOT EXISTS public.way_back_state (
  id integer PRIMARY KEY CHECK (id = 1),
  side text NOT NULL CHECK (side IN ('old-system', 'archive')),
  window_id uuid NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.way_back_documents (
  document_id uuid NOT NULL,
  window_id uuid NOT NULL,
  through_seq bigint NOT NULL CHECK (through_seq >= 0),
  archive_row jsonb NOT NULL,
  displaced_row jsonb,
  -- Keep the first displaced row intact even across subsequent returns.
  prior_returns jsonb NOT NULL DEFAULT '[]',
  written_digest text NOT NULL,
  returned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (document_id, window_id)
);

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'holocron_app') THEN
    GRANT SELECT, INSERT, UPDATE ON public.way_back_state, public.way_back_documents
      TO holocron_app;
  END IF;
END;
$$;
