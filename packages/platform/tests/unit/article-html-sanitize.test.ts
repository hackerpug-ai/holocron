/**
 * SEC-001 HIGH-1 (incident tt-039) — public /article HTML branch must not
 * render document-derived raw HTML as live markup.
 *
 * UNIT_TEST_JUSTIFIED: articleHtml/markdownToHtml/inlineMarkdown are pure
 * string functions with zero I/O. The served-bytes behavior itself is pinned
 * by the integration golden suites (sprint16-public-article,
 * platform-reqlog-origin-channel) and inherited end-to-end by the docs-reader
 * worker proxy suite (packages/docs-reader/tests/docs-reader-worker.test.ts).
 *
 * Operator-sanctioned sanitizer change 2026-09-01 (incident tt-039/SEC-001
 * HIGH-1): the HTML branch now escapes document-derived text. Byte-identity
 * for the frozen golden corpus is preserved (that corpus carries no
 * escapable characters); hostile corpora render inert escaped text.
 */
import { describe, expect, it } from 'vitest';
import { type ArticleDoc, articleHtml } from '../../src/http/article';

function doc(content: string): ArticleDoc {
  return {
    title: 'SEC-001 probe',
    content,
    category: 'gate',
    date: '2026-07-18T12:00:00Z',
    createdAt: new Date('2026-07-18T12:00:00Z').getTime(),
    researchType: 'test',
  };
}

/** Body region between the H1 and the footer — where document content lands. */
function contentRegion(html: string): string {
  const match = html.match(/<div class="content">([\s\S]*?)<\/div>\s*<footer>/);
  if (!match?.[1]) throw new Error(`content region not found in:\n${html}`);
  return match[1];
}

describe('SEC-001 HIGH-1: public /article HTML branch escapes document-derived text', () => {
  it('AC-1 RED-first: bare raw HTML paragraph renders inert (no live <img>/onerror handler)', () => {
    const html = articleHtml(doc('<img src=x onerror=alert(1)>'));
    expect(html).not.toMatch(/<img\b/i);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('AC-2: bold/italic/emphasis-wrapped raw HTML renders inert (no live <script>)', () => {
    const bold = articleHtml(doc('**<script>alert(1)</script>**'));
    expect(bold).not.toMatch(/<script\b/i);
    expect(bold).toContain('<strong>');
    expect(bold).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    const italic = articleHtml(doc('*<img src=x onerror=alert(1)>*'));
    expect(italic).not.toMatch(/<img\b/i);
    expect(italic).toContain('<em>');
    expect(italic).toContain('&lt;img');

    const boldItalic = articleHtml(doc('***<script>alert(1)</script>***'));
    expect(boldItalic).not.toMatch(/<script\b/i);
    expect(boldItalic).toContain('<strong><em>');

    const underscore = articleHtml(doc('__<script>alert(1)</script>__'));
    expect(underscore).not.toMatch(/<script\b/i);
    expect(underscore).toContain('&lt;script&gt;');
  });

  it('AC-3: heading, list, and blockquote contexts render document HTML inert', () => {
    const heading = articleHtml(doc('## <script>alert(1)</script>'));
    expect(heading).not.toMatch(/<script\b/i);
    expect(heading).toContain('&lt;script&gt;');

    const list = articleHtml(doc('- <img src=x onerror=alert(1)>'));
    expect(list).not.toMatch(/<img\b/i);
    expect(list).toContain('&lt;img');

    const quote = articleHtml(doc('> <script>alert(1)</script>'));
    expect(quote).not.toMatch(/<script\b/i);
    expect(quote).toContain('&lt;script&gt;');
  });

  it('AC-4: table cells render document HTML inert (newline-terminated and trailing-row-leak shapes)', () => {
    const table = articleHtml(doc('| A | B |\n| --- | --- |\n| <script>alert(1)</script> | x |\n'));
    expect(table).not.toMatch(/<script\b/i);
    expect(table).toContain('<td>');
    expect(table).toContain('&lt;script&gt;');

    // A final row without a trailing newline leaks out of the table regex
    // (pre-existing matcher shape) into a paragraph — it must render inert too.
    const leak = articleHtml(doc('| A | B |\n| --- | --- |\n| <script>alert(1)</script> | x |'));
    expect(leak).not.toMatch(/<script\b/i);
    expect(leak).toContain('&lt;script&gt;');
  });

  it('AC-5: document lines cannot spoof the table passthrough with raw tag soup', () => {
    const spoof = articleHtml(doc('<table><img src=x onerror=alert(1)></table>'));
    expect(spoof).not.toMatch(/<img\b/i);
    expect(contentRegion(spoof)).not.toMatch(/<table/i);
    expect(spoof).toContain('&lt;img');
    expect(spoof).toContain('onerror=alert(1)');
  });

  it('AC-6: link labels/urls stay escaped and javascript: URLs stay neutralized', () => {
    const link = articleHtml(doc('[<script>x</script>](https://example.com/a?b=1&c=2)'));
    expect(link).not.toMatch(/<script\b/i);
    expect(link).toMatch(/<a href="https:\/\/example\.com\/a\?b=1&amp;c=2"/);
    expect(link).toContain('&lt;script&gt;x&lt;/script&gt;');

    const hostile = articleHtml(doc('[click](javascript:alert(1))'));
    expect(hostile).not.toMatch(/href="javascript:/i);
  });

  it('AC-7: meta description cannot break out of the attribute with document HTML', () => {
    const html = articleHtml(doc('<script>alert("d")</script> trailing "quoted" text'));
    const descriptionMatch = html.match(/<meta name="description" content="([^"]*)" \/>/);
    expect(descriptionMatch?.[1]).toBeDefined();
    const description = descriptionMatch?.[1] ?? '';
    expect(description).not.toContain('<');
    expect(description).not.toContain('"d"');
    expect(
      html.slice(html.indexOf('<meta name="description"')).startsWith('<meta name="description"')
    ).toBe(true);
  });

  it('AC-8: legitimate markdown features still render through the sanitizer', () => {
    const html = articleHtml(
      doc('# Title kept\n\n**bold** and *italic* and `code` and [a link](https://example.com).')
    );
    const region = contentRegion(html);
    expect(region).toContain('<strong>bold</strong>');
    expect(region).toContain('<em>italic</em>');
    expect(region).toContain('<code>code</code>');
    expect(region).toContain('<a href="https://example.com" rel="noopener noreferrer">a link</a>');
    expect(html).toContain('<h1 id="title-kept">Title kept</h1>');
  });

  it('AC-9: inline code stash survives escaping (placeholder is escape-transparent)', () => {
    const html = articleHtml(doc('**bold with `a < b & c > d` code**'));
    expect(html).not.toMatch(/<strong><code>a < b/);
    expect(html).toContain('<code>a &lt; b &amp; c &gt; d</code>');
    expect(html).toContain('<strong>');
  });
});
