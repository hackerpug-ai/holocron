---
stability: PRODUCT_CONTEXT
last_validated: 2026-11-02
prd_version: 2.0.0
---

# Roles

| Role | Kind | Description |
|------|------|-------------|
| Operator | human | The owner and only person who ever signs in. After the split he runs two products: the cloud archive and the local research hive. Expert, keyboard-first; works through a terminal agent most of the day. Reads the archive on a phone browser after the app freeze. |
| Named recipient | human | A specific person the operator sent one share link to. Never signs in. May reopen the same link days later, sometimes after withdrawal. Does not know or care where the archive is hosted. |
| Cold stranger | human | Got the link second-hand, no context, mild suspicion. Sees the preview card first, often in a phone browser. One confusing screen away from closing the tab. |
| Terminal agent | machine | A coding agent in the operator's terminal using the archive over the agent door (MCP). Searches before doing new work, saves documents, shares them, and — after the split — leaves research requests at the same door. Its output and errors are read by a human. |
| Fulcrum, the research hive | machine | The local-inference research product on the owner's inference machines, hosted on `inference1`. Claims research requests from the archive, runs them on the local fleet, and pushes finished documents back as just another authorized client. Has never run in production yet. |
| Web client backend | machine | The server side of the web client on Cloudflare. After the split it reaches the archive through an in-account service binding instead of the device tunnel; its client-visible surface does not change. |
| Operator CLI | machine | The operator's command-line surface (`holo`): client-key management (list/issue/revoke), hive live status, and the migration runner. |
| ~~Mobile app~~ | machine | Deprecated. Its sync service and key are decommissioned; no app update and no in-app retirement message. It is a retirement work item, not a client. |

---

_Templated from the staged personas proposals (`product-manager.personas.json`,
`frontend-designer.personas.json`)._
