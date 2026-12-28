import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { type DefaultTreeAdapterTypes, parse } from 'parse5';
import { PUBLIC_DOCS_ORIGIN } from '../public-docs.ts';
import type { ShareLink } from './share-state.ts';

/** Reject paths and credentials before URL normalization can erase them. */
export function readerOrigin(value: string): string | null {
  if (!/^https?:\/\/[^\s/?#@\\]+\/?$/i.test(value) || !URL.canParse(value)) return null;
  const url = new URL(value);
  const loopback =
    url.hostname === 'localhost' ||
    url.hostname === '[::1]' ||
    /^127(?:\.\d+){3}$/.test(url.hostname);
  return url.protocol === 'https:' || loopback ? url.origin : null;
}

type Element = DefaultTreeAdapterTypes.Element;
type DocumentContent = { title: string; bodyHash: string; figures: Map<string, string> };

// Key figures by their encoded request path. A decoded label can conflate
// a slash inside an asset id with a separator between two path segments.
function figureTarget(path: string): [path: string, label: string] {
  const encoded: string[] = [];
  const label: string[] = [];
  for (const segment of path.split('/')) {
    try {
      const name = decodeURIComponent(segment);
      encoded.push(encodeURIComponent(name));
      label.push(name);
    } catch {
      // URL.pathname already escapes unsafe characters. Send malformed
      // percent escapes unchanged, as a browser would, without retrying HTML.
      encoded.push(segment);
      label.push(segment);
    }
  }
  return [encoded.join('/'), label.join('/')];
}

function attribute(node: Element, key: string) {
  return node.attrs.find(({ name }) => name === key)?.value;
}

function* elements(node: DefaultTreeAdapterTypes.ParentNode): Generator<Element> {
  for (const child of node.childNodes) {
    if ('tagName' in child && !ignored.has(child.tagName)) {
      yield child;
      yield* elements(child);
    }
  }
}

const ignored = new Set(['script', 'style', 'template', 'noscript', 'head']);
const blocks = new Set([
  'p',
  'div',
  'br',
  'hr',
  'blockquote',
  'li',
  'tr',
  'th',
  'td',
  'figure',
  'figcaption',
  'section',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
]);

type ContentMarker = 'a' | 'img' | '/a' | 'pre' | '/pre';

function prose(
  node: Element,
  target?: (kind: ContentMarker, value: string, before: string) => void
) {
  let result = '';
  let preformatted = false;
  function emit(kind: ContentMarker, value: string) {
    if (!target) return;
    target(kind, value, preformatted ? result : result.replace(/\s+/gu, ' '));
    result = '';
  }
  function visit(element: Element) {
    const tag = element.tagName;
    if (ignored.has(tag)) return;
    // Flush text at both edges so surrounding HTML can still collapse whitespace.
    if (tag === 'pre') {
      emit('pre', '');
      preformatted = true;
    }
    if (!preformatted && blocks.has(tag)) result += ' ';
    if (tag === 'a' || tag === 'img') {
      emit(tag, attribute(element, tag === 'a' ? 'href' : 'src') ?? '');
    }
    for (const child of element.childNodes) {
      if ('value' in child) result += child.value;
      if ('tagName' in child) visit(child);
    }
    if (tag === 'a') emit('/a', '');
    if (tag === 'pre') {
      emit('/pre', '');
      preformatted = false;
    }
    if (!preformatted && blocks.has(tag)) result += ' ';
  }
  visit(node);
  return target ? result.replace(/\s+/gu, ' ') : result.replace(/\s+/gu, ' ').trim();
}

function complete(element: Element) {
  for (
    let node: DefaultTreeAdapterTypes.ParentNode | null = element;
    node && 'tagName' in node;
    node = node.parentNode
  ) {
    if (node.sourceCodeLocation?.startTag && !node.sourceCodeLocation.endTag) return false;
  }
  return true;
}

function isDocumentBody(node: Element) {
  return (
    node.tagName === 'div' &&
    /(?:^|\s)(?:typeset|content)(?:\s|$)/.test(attribute(node, 'class') ?? '')
  );
}

/** Compare ordered text and targets. Keep just a digest between page reads, even
 * for a large archive. Source locations distinguish real closing tags from
 * implicit ones the HTML parser would supply for a cut-off document. */
export function documentContent(
  html: string,
  origin: string,
  token: string,
  otherOrigin = PUBLIC_DOCS_ORIGIN
): DocumentContent | null {
  const tree = parse(html, { sourceCodeLocationInfo: true });
  let heading: Element | undefined;
  let body: Element | undefined;
  for (const node of elements(tree)) {
    if (!body && node.tagName === 'h1') heading ??= node;
    if (isDocumentBody(node)) {
      if (body) return null;
      body = node;
    }
  }
  if (!heading || !body || !complete(heading) || !complete(body)) return null;

  const path = `/d/${encodeURIComponent(token)}`;
  const prefix = `${path}/assets/`;
  const figures = new Map<string, string>();
  const hash = createHash('sha256');
  function target(kind: ContentMarker, value: string, before: string) {
    let destination = value;
    if (value && URL.canParse(value, origin + path)) {
      const url = new URL(value, origin + path);
      // Either page may contain a literal link to either reader. Keep
      // third-party destinations intact and never use them for figure GETs.
      if ((url.origin === origin || url.origin === otherOrigin) && !url.username && !url.password) {
        destination = url.pathname + url.search + url.hash;
        if (url.pathname.startsWith(prefix)) {
          const suffix = url.pathname.slice(prefix.length);
          if (suffix) figures.set(...figureTarget(suffix));
        }
      }
    }
    hash.update(JSON.stringify([before, kind, destination]));
  }
  hash.update(JSON.stringify(prose(body, target)));
  return { title: prose(heading), bodyHash: hash.digest('hex'), figures };
}

type Site = {
  side: 'reader' | 'baseline';
  origin: string;
  otherOrigin: string;
  versions: Set<string>;
};
type Answer = {
  status: number;
  bytes: number;
  sha256: string;
  cache: string | null;
  cacheControl: string | null;
  calm: boolean;
  content: DocumentContent | null;
};
type Read = Answer | { failure: string };
type Pair = { reader: Read; baseline: Read };
type Verdict = 'matched' | 'mismatched' | 'withdrawn' | 'not checked';
export type LinkResult = {
  result: Verdict | 'oversize';
  verdict: Verdict;
  reasons: string[];
  figuresCompared: number;
  missingOnBoth: string[];
};

export class ReaderRefusal extends Error {}

function checkOrigin(site: Site, response: Response) {
  const marker = response.headers.get('x-holocron-origin')?.toLowerCase();
  if (site.side === 'baseline' && marker?.split(',').some((value) => value.trim() === 'archive')) {
    throw new ReaderRefusal('BASELINE_SAME_SERVER: the archive answered the baseline.');
  }
  if (site.side === 'reader' && marker !== 'archive') {
    throw new ReaderRefusal(
      'The reader is not served by the archive. Expected x-holocron-origin: archive.'
    );
  }
}

function calmPage(html: string, watch: boolean) {
  const nodes = [...elements(parse(html, { sourceCodeLocationInfo: true }))];
  // An error page carrying the right notice alongside a document still
  // exposes the document. Keep the two-reader check's control comparison.
  if (
    watch &&
    nodes.some(
      (node) => node.tagName === 'article' || node.tagName === 'img' || isDocumentBody(node)
    )
  )
    return false;
  return (
    nodes.some(
      (node) =>
        node.tagName === 'h1' &&
        complete(node) &&
        prose(node) === 'This document is no longer shared.'
    ) &&
    nodes.some(
      (node) =>
        node.tagName === 'p' &&
        complete(node) &&
        prose(node) === 'The author has withdrawn it from public sharing.'
    )
  );
}

// No URL or HTTP exception is safe to include in a failure reason. In particular,
// a failed fetch can quote the full request path, including the share token.
async function read(
  site: Site,
  token: string,
  kind: 'live' | 'withdrawn' | 'figure',
  assetPath?: string,
  mode: 'check' | 'watch' = 'check'
): Promise<Read> {
  const page = kind !== 'figure';
  if (
    [token, ...(assetPath?.split('/') ?? [])].some((segment) => segment === '.' || segment === '..')
  )
    return { failure: 'invalid path segment' };
  const path = `/d/${encodeURIComponent(token)}${assetPath === undefined ? '' : `/assets/${assetPath}`}`;
  let failure = 'connection failed';
  const attempts = mode === 'watch' ? 1 : 3;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt) await delay(200 * attempt);
    // The origin hop itself can take ten seconds. Bound the body read too.
    const signal = AbortSignal.timeout(15000);
    try {
      const response = await fetch(site.origin + path, {
        method: 'GET',
        // Bun silently replays a GET if a pooled socket closes before headers.
        // Each watch sample must surface that failure on its only request.
        ...(mode === 'watch' ? { keepalive: false } : {}),
        redirect: 'manual',
        credentials: 'omit',
        signal,
        headers: { accept: page ? 'text/html' : '*/*', 'accept-encoding': 'identity' },
      });
      const { status, headers } = response;
      const version = headers.get('x-holocron-version');
      if (version) site.versions.add(version);
      const readable = status === 200 || status === 404 || status === 410;
      // A gateway error without provenance is retryable. An explicit marker
      // still identifies the answering server even on a failed response.
      // The asset route normally carries no marker. A watch must still reject
      // an explicit claim from a different origin on an asset response.
      if ((page && readable) || ((page || mode === 'watch') && headers.has('x-holocron-origin'))) {
        try {
          checkOrigin(site, response);
        } catch (error) {
          await response.body?.cancel().catch(() => {});
          throw error;
        }
      }
      if (!readable) {
        await response.body?.cancel();
        failure = `HTTP ${status}`;
        continue;
      }
      const hash = createHash('sha256');
      const decoder = page ? new TextDecoder('utf-8', { fatal: true }) : undefined;
      let bytes = 0;
      let html = '';
      if (response.body) {
        for await (const chunk of response.body) {
          bytes += chunk.byteLength;
          hash.update(chunk);
          if (decoder) html += decoder.decode(chunk, { stream: true });
        }
      }
      if (decoder) html += decoder.decode();
      const length = headers.get('content-length');
      if (
        (length !== null && Number(length) !== bytes) ||
        (status === 200 && !bytes) ||
        headers.has('content-range')
      ) {
        failure = 'incomplete response';
        continue;
      }
      const content =
        kind === 'live' && status === 200
          ? documentContent(html, site.origin, token, site.otherOrigin)
          : null;
      if (kind === 'live' && status === 200 && !content) {
        failure = 'incomplete or unrecognized document';
        continue;
      }
      return {
        status,
        bytes,
        sha256: hash.digest('hex'),
        cache: headers.get('x-holocron-cache'),
        cacheControl: headers.get('cache-control'),
        content,
        calm: kind === 'withdrawn' && status === 404 && calmPage(html, mode === 'watch'),
      };
    } catch (error) {
      if (error instanceof ReaderRefusal) throw error;
      failure = signal.aborted ? 'timed out' : 'connection or body read failed';
    }
  }
  return { failure };
}

/** One anonymous observation. Never let a later success replace a failed sample. */
export function readLinkOnce(origin: string, row: ShareLink, assetPath?: string) {
  return read(
    { side: 'reader', origin, otherOrigin: origin, versions: new Set() },
    row.token,
    assetPath === undefined ? row.state : 'figure',
    assetPath,
    'watch'
  );
}

function failures({ reader, baseline }: Pair) {
  const problems: string[] = [];
  if ('failure' in reader) problems.push(`reader ${reader.failure}`);
  if ('failure' in baseline) problems.push(`baseline ${baseline.failure}`);
  return problems;
}

function result(verdict: Verdict, reasons: string[]): LinkResult {
  return { result: verdict, verdict, reasons, figuresCompared: 0, missingOnBoth: [] };
}

function withdrawal({ reader, baseline }: Pair, control: Read): LinkResult {
  const note =
    'failure' in baseline ? `baseline ${baseline.failure}` : `baseline HTTP ${baseline.status}`;
  if ('failure' in reader) return result('not checked', [`reader ${reader.failure}`, note]);
  if ('failure' in control)
    return result('not checked', [`reader control ${control.failure}`, note]);
  const differences: string[] = [];
  if (!reader.calm || !control.calm)
    differences.push(`expected calm 404, reader ${reader.status}, control ${control.status}`);
  if (reader.bytes !== control.bytes || reader.sha256 !== control.sha256)
    differences.push('body bytes');
  if (!reader.cacheControl || reader.cacheControl !== control.cacheControl)
    differences.push('cache-control');
  if (reader.cache !== null || control.cache !== null)
    differences.push(
      `x-holocron-cache=${reader.cache ?? 'absent'} (control ${control.cache ?? 'absent'})`
    );
  return differences.length
    ? result('mismatched', [`withdrawn answer: ${differences.join(', ')}`, note])
    : result('withdrawn', [note]);
}

type Sites = { reader: Site; baseline: Site };
async function readPair(sites: Sites, row: ShareLink, assetPath?: string): Promise<Pair> {
  const kind = assetPath === undefined ? row.state : 'figure';
  const [reader, baseline] = await Promise.all([
    read(sites.reader, row.token, kind, assetPath),
    read(sites.baseline, row.token, kind, assetPath),
  ]);
  return { reader, baseline };
}

async function liveLink(
  sites: Sites,
  row: ShareLink,
  pages: Pair,
  oversize: boolean
): Promise<LinkResult> {
  const { reader, baseline } = pages;
  if ('failure' in reader || 'failure' in baseline) return result('not checked', failures(pages));
  if (!reader.content || !baseline.content) {
    const reason = oversize
      ? 'did not open'
      : reader.content || baseline.content
        ? 'link on one reader only'
        : 'link missing on both readers';
    return result('mismatched', [
      `${reason} (reader ${reader.status}, baseline ${baseline.status})`,
    ]);
  }
  const differences: string[] = [];
  const unread: string[] = [];
  if (reader.content.title !== baseline.content.title) differences.push('title');
  if (reader.content.bodyHash !== baseline.content.bodyHash) differences.push('body');
  const attachments = new Map(row.figures.map((figure) => [encodeURIComponent(figure.id), figure]));
  const figures = new Map([...reader.content.figures, ...baseline.content.figures]);
  for (const [path, figure] of attachments) figures.set(path, figure.id);
  let figuresCompared = 0;
  const missingOnBoth: string[] = [];
  for (const [path, id] of figures) {
    const pair = await readPair(sites, row, path);
    const { reader: a, baseline: b } = pair;
    if ('failure' in a || 'failure' in b) {
      unread.push(`figure ${id}: ${failures(pair).join(', ')}`);
    } else if (a.status !== 200 && b.status !== 200) {
      missingOnBoth.push(id);
    } else if (a.status !== 200 || b.status !== 200) {
      differences.push(
        `figure on one reader only: ${id} (reader ${a.status}, baseline ${b.status})`
      );
    } else {
      figuresCompared++;
      const expected = attachments.get(path)?.content_hash;
      if (a.bytes !== b.bytes || a.sha256 !== b.sha256) differences.push(`figure bytes: ${id}`);
      else if (expected && a.sha256 !== expected.toLowerCase())
        differences.push(`figure bytes: ${id} (archive content_hash)`);
    }
  }
  const verdict = differences.length ? 'mismatched' : unread.length ? 'not checked' : 'matched';
  return { ...result(verdict, [...differences, ...unread]), figuresCompared, missingOnBoth };
}

/** One outstanding request per site. Check provenance on every page before
 * comparing any pair or requesting figures. Never follow a supplied URL. */
export async function checkLinks(
  rows: ShareLink[],
  reader: string,
  baseline: string,
  maxRowBytes: number
) {
  const sites: Sites = {
    reader: { side: 'reader', origin: reader, otherOrigin: baseline, versions: new Set() },
    baseline: { side: 'baseline', origin: baseline, otherOrigin: reader, versions: new Set() },
  };
  const pages = new Map<ShareLink, Pair>();
  for (const row of rows) pages.set(row, await readPair(sites, row));
  const control = rows.some((row) => row.state === 'withdrawn')
    ? await read(sites.reader, randomUUID(), 'withdrawn')
    : null;
  const results: { row: ShareLink; checked: LinkResult }[] = [];
  for (const [row, pair] of pages) {
    if (row.state === 'withdrawn' && control) {
      results.push({ row, checked: withdrawal(pair, control) });
    } else {
      const oversize = row.bodyBytes > maxRowBytes;
      const checked = await liveLink(sites, row, pair, oversize);
      results.push({ row, checked: oversize ? { ...checked, result: 'oversize' } : checked });
    }
  }
  return {
    results,
    readerVersions: [...sites.reader.versions],
    baselineVersions: [...sites.baseline.versions],
  };
}
