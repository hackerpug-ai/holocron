import { CfApiError } from '../../migrate/load/cf-api.ts';
import { MIGRATE_EXIT } from '../../migrate/source.ts';
import {
  readShareState,
  type ShareLink,
  type ShareTarget,
  shareEnvironments,
} from '../../web/share-state.ts';
import { padRow } from './clients.ts';

type ListOptions = { target: ShareTarget; showLinks: boolean; json: boolean };

function parseList(argv: readonly string[], environments: string[]): ListOptions | null {
  if (argv[0] !== 'list') return null;
  let target: ShareTarget | undefined;
  let showLinks = false;
  let json = false;
  for (let i = 1; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--local' && !target) {
      const persistTo = process.env.HOLO_ARCHIVE_PERSIST_TO;
      if (!persistTo?.trim()) return null;
      target = { persistTo };
    } else if ((flag === '--env' || flag?.startsWith('--env=')) && !target) {
      const env = flag === '--env' ? argv[++i] : flag.slice('--env='.length);
      if (!env || !environments.includes(env)) return null;
      target = { env };
    } else if (flag === '--show-links' && !showLinks) {
      showLinks = true;
    } else if (flag === '--json' && !json) {
      json = true;
    } else {
      return null;
    }
  }
  return target ? { target, showLinks, json } : null;
}

function preview(token: string): string {
  // Even a short legacy token must keep at least one character private.
  const characters = Array.from(token);
  return `${characters.slice(0, Math.min(8, characters.length - 1)).join('')}…`;
}

function formatList(rows: ShareLink[], { showLinks, json }: ListOptions): string {
  // A title can quote another document's link. Only the opt-in path column
  // should contain a complete token, even when metadata repeats it.
  function metadata(value: string): string {
    const credential = process.env.CLOUDFLARE_API_TOKEN;
    let text = credential ? value.replaceAll(credential, '[redacted]') : value;
    for (const { token } of rows) {
      if (text.includes(token)) text = text.replaceAll(token, () => preview(token));
    }
    return text.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ');
  }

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
      `Choose one archive with --env (${environments.join(', ')}) or --local (set HOLO_ARCHIVE_PERSIST_TO).`,
      'Use --show-links to include the full /d/ paths.',
    ].join('\n');
    if (argv.length === 1 || (argv.length === 2 && argv[0] === 'list')) {
      const last = argv.at(-1);
      if (last === '--help' || last === '-h') {
        return writeOutput(usage);
      }
    }
    const options = parseList(argv, environments);
    if (!options) {
      process.stderr.write(`${usage}\n`);
      return MIGRATE_EXIT.refused;
    }
    const rows = await readShareState(options.target);
    return writeOutput(formatList(rows, options));
  } catch (error) {
    process.stderr.write(`holo links: ${failureReason(error)}\n`);
    return MIGRATE_EXIT.couldNotCheck;
  }
}
