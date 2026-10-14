# User service-split requirements

U-1: Holocron must be a completely separate Cloudflare service, with Fulcrum as a contributor.
U-2: The hive of local devices becomes Fulcrum, a separate research service.
U-3: Deep research is the single defined workflow; any other useful existing workflows should be identified and preserved rather than silently lost.
U-4: Holocron accepts requests from the web or MCP and triggers research work; the current PRD may implement this through an outbound Fulcrum claim loop.
U-5: From the consumer perspective, behavior and addresses remain stable while the device tunnel is replaced with a remote Worker.
U-6: Ideally rename the current holocron host to fulcrum, including the operational identities needed for continuity. This review must assess coverage, not perform a rename.
U-7: Identify other execution gaps in the PRD and all 17 roadmap sprints.

These are paraphrases of the current user request and take precedence over stale planning decisions where they conflict.

## Owner clarification during review

The owner selected: "Keep useful research; make deep research the standard workflow." Autonomous and scheduled useful research are retained. The review must not recommend request-only execution or eliminating useful existing research paths.
