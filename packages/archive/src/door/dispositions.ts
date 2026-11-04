/**
 * TOOL-001 — the frozen table of pre-split names that no longer run at the door.
 *
 * After the split the archive door serves the catalog, and nothing else ran: a
 * pre-split name it no longer has answered `MCP error -32602: Tool <name> not
 * found`, the bare unknown-tool error UC-RETR-02 forbids. This module is the one
 * place that names every dead pre-split name, what it used to belong to, and the
 * answer the door owes a caller who still holds it.
 *
 * One row per name, and three kinds of row:
 *
 * - `retired` and listed — a workload the split retired. It stays in
 *   `tools/list` because a client that checks the list before calling never
 *   reaches the door at all; an unlisted name reads as a bare unknown tool.
 * - `retired` and not listed — one of the six pre-split aliases. It answers by
 *   name through `server.registerTool`, and it stays out of the list exactly as
 *   it was on the device, so a list-reader never sees a retired alias.
 * - `moved` — the two research names whose work is `hybrid_search` now. The
 *   answer says where it went, because "retired" would be a lie about a tool the
 *   archive still does.
 *
 * What a row never carries is an input schema, a scope, or a handler. A dead
 * name reads no document, passage or research row and writes nothing, so its
 * answer needs no scope and no database. `endpoint.ts` registers each row with
 * the SDK's public `registerTool` and the row's own answer, and the public
 * `tools/list` handler appends the listed rows to the catalog's definitions.
 *
 * The words are part of the contract, not a courtesy:
 *
 * - a `TOOL_RETIRED` message states the tool's own name, its workload and the
 *   words `will not return`, and never the words `not found`;
 * - a retired action reads `Remove <name> from your workflow; nothing replaces
 *   it.`;
 * - both moved answers name `hybrid_search`, and `get_research_session` says a
 *   pre-split session id cannot be looked up here, because the archive never
 *   held one. Its action names `hybrid_search`, the word `topic` and
 *   `deep_research_result`, and it never tells a caller to pass the old id on.
 */
import { type DoorRefusal, refusal } from './errors';

/** The one code a retired name answers with. */
export const TOOL_RETIRED = 'TOOL_RETIRED';

/** The one code a moved name answers with. */
export const TOOL_MOVED = 'TOOL_MOVED';

/**
 * The `inputSchema` a dead name is listed with.
 *
 * A dead name has no input: its handler reads nothing, so the SDK must not
 * validate a caller's arguments before the row's own answer is reached — a call
 * with missing arguments would otherwise answer `Input validation error` instead
 * of the stated one. The row registers with no `inputSchema` for that reason, and
 * the public list states the empty object shape.
 */
export const DEAD_NAME_INPUT_SCHEMA = { type: 'object' } as const;

/** A workload the split retired: one dead name and the work it used to belong to. */
export type RetiredDisposition = {
  readonly name: string;
  readonly kind: 'retired';
  /** The workload that names this retirement, from 04-api-design.md. */
  readonly workload: string;
  /** True when the name is a pre-split tool; false when it is a pre-split alias. */
  readonly listed: boolean;
  /** The one sentence `tools/list` carries for a listed row. */
  readonly description: string;
  readonly answer: DoorRefusal;
};

/** A name whose work still runs under another name. */
export type MovedDisposition = {
  readonly name: string;
  readonly kind: 'moved';
  /** The name the tool moved to. */
  readonly destination: string;
  readonly listed: boolean;
  readonly description: string;
  readonly answer: DoorRefusal;
};

/** One row of the table: a name the door answers without running anything. */
export type Disposition = RetiredDisposition | MovedDisposition;

/**
 * The retirement answer every retired name and alias shares in shape.
 *
 * The three facts a caller needs are in it: which name will not return, which
 * workload it belonged to, and what to do instead — remove it, because nothing
 * replaced it. The words `not found` appear nowhere: a retired name is not
 * missing, it is answered.
 */
function retiredAnswer(name: string, workload: string): DoorRefusal {
  return refusal(
    TOOL_RETIRED,
    `${name} will not return at the archive door: it belonged to the ${workload} workload, which the split retired.`,
    `Remove ${name} from your workflow; nothing replaces it.`
  );
}

/** The description a listed retired row carries: the prefix is the marker. */
function retiredDescription(name: string, workload: string): string {
  return `[RETIRED — ${workload}] ${name} will not return at the archive door; the ${workload} workload is not part of the split.`;
}

/** The description a listed moved row carries: the prefix is the marker. */
function movedDescription(name: string, destination: string): string {
  return `[MOVED] ${name} moved to ${destination}; call ${destination} instead.`;
}

/** One retired pre-split tool: listed, and answered with its workload's refusal. */
function retiredRow(name: string, workload: string): RetiredDisposition {
  return Object.freeze({
    name,
    kind: 'retired',
    workload,
    listed: true,
    description: retiredDescription(name, workload),
    answer: Object.freeze(retiredAnswer(name, workload)),
  });
}

/**
 * One retired pre-split alias: answered by name, never listed.
 *
 * The alias carries the same workload as the tool it stood for, so its answer
 * says what it belonged to as plainly as the tool's own row does.
 */
function aliasRow(name: string, workload: string): RetiredDisposition {
  return Object.freeze({
    name,
    kind: 'retired',
    workload,
    listed: false,
    description: retiredDescription(name, workload),
    answer: Object.freeze(retiredAnswer(name, workload)),
  });
}

/**
 * One moved tool: listed, with the answer that names where it went.
 *
 * The message and action are written per row rather than shared, because the two
 * moved tools need different sentences: one carries a query, the other a session
 * id the archive can never resolve.
 */
function movedRow(
  name: string,
  destination: string,
  message: string,
  action: string
): MovedDisposition {
  return Object.freeze({
    name,
    kind: 'moved',
    destination,
    listed: true,
    description: movedDescription(name, destination),
    answer: Object.freeze(refusal(TOOL_MOVED, message, action)),
  });
}

/** The one place a moved name is spelled. */
const HYBRID_SEARCH = 'hybrid_search';

/**
 * The table.
 *
 * 42 rows: 2 moved, 34 retired pre-split tools, 6 retired pre-split aliases.
 * 36 are listed in `tools/list` and 6 are not. The order groups each workload's
 * names together, with its aliases beside it, so a reader can check a workload
 * against 04-api-design.md without scanning the whole file.
 */
const rows: readonly Disposition[] = [
  // ── subscriptions ──────────────────────────────────────────────────────
  retiredRow('add_subscription', 'subscriptions'),
  retiredRow('remove_subscription', 'subscriptions'),
  retiredRow('list_subscriptions', 'subscriptions'),
  retiredRow('check_subscriptions', 'subscriptions'),
  retiredRow('get_subscription_content', 'subscriptions'),
  retiredRow('set_subscription_filter', 'subscriptions'),
  retiredRow('get_subscription_filters', 'subscriptions'),
  aliasRow('subscribe', 'subscriptions'),
  aliasRow('unsubscribe', 'subscriptions'),

  // ── toolbelt ───────────────────────────────────────────────────────────
  retiredRow('store_tool', 'toolbelt'),
  retiredRow('search_tools', 'toolbelt'),
  retiredRow('get_tool', 'toolbelt'),
  retiredRow('list_tools', 'toolbelt'),
  retiredRow('update_tool', 'toolbelt'),
  retiredRow('remove_tool', 'toolbelt'),
  aliasRow('create_plan', 'toolbelt'),

  // ── shop ───────────────────────────────────────────────────────────────
  retiredRow('shop_products', 'shop'),
  retiredRow('get_shop_session', 'shop'),
  retiredRow('get_shop_listings', 'shop'),
  aliasRow('shop_search', 'shop'),

  // ── what's new ─────────────────────────────────────────────────────────
  retiredRow('get_whats_new_report', "what's new"),
  retiredRow('list_whats_new_reports', "what's new"),
  aliasRow('whats_new', "what's new"),

  // ── assimilation ───────────────────────────────────────────────────────
  retiredRow('start_assimilation', 'assimilation'),
  retiredRow('approve_assimilation_plan', 'assimilation'),
  retiredRow('reject_assimilation_plan', 'assimilation'),
  retiredRow('get_assimilation_status', 'assimilation'),
  retiredRow('cancel_assimilation', 'assimilation'),
  retiredRow('steer_assimilation', 'assimilation'),
  aliasRow('assimilate', 'assimilation'),

  // ── audio transcripts (owner ruling, 2026-11-02) ───────────────────────
  retiredRow('assimilate_creator', 'audio transcripts'),
  retiredRow('get_creator_transcripts', 'audio transcripts'),
  retiredRow('regenerate_transcript', 'audio transcripts'),

  // ── improvements ───────────────────────────────────────────────────────
  retiredRow('search_improvements', 'improvements'),
  retiredRow('get_improvement', 'improvements'),
  retiredRow('list_improvements', 'improvements'),
  retiredRow('add_improvement', 'improvements'),
  retiredRow('close_improvement', 'improvements'),
  retiredRow('set_improvement_status', 'improvements'),

  // ── recommendations (the camelCase spelling the device answered) ───────
  retiredRow('findRecommendations', 'recommendations'),

  // ── moved: the work runs on, under hybrid_search ───────────────────────
  movedRow(
    'search_research',
    HYBRID_SEARCH,
    'search_research moved to hybrid_search: the archive door answers the pre-split name only to say where it went.',
    `Call ${HYBRID_SEARCH} with the same query.`
  ),
  movedRow(
    'get_research_session',
    HYBRID_SEARCH,
    'get_research_session moved to hybrid_search: a pre-split session id cannot be looked up here.',
    `Search ${HYBRID_SEARCH} by topic instead, then read the finished report with deep_research_result.`
  ),
];

/** The frozen table: one row per dead pre-split name, and no second source. */
export const dispositions: readonly Disposition[] = Object.freeze(rows);
