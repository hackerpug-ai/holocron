-- 0000_survivor.sql — the Fulcrum survivor schema.
--
-- The hive's own Postgres holds only the survivor graph and the tables the run
-- path writes. The device set (packages/platform/src/db/migrations, 53 files)
-- builds the whole device schema; this file is that set's FINAL shape for the 42
-- survivor tables, read back from a database migrated by the real runner, with
-- every foreign key to a retired or non-survivor table removed and its column
-- kept as plain data.
--
-- Groups: the evidence graph, the Fulcrum ledger, the binding ledger, the mission
-- engine, the research trail, the budget ledger, and the model-call telemetry.
-- No retired device table is created here and no foreign key points at one.
--
-- Applied only through the platform runner:
--   HOLO_MIGRATIONS_DIR=packages/platform/src/hive/migrations bin/holo db:migrate --json

CREATE EXTENSION IF NOT EXISTS vector;


-- ── tables ────────────────────────────────────────────────────────────────────
CREATE TABLE public.beliefs (
    id uuid DEFAULT uuidv7() NOT NULL,
    legacy_convex_id text,
    claim_id text,
    statement text NOT NULL,
    confidence double precision,
    supersedes_id text,
    valid_from timestamp with time zone,
    valid_to timestamp with time zone,
    tx_from timestamp with time zone DEFAULT now(),
    tx_to timestamp with time zone,
    actor text,
    run_id text,
    idempotency_key text,
    metadata_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.belief_scores (
    id uuid DEFAULT uuidv7() NOT NULL,
    candidate_id text NOT NULL,
    run_id uuid,
    weight_version integer NOT NULL,
    domain_tier_version integer NOT NULL,
    score double precision,
    disconfirmation_total double precision,
    components_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    contract_version integer DEFAULT 1 NOT NULL,
    score_source text DEFAULT 'component_sum'::text NOT NULL,
    score_raw double precision,
    CONSTRAINT belief_scores_score_range_check CHECK (((score IS NULL) OR ((score >= (0)::double precision) AND (score <= (1)::double precision)))),
    CONSTRAINT belief_scores_score_source_check CHECK ((score_source = ANY (ARRAY['component_sum'::text, 'claim_grade'::text])))
);

CREATE TABLE public.budget_ledger (
    id uuid DEFAULT uuidv7() NOT NULL,
    reason text NOT NULL,
    tokens integer NOT NULL,
    cost double precision NOT NULL,
    "timestamp" timestamp with time zone DEFAULT now() NOT NULL,
    run_id text,
    step_id text,
    role text,
    model_id text,
    check_type text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    allow_escape boolean,
    CONSTRAINT budget_ledger_cost_nonneg CHECK ((cost >= (0)::double precision)),
    CONSTRAINT budget_ledger_tokens_nonneg CHECK ((tokens >= 0))
);

CREATE TABLE public.candidates (
    id uuid DEFAULT uuidv7() NOT NULL,
    mission_id text NOT NULL,
    stage text NOT NULL,
    niche_key text,
    current_score_id text,
    closeout_claim_id text,
    title text,
    question text,
    metadata_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT candidates_stage_check CHECK ((stage = ANY (ARRAY['raw'::text, 'developing'::text, 'contender'::text, 'validated'::text, 'retired'::text, 'killed'::text])))
);

CREATE TABLE public.citations (
    id uuid DEFAULT uuidv7() NOT NULL,
    legacy_convex_id text,
    session_id uuid,
    document_id uuid,
    deep_research_session_id uuid,
    source_url text,
    source_title text,
    source_domain text,
    claim_text text,
    claim_marker text,
    source_type text,
    credibility_score integer,
    evidence_type text,
    published_date text,
    author_credentials text,
    retrieved_at timestamp with time zone,
    metadata_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.claim_evidence_bindings (
    id uuid DEFAULT uuidv7() NOT NULL,
    claim_id text NOT NULL,
    source_id text NOT NULL,
    source_domain text,
    provenance_group text,
    self_sourced integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.claims (
    id uuid DEFAULT uuidv7() NOT NULL,
    legacy_convex_id text,
    source_id text,
    passage_id text,
    claim_text text NOT NULL,
    claim_category text,
    confidence double precision,
    metadata_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS (setweight(to_tsvector('english'::regconfig, COALESCE(claim_text, ''::text)), 'A'::"char")) STORED,
    candidate_id text,
    component text,
    polarity text,
    status text DEFAULT 'provisional'::text NOT NULL,
    quote_text text,
    passes_gate boolean,
    qualifying_grade double precision,
    target_claim_id text,
    CONSTRAINT claims_polarity_check CHECK ((polarity = ANY (ARRAY['support'::text, 'refute'::text]))),
    CONSTRAINT claims_qualifying_grade_range_check CHECK (((qualifying_grade IS NULL) OR ((qualifying_grade >= (0)::double precision) AND (qualifying_grade <= (1)::double precision)))),
    CONSTRAINT claims_status_check CHECK ((status = ANY (ARRAY['admitted'::text, 'provisional'::text, 'contested'::text, 'refuted'::text])))
);

CREATE TABLE public.domain_tier_versions (
    id uuid DEFAULT uuidv7() NOT NULL,
    mission_id text NOT NULL,
    version integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.domain_tiers (
    id uuid DEFAULT uuidv7() NOT NULL,
    domain_tier_version_id text NOT NULL,
    registrable_domain text NOT NULL,
    tier text NOT NULL,
    tier_value double precision NOT NULL,
    CONSTRAINT domain_tiers_tier_value_range_check CHECK (((tier_value >= (0)::double precision) AND (tier_value <= (1)::double precision)))
);

CREATE TABLE public.entities (
    id uuid DEFAULT uuidv7() NOT NULL,
    legacy_convex_id text,
    entity_type text,
    name text NOT NULL,
    canonical_name text,
    metadata_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.fulcrum_binding_attempts (
    id uuid DEFAULT uuidv7() NOT NULL,
    invocation_id text NOT NULL,
    ordinal integer NOT NULL,
    kind text NOT NULL,
    source_id text,
    candidate_id text,
    claim_id text,
    quote_text text,
    quote_verified boolean DEFAULT false NOT NULL,
    admitted boolean DEFAULT false NOT NULL,
    rejection_reasons_json jsonb NOT NULL,
    payload_digest text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fulcrum_binding_attempts_kind_check CHECK ((kind = ANY (ARRAY['extracted_claim'::text, 'refuting_claim'::text]))),
    CONSTRAINT fulcrum_binding_attempts_ordinal_check CHECK ((ordinal >= 0))
);

CREATE TABLE public.fulcrum_binding_captures (
    id uuid DEFAULT uuidv7() NOT NULL,
    mission_id text NOT NULL,
    pack_id text NOT NULL,
    pack_version integer NOT NULL,
    pack_digest text NOT NULL,
    settings_digest text NOT NULL,
    idempotency_key text NOT NULL,
    binding_id text,
    status text NOT NULL,
    run_ids_json jsonb NOT NULL,
    capture_digest text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fulcrum_binding_captures_status_check CHECK ((status = ANY (ARRAY['complete'::text, 'incomplete'::text])))
);

CREATE TABLE public.fulcrum_binding_invocations (
    id uuid DEFAULT uuidv7() NOT NULL,
    capture_id text NOT NULL,
    run_id text NOT NULL,
    stage_run_id text NOT NULL,
    stage text NOT NULL,
    ordinal integer NOT NULL,
    status text NOT NULL,
    response_digest text,
    raw_output text,
    emitted_count integer DEFAULT 0 NOT NULL,
    binding_json jsonb,
    telemetry_id text,
    error_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fulcrum_binding_invocations_emitted_count_check CHECK ((emitted_count >= 0)),
    CONSTRAINT fulcrum_binding_invocations_ordinal_check CHECK ((ordinal >= 0)),
    CONSTRAINT fulcrum_binding_invocations_stage_check CHECK ((stage = ANY (ARRAY['ASSAY'::text, 'CHALLENGE'::text]))),
    CONSTRAINT fulcrum_binding_invocations_status_check CHECK ((status = ANY (ARRAY['completed'::text, 'empty'::text, 'parse_error'::text, 'provider_error'::text])))
);

CREATE TABLE public.fulcrum_binding_packs (
    id uuid DEFAULT uuidv7() NOT NULL,
    mission_id text NOT NULL,
    label text NOT NULL,
    version integer NOT NULL,
    pack_digest text NOT NULL,
    source_refs_json jsonb NOT NULL,
    prompt_version text NOT NULL,
    gate_version text NOT NULL,
    contract_version integer NOT NULL,
    max_output_tokens integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fulcrum_binding_packs_max_tokens_check CHECK (((max_output_tokens >= 1) AND (max_output_tokens <= 4096)))
);

CREATE TABLE public.fulcrum_cycle_bindings (
    id uuid DEFAULT uuidv7() NOT NULL,
    run_id uuid NOT NULL,
    cycle_index integer NOT NULL,
    pack_id text,
    pack_digest text,
    binding_id text NOT NULL,
    assay_json jsonb NOT NULL,
    challenge_json jsonb NOT NULL,
    invocation_ids_json jsonb NOT NULL,
    snapshot_digest text NOT NULL,
    committed_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fulcrum_cycle_bindings_cycle_index_check CHECK ((cycle_index >= 0))
);

CREATE TABLE public.fulcrum_kill_questions (
    id uuid DEFAULT uuidv7() NOT NULL,
    candidate_id text NOT NULL,
    origin_run_id text NOT NULL,
    origin_invocation_id text NOT NULL,
    origin_capture_id text NOT NULL,
    origin_binding_id text,
    text text NOT NULL,
    queued_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.inference_telemetry (
    id uuid DEFAULT uuidv7() NOT NULL,
    run_id text,
    step_id text,
    trace_id text,
    role text NOT NULL,
    provider text NOT NULL,
    endpoint text NOT NULL,
    model_id text,
    input_tokens integer DEFAULT 0 NOT NULL,
    output_tokens integer DEFAULT 0 NOT NULL,
    total_tokens integer DEFAULT 0 NOT NULL,
    wall_ms integer NOT NULL,
    status text NOT NULL,
    error_code text,
    error_message text,
    budget_ledger_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inference_telemetry_provider_check CHECK ((provider = ANY (ARRAY['fleet'::text, 'deepseek'::text]))),
    CONSTRAINT inference_telemetry_status_check CHECK ((status = ANY (ARRAY['success'::text, 'error'::text, 'degraded'::text]))),
    CONSTRAINT inference_telemetry_tokens_nonneg CHECK (((input_tokens >= 0) AND (output_tokens >= 0) AND (total_tokens >= 0))),
    CONSTRAINT inference_telemetry_wall_ms_nonneg CHECK ((wall_ms >= 0))
);

CREATE TABLE public.mission_checkpoints (
    id uuid DEFAULT uuidv7() NOT NULL,
    run_id uuid NOT NULL,
    stage_run_id uuid,
    stage_index integer NOT NULL,
    checkpoint_key text NOT NULL,
    checkpoint_json jsonb NOT NULL,
    provenance_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mission_checkpoints_stage_index_nonneg CHECK ((stage_index >= 0))
);

CREATE TABLE public.mission_commits (
    id uuid DEFAULT uuidv7() NOT NULL,
    run_id uuid NOT NULL,
    commit_name text NOT NULL,
    output_schema_ref text NOT NULL,
    output_schema_version integer NOT NULL,
    schema_ref text NOT NULL,
    schema_version integer NOT NULL,
    executor_ref text NOT NULL,
    definition_hash text NOT NULL,
    compiler_version text NOT NULL,
    registry_snapshot_hash text NOT NULL,
    typed_output_json jsonb NOT NULL,
    usage_json jsonb,
    no_cloud_fallback boolean DEFAULT true NOT NULL,
    fleet_manifest_version text NOT NULL,
    fleet_manifest_path text NOT NULL,
    fleet_manifest_hash text NOT NULL,
    role_resolution_json jsonb NOT NULL,
    model_revisions_json jsonb NOT NULL,
    checkpoint_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mission_commits_output_schema_version_check CHECK ((output_schema_version > 0)),
    CONSTRAINT mission_commits_schema_version_check CHECK ((schema_version > 0))
);

CREATE TABLE public.mission_contract_generations (
    mission_id text NOT NULL,
    generation integer NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mission_contract_generations_generation_positive_check CHECK ((generation >= 1))
);

CREATE TABLE public.mission_events (
    id uuid DEFAULT uuidv7() NOT NULL,
    run_id uuid NOT NULL,
    event_index integer NOT NULL,
    event_type text NOT NULL,
    stage_index integer,
    checkpoint_key text,
    payload_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mission_events_event_index_nonneg CHECK ((event_index >= 0))
);

CREATE TABLE public.mission_reconsider_sets (
    id uuid DEFAULT uuidv7() NOT NULL,
    mission_id text NOT NULL,
    generation integer NOT NULL,
    candidate_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.mission_run_tags (
    run_id uuid NOT NULL,
    tag text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.mission_runs (
    id uuid DEFAULT uuidv7() NOT NULL,
    template_key text NOT NULL,
    template_version text NOT NULL,
    idempotency_key text NOT NULL,
    goal text,
    args_json jsonb,
    status text DEFAULT 'pending'::text NOT NULL,
    checkpoint_stage_index integer,
    lease_owner text,
    lease_token text,
    lease_expires_at timestamp with time zone,
    attempt_count integer DEFAULT 0 NOT NULL,
    trace_id text,
    definition_hash text NOT NULL,
    compiler_version text NOT NULL,
    registry_snapshot_hash text NOT NULL,
    output_schema_ref text NOT NULL,
    output_schema_version integer NOT NULL,
    executor_ref text NOT NULL,
    schema_ref text NOT NULL,
    schema_version integer NOT NULL,
    compiled_plan_json jsonb NOT NULL,
    budget_policy_json jsonb NOT NULL,
    usage_json jsonb,
    typed_output_json jsonb,
    no_cloud_fallback boolean DEFAULT true NOT NULL,
    fleet_manifest_version text NOT NULL,
    fleet_manifest_path text NOT NULL,
    fleet_manifest_hash text NOT NULL,
    fleet_manifest_json jsonb NOT NULL,
    role_resolution_json jsonb NOT NULL,
    model_revisions_json jsonb NOT NULL,
    error_code text,
    error_message text,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    owner_scope text DEFAULT 'runtime'::text NOT NULL,
    components_covered integer,
    independent_source_count integer,
    admitted_evidence_ids jsonb,
    executor_version text,
    subworkflow_calls jsonb,
    document_id text,
    output jsonb GENERATED ALWAYS AS (typed_output_json) STORED,
    resolved_bindings_json jsonb,
    CONSTRAINT mission_runs_attempt_count_nonneg CHECK ((attempt_count >= 0)),
    CONSTRAINT mission_runs_checkpoint_stage_index_nonneg CHECK (((checkpoint_stage_index IS NULL) OR (checkpoint_stage_index >= 0))),
    CONSTRAINT mission_runs_components_covered_nonneg CHECK (((components_covered IS NULL) OR (components_covered >= 0))),
    CONSTRAINT mission_runs_independent_source_count_nonneg CHECK (((independent_source_count IS NULL) OR (independent_source_count >= 0))),
    CONSTRAINT mission_runs_output_schema_version_check CHECK ((output_schema_version > 0)),
    CONSTRAINT mission_runs_owner_scope_check CHECK ((owner_scope = ANY (ARRAY['rn'::text, 'runtime'::text]))),
    CONSTRAINT mission_runs_schema_version_check CHECK ((schema_version > 0)),
    CONSTRAINT mission_runs_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'running'::text, 'suspended'::text, 'completed'::text, 'failed'::text, 'blocked'::text, 'budget_exceeded'::text])))
);

CREATE TABLE public.mission_scheduler_limits (
    resource text NOT NULL,
    mission_id text NOT NULL,
    daily_launch_ceiling integer NOT NULL,
    thermal_window_ms integer NOT NULL,
    thermal_max_per_window integer NOT NULL,
    breaker_open boolean DEFAULT false NOT NULL,
    breaker_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mission_scheduler_limits_daily_launch_ceiling_positive CHECK ((daily_launch_ceiling > 0)),
    CONSTRAINT mission_scheduler_limits_thermal_max_per_window_positive CHECK ((thermal_max_per_window > 0)),
    CONSTRAINT mission_scheduler_limits_thermal_window_positive CHECK ((thermal_window_ms > 0))
);

CREATE TABLE public.mission_stage_runs (
    id uuid DEFAULT uuidv7() NOT NULL,
    run_id uuid NOT NULL,
    stage_index integer NOT NULL,
    stage_key text NOT NULL,
    stage_kind text NOT NULL,
    executor_ref text NOT NULL,
    input_schema_ref text NOT NULL,
    input_schema_version integer NOT NULL,
    output_schema_ref text NOT NULL,
    output_schema_version integer NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempt integer DEFAULT 0 NOT NULL,
    checkpoint_key text,
    fence_token text,
    input_json jsonb,
    output_json jsonb,
    role text,
    model_revision text,
    endpoint text,
    trace_id text,
    error_code text,
    error_message text,
    committed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mission_stage_runs_attempt_nonneg CHECK ((attempt >= 0)),
    CONSTRAINT mission_stage_runs_input_schema_version_check CHECK ((input_schema_version > 0)),
    CONSTRAINT mission_stage_runs_output_schema_version_check CHECK ((output_schema_version > 0)),
    CONSTRAINT mission_stage_runs_stage_index_nonneg CHECK ((stage_index >= 0)),
    CONSTRAINT mission_stage_runs_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'running'::text, 'committed'::text, 'failed'::text, 'blocked'::text])))
);

CREATE TABLE public.mission_steering (
    id uuid DEFAULT uuidv7() NOT NULL,
    run_id uuid NOT NULL,
    actor text,
    request_key text NOT NULL,
    instruction text,
    payload_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.mission_template_versions (
    id uuid DEFAULT uuidv7() NOT NULL,
    template_key text NOT NULL,
    version text NOT NULL,
    dsl_version text NOT NULL,
    description text NOT NULL,
    definition_hash text NOT NULL,
    definition_json jsonb NOT NULL,
    compiled_plan_json jsonb NOT NULL,
    compiler_version text NOT NULL,
    registry_snapshot_hash text NOT NULL,
    registry_snapshot_json jsonb NOT NULL,
    output_schema_ref text NOT NULL,
    output_schema_version integer NOT NULL,
    executor_ref text NOT NULL,
    schema_ref text NOT NULL,
    schema_version integer NOT NULL,
    budget_policy_json jsonb NOT NULL,
    no_cloud_fallback boolean DEFAULT true NOT NULL,
    fleet_manifest_version text NOT NULL,
    fleet_manifest_path text NOT NULL,
    fleet_manifest_hash text NOT NULL,
    fleet_manifest_json jsonb NOT NULL,
    role_resolution_json jsonb NOT NULL,
    model_revisions_json jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mission_template_versions_output_schema_version_check CHECK ((output_schema_version > 0)),
    CONSTRAINT mission_template_versions_schema_version_check CHECK ((schema_version > 0))
);

CREATE TABLE public.mission_templates (
    template_key text NOT NULL,
    latest_version text NOT NULL,
    latest_definition_hash text NOT NULL,
    description text NOT NULL,
    latest_registered_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.mission_verdict_rejections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    run_id uuid NOT NULL,
    request_key text NOT NULL,
    payload_json jsonb NOT NULL,
    error_code text NOT NULL,
    error_message text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.mission_verdicts (
    id uuid DEFAULT uuidv7() NOT NULL,
    run_id uuid NOT NULL,
    actor text,
    verdict text NOT NULL,
    rationale text,
    payload_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    request_key text NOT NULL
);

CREATE TABLE public.passages (
    id uuid DEFAULT uuidv7() NOT NULL,
    legacy_convex_id text,
    source_id uuid NOT NULL,
    document_id text,
    ordinal integer DEFAULT 0,
    text text NOT NULL,
    token_count integer,
    situating_header text,
    embedding public.vector(1024),
    metadata_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS ((setweight(to_tsvector('english'::regconfig, COALESCE(text, ''::text)), 'A'::"char") || setweight(to_tsvector('english'::regconfig, COALESCE(situating_header, ''::text)), 'B'::"char"))) STORED
);

CREATE TABLE public.probes (
    id uuid DEFAULT uuidv7() NOT NULL,
    candidate_id text NOT NULL,
    kind text NOT NULL,
    result text NOT NULL,
    recorded_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT probes_kind_check CHECK ((kind = ANY (ARRAY['calls'::text, 'smoke_test'::text, 'pilot'::text])))
);

CREATE TABLE public.relations (
    id uuid DEFAULT uuidv7() NOT NULL,
    legacy_convex_id text,
    relation_type text NOT NULL,
    subject_id text NOT NULL,
    subject_kind text,
    object_id text NOT NULL,
    object_kind text,
    valid_from timestamp with time zone,
    valid_to timestamp with time zone,
    tx_from timestamp with time zone DEFAULT now(),
    tx_to timestamp with time zone,
    confidence double precision,
    metadata_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT relations_type_check CHECK ((relation_type = ANY (ARRAY['supports'::text, 'contradicts'::text, 'refines'::text, 'derived_from'::text, 'about'::text])))
);

CREATE TABLE public.research_findings (
    id uuid DEFAULT uuidv7() NOT NULL,
    legacy_convex_id text,
    system text DEFAULT 'deep'::text NOT NULL,
    session_id uuid,
    iteration_id uuid,
    claim_text text,
    claim_category text,
    source_credibility_score double precision,
    evidence_quality_score double precision,
    corroboration_score double precision,
    recency_score double precision,
    expert_consensus_score double precision,
    confidence_score double precision,
    confidence_level text,
    citation_ids jsonb,
    confidence_factors jsonb,
    caveats jsonb,
    warnings jsonb,
    embedding public.vector(1024),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS (setweight(to_tsvector('english'::regconfig, COALESCE(claim_text, ''::text)), 'A'::"char")) STORED,
    CONSTRAINT research_findings_system_check CHECK ((system = ANY (ARRAY['simple'::text, 'deep'::text])))
);

CREATE TABLE public.research_iterations (
    id uuid DEFAULT uuidv7() NOT NULL,
    legacy_convex_id text,
    system text DEFAULT 'simple'::text NOT NULL,
    session_id uuid,
    iteration_number integer,
    status text DEFAULT 'pending'::text NOT NULL,
    findings_summary text,
    summary text,
    sources jsonb,
    findings jsonb,
    review_score double precision,
    coverage_score double precision,
    review_feedback text,
    feedback text,
    review_gaps jsonb,
    refined_queries jsonb,
    confidence_stats jsonb,
    embedding public.vector(1024),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    branch_id text,
    duration_ms integer,
    estimated_cost_usd double precision,
    CONSTRAINT research_iterations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'queued'::text, 'in_progress'::text, 'running'::text, 'completed'::text, 'failed'::text, 'cancelled'::text, 'canceled'::text, 'paused'::text, 'draft'::text, 'active'::text, 'archived'::text, 'superseded'::text]))),
    CONSTRAINT research_iterations_system_check CHECK ((system = ANY (ARRAY['simple'::text, 'deep'::text])))
);

CREATE TABLE public.research_sessions (
    id uuid DEFAULT uuidv7() NOT NULL,
    legacy_convex_id text,
    system text DEFAULT 'simple'::text NOT NULL,
    query text,
    topic text,
    research_type text,
    research_mode text,
    input_type text,
    refined_topic text,
    status text DEFAULT 'pending'::text NOT NULL,
    max_iterations integer,
    current_iteration integer,
    coverage_score double precision,
    current_coverage_score double precision,
    plan jsonb,
    findings jsonb,
    final_confidence_summary jsonb,
    output_confidence_filter jsonb,
    document_id uuid,
    conversation_id uuid,
    task_id uuid,
    error_text text,
    error_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    phase text,
    progress jsonb,
    idempotency_key text,
    started_at timestamp with time zone,
    cancel_requested_at timestamp with time zone,
    estimated_cost_usd double precision,
    CONSTRAINT research_sessions_phase_check CHECK (((phase IS NULL) OR (phase = ANY (ARRAY['planning'::text, 'searching'::text, 'analyzing'::text, 'synthesizing'::text, 'reviewing'::text, 'publishing'::text])))),
    CONSTRAINT research_sessions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'queued'::text, 'in_progress'::text, 'running'::text, 'completed'::text, 'failed'::text, 'cancelled'::text, 'canceled'::text, 'paused'::text, 'draft'::text, 'active'::text, 'archived'::text, 'superseded'::text]))),
    CONSTRAINT research_sessions_system_check CHECK ((system = ANY (ARRAY['simple'::text, 'deep'::text])))
);

CREATE TABLE public.research_web_calls (
    id uuid DEFAULT uuidv7() NOT NULL,
    session_id uuid,
    iteration_id uuid,
    branch_id text,
    provider text,
    call_kind text,
    query text,
    url text,
    http_status integer,
    result_count integer,
    bytes integer,
    wall_ms integer,
    estimated_cost_usd double precision,
    source_id text,
    error_code text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT research_web_calls_call_kind_check CHECK (((call_kind IS NULL) OR (call_kind = ANY (ARRAY['search'::text, 'fetch'::text, 'read'::text])))),
    CONSTRAINT research_web_calls_provider_check CHECK (((provider IS NULL) OR (provider = ANY (ARRAY['jina'::text, 'exa'::text]))))
);

CREATE TABLE public.sources (
    id uuid DEFAULT uuidv7() NOT NULL,
    legacy_convex_id text,
    source_kind text DEFAULT 'other'::text NOT NULL,
    document_id text,
    content_hash text,
    title text,
    url text,
    metadata_json jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS ((setweight(to_tsvector('english'::regconfig, COALESCE(title, ''::text)), 'A'::"char") || setweight(to_tsvector('english'::regconfig, COALESCE(url, ''::text)), 'B'::"char"))) STORED,
    normalized_text text,
    retrieved_at timestamp with time zone,
    source_domain text,
    provenance_group text,
    self_sourced boolean DEFAULT false NOT NULL,
    CONSTRAINT sources_content_hash_binds_text CHECK ((content_hash = encode(sha256(convert_to(normalized_text, 'UTF8'::name)), 'hex'::text))),
    CONSTRAINT sources_kind_check CHECK ((source_kind = ANY (ARRAY['self_sourced'::text, 'web'::text, 'document'::text, 'subscription'::text, 'import'::text, 'other'::text])))
);

CREATE TABLE public.touches (
    id uuid DEFAULT uuidv7() NOT NULL,
    mission_id text NOT NULL,
    run_id uuid,
    touch_type text NOT NULL,
    source text NOT NULL,
    ref_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT touches_touch_type_check CHECK ((touch_type = ANY (ARRAY['verdict'::text, 'brief_ack'::text])))
);

CREATE TABLE public.weight_components (
    id uuid DEFAULT uuidv7() NOT NULL,
    weight_version_id text NOT NULL,
    component text NOT NULL,
    kind text NOT NULL,
    weight double precision NOT NULL,
    grade_floor double precision,
    recency_window_days integer,
    half_life_days integer,
    rubric_json jsonb,
    CONSTRAINT weight_components_grade_floor_range_check CHECK (((grade_floor IS NULL) OR ((grade_floor >= (0)::double precision) AND (grade_floor <= (1)::double precision)))),
    CONSTRAINT weight_components_kind_check CHECK ((kind = ANY (ARRAY['evidence'::text, 'judgment'::text]))),
    CONSTRAINT weight_components_weight_range_check CHECK (((weight >= (0)::double precision) AND (weight <= (1)::double precision)))
);

CREATE TABLE public.weight_versions (
    id uuid DEFAULT uuidv7() NOT NULL,
    mission_id text NOT NULL,
    version integer NOT NULL,
    disconfirmation_multiplier double precision DEFAULT 2 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    source_rules_json jsonb DEFAULT '{}'::jsonb NOT NULL,
    cadence_json jsonb DEFAULT '{}'::jsonb NOT NULL
);

-- ── constraints ───────────────────────────────────────────────────────────────
ALTER TABLE ONLY public.belief_scores
    ADD CONSTRAINT belief_scores_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.beliefs
    ADD CONSTRAINT beliefs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.budget_ledger
    ADD CONSTRAINT budget_ledger_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.candidates
    ADD CONSTRAINT candidates_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.citations
    ADD CONSTRAINT citations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.claim_evidence_bindings
    ADD CONSTRAINT claim_evidence_bindings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT claims_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.domain_tier_versions
    ADD CONSTRAINT domain_tier_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.domain_tiers
    ADD CONSTRAINT domain_tiers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.entities
    ADD CONSTRAINT entities_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fulcrum_binding_attempts
    ADD CONSTRAINT fulcrum_binding_attempts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fulcrum_binding_captures
    ADD CONSTRAINT fulcrum_binding_captures_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fulcrum_binding_invocations
    ADD CONSTRAINT fulcrum_binding_invocations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fulcrum_binding_packs
    ADD CONSTRAINT fulcrum_binding_packs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fulcrum_cycle_bindings
    ADD CONSTRAINT fulcrum_cycle_bindings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fulcrum_kill_questions
    ADD CONSTRAINT fulcrum_kill_questions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.inference_telemetry
    ADD CONSTRAINT inference_telemetry_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mission_checkpoints
    ADD CONSTRAINT mission_checkpoints_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mission_commits
    ADD CONSTRAINT mission_commits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mission_contract_generations
    ADD CONSTRAINT mission_contract_generations_pkey PRIMARY KEY (mission_id);

ALTER TABLE ONLY public.mission_events
    ADD CONSTRAINT mission_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mission_reconsider_sets
    ADD CONSTRAINT mission_reconsider_sets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mission_run_tags
    ADD CONSTRAINT mission_run_tags_pkey PRIMARY KEY (run_id, tag);

ALTER TABLE ONLY public.mission_runs
    ADD CONSTRAINT mission_runs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mission_scheduler_limits
    ADD CONSTRAINT mission_scheduler_limits_pkey PRIMARY KEY (resource);

ALTER TABLE ONLY public.mission_stage_runs
    ADD CONSTRAINT mission_stage_runs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mission_steering
    ADD CONSTRAINT mission_steering_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mission_template_versions
    ADD CONSTRAINT mission_template_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mission_templates
    ADD CONSTRAINT mission_templates_pkey PRIMARY KEY (template_key);

ALTER TABLE ONLY public.mission_verdict_rejections
    ADD CONSTRAINT mission_verdict_rejections_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mission_verdicts
    ADD CONSTRAINT mission_verdicts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.passages
    ADD CONSTRAINT passages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.probes
    ADD CONSTRAINT probes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.relations
    ADD CONSTRAINT relations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.research_findings
    ADD CONSTRAINT research_findings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.research_iterations
    ADD CONSTRAINT research_iterations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.research_sessions
    ADD CONSTRAINT research_sessions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.research_web_calls
    ADD CONSTRAINT research_web_calls_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sources
    ADD CONSTRAINT sources_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.touches
    ADD CONSTRAINT touches_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.weight_components
    ADD CONSTRAINT weight_components_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.weight_versions
    ADD CONSTRAINT weight_versions_pkey PRIMARY KEY (id);

-- ── indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX beliefs_current_idx ON public.beliefs USING btree (claim_id) WHERE (tx_to IS NULL);

CREATE UNIQUE INDEX beliefs_idempotency_key_uidx ON public.beliefs USING btree (idempotency_key) WHERE (idempotency_key IS NOT NULL);

CREATE INDEX beliefs_legacy_convex_id_idx ON public.beliefs USING btree (legacy_convex_id);

CREATE UNIQUE INDEX beliefs_one_open_per_claim_uidx ON public.beliefs USING btree (claim_id) WHERE (tx_to IS NULL);

CREATE INDEX budget_ledger_check_type_idx ON public.budget_ledger USING btree (check_type);

CREATE INDEX budget_ledger_run_id_idx ON public.budget_ledger USING btree (run_id);

CREATE INDEX budget_ledger_timestamp_idx ON public.budget_ledger USING btree ("timestamp");

CREATE INDEX citations_legacy_convex_id_idx ON public.citations USING btree (legacy_convex_id);

CREATE INDEX claims_legacy_convex_id_idx ON public.claims USING btree (legacy_convex_id);

CREATE INDEX claims_passage_id_idx ON public.claims USING btree (passage_id);

CREATE INDEX claims_search_vector_gin ON public.claims USING gin (search_vector);

CREATE INDEX claims_source_id_idx ON public.claims USING btree (source_id);

CREATE UNIQUE INDEX domain_tier_versions_mission_version_uidx ON public.domain_tier_versions USING btree (mission_id, version);

CREATE UNIQUE INDEX domain_tiers_version_domain_uidx ON public.domain_tiers USING btree (domain_tier_version_id, registrable_domain);

CREATE INDEX entities_legacy_convex_id_idx ON public.entities USING btree (legacy_convex_id);

CREATE INDEX fulcrum_binding_attempts_invocation_idx ON public.fulcrum_binding_attempts USING btree (invocation_id);

CREATE UNIQUE INDEX fulcrum_binding_attempts_invocation_ordinal_uidx ON public.fulcrum_binding_attempts USING btree (invocation_id, ordinal);

CREATE INDEX fulcrum_binding_attempts_source_idx ON public.fulcrum_binding_attempts USING btree (source_id);

CREATE UNIQUE INDEX fulcrum_binding_captures_idempotency_uidx ON public.fulcrum_binding_captures USING btree (idempotency_key);

CREATE INDEX fulcrum_binding_captures_pack_idx ON public.fulcrum_binding_captures USING btree (pack_id);

CREATE INDEX fulcrum_binding_invocations_capture_idx ON public.fulcrum_binding_invocations USING btree (capture_id);

CREATE UNIQUE INDEX fulcrum_binding_invocations_capture_stage_ordinal_uidx ON public.fulcrum_binding_invocations USING btree (capture_id, stage, ordinal);

CREATE INDEX fulcrum_binding_invocations_run_idx ON public.fulcrum_binding_invocations USING btree (run_id);

CREATE INDEX fulcrum_binding_packs_digest_idx ON public.fulcrum_binding_packs USING btree (pack_digest);

CREATE UNIQUE INDEX fulcrum_binding_packs_mission_label_version_uidx ON public.fulcrum_binding_packs USING btree (mission_id, label, version);

CREATE UNIQUE INDEX fulcrum_cycle_bindings_run_cycle_uidx ON public.fulcrum_cycle_bindings USING btree (run_id, cycle_index);

CREATE INDEX fulcrum_cycle_bindings_run_idx ON public.fulcrum_cycle_bindings USING btree (run_id);

CREATE INDEX fulcrum_kill_questions_candidate_idx ON public.fulcrum_kill_questions USING btree (candidate_id);

CREATE INDEX fulcrum_kill_questions_origin_capture_idx ON public.fulcrum_kill_questions USING btree (origin_capture_id);

CREATE INDEX inference_telemetry_created_at_idx ON public.inference_telemetry USING btree (created_at);

CREATE INDEX inference_telemetry_provider_idx ON public.inference_telemetry USING btree (provider);

CREATE INDEX inference_telemetry_run_id_idx ON public.inference_telemetry USING btree (run_id);

CREATE INDEX inference_telemetry_trace_id_idx ON public.inference_telemetry USING btree (trace_id);

CREATE INDEX mission_checkpoints_run_idx ON public.mission_checkpoints USING btree (run_id);

CREATE UNIQUE INDEX mission_checkpoints_run_stage_checkpoint_uidx ON public.mission_checkpoints USING btree (run_id, stage_index, checkpoint_key);

CREATE INDEX mission_commits_created_at_idx ON public.mission_commits USING btree (created_at);

CREATE UNIQUE INDEX mission_commits_run_uidx ON public.mission_commits USING btree (run_id);

CREATE UNIQUE INDEX mission_events_run_event_idx_uidx ON public.mission_events USING btree (run_id, event_index);

CREATE INDEX mission_events_run_event_type_idx ON public.mission_events USING btree (run_id, event_type);

CREATE UNIQUE INDEX mission_reconsider_sets_mission_candidate_uidx ON public.mission_reconsider_sets USING btree (mission_id, candidate_id);

CREATE INDEX mission_run_tags_tag_idx ON public.mission_run_tags USING btree (tag);

CREATE UNIQUE INDEX mission_runs_active_subject_wip_one_uidx ON public.mission_runs USING btree (template_key, goal) WHERE ((status = ANY (ARRAY['pending'::text, 'running'::text, 'suspended'::text])) AND (goal IS NOT NULL));

CREATE INDEX mission_runs_status_idx ON public.mission_runs USING btree (status);

CREATE UNIQUE INDEX mission_runs_template_idempotency_uidx ON public.mission_runs USING btree (template_key, idempotency_key);

CREATE INDEX mission_runs_template_key_idx ON public.mission_runs USING btree (template_key);

CREATE INDEX mission_runs_trace_id_idx ON public.mission_runs USING btree (trace_id);

CREATE UNIQUE INDEX mission_stage_runs_run_stage_attempt_uidx ON public.mission_stage_runs USING btree (run_id, stage_index, attempt);

CREATE INDEX mission_stage_runs_run_stage_idx ON public.mission_stage_runs USING btree (run_id, stage_index);

CREATE INDEX mission_steering_run_idx ON public.mission_steering USING btree (run_id);

CREATE UNIQUE INDEX mission_steering_run_request_key_uidx ON public.mission_steering USING btree (run_id, request_key);

CREATE INDEX mission_template_versions_template_key_idx ON public.mission_template_versions USING btree (template_key);

CREATE UNIQUE INDEX mission_template_versions_template_version_uidx ON public.mission_template_versions USING btree (template_key, version);

CREATE INDEX mission_templates_latest_registered_at_idx ON public.mission_templates USING btree (latest_registered_at);

CREATE INDEX mission_verdict_rejections_run_idx ON public.mission_verdict_rejections USING btree (run_id);

CREATE UNIQUE INDEX mission_verdict_rejections_run_request_key_uidx ON public.mission_verdict_rejections USING btree (run_id, request_key);

CREATE INDEX mission_verdicts_run_idx ON public.mission_verdicts USING btree (run_id);

CREATE UNIQUE INDEX mission_verdicts_run_request_key_uidx ON public.mission_verdicts USING btree (run_id, request_key);

CREATE INDEX passages_document_id_idx ON public.passages USING btree (document_id);

CREATE INDEX passages_embedding_hnsw ON public.passages USING hnsw (embedding public.vector_cosine_ops);

CREATE INDEX passages_legacy_convex_id_idx ON public.passages USING btree (legacy_convex_id);

CREATE INDEX passages_search_vector_gin ON public.passages USING gin (search_vector);

CREATE INDEX passages_source_id_idx ON public.passages USING btree (source_id);

CREATE INDEX relations_current_idx ON public.relations USING btree (relation_type, subject_id, object_id) WHERE (tx_to IS NULL);

CREATE INDEX relations_legacy_convex_id_idx ON public.relations USING btree (legacy_convex_id);

CREATE INDEX research_findings_embedding_hnsw ON public.research_findings USING hnsw (embedding public.vector_cosine_ops);

CREATE INDEX research_findings_legacy_convex_id_idx ON public.research_findings USING btree (legacy_convex_id);

CREATE INDEX research_findings_search_vector_gin ON public.research_findings USING gin (search_vector);

CREATE INDEX research_findings_session_id_idx ON public.research_findings USING btree (session_id);

CREATE INDEX research_iterations_embedding_hnsw ON public.research_iterations USING hnsw (embedding public.vector_cosine_ops);

CREATE INDEX research_iterations_legacy_convex_id_idx ON public.research_iterations USING btree (legacy_convex_id);

CREATE INDEX research_iterations_session_id_idx ON public.research_iterations USING btree (session_id);

CREATE UNIQUE INDEX research_iterations_session_iteration_uidx ON public.research_iterations USING btree (session_id, iteration_number);

CREATE UNIQUE INDEX research_sessions_idempotency_key_uidx ON public.research_sessions USING btree (idempotency_key) WHERE (idempotency_key IS NOT NULL);

CREATE INDEX research_sessions_legacy_convex_id_idx ON public.research_sessions USING btree (legacy_convex_id);

CREATE INDEX research_web_calls_session_id_idx ON public.research_web_calls USING btree (session_id);

CREATE INDEX research_web_calls_url_idx ON public.research_web_calls USING btree (url);

CREATE UNIQUE INDEX sources_content_hash_uidx ON public.sources USING btree (content_hash);

CREATE INDEX sources_document_id_idx ON public.sources USING btree (document_id);

CREATE INDEX sources_legacy_convex_id_idx ON public.sources USING btree (legacy_convex_id);

CREATE INDEX sources_search_vector_gin ON public.sources USING gin (search_vector);

-- ── primary + foreign keys ────────────────────────────────────────────────────
ALTER TABLE ONLY public.citations
    ADD CONSTRAINT citations_deep_research_session_id_fkey FOREIGN KEY (deep_research_session_id) REFERENCES public.research_sessions(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.citations
    ADD CONSTRAINT citations_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.research_sessions(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.fulcrum_cycle_bindings
    ADD CONSTRAINT fulcrum_cycle_bindings_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.mission_runs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mission_checkpoints
    ADD CONSTRAINT mission_checkpoints_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.mission_runs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mission_checkpoints
    ADD CONSTRAINT mission_checkpoints_stage_run_id_fkey FOREIGN KEY (stage_run_id) REFERENCES public.mission_stage_runs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mission_commits
    ADD CONSTRAINT mission_commits_checkpoint_id_fkey FOREIGN KEY (checkpoint_id) REFERENCES public.mission_checkpoints(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.mission_commits
    ADD CONSTRAINT mission_commits_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.mission_runs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mission_events
    ADD CONSTRAINT mission_events_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.mission_runs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mission_run_tags
    ADD CONSTRAINT mission_run_tags_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.mission_runs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mission_stage_runs
    ADD CONSTRAINT mission_stage_runs_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.mission_runs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mission_steering
    ADD CONSTRAINT mission_steering_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.mission_runs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mission_template_versions
    ADD CONSTRAINT mission_template_versions_template_key_fkey FOREIGN KEY (template_key) REFERENCES public.mission_templates(template_key) ON DELETE CASCADE;

ALTER TABLE ONLY public.mission_verdict_rejections
    ADD CONSTRAINT mission_verdict_rejections_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.mission_runs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mission_verdicts
    ADD CONSTRAINT mission_verdicts_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.mission_runs(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.passages
    ADD CONSTRAINT passages_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.sources(id);

ALTER TABLE ONLY public.research_findings
    ADD CONSTRAINT research_findings_iteration_id_fkey FOREIGN KEY (iteration_id) REFERENCES public.research_iterations(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.research_findings
    ADD CONSTRAINT research_findings_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.research_sessions(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.research_iterations
    ADD CONSTRAINT research_iterations_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.research_sessions(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.research_web_calls
    ADD CONSTRAINT research_web_calls_iteration_id_fkey FOREIGN KEY (iteration_id) REFERENCES public.research_iterations(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.research_web_calls
    ADD CONSTRAINT research_web_calls_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.research_sessions(id) ON DELETE RESTRICT;

-- ── functions ─────────────────────────────────────────────────────────────────
CREATE FUNCTION public.belief_as_of(p_claim_id text, p_as_of timestamp with time zone) RETURNS SETOF public.beliefs
    LANGUAGE sql STABLE
    AS $$
  SELECT b.*
  FROM beliefs b
  WHERE b.claim_id = p_claim_id
    AND b.tx_from <= p_as_of
    AND (b.tx_to IS NULL OR b.tx_to > p_as_of)
    AND (b.valid_from IS NULL OR b.valid_from <= p_as_of)
    AND (b.valid_to IS NULL OR b.valid_to > p_as_of)
  ORDER BY b.tx_from DESC
  LIMIT 1;
$$;

CREATE FUNCTION public.belief_net_support(p_claim_id text, p_as_of timestamp with time zone) RETURNS integer
    LANGUAGE sql STABLE
    AS $$
  SELECT COALESCE(SUM(
    CASE r.relation_type
      WHEN 'supports' THEN 1
      WHEN 'contradicts' THEN -1
      ELSE 0
    END
  ), 0)::integer
  FROM relations r
  WHERE r.object_id = p_claim_id
    AND r.relation_type IN ('supports', 'contradicts')
    AND r.tx_to IS NULL
    AND r.valid_from IS NOT NULL
    AND r.valid_from <= p_as_of
    AND (r.valid_to IS NULL OR r.valid_to > p_as_of);
$$;

CREATE FUNCTION public.enforce_append_only() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  allow_reset text;
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    allow_reset := current_setting('fulcrum.allow_ledger_reset', true);
    IF allow_reset = 'on' THEN
      RETURN NULL;
    END IF;
  END IF;
  RAISE EXCEPTION 'TABLE_APPEND_ONLY: % is append-only (INSERT-only Fulcrum ledger table)', TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END;
$$;

CREATE FUNCTION public.enforce_mission_human_gate() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE v_citation text := NULLIF(btrim(COALESCE(NEW.payload_json->>'citation', '')), '');
BEGIN
  IF NEW.verdict = 'kill' AND (v_citation IS NULL OR NOT EXISTS (SELECT 1 FROM public.beliefs AS belief WHERE belief.id::text = v_citation AND belief.tx_to IS NULL)) THEN
    IF current_setting('holocron.test_human_gate_crash_boundary', true) = 'after_violation_before_rollback' THEN PERFORM pg_sleep(30); END IF;
    RAISE EXCEPTION 'UNCITED_KILL_REJECTED: kill verdict requires a current belief citation' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.verdict = 'advance' AND NEW.payload_json->>'targetStatus' = 'validated' AND NOT EXISTS (SELECT 1 FROM public.mission_stage_runs AS stage_run WHERE stage_run.run_id = NEW.run_id AND stage_run.stage_kind = 'research.plan@1' AND stage_run.status = 'committed') THEN
    RAISE EXCEPTION 'PROBE_REQUIRED_FOR_VALIDATED: validated advance requires a committed research.plan@1 probe' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.enforce_source_evidence_frozen() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM claims c
    WHERE c.status = 'admitted'
      AND (
        c.source_id = OLD.id::text
        OR EXISTS (
          SELECT 1
          FROM claim_evidence_bindings b
          WHERE b.source_id = OLD.id::text
            AND b.claim_id = c.id::text
        )
      )
  ) THEN
    RAISE EXCEPTION 'SOURCE_EVIDENCE_FROZEN: source % is bound to an admitted claim and cannot be rewritten', OLD.id
      USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.revise_belief(p_belief_id uuid, p_actor text, p_run_id text, p_idempotency_key text, p_new_statement text, p_new_confidence double precision, p_valid_from timestamp with time zone, p_valid_to timestamp with time zone) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_pred RECORD;
  v_existing_id uuid;
  v_new_id uuid;
  v_now timestamptz := clock_timestamp();
  v_close_count int;
BEGIN
  IF p_belief_id IS NULL THEN
    RAISE EXCEPTION 'REVISE_INVALID: p_belief_id is required'
      USING ERRCODE = '22023';
  END IF;
  IF p_new_statement IS NULL OR length(btrim(p_new_statement)) = 0 THEN
    RAISE EXCEPTION 'REVISE_INVALID: p_new_statement is required'
      USING ERRCODE = '22023';
  END IF;

  -- Fast-path idempotent replay (no lock needed if key already committed).
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM beliefs
    WHERE idempotency_key = p_idempotency_key
    LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      RETURN v_existing_id;
    END IF;
  END IF;

  -- Lock predecessor row for the duration of this transaction.
  SELECT id, claim_id, statement, confidence, supersedes_id,
         valid_from, valid_to, tx_from, tx_to, actor, run_id, idempotency_key
    INTO v_pred
  FROM beliefs
  WHERE id = p_belief_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REVISE_NOT_FOUND: belief % does not exist', p_belief_id
      USING ERRCODE = 'P0002';
  END IF;

  -- Re-check idempotency after lock (concurrent same-key race).
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM beliefs
    WHERE idempotency_key = p_idempotency_key
    LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      RETURN v_existing_id;
    END IF;
  END IF;

  IF v_pred.tx_to IS NOT NULL THEN
    RAISE EXCEPTION
      'REVISE_STALE_CONCURRENT: belief % is already closed (tx_to set)',
      p_belief_id
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE beliefs
  SET tx_to = v_now
  WHERE id = p_belief_id
    AND tx_to IS NULL;
  GET DIAGNOSTICS v_close_count = ROW_COUNT;

  IF v_close_count <> 1 THEN
    RAISE EXCEPTION
      'REVISE_STALE_CONCURRENT: belief % closed concurrently',
      p_belief_id
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO beliefs (
    claim_id,
    statement,
    confidence,
    supersedes_id,
    valid_from,
    valid_to,
    tx_from,
    tx_to,
    actor,
    run_id,
    idempotency_key
  ) VALUES (
    v_pred.claim_id,
    p_new_statement,
    p_new_confidence,
    p_belief_id::text,
    COALESCE(p_valid_from, v_now),
    p_valid_to,
    v_now,
    NULL,
    p_actor,
    p_run_id,
    p_idempotency_key
  )
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$;

CREATE FUNCTION public.seed_open_belief(p_claim_id text, p_statement text, p_confidence double precision DEFAULT NULL::double precision, p_actor text DEFAULT NULL::text, p_run_id text DEFAULT NULL::text, p_valid_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_valid_to timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_new_id uuid;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF p_claim_id IS NULL OR length(btrim(p_claim_id)) = 0 THEN
    RAISE EXCEPTION 'SEED_INVALID: p_claim_id is required'
      USING ERRCODE = '22023';
  END IF;
  IF p_statement IS NULL OR length(btrim(p_statement)) = 0 THEN
    RAISE EXCEPTION 'SEED_INVALID: p_statement is required'
      USING ERRCODE = '22023';
  END IF;

  -- Authenticity: open rows only. tx_to is forced NULL (no closed-history path).
  INSERT INTO beliefs (
    claim_id,
    statement,
    confidence,
    supersedes_id,
    valid_from,
    valid_to,
    tx_from,
    tx_to,
    actor,
    run_id,
    idempotency_key
  ) VALUES (
    p_claim_id,
    p_statement,
    p_confidence,
    NULL,
    p_valid_from,
    p_valid_to,
    v_now,
    NULL,
    p_actor,
    p_run_id,
    NULL
  )
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$;

-- ── triggers ──────────────────────────────────────────────────────────────────
CREATE TRIGGER belief_scores_append_only_guard BEFORE DELETE OR UPDATE ON public.belief_scores FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER belief_scores_append_only_truncate_guard BEFORE TRUNCATE ON public.belief_scores FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER claim_evidence_bindings_append_only_guard BEFORE DELETE OR UPDATE ON public.claim_evidence_bindings FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER claim_evidence_bindings_append_only_truncate_guard BEFORE TRUNCATE ON public.claim_evidence_bindings FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER domain_tier_versions_append_only_guard BEFORE DELETE OR UPDATE ON public.domain_tier_versions FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER domain_tier_versions_append_only_truncate_guard BEFORE TRUNCATE ON public.domain_tier_versions FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER domain_tiers_append_only_guard BEFORE DELETE OR UPDATE ON public.domain_tiers FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER domain_tiers_append_only_truncate_guard BEFORE TRUNCATE ON public.domain_tiers FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER fulcrum_binding_attempts_append_only_guard BEFORE DELETE OR UPDATE ON public.fulcrum_binding_attempts FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER fulcrum_binding_captures_append_only_guard BEFORE DELETE OR UPDATE ON public.fulcrum_binding_captures FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER fulcrum_binding_invocations_append_only_guard BEFORE DELETE OR UPDATE ON public.fulcrum_binding_invocations FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER fulcrum_binding_packs_append_only_guard BEFORE DELETE OR UPDATE ON public.fulcrum_binding_packs FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER fulcrum_cycle_bindings_append_only_guard BEFORE DELETE OR UPDATE ON public.fulcrum_cycle_bindings FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER fulcrum_kill_questions_append_only_guard BEFORE DELETE OR UPDATE ON public.fulcrum_kill_questions FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER mission_verdicts_human_gate_before_insert BEFORE INSERT ON public.mission_verdicts FOR EACH ROW EXECUTE FUNCTION public.enforce_mission_human_gate();

CREATE TRIGGER probes_append_only_guard BEFORE DELETE OR UPDATE ON public.probes FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER probes_append_only_truncate_guard BEFORE TRUNCATE ON public.probes FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER sources_evidence_frozen_guard BEFORE DELETE OR UPDATE ON public.sources FOR EACH ROW EXECUTE FUNCTION public.enforce_source_evidence_frozen();

CREATE TRIGGER touches_append_only_guard BEFORE DELETE OR UPDATE ON public.touches FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER touches_append_only_truncate_guard BEFORE TRUNCATE ON public.touches FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER weight_components_append_only_guard BEFORE DELETE OR UPDATE ON public.weight_components FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER weight_components_append_only_truncate_guard BEFORE TRUNCATE ON public.weight_components FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER weight_versions_append_only_guard BEFORE DELETE OR UPDATE ON public.weight_versions FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();

CREATE TRIGGER weight_versions_append_only_truncate_guard BEFORE TRUNCATE ON public.weight_versions FOR EACH STATEMENT EXECUTE FUNCTION public.enforce_append_only();
