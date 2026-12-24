// UNIT_TEST_JUSTIFIED: pure document extraction and origin validation without I/O.
import { describe, expect, it } from 'vitest';
import { documentContent, readerOrigin } from './link-check.ts';

const origin = 'https://reader.example';
const page = (body: string, title = 'Rock &amp; roll') =>
  `<html><head><title>Ignore this</title></head><body><article>
   <h1 class="reading-title">${title}</h1><p>date</p>
   <div class="measure typeset">${body}</div></article></body></html>`;
const content = (body: string) => documentContent(page(body), origin, 'share-old-name');

describe('LNK-002 AC-1 and AC-2 document identity', () => {
  it('reads the visible title and nested prose, ignoring scripts, comments, page code and entity spelling', () => {
    const left = documentContent(
      page('<p>caf&eacute;<!--x--><script>ghost</script> &amp; <b>tea</b></p><div>more</div>last'),
      origin,
      'share-old-name'
    );
    expect(left?.title).toBe('Rock & roll');
    expect(left).toEqual(
      documentContent(
        '<h1>Rock &#38; roll</h1><div class="content"><div>café &#x26; tea</div><p>more</p>last</div>',
        origin,
        'share-old-name'
      )
    );
    expect(content('part<em>ial</em>')).toEqual(content('partial'));
    expect(content('a b')).not.toEqual(content('ab'));
  });

  it('preserves late changes and the position, kind and destination of targets', () => {
    const prose = 'word '.repeat(1000);
    expect(content(`${prose}one`)).not.toEqual(content(`${prose}two`));
    const anchor = '<a href="/next">go</a>';
    expect(content(`see ${anchor}`)).not.toEqual(content(`see${anchor}`));
    expect(content(anchor)).toEqual(content(`<a href="${origin}/next">go</a>`));
    expect(content(anchor)).not.toEqual(content('<a href="/previous">go</a>'));
    expect(content(`go ${anchor}`)).not.toEqual(content(`${anchor} go`));
    expect(content('<img src="/a">')).not.toEqual(content('<img src="/b">'));
    expect(content('<a href="/a"></a>')).not.toEqual(content('<img src="/a">'));
    expect(content('a<a href="/next">bc</a>')).not.toEqual(content('a<a href="/next">b</a>c'));
  });

  it('F-LNK-002-1 resolves either reader origin consistently without masking external destinations', () => {
    const baseline = 'https://docs.holocrnlib.com';
    const link = (host: string) => page(`<a href="${host}/d/other?x=1#ref">more</a>`);
    const fromReader = documentContent(link(baseline), origin, 'share-old-name', baseline);
    const fromBaseline = documentContent(link(baseline), baseline, 'share-old-name', origin);
    expect(fromReader).not.toBeNull();
    expect(fromReader).toEqual(fromBaseline);
    expect(documentContent(link(origin), baseline, 'share-old-name', origin)).toEqual(fromReader);
    expect(
      documentContent(link(`${baseline}.example`), origin, 'share-old-name', baseline)
    ).not.toEqual(fromReader);
  });

  it('F-LNK-002-3 keeps visible whitespace through inline markup in preformatted text only', () => {
    expect(content('<pre><code>A  <span>B</span>\n C</code></pre>')).not.toEqual(
      content('<pre><code>A B C</code></pre>')
    );
    expect(content('<pre>line\n    <a href="/next">go</a>\nend</pre>')).not.toEqual(
      content('<pre>line\n<a href="/next">go</a>\nend</pre>')
    );
    expect(content('<p>A  <span>B</span>\n C</p>')).toEqual(content('<p>A B C</p>'));
  });

  it('collects each own figure once, even when rendered twice, and never adopts a foreign host', () => {
    const path = '/d/share-old-name/assets/a%20b';
    expect(
      content(`<img src="${path}"><img src="${origin}${path}"><img src="//other.example${path}x">`)
        ?.figures
    ).toEqual(new Map([['a%20b', 'a b']]));
  });

  it('F-LNK-002-2 and F-LNK-002-4 keep path separators distinct from escaped slashes and literal percents', () => {
    const prefix = '/d/share-old-name/assets/';
    const body = ['a/b', 'a%2Fb', 'a/%FF', 'a/%25FF', 'a/b?x=1#here', '%2e%2e/other']
      .map((path) => `<img src="${prefix}${path}">`)
      .join('');
    expect(content(body)?.figures).toEqual(
      new Map([
        ['a/b', 'a/b'],
        ['a%2Fb', 'a/b'],
        ['a/%FF', 'a/%FF'],
        ['a/%25FF', 'a/%FF'],
      ])
    );
  });

  it('rejects incomplete bodies, shells and script-only lookalikes', () => {
    for (const html of [
      '<article>unavailable</article>',
      '<script><h1>x</h1><div class="typeset">x</div></script>',
      '<h1>x</h1><div class="typeset">cut',
      page('abc').split('</article>')[0] ?? '',
      '<div class="typeset">no title</div>',
    ]) {
      expect(documentContent(html, origin, 'share-old-name')).toBeNull();
    }
  });
});

it('AC-4 accepts bare HTTPS or loopback origins and rejects URL decorations before normalization', () => {
  expect(readerOrigin('https://READER.example:443/')).toBe(origin);
  expect(readerOrigin('http://[::1]:9999')).toBe('http://[::1]:9999');
  expect(readerOrigin('http://localhost:8080')).toBe('http://localhost:8080');
  for (const value of [
    'http://reader.example',
    'file:///etc',
    `${origin}/d/..`,
    `${origin}?`,
    `${origin}#`,
    'https://@reader.example',
    'https://name@reader.example',
    'http://127.0.0.1.evil',
    'https://a\\b',
  ]) {
    expect(readerOrigin(value)).toBeNull();
  }
});
