-- AWM-001: holocron_app DML for the tables the scheduled jobs sweep.
-- jobs:run-all runs as holocron_app, but 12 of its 16 jobs had no rights here.
-- Each grant matches a statement in src/queue/jobs-handlers/. toolcall-timeout
-- and agent-plan-timeout swallow a refusal on their follow-up writes, so a missing
-- grant on conversations, chat_messages or agent_plan_steps leaves a chat busy.
-- No INSERT on tasks: task-timeout-worker's rolled-back probe insert reads a
-- refusal and a failed status check the same way.

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'holocron_app') THEN
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE tasks TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE conversations TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE audio_segments TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE audio_jobs TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE tool_calls TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE assimilation_sessions TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE agent_plans TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE agent_plan_steps TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE voice_sessions TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE subscription_sources TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE subscription_content TO holocron_app';
    EXECUTE 'GRANT SELECT, UPDATE ON TABLE audio_transcript_jobs TO holocron_app';
    EXECUTE 'GRANT SELECT, INSERT ON TABLE feed_items TO holocron_app';
    EXECUTE 'GRANT SELECT, INSERT ON TABLE notifications TO holocron_app';
    EXECUTE 'GRANT SELECT, INSERT ON TABLE audio_transcripts TO holocron_app';
    EXECUTE 'GRANT SELECT, DELETE ON TABLE agent_telemetry TO holocron_app';
    EXECUTE 'GRANT INSERT ON TABLE chat_messages TO holocron_app';
  END IF;
END
$grants$;
