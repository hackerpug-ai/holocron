import { createHash } from 'node:crypto';
import { type DefaultTreeAdapterTypes, parse } from 'parse5';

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
type DocumentContent = { title: string; bodyHash: string; figures: string[] };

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
  'pre',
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

function prose(
  node: Element,
  target?: (kind: 'a' | 'img' | '/a', value: string, before: string) => void
) {
  let result = '';
  function emit(kind: 'a' | 'img' | '/a', value: string) {
    if (!target) return;
    target(kind, value, result.replace(/\s+/gu, ' '));
    result = '';
  }
  function visit(element: Element) {
    const tag = element.tagName;
    if (ignored.has(tag)) return;
    if (blocks.has(tag)) result += ' ';
    if (tag === 'a' || tag === 'img') {
      emit(tag, attribute(element, tag === 'a' ? 'href' : 'src') ?? '');
    }
    for (const child of element.childNodes) {
      if ('value' in child) result += child.value;
      if ('tagName' in child) visit(child);
    }
    if (tag === 'a') emit('/a', '');
    if (blocks.has(tag)) result += ' ';
  }
  visit(node);
  return target ? result.replace(/\s+/gu, ' ') : result.replace(/\s+/gu, ' ').trim();
}

/** Compare ordered text and targets. Keep just a digest between page reads, even
 * for a large archive. Source locations distinguish real closing tags from
 * implicit ones the HTML parser would supply for a cut-off document. */
export function documentContent(
  html: string,
  origin: string,
  token: string
): DocumentContent | null {
  const tree = parse(html, { sourceCodeLocationInfo: true });
  let heading: Element | undefined;
  let body: Element | undefined;
  for (const node of elements(tree)) {
    if (!body && node.tagName === 'h1') heading ??= node;
    if (
      node.tagName === 'div' &&
      /(?:^|\s)(?:typeset|content)(?:\s|$)/.test(attribute(node, 'class') ?? '')
    ) {
      if (body) return null;
      body = node;
    }
  }
  if (!heading?.sourceCodeLocation?.endTag || !body?.sourceCodeLocation?.endTag) return null;
  for (let parent = body.parentNode; parent && 'tagName' in parent; parent = parent.parentNode) {
    if (parent.sourceCodeLocation?.startTag && !parent.sourceCodeLocation.endTag) return null;
  }

  const path = `/d/${encodeURIComponent(token)}`;
  const prefix = `${path}/assets/`;
  const figures = new Set<string>();
  const hash = createHash('sha256');
  function target(kind: 'a' | 'img' | '/a', value: string, before: string) {
    let destination = value;
    if (value && URL.canParse(value, origin + path)) {
      const url = new URL(value, origin + path);
      if (url.origin === origin && !url.username && !url.password) {
        destination = url.pathname + url.search + url.hash;
        if (url.pathname.startsWith(prefix)) {
          const id = decodeURIComponent(url.pathname.slice(prefix.length));
          if (id && !id.includes('/')) figures.add(id);
        }
      }
    }
    hash.update(JSON.stringify([before, kind, destination]));
  }
  hash.update(JSON.stringify(prose(body, target)));
  return { title: prose(heading), bodyHash: hash.digest('hex'), figures: [...figures] };
}
