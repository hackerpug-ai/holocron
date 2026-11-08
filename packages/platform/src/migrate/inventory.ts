/**
 * MOVE-001 — `holo migrate inventory`: before anything moves, what will move,
 * what stays behind on purpose and what is still unknown.
 *
 * The three sections are built from four things and nothing else:
 *
 * - `MOVING_TABLES` and `LEFT_ON_OLD_SYSTEM` from `bundle.ts` — the only
 *   statement of what moves and what is deliberately left behind, so this
 *   command, MOVE-005's export and MOVE-006's verdict can never disagree.
 * - `openSource().tableSizes()` — every public table's bytes, and an exact
 *   `count(*)` on the content tables.
 * - `checkBlobs()` — whether each file object's bytes were really found, so an
 *   object nobody can find is listed as unknown and never as moving.
 * - The source's own share tokens: `documents.share_token` is a live link when
 *   `is_public` is true, a private one when it is false. A withdrawn link leaves
 *   no token at all (`unshare_document` sets `share_token = NULL`), so a count of
 *   withdrawn links cannot be read anywhere and is never printed — it is listed
 *   under `What is still unknown` with that reason instead.
 *
 * Every table the source holds lands in exactly one bucket: a moving table, a
 * table `bundle.ts` leaves behind, one of the groups below, or — when nothing
 * here knows it — `What is still unknown`, named. A table is never dropped
 * silently and never invented: `readInventory` refuses its own output when a
 * table it printed is not in the source.
 *
 * Reads only. Every statement goes through MOVE-010's reader, which runs inside
 * `BEGIN TRANSACTION READ ONLY`, so Postgres itself refuses a write; the blob
 * check opens each place read-only; nothing here creates a directory, a row or a
 * file. The command's last line says so: `Nothing was changed.`
 */
import { existsSync } from 'node:fs';
import type { MigrateContext, MigrateSubcommand } from '../cli/commands/migrate.ts';
import { type BlobReport, checkBlobs, formatBytes } from './blobs.ts';
import { LEFT_ON_OLD_SYSTEM, MOVING_TABLES, type MovingTable } from './bundle.ts';
import { readSnapshotManifest, snapshotPaths } from './snapshot-layout.ts';
import {
  MIGRATE_EXIT,
  MigrateError,
  type MigrateSource,
  OLD_SYSTEM_SOURCE,
  openSource,
  QUEUE_BOOKKEEPING_TABLES,
  type TableSize,
} from './source.ts';

/** Which section a line prints under. */
export type InventoryBucket = 'will_move' | 'stays_behind' | 'unknown';

/** One printed line, with the numbers behind it. */
export type InventoryEntry = {
  /** The bucket this line belongs to. */
  readonly bucket: InventoryBucket;
  /** The plain-word label the line starts with. */
  readonly label: string;
  /** The whole line, as a person reads it (the printed indent is added at print). */
  readonly text: string;
  /** The source tables this line accounts for. */
  readonly tables: readonly string[];
  /** The count the line states, when one number is the point. */
  readonly rows: number | null;
  /** The bytes the line states, or null when bytes are not the point. */
  readonly bytes: number | null;
  /** Why this line sits in this bucket, or null for `What will move`. */
  readonly reason: string | null;
};

/** The whole read. */
export type Inventory = {
  /** The printed source line, after `source: `. */
  readonly source: string;
  /** When the source was read, ISO 8601 in UTC. */
  readonly readAt: string;
  readonly willMove: readonly InventoryEntry[];
  readonly staysBehind: readonly InventoryEntry[];
  readonly unknown: readonly InventoryEntry[];
};

/** `1,886` — the numbers a person reads. Plain integers go into `--json`. */
const COUNT = new Intl.NumberFormat('en-US');

/** How `holo migrate inventory` is spelled. */
export const INVENTORY_USAGE =
  'usage: holo migrate inventory [--source ssh://holocron|postgres://…|<snapshot dir>] [--blobs <dir>] [--json]';

/**
 * How each moving table prints: its plain-word label, its one-time gloss, and
 * the order a person reads them in.
 *
 * `Record<MovingTable, …>` is the point: a table added to `bundle.ts` without a
 * line here is a compile error, so no moving table can go unprinted.
 */
const MOVING_LINES: Readonly<
  Record<
    MovingTable,
    { readonly label: string; readonly gloss: string | null; readonly order: number }
  >
> = {
  documents: { label: 'documents', gloss: null, order: 0 },
  sources: { label: 'sources', gloss: 'where each document came from', order: 1 },
  passages: {
    label: 'passages',
    gloss: 'the searchable pieces each document is cut into',
    order: 2,
  },
  document_assets: {
    label: 'attachments',
    gloss: 'links from a document to one of its files',
    order: 3,
  },
  file_objects: { label: 'file objects', gloss: null, order: 4 },
};

/** The label `bundle.ts` gives a table left behind, or null when it names none. */
function leftBehindLabel(table: string): { label: string; reason: string } | null {
  for (const entry of LEFT_ON_OLD_SYSTEM) {
    if (entry.tables.includes(table)) return { label: entry.label, reason: entry.reason };
  }
  return null;
}

/** The word a left-behind table prints as, so no line reads `chat_messages`. */
const LEFT_BEHIND_WORDS: Readonly<Record<string, { readonly one: string; readonly many: string }>> =
  {
    conversations: { one: 'conversation', many: 'conversations' },
    chat_messages: { one: 'chat message', many: 'chat messages' },
    citations: { one: 'citation', many: 'citations' },
  };

/** One group of tables that stays behind on purpose, with the sentence why. */
type StaysGroup = {
  readonly label: string;
  readonly reason: string;
  readonly tables: readonly string[];
  /** Tables this group always names, even when they hold no rows. */
  readonly alwaysNamed?: readonly string[];
};

/**
 * Queue bookkeeping: the old system's own record of the background jobs it ran.
 *
 * The five tables are MOVE-010's `QUEUE_BOOKKEEPING_TABLES` — the same list the
 * size query skips an exact count on — plus the queue tables the old system grew
 * around them. Their bytes are the reason the old database is ~115 GB.
 */
const QUEUE_BOOKKEEPING: StaysGroup = {
  label: 'queue bookkeeping',
  reason: 'records of background jobs the old system ran; the new archive runs none of them',
  tables: [...QUEUE_BOOKKEEPING_TABLES, 'queue_backend_meta', 'queue_dlq', 'retry_queue'],
  alwaysNamed: QUEUE_BOOKKEEPING_TABLES,
};

/**
 * Retired workloads: features the old system ran that the new archive does not
 * carry (`11-technical-requirements/03-data-schema.md`: `subscription_*`,
 * `feed_*`, `whats_new_*`, `shop_*`, the audio and video features, `tasks`,
 * `imports`, `inference_telemetry`, `etl_stage`, `convex_id_map`, and the
 * improvements, creator-profile, voice, analysis and assimilation features).
 */
const RETIRED_WORKLOADS: StaysGroup = {
  label: 'retired workloads',
  reason: 'tables for features the new archive does not carry',
  tables: [
    'analysis_evidence',
    'analysis_items',
    'analysis_sessions',
    'assimilation_iterations',
    'assimilation_metadata',
    'assimilation_sessions',
    'audio_jobs',
    'audio_segments',
    'audio_transcript_jobs',
    'audio_transcripts',
    'convex_id_map',
    'creator_profiles',
    'etl_stage',
    'feed_items',
    'feed_sessions',
    'feed_settings',
    'imports',
    'improvement_images',
    'improvement_requests',
    'inference_telemetry',
    'shop_listings',
    'shop_sessions',
    'subscription_content',
    'subscription_filters',
    'subscription_links',
    'subscription_sources',
    'tasks',
    'toolbelt_tools',
    'transcript_jobs',
    'video_transcripts',
    'voice_commands',
    'voice_sessions',
    'whats_new_reports',
    'whats_new_workflows',
  ],
};

/**
 * The old system's own records: everything the old device and the running
 * platform keep for themselves — the research trail Fulcrum keeps home, the
 * evidence ledger, the mission engine, the hive's delivery tables, the Mastra
 * framework's own tables, telemetry, settings, rate limits and backups.
 *
 * None of them is content the archive carries, and none is copied by a snapshot;
 * the device keeps its database whole (00-planning-defaults.md).
 */
const OLD_SYSTEMS_OWN_RECORDS: StaysGroup = {
  label: 'the old system’s own records',
  reason:
    'its research trail, the evidence ledger, the mission engine and the framework’s own tables; the new archive has no table for any of them',
  tables: [
    'agent_plan_steps',
    'agent_plans',
    'agent_telemetry',
    'app_settings',
    'backup_heartbeat',
    'backup_wal_burst',
    'belief_scores',
    'beliefs',
    'budget_ceiling',
    'budget_ledger',
    'candidates',
    'chat_run_events',
    'chat_runs',
    'claim_evidence_bindings',
    'claims',
    'd08_09_sentinel',
    'data_plane_ponr',
    'degraded_mode',
    'domain_tier_versions',
    'domain_tiers',
    'drizzle_migrations',
    'entities',
    'etl_runs',
    'eval_scores',
    'execution_plans',
    'fulcrum_binding_attempts',
    'fulcrum_binding_captures',
    'fulcrum_binding_invocations',
    'fulcrum_binding_packs',
    'fulcrum_cycle_bindings',
    'fulcrum_kill_questions',
    'hive_artifacts',
    'hive_boots',
    'hive_delivery_outbox',
    'hive_runs',
    'hive_survivor_copy',
    'mastra_agent_versions',
    'mastra_agents',
    'mastra_ai_spans',
    'mastra_background_tasks',
    'mastra_channel_config',
    'mastra_channel_installations',
    'mastra_dataset_items',
    'mastra_dataset_versions',
    'mastra_datasets',
    'mastra_experiment_results',
    'mastra_experiments',
    'mastra_favorites',
    'mastra_mcp_client_versions',
    'mastra_mcp_clients',
    'mastra_mcp_server_versions',
    'mastra_mcp_servers',
    'mastra_messages',
    'mastra_notifications',
    'mastra_observational_memory',
    'mastra_prompt_block_versions',
    'mastra_prompt_blocks',
    'mastra_resources',
    'mastra_schedule_triggers',
    'mastra_schedules',
    'mastra_scorer_definition_versions',
    'mastra_scorer_definitions',
    'mastra_scorers',
    'mastra_skill_blobs',
    'mastra_skill_versions',
    'mastra_skills',
    'mastra_threads',
    'mastra_tool_provider_connections',
    'mastra_workflow_snapshot',
    'mastra_workspace_versions',
    'mastra_workspaces',
    'mission_checkpoints',
    'mission_commits',
    'mission_contract_generations',
    'mission_degraded_state',
    'mission_events',
    'mission_reconsider_sets',
    'mission_run_tags',
    'mission_runs',
    'mission_scheduler_limits',
    'mission_stage_runs',
    'mission_steering',
    'mission_template_versions',
    'mission_templates',
    'mission_verdict_rejections',
    'mission_verdicts',
    'notifications',
    'plan_approvals',
    'post_export_write_audit',
    'probes',
    'rate_limit_tracking',
    'rate_limits',
    'relations',
    'research_findings',
    'research_iterations',
    'research_sessions',
    'research_web_calls',
    'service_events',
    'tool_calls',
    'touches',
    'upload_intents',
    'user_preferences',
    'weight_components',
    'weight_versions',
  ],
};

/** The sentence `withdrawn share links` carries, the only place it is written. */
export const WITHDRAWN_LINKS_REASON =
  'the old system keeps no record of a link once it is withdrawn, so how many were withdrawn before today cannot be counted';

/** The `source:` line for a source, with no password and no whole token in it. */
export function sourceLine(source: MigrateSource, readAt: string, takenAt: string | null): string {
  if (source.form === 'snapshot') {
    const when = takenAt === null ? 'no manifest' : takenAt;
    return `snapshot ${source.spec} (taken ${when})`;
  }
  if (source.form === 'postgres') return `${postgresDisplay(source.spec)} (read ${readAt})`;
  return `${source.spec} (the old system, read ${readAt})`;
}

/** `postgres://<user>@<host>:<port>/<db>` — the password never prints. */
function postgresDisplay(spec: string): string {
  try {
    const url = new URL(spec);
    const user = url.username === '' ? '' : `${decodeURIComponent(url.username)}@`;
    return `postgres://${user}${url.host}${url.pathname}`;
  } catch {
    // An unparseable URL has no printable shape; the reader already opened it,
    // so say only that it is a postgres source rather than echo its bytes.
    return 'postgres://(the URL this run opened)';
  }
}

/** One table as the inventory reads it back. */
function sizeOf(sizes: Map<string, TableSize>, table: string): TableSize | null {
  return sizes.get(table) ?? null;
}

/** A byte total for a group of tables. */
function bytesOf(sizes: Map<string, TableSize>, tables: readonly string[]): number {
  return tables.reduce((total, table) => total + (sizeOf(sizes, table)?.bytes ?? 0), 0);
}

/** The rows a group of tables holds, by its own estimate or exact count. */
function rowsOf(sizes: Map<string, TableSize>, tables: readonly string[]): number {
  return tables.reduce((total, table) => total + (sizeOf(sizes, table)?.rowCount ?? 0), 0);
}

/**
 * One `What stays behind on purpose` line, or null when the source holds none of
 * the group's tables.
 *
 * The line names the tables that hold rows — plus the group's `alwaysNamed`
 * tables, because the queue bookkeeping is named even when its jobs have been
 * drained — and counts the empty remainder, so a person sees what is inside the
 * size without reading a hundred table names.
 */
function groupEntry(
  bucket: InventoryBucket,
  group: StaysGroup,
  sizes: Map<string, TableSize>
): InventoryEntry | null {
  const present = group.tables.filter((table) => sizeOf(sizes, table) !== null);
  if (present.length === 0) return null;

  const always = new Set(group.alwaysNamed ?? []);
  const named = present.filter(
    (table) => always.has(table) || (sizeOf(sizes, table)?.rowCount ?? 0) > 0
  );
  const empty = present.length - named.length;
  const bytes = bytesOf(sizes, present);

  const inside =
    named.length === 0
      ? `${COUNT.format(present.length)} tables, none holding rows`
      : empty === 0
        ? named.join(', ')
        : `${named.join(', ')}, and ${COUNT.format(empty)} more that hold no rows`;

  return {
    bucket,
    label: group.label,
    text: `${group.label} ${formatBytes(bytes)} (${COUNT.format(bytes)} bytes) — ${group.reason} (${inside})`,
    tables: present,
    rows: rowsOf(sizes, present),
    bytes,
    reason: group.reason,
  };
}

/** One `What will move` line for a moving table. */
function movingEntry(
  table: MovingTable,
  sizes: Map<string, TableSize>,
  blobs: BlobReport
): InventoryEntry {
  const { label, gloss } = MOVING_LINES[table];
  const size = sizeOf(sizes, table);
  if (table === 'file_objects') {
    const total = blobs.fileObjects;
    const counted =
      total === 0
        ? `${label} 0`
        : `${label} ${COUNT.format(total)} — ${formatBytes(blobs.claimedBytes)} (${COUNT.format(blobs.claimedBytes)} bytes); bytes found for ${COUNT.format(blobs.found)} of ${COUNT.format(total)}`;
    return {
      bucket: 'will_move',
      label,
      text: counted,
      tables: [table],
      rows: total,
      bytes: blobs.claimedBytes,
      reason: null,
    };
  }
  const rows = size?.rowCount ?? 0;
  return {
    bucket: 'will_move',
    label,
    text: `${label} ${COUNT.format(rows)}${gloss === null ? '' : ` (${gloss})`}`,
    tables: [table],
    rows,
    bytes: size?.bytes ?? 0,
    reason: null,
  };
}

/** How many share links the source holds, and how many of them are live. */
type ShareTokens = { readonly total: number; readonly live: number };

/** `share tokens 72 (the public links in circulation; all 72 are live)`. */
function shareTokenEntry(tokens: ShareTokens): InventoryEntry {
  const { total, live } = tokens;
  const privateCount = total - live;
  const inside =
    total === 0
      ? 'the public links in circulation; there are none'
      : privateCount === 0
        ? `the public links in circulation; all ${COUNT.format(live)} are live`
        : `the public links in circulation; ${COUNT.format(live)} live, ${COUNT.format(privateCount)} private`;
  return {
    bucket: 'will_move',
    label: 'share tokens',
    text: `share tokens ${COUNT.format(total)} (${inside})`,
    tables: ['documents'],
    rows: total,
    bytes: null,
    reason: null,
  };
}

/** The lines a bucket prints: one per entry, or the one word `nothing`. */
function linesFor(entries: readonly InventoryEntry[]): string[] {
  if (entries.length === 0) return ['  nothing'];
  return entries.map((entry) => `  ${entry.text}`);
}

/**
 * Read the source and say what will move, what stays behind on purpose and what
 * is still unknown.
 *
 * Reads only: the rows come through the migration reader's read-only
 * transaction, and `checkBlobs` opens every place without writing.
 */
export async function readInventory(
  source: MigrateSource,
  options: { blobs?: string; takenAt?: string | null; readAt?: Date } = {}
): Promise<Inventory> {
  const readAt = (options.readAt ?? new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const sizes = new Map((await source.tableSizes()).map((size) => [size.table, size]));

  const blobOptions = options.blobs === undefined ? {} : { blobs: options.blobs };
  const blobs = await checkBlobs(source, blobOptions);
  const codes = await readShareTokens(source);

  // ── What will move: bundle.ts's list, in reading order ──────────────────
  const willMove: InventoryEntry[] = [...MOVING_TABLES]
    .sort((left, right) => MOVING_LINES[left].order - MOVING_LINES[right].order)
    .map((table) => movingEntry(table, sizes, blobs));
  willMove.push(shareTokenEntry(codes));

  // ── What stays behind on purpose ───────────────────────────────────────
  const staysBehind: InventoryEntry[] = [];
  for (const group of [QUEUE_BOOKKEEPING, RETIRED_WORKLOADS]) {
    const entry = groupEntry('stays_behind', group, sizes);
    if (entry !== null) staysBehind.push(entry);
  }
  const vectors = await countOldSearchVectors(source);
  staysBehind.push({
    bucket: 'stays_behind',
    label: 'old search vectors',
    text: `old search vectors ${COUNT.format(vectors)} — the new archive makes a fresh one for every passage, so none are copied`,
    tables: ['passages'],
    rows: vectors,
    bytes: null,
    reason: 'the new archive makes a fresh one for every passage, so none are copied',
  });
  for (const entry of LEFT_ON_OLD_SYSTEM) {
    const present = entry.tables.filter((table) => sizeOf(sizes, table) !== null);
    if (present.length === 0) continue;
    const counted = present
      .map((table) => {
        const rows = sizeOf(sizes, table)?.rowCount ?? 0;
        const words = LEFT_BEHIND_WORDS[table] ?? {
          one: table.replace(/_/g, ' '),
          many: table.replace(/_/g, ' '),
        };
        const word = rows === 1 ? words.one : words.many;
        // `citations 164 citations` says it twice: when the table's own word is
        // the entry's label, the number is all the line needs.
        return word === entry.label || words.many === entry.label
          ? COUNT.format(rows)
          : `${COUNT.format(rows)} ${word}`;
      })
      .join(', ');
    staysBehind.push({
      bucket: 'stays_behind',
      label: entry.label,
      text: `${entry.label} ${counted} — ${entry.reason}`,
      tables: present,
      rows: rowsOf(sizes, present),
      bytes: bytesOf(sizes, present),
      reason: entry.reason,
    });
  }
  const ownRecords = groupEntry('stays_behind', OLD_SYSTEMS_OWN_RECORDS, sizes);
  if (ownRecords !== null) staysBehind.push(ownRecords);

  // ── What is still unknown ──────────────────────────────────────────────
  const unknown: InventoryEntry[] = [
    {
      bucket: 'unknown',
      label: 'withdrawn share links',
      text: `withdrawn share links — ${WITHDRAWN_LINKS_REASON}`,
      tables: ['documents'],
      rows: null,
      bytes: null,
      reason: WITHDRAWN_LINKS_REASON,
    },
  ];
  const unattached = unattachedFileObjects(sizes, blobs);
  if (unattached > 0) {
    const total = blobs.fileObjects;
    const text =
      unattached === total
        ? `which document each of the ${COUNT.format(total)} file objects belongs to — the old system links none of them to a document (${COUNT.format(attachedFileObjects(sizes))} attachments)`
        : `which document ${COUNT.format(unattached)} of the ${COUNT.format(total)} file objects belong to — ${COUNT.format(unattached)} have no attachment row`;
    unknown.push({
      bucket: 'unknown',
      label: 'file objects with no document',
      text,
      tables: ['file_objects', 'document_assets'],
      rows: unattached,
      bytes: null,
      reason:
        'a file object with no attachment row cannot be traced to the document it was uploaded for',
    });
  }
  const searched = blobs.places.map((place) => place.label).join(', ') || '(no place named)';
  for (const object of blobs.objects) {
    const name = object.originalName === null ? '(unnamed)' : object.originalName;
    if (!object.found) {
      unknown.push({
        bucket: 'unknown',
        label: name,
        text: `${object.id} "${name}" — no bytes found in ${searched}`,
        tables: ['file_objects'],
        rows: null,
        bytes: null,
        reason: 'no bytes were found for this file object, so its bytes cannot be named as moving',
      });
      continue;
    }
    if (!object.matches) {
      unknown.push({
        bucket: 'unknown',
        label: name,
        text: `${object.id} "${name}" — the bytes found are not the ones the row names (its sha256 or size differs)`,
        tables: ['file_objects'],
        rows: null,
        bytes: null,
        reason: 'the bytes found do not match the row, so they cannot be named as moving',
      });
    }
  }
  const unclassified = [...sizes.values()]
    .filter((size) => !isClassified(size.table))
    .sort((left, right) => right.bytes - left.bytes);
  for (const size of unclassified) {
    unknown.push({
      bucket: 'unknown',
      label: `unclassified table (${size.table})`,
      text: `unclassified table (${size.table}) — nothing here says whether it moves, so it is listed rather than guessed at (${COUNT.format(size.rowCount)} rows, ${formatBytes(size.bytes)})`,
      tables: [size.table],
      rows: size.rowCount,
      bytes: size.bytes,
      reason: `nothing here says whether ${size.table} moves`,
    });
  }

  return {
    source: sourceLine(source, readAt, options.takenAt ?? null),
    readAt,
    willMove,
    staysBehind,
    unknown,
  };
}

/** True when some list in this module accounts for a table. */
function isClassified(table: string): boolean {
  if (MOVING_TABLES.includes(table as MovingTable)) return true;
  if (leftBehindLabel(table) !== null) return true;
  for (const group of [QUEUE_BOOKKEEPING, RETIRED_WORKLOADS, OLD_SYSTEMS_OWN_RECORDS]) {
    if (group.tables.includes(table)) return true;
  }
  return false;
}

/** How many of the source's file objects have an attachment row. */
function attachedFileObjects(sizes: Map<string, TableSize>): number {
  return sizeOf(sizes, 'document_assets')?.rowCount ?? 0;
}

/** How many file objects no document points at. */
function unattachedFileObjects(sizes: Map<string, TableSize>, blobs: BlobReport): number {
  const total = sizeOf(sizes, 'file_objects')?.rowCount ?? blobs.fileObjects;
  const attached = Math.min(attachedFileObjects(sizes), total);
  return Math.max(total - attached, 0);
}

/** The source's share links: the tokens it still holds, and how many are live. */
async function readShareTokens(source: MigrateSource): Promise<ShareTokens> {
  const rows = await source.query<{ total: number | string; live: number | string }>(
    `select count(*)::bigint as total,
            count(*) filter (where coalesce(is_public, false))::bigint as live
       from documents
      where share_token is not null`
  );
  return { total: Number(rows[0]?.total ?? 0), live: Number(rows[0]?.live ?? 0) };
}

/** How many passages still carry an old-system embedding. */
async function countOldSearchVectors(source: MigrateSource): Promise<number> {
  const rows = await source.query<{ n: number | string }>(
    'select count(*)::bigint as n from passages where embedding is not null'
  );
  return Number(rows[0]?.n ?? 0);
}

/** The human output, line by line: the source, three sections, the promise. */
export function inventoryLines(inventory: Inventory): string[] {
  return [
    `source: ${inventory.source}`,
    '',
    'What will move',
    ...linesFor(inventory.willMove),
    '',
    'What stays behind on purpose',
    ...linesFor(inventory.staysBehind),
    '',
    'What is still unknown',
    ...linesFor(inventory.unknown),
    '',
    'Nothing was changed.',
  ];
}

/** One entry as `--json` reads it: snake_case keys, plain integers. */
function entryJson(entry: InventoryEntry): Record<string, unknown> {
  return {
    label: entry.label,
    reason: entry.reason,
    rows: entry.rows,
    bytes: entry.bytes,
    tables: [...entry.tables],
  };
}

/** The `--json` document: the six snake_case keys of the task's boundary contract. */
export function inventoryJson(inventory: Inventory): Record<string, unknown> {
  return {
    source: inventory.source,
    read_at: inventory.readAt,
    will_move: inventory.willMove.map(entryJson),
    stays_behind: inventory.staysBehind.map(entryJson),
    unknown: inventory.unknown.map(entryJson),
    changed: false,
  };
}

/** Read `--source` and `--blobs`; anything else is a malformed request. */
function parseInventoryArgs(argv: readonly string[]): { source?: string; blobs?: string } {
  const parsed: { source?: string; blobs?: string } = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) break;
    const readValue = (flag: string): string => {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new MigrateError(
          `holo migrate inventory: ${flag} needs a value. ${INVENTORY_USAGE}`,
          MIGRATE_EXIT.refused
        );
      }
      index += 1;
      return value;
    };
    if (token === '--source') {
      parsed.source = readValue('--source');
    } else if (token === '--blobs') {
      parsed.blobs = readValue('--blobs');
    } else {
      throw new MigrateError(
        `holo migrate inventory: unknown argument '${token}'. ${INVENTORY_USAGE}`,
        MIGRATE_EXIT.refused
      );
    }
  }
  return parsed;
}

/**
 * A snapshot directory's own `blobs/` directory, when it holds one: the snapshot
 * contract puts the copied bytes there (snapshot-layout.ts), so a snapshot source
 * needs no `--blobs` flag.
 */
function snapshotBlobDir(spec: string): string | null {
  const blobs = snapshotPaths(spec).blobs;
  return existsSync(blobs) ? blobs : null;
}

/**
 * Read, print and return the exit code.
 *
 * A snapshot's `taken_at` comes from its own manifest, read before any row: a
 * directory without one is refused by name rather than reported as a source with
 * no date.
 */
async function printInventory(
  source: MigrateSource,
  args: { source?: string; blobs?: string },
  json: boolean
): Promise<number> {
  const takenAt = source.form === 'snapshot' ? readSnapshotManifest(source.spec).taken_at : null;
  const blobs =
    args.blobs ??
    (source.form === 'snapshot' ? (snapshotBlobDir(source.spec) ?? undefined) : undefined);
  const inventory = await readInventory(source, { blobs, takenAt });
  if (json) {
    process.stdout.write(`${JSON.stringify(inventoryJson(inventory), null, 2)}\n`);
  } else {
    for (const line of inventoryLines(inventory)) process.stdout.write(`${line}\n`);
  }
  return MIGRATE_EXIT.ok;
}

/**
 * The `inventory` subcommand the `holo migrate` group registers.
 *
 * Exit 0 when the inventory was read; the reader's own exit code (4) when the old
 * system cannot be reached, with MOVE-010's sentence and `Nothing was read.`
 */
export const inventoryCommand: MigrateSubcommand = {
  name: 'inventory',
  summary:
    'say what will move, what stays behind on purpose and what is still unknown, before anything moves (reads only)',
  async run(context: MigrateContext): Promise<number> {
    const args = parseInventoryArgs(context.argv);
    // `openSource` fails closed with the group's own exit code when the old
    // system cannot be reached; nothing is opened until the request makes sense.
    const source = await openSource(args.source ?? OLD_SYSTEM_SOURCE);
    try {
      return await printInventory(source, args, context.json);
    } finally {
      await source.close();
    }
  },
};
