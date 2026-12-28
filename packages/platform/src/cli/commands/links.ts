import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { CfApiError, parseJsonc } from '../../migrate/load/cf-api.ts';
import { readMaxRowBytes } from '../../migrate/load/d1-import.ts';
import { MIGRATE_EXIT } from '../../migrate/source.ts';
import { PUBLIC_DOCS_ORIGIN } from '../../public-docs.ts';
import { checkLinks, ReaderRefusal, readerOrigin } from '../../web/link-check.ts';
import { watchLinks } from '../../web/link-watch.ts';
import {
  readShareState,
  type ShareLink,
  type ShareTarget,
  shareEnvironments,
} from '../../web/share-state.ts';
import { padRow } from './clients.ts';

type ListOptions = { command: 'list'; target: ShareTarget; showLinks: boolean; json: boolean };

type WatchOptions = {
  command: 'watch';
  target: ShareTarget;
  json: boolean;
  reader: string;
  documents: string[];
  argv: string[];
};

type CheckOptions = {
  command: 'check';
  target: ShareTarget;
  json: boolean;
  reader: string;
  baseline: string;
  note?: string;
};

function configuredReader(target: ShareTarget): string | undefined {
  if (!('env' in target)) return;
  try {
    const config = parseJsonc(
      readFileSync(resolve(import.meta.dirname, '../../../../web/wrangler.jsonc'), 'utf8')
    );
    const environments = z
      .record(
        z.string(),
        z.object({ vars: z.object({ PUBLIC_DOCS_ORIGIN: z.string().optional() }).optional() })
      )
      .parse(config.env);
    return environments[target.env]?.vars?.PUBLIC_DOCS_ORIGIN;
  } catch {
    return;
  }
}

function parseOptions(
  argv: readonly string[],
  environments: string[]
): ListOptions | CheckOptions | WatchOptions | null {
  const command = argv[0];
  if (command !== 'list' && command !== 'check' && command !== 'watch') return null;
  const documents: string[] = [];
  const boundary = command === 'watch' ? argv.indexOf('--') : argv.length;
  if (command === 'watch' && (boundary < 1 || !argv[boundary + 1]?.trim())) {
    throw new ReaderRefusal('Give a command after --.');
  }
  const values = new Map<string, string>();
  let target: ShareTarget | undefined;
  let showLinks = false;
  let json = false;
  for (let i = 1; i < boundary; i++) {
    const flag = argv[i];
    if (flag === '--local' && !target) {
      const persistTo = process.env.HOLO_ARCHIVE_PERSIST_TO;
      if (!persistTo?.trim()) return null;
      target = { persistTo };
    } else if ((flag === '--env' || flag?.startsWith('--env=')) && !target) {
      const env = flag === '--env' ? argv[++i] : flag.slice('--env='.length);
      if (command === 'watch' && env !== 'rehearsal')
        throw new ReaderRefusal('Use --local or --env rehearsal. Production is refused.');
      if (!env || !environments.includes(env)) return null;
      target = { env };
    } else if (
      flag &&
      ((command === 'check' && /^--(reader|baseline|share-note)(=|$)/.test(flag)) ||
        (command === 'watch' && /^--(reader|document)(=|$)/.test(flag)))
    ) {
      const key = flag.split('=')[0];
      if (!key || values.has(key)) return null;
      const value = flag === key ? argv[++i] : flag.slice(key.length + 1);
      if (!value || value.startsWith('-')) return null;
      if (key === '--document') documents.push(value);
      else values.set(key, value);
    } else if (command === 'list' && flag === '--show-links' && !showLinks) {
      showLinks = true;
    } else if (flag === '--json' && !json) {
      json = true;
    } else {
      return null;
    }
  }
  if (!target) return null;
  if (command === 'list') return { command, target, showLinks, json };
  const reader = readerOrigin(values.get('--reader') ?? configuredReader(target) ?? '');
  if (command === 'watch') {
    if (!documents.length || new Set(documents).size !== documents.length)
      throw new ReaderRefusal('Name each document once with --document <id>.');
    if (!reader) throw new ReaderRefusal('Give a bare --reader origin without credentials.');
    const host = new URL(reader).hostname;
    const local = host === 'localhost' || host === '[::1]' || /^127(?:\.\d+){3}$/.test(host);
    if (
      host.replace(/\.+$/, '') === new URL(PUBLIC_DOCS_ORIGIN).hostname ||
      ('persistTo' in target
        ? !local
        : target.env !== 'rehearsal' || reader !== configuredReader(target))
    ) {
      throw new ReaderRefusal(
        'Use a loopback reader with --local or the configured rehearsal reader. Production is refused.'
      );
    }
    return { command, target, json, reader, documents, argv: argv.slice(boundary + 1) };
  }
  const baseline = readerOrigin(values.get('--baseline') ?? PUBLIC_DOCS_ORIGIN);
  if (!reader || !baseline) return null;
  if (reader === baseline)
    throw new ReaderRefusal('BASELINE_SAME_SERVER: choose different reader origins.');
  return { command, target, json, reader, baseline, note: values.get('--share-note') };
}

function preview(token: string): string {
  // Even a short legacy token must keep at least one character private.
  const characters = Array.from(token);
  return `${characters.slice(0, Math.min(8, characters.length - 1)).join('')}…`;
}

function redactMetadata(rows: ShareLink[], extraToken?: string) {
  // A title can quote another document's link. Only the opt-in path column
  // should contain a complete token, even when metadata repeats it.
  const tokens = rows.map((row) => row.token);
  if (extraToken) tokens.push(extraToken);
  return (value: string): string => {
    const credential = process.env.CLOUDFLARE_API_TOKEN;
    let text = credential ? value.replaceAll(credential, '[redacted]') : value;
    for (const token of tokens) {
      if (text.includes(token)) text = text.replaceAll(token, () => preview(token));
    }
    return text.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ');
  };
}

function formatList(rows: ShareLink[], { showLinks, json }: ListOptions): string {
  const metadata = redactMetadata(rows);
  // Explicit projection: the internal reader also carries whole tokens and hashes.
  const links = rows.map((row) => ({
    state: row.state,
    documentId: metadata(row.documentId),
    title: metadata(row.title),
    figureCount: row.figures.length,
    token: preview(row.token),
    ...(showLinks ? { path: `/d/${encodeURIComponent(row.token)}` } : {}),
  }));
  const total = links.length;
  const live = links.filter((link) => link.state === 'live').length;
  const withdrawn = total - live;
  if (json) return JSON.stringify({ links, total, live, withdrawn });

  const summary = `${total} links: ${live} live, ${withdrawn} withdrawn`;
  if (total === 0) return summary;
  const columns = [
    'STATE',
    'DOCUMENT',
    'FIGURES',
    'TOKEN',
    ...(showLinks ? ['PATH'] : []),
    'TITLE',
  ];
  const table = [
    columns,
    ...links.map((link) => [
      link.state,
      link.documentId,
      String(link.figureCount),
      link.token,
      ...(link.path ? [link.path] : []),
      link.title,
    ]),
  ];
  const widths = columns.map(
    (_, i) => table.reduce((max, row) => Math.max(max, row[i]?.length ?? 0), 0) + 2
  );
  return [...table.map((row) => padRow(row, widths)), summary].join('\n');
}

// Neither untrusted argv nor Wrangler / API diagnostics are safe to echo.
function failureReason(error: unknown): string {
  if (error instanceof CfApiError) {
    if (error.code === 'CF_API_AUTH')
      return 'Cloudflare credential missing or refused. Check D1 read access.';
    if (error.code === 'CF_API_UNAVAILABLE') return 'Cloudflare D1 is unavailable.';
    return 'Cloudflare could not return the archive D1 rows.';
  }
  if (error instanceof SyntaxError || (error instanceof Error && error.name === 'ZodError')) {
    return 'Invalid archive configuration or malformed D1 link data.';
  }
  return 'Could not read archive D1. Check the database and its migrations.';
}

// holo.ts exits as soon as this group returns. A slow pipe can still have
// queued bytes until the write callback fires, including the closing counts.
function writeOutput(text: string): Promise<number> {
  return new Promise((resolve) => {
    process.stdout.write(`${text}\n`, (error) => {
      if (error) {
        process.stderr.write('holo links: could not write the complete output.\n');
        resolve(MIGRATE_EXIT.couldNotCheck);
      } else {
        resolve(MIGRATE_EXIT.ok);
      }
    });
  });
}

export async function runLinksGroup(argv: readonly string[]): Promise<number> {
  try {
    const environments = shareEnvironments();
    const usage = [
      'holo links list (--env <name> | --local) [--show-links] [--json]',
      'holo links check (--env <name> | --local) [--reader <origin>] [--baseline <origin>] [--share-note <path>] [--json]',
      'holo links watch (--env rehearsal | --local --reader <loopback origin>) --document <id> [--document <id> ...] [--json] -- <command> [args...]',
      'Watch samples every second. Each live page needs a MISS during and after the command. Allow up to one cache minute afterward. The report follows command output.',
      'Use bare HTTPS origins (HTTP allowed on loopback). Pass --reader for local D1 or when the named web environment has no PUBLIC_DOCS_ORIGIN.',
      `The baseline defaults to ${PUBLIC_DOCS_ORIGIN}. A share note must contain title, documentId and shareToken.`,
      `Choose one archive with --env (${environments.join(', ')}) or --local (set HOLO_ARCHIVE_PERSIST_TO).`,
      'For list, use --show-links to include the full /d/ paths.',
    ].join('\n');
    if (
      argv.length === 1 ||
      (argv.length === 2 && (argv[0] === 'list' || argv[0] === 'check' || argv[0] === 'watch'))
    ) {
      const last = argv.at(-1);
      if (last === '--help' || last === '-h') {
        if (argv[0] === 'watch') {
          return writeOutput(
            `${usage}\nAfter launch, watch returns 1 for any failed open, 4 for missing direct reads, otherwise the command's exit code. Ctrl-C after command exit ends the cache wait and prints the report.`
          );
        }
        return writeOutput(usage);
      }
    }
    const options = parseOptions(argv, environments);
    if (!options) {
      process.stderr.write(`${usage}\n`);
      return MIGRATE_EXIT.refused;
    }
    if (options.command === 'check') return await runCheck(options);
    const rows = await readShareState(options.target);
    if (options.command === 'watch') return await runWatch(options, rows);
    return writeOutput(formatList(rows, options));
  } catch (error) {
    if (error instanceof ReaderRefusal) {
      process.stderr.write(
        `holo links ${argv[0] === 'watch' ? 'watch' : 'check'}: ${error.message}\n`
      );
      return MIGRATE_EXIT.refused;
    }
    process.stderr.write(`holo links: ${failureReason(error)}\n`);
    return MIGRATE_EXIT.couldNotCheck;
  }
}

async function runWatch(options: WatchOptions, rows: ShareLink[]) {
  const { reader, argv, documents } = options;
  const archiveKey = process.env.HOLO_ARCHIVE_KEY;
  const metadata = redactMetadata(rows);
  const safe = (text: string) =>
    metadata(archiveKey ? text.replaceAll(archiveKey, '[redacted]') : text);
  const selected = documents.map((id, index) => {
    const row = rows.find((row) => row.documentId === id);
    if (!row) throw new ReaderRefusal(`Document #${index + 1} is unknown or was never shared.`);
    return row;
  });
  if (!selected.some((row) => row.state === 'live'))
    throw new ReaderRefusal('Name at least one live link.');
  const secrets = [
    ...rows.map((row) => row.token),
    archiveKey,
    process.env.CLOUDFLARE_API_TOKEN,
  ].filter((s): s is string => !!s);
  const { command, failed, status, links } = await watchLinks(selected, reader, argv, secrets);
  const report = {
    reader: safe(reader),
    command,
    failed,
    status,
    links: links.map(({ row, counts }) => ({
      documentId: safe(row.documentId),
      title: safe(row.title),
      token: preview(row.token),
      state: row.state,
      ...counts,
      failures: counts.failures.map((f) => ({ ...f, reason: safe(f.reason) })),
    })),
  };
  const lines = [
    `Watched ${report.reader}`,
    command
      ? `Command ${command.startedAt} to ${command.endedAt} exit ${command.exitCode}`
      : 'Command not started. Preflight failed.',
  ];
  for (const link of report.links) {
    lines.push(
      `${link.state}  ${link.documentId}  ${link.token}  ${link.title}`,
      `  ${link.firstOpen} to ${link.lastOpen}  opens ${link.opens}  direct ${link.direct} (during ${link.directDuring}, after ${link.directAfter})  stored ${link.stored}  figures compared ${link.figuresCompared}  failed ${link.failures.length}`
    );
    for (const failure of link.failures)
      lines.push(`  ${failure.at} ${failure.phase}  ${failure.reason}`);
    for (const reason of link.missing) lines.push(`  ${reason}`);
  }
  lines.push(`Failed opens ${failed}. Watch exit ${status}.`);
  const output = options.json ? JSON.stringify(report) : lines.join('\n');
  return (await writeOutput((command ? '\n' : '') + output)) || status;
}

function readNote(path: string) {
  try {
    return z
      .object({ title: z.string(), documentId: z.string().min(1), shareToken: z.string().min(1) })
      .parse(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    throw new ReaderRefusal(
      'Cannot read a valid --share-note with title, documentId and shareToken.'
    );
  }
}

async function runCheck(options: CheckOptions): Promise<number> {
  const { reader, baseline, json } = options;
  const checkedAt = new Date().toISOString();
  const note = options.note ? readNote(options.note) : null;
  const rows = await readShareState(options.target);
  const safe = redactMetadata(rows, note?.shareToken);
  const addresses = { checkedAt, reader: safe(reader), baseline: safe(baseline) };
  const recordedIndex = note
    ? rows.findIndex(
        (row) =>
          row.state === 'live' &&
          row.token === note.shareToken &&
          row.documentId === note.documentId
      )
    : -1;
  if (note && recordedIndex < 0) {
    const error = 'Recorded share is not live on the archive';
    const documentId = safe(note.documentId);
    const title = safe(note.title);
    const message = json
      ? JSON.stringify({ ...addresses, error, documentId, title })
      : `${checkedAt} reader ${addresses.reader} baseline ${addresses.baseline}\n${error}: ${documentId} ${title}`;
    return (await writeOutput(message)) || MIGRATE_EXIT.notDone;
  }
  const comparison = await checkLinks(rows, reader, baseline, readMaxRowBytes());
  const report = buildReport(addresses, comparison, safe, recordedIndex);
  const { links, counts, hasLive } = report;
  const output = json ? JSON.stringify(report) : formatCheck(report);
  const failed =
    counts.mismatched > 0 ||
    links.some((link) => link.result === 'oversize' && link.verdict !== 'matched');
  const status = failed
    ? MIGRATE_EXIT.notDone
    : !hasLive || counts['not checked']
      ? MIGRATE_EXIT.couldNotCheck
      : MIGRATE_EXIT.ok;
  return (await writeOutput(output)) || status;
}

function buildReport(
  addresses: { checkedAt: string; reader: string; baseline: string },
  comparison: Awaited<ReturnType<typeof checkLinks>>,
  safe: (value: string) => string,
  recordedIndex: number
) {
  const counts = { matched: 0, mismatched: 0, withdrawn: 0, oversize: 0, 'not checked': 0 };
  let figuresCompared = 0;
  let missingOnBoth = 0;
  const links = comparison.results.map(({ row, checked }) => {
    counts[checked.result]++;
    figuresCompared += checked.figuresCompared;
    missingOnBoth += checked.missingOnBoth.length;
    return {
      documentId: safe(row.documentId),
      title: safe(row.title),
      token: preview(row.token),
      updatedAt: row.updatedAt ? safe(row.updatedAt) : null,
      bodyBytes: row.bodyBytes,
      ...checked,
      reasons: checked.reasons.map(safe),
      missingOnBoth: checked.missingOnBoth.map(safe),
    };
  });
  const recordedShare = links[recordedIndex] ?? null;
  const hasLive = comparison.results.some(({ row }) => row.state === 'live');
  const hasWithdrawn = comparison.results.some(({ row }) => row.state === 'withdrawn');
  return {
    ...addresses,
    readerVersions: comparison.readerVersions.map(safe),
    baselineVersions: comparison.baselineVersions.map(safe),
    links,
    counts,
    total: links.length,
    figuresCompared,
    missingOnBoth,
    hasLive,
    hasWithdrawn,
    recordedShare,
  };
}

function formatCheck(report: ReturnType<typeof buildReport>) {
  const { recordedShare } = report;
  const lines = [
    `Checked ${report.checkedAt}`,
    `reader ${report.reader} ${report.readerVersions.join(', ')}`.trimEnd(),
    `baseline ${report.baseline} ${report.baselineVersions.join(', ')}`.trimEnd(),
  ];
  for (const link of report.links) {
    const fields = [link.result, link.documentId, link.token, link.title];
    if (link.result === 'oversize') fields.push(`${link.bodyBytes} bytes`, link.verdict);
    fields.push(...link.reasons);
    if (link.verdict === 'mismatched' && link.updatedAt)
      fields.push(`archive updated ${link.updatedAt}`);
    lines.push(fields.join('  '));
  }
  for (const [result, count] of Object.entries(report.counts)) lines.push(`${result} ${count}`);
  lines.push(`figures compared ${report.figuresCompared}`);
  if (report.missingOnBoth) {
    lines.push(`figures missing on both ${report.missingOnBoth}`);
    for (const link of report.links) {
      if (link.missingOnBoth.length)
        lines.push(`missing on both  ${link.documentId}  ${link.missingOnBoth.join(', ')}`);
    }
  }
  if (!report.hasLive) lines.push('No live link to check.');
  if (!report.hasWithdrawn)
    lines.push('Withdrawn links not proved. No withdrawn link in the archive.');
  lines.push(
    recordedShare
      ? `Recorded share  ${recordedShare.verdict}  ${recordedShare.documentId}  ${recordedShare.title}`
      : 'Recorded share not checked. No note given.'
  );
  return lines.join('\n');
}
