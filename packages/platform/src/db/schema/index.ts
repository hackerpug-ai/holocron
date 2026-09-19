/**
 * Domain schema barrel — all ~55 tables across groups.
 */

export * from './analysis';
export * from './chat';
export * from './cutover';
export * from './documents';
export * from './etl';
export * from './evals';
export * from './evidence';
export * from './fulcrum';
export * from './fulcrum-bindings';
export * from './inference';
export * from './media';
export * from './mission';
export * from './observability';
export * from './others';
export * from './outbox';
export * from './queue';
export * from './research';
export * from './subscriptions';
export * from './zero-pub';

import * as analysis from './analysis';
import * as chat from './chat';
import * as cutover from './cutover';
import * as documents from './documents';
import * as etl from './etl';
import * as evals from './evals';
import * as evidence from './evidence';
import * as fulcrum from './fulcrum';
import * as fulcrumBindings from './fulcrum-bindings';
import * as inference from './inference';
import * as media from './media';
import * as mission from './mission';
import * as observability from './observability';
import * as others from './others';
import * as outbox from './outbox';
import * as queue from './queue';
import * as research from './research';
import * as subscriptions from './subscriptions';

/** Flat schema object for drizzle() client. */
export const schema = {
  ...chat,
  ...documents,
  ...etl,
  ...research,
  ...analysis,
  ...subscriptions,
  ...media,
  ...mission,
  ...evidence,
  ...fulcrum,
  ...fulcrumBindings,
  ...others,
  ...outbox,
  ...queue,
  ...inference,
  ...evals,
  ...cutover,
  ...observability,
};

/** Ordered list of expected physical table names (≥55). */
export const DOMAIN_TABLE_NAMES = [
  // chat (6)
  'conversations',
  'chat_messages',
  'tool_calls',
  'agent_plans',
  'agent_plan_steps',
  'agent_telemetry',
  // documents (4)
  'documents',
  'document_assets',
  'imports',
  'citations',
  // research trio (3) + server-internal web-call audit (not a 4th trio member)
  'research_sessions',
  'research_iterations',
  'research_findings',
  'research_web_calls',
  // analysis (3)
  'analysis_sessions',
  'analysis_items',
  'analysis_evidence',
  // subscriptions (7)
  'creator_profiles',
  'subscription_sources',
  'subscription_content',
  'subscription_filters',
  'subscription_links',
  'feed_items',
  'feed_sessions',
  // media (7)
  'file_objects',
  'audio_jobs',
  'audio_segments',
  'video_transcripts',
  'transcript_jobs',
  'audio_transcripts',
  'audio_transcript_jobs',
  // evidence (6)
  'sources',
  'passages',
  'claims',
  'entities',
  'relations',
  'beliefs',
  // fulcrum ledger (11)
  'candidates',
  'belief_scores',
  'weight_versions',
  'weight_components',
  'domain_tier_versions',
  'domain_tiers',
  'touches',
  'probes',
  'claim_evidence_bindings',
  'mission_contract_generations',
  'mission_reconsider_sets',
  // fulcrum binding capture (5, FUL-PLAT-028)
  'fulcrum_binding_packs',
  'fulcrum_binding_captures',
  'fulcrum_binding_invocations',
  'fulcrum_binding_attempts',
  'fulcrum_kill_questions',
  // mission engine (10)
  'mission_templates',
  'mission_template_versions',
  'mission_runs',
  'mission_run_tags',
  'mission_stage_runs',
  'mission_checkpoints',
  'mission_commits',
  'mission_events',
  'mission_steering',
  'mission_verdicts',
  // others (22)
  'whats_new_reports',
  'whats_new_workflows',
  'toolbelt_tools',
  'shop_sessions',
  'shop_listings',
  'assimilation_metadata',
  'assimilation_sessions',
  'assimilation_iterations',
  'tasks',
  'execution_plans',
  'plan_approvals',
  'improvement_requests',
  'improvement_images',
  'voice_sessions',
  'voice_commands',
  'notifications',
  'user_preferences',
  'feed_settings',
  'app_settings',
  'rate_limit_tracking',
  'rate_limits',
  'convex_id_map',
  // observability (1)
  'service_events',
] as const;

export const ANALYSIS_TRIO = ['analysis_sessions', 'analysis_items', 'analysis_evidence'] as const;

export const RESEARCH_TRIO = [
  'research_sessions',
  'research_iterations',
  'research_findings',
] as const;

export const FORBIDDEN_SHELL_TABLES = [
  'revenue_validation_sessions',
  'competitive_analysis_sessions',
  'ai_roi_sessions',
  'flights_sessions',
  'deep_research_sessions',
  'deep_research_iterations',
  'revenue_validation_competitors',
  'revenue_validation_evidence',
  'competitive_analysis_competitors',
  'competitive_analysis_features',
  'ai_roi_opportunities',
  'ai_roi_evidence',
  'flights_routes',
  'flights_price_calendar',
] as const;
