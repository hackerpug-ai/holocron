-- 0001_hive_runs_outbox.sql — the hive's own run, artifact and delivery bookkeeping.
--
-- Applied after 0000_survivor.sql, through the platform runner:
--   HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations bin/holo db:migrate --json
--
-- The hive runs Fulcrum on its own Postgres. These five tables are the hive's
-- bookkeeping, not the survivor graph: one row per local run, its artifacts, one
-- delivery entry per run, the record of the one survivor copy, and one row per
-- boot. Nothing here names a machine.

-- ── inference_telemetry: which machine served a model call ───────────────────
-- Null only on a failed call; a served call always names the machine that served it.
ALTER TABLE public.inference_telemetry ADD COLUMN served_by text;

-- ── the local run ────────────────────────────────────────────────────────────
CREATE TABLE public.hive_runs (
    local_run_id uuid PRIMARY KEY,
    topic text NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    error_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    CONSTRAINT hive_runs_status_check CHECK (
        status = ANY (ARRAY['queued'::text, 'running'::text, 'finished'::text, 'failed'::text])
    )
);

-- ── the bytes a finished run produced, kept with the run ─────────────────────
CREATE TABLE public.hive_artifacts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    local_run_id uuid NOT NULL,
    kind text NOT NULL,
    content_type text NOT NULL,
    bytes bytea NOT NULL,
    sha256 text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hive_artifacts_pkey PRIMARY KEY (id),
    CONSTRAINT hive_artifacts_kind_check CHECK (
        kind = ANY (ARRAY['report'::text, 'dossier'::text, 'brief'::text, 'figure'::text])
    ),
    CONSTRAINT hive_artifacts_local_run_id_fkey
        FOREIGN KEY (local_run_id) REFERENCES public.hive_runs (local_run_id)
);

-- ── the delivery outbox: one entry per run, never dropped ────────────────────
-- A delivery is never dropped, expired or marked failed. It stays 'waiting' until
-- the archive door accepts it, and 'delivered' once it has. `attempts` has no cap.
CREATE TABLE public.hive_delivery_outbox (
    delivery_id uuid NOT NULL,
    local_run_id uuid NOT NULL,
    payload_digest text,
    status text DEFAULT 'waiting'::text NOT NULL,
    reason text,
    reason_detail text,
    attempts integer DEFAULT 0 NOT NULL,
    last_attempt_at timestamp with time zone,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    archive_document_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hive_delivery_outbox_pkey PRIMARY KEY (delivery_id),
    CONSTRAINT hive_delivery_outbox_local_run_id_key UNIQUE (local_run_id),
    CONSTRAINT hive_delivery_outbox_status_check CHECK (
        status = ANY (ARRAY['waiting'::text, 'delivered'::text])
    ),
    CONSTRAINT hive_delivery_outbox_local_run_id_fkey
        FOREIGN KEY (local_run_id) REFERENCES public.hive_runs (local_run_id)
);

-- ── the one survivor copy this hive took from a source database ──────────────
CREATE TABLE public.hive_survivor_copy (
    watermark timestamp with time zone NOT NULL,
    copied_at timestamp with time zone DEFAULT now() NOT NULL,
    source text NOT NULL,
    table_counts jsonb NOT NULL
);

-- ── one row per boot ─────────────────────────────────────────────────────────
CREATE TABLE public.hive_boots (
    booted_at timestamp with time zone DEFAULT now() NOT NULL,
    version text NOT NULL,
    registered_jobs jsonb NOT NULL,
    mission_templates jsonb NOT NULL
);
