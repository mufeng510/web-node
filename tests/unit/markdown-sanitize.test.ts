import { renderMarkdown } from '@/frontend/src/lib/renderMarkdown';
import { describe, expect, it } from 'vitest';

const hasScriptExec = (html: string) => /<script\b|<iframe\b|<object\b|<embed\b/i.test(html);
const hasEventHandler = (html: string) => /<[^>]*\son[a-z]+\s*=/i.test(html);
const hasJsUrl = (html: string) => /(?:href|src)\s*=\s*["']?\s*javascript:/i.test(html);

describe('renderMarkdown sanitization', () => {
  it('strips <script> tags', () => {
    const html = renderMarkdown('hello <script>alert(1)</script> world');
    expect(html).not.toMatch(/<script\b/i);
    expect(html).not.toContain('alert(1)');
    expect(html).toContain('hello');
  });

  it('strips inline event handlers (img onerror, onclick, onmouseover, onfocus)', () => {
    const html = renderMarkdown(
      '<img src=x onerror="alert(1)"><a href="https://x" onclick="alert(1)">y</a><div onmouseover="alert(1)">z</div><input onfocus="alert(1)">'
    );
    expect(hasEventHandler(html)).toBe(false);
  });

  it('strips javascript: URLs in href/src', () => {
    const html = renderMarkdown(
      '[x](javascript:alert(1)) <a href="javascript:alert(1)">y</a> <img src="javascript:alert(1)">'
    );
    expect(hasJsUrl(html)).toBe(false);
  });

  it('strips <iframe>, <object>, <embed>, <style>, <form>, <meta>, <base>, <link>', () => {
    const html = renderMarkdown(
      '<iframe src="evil"></iframe><object data="x"></object><embed src="x"><style>body{x}</style><form action="x"></form><meta http-equiv="x"><base href="x"><link rel="x">'
    );
    expect(hasScriptExec(html)).toBe(false);
    expect(html).not.toMatch(/<style\b/i);
    expect(html).not.toMatch(/<form\b/i);
    expect(html).not.toMatch(/<meta\b/i);
    expect(html).not.toMatch(/<base\b/i);
    expect(html).not.toMatch(/<link\b/i);
  });

  it('strips style attribute', () => {
    const html = renderMarkdown('<p style="background:url(javascript:alert(1))">x</p>');
    expect(html).not.toMatch(/\sstyle=/i);
  });

  it('keeps normal markdown: bold, italic, links(https), code, lists, tables, headings', () => {
    const md = `# Title

**bold** _em_ [link](https://example.com) \`code\`

- a
- b

| h1 | h2 |
|----|----|
| c  | d  |

\`\`\`js
const x = 1;
\`\`\``;
    const html = renderMarkdown(md);
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toMatch(/<em>em<\/em>/);
    expect(html).toContain('href="https://example.com"');
    expect(html).toMatch(/<code/);
    expect(html).toMatch(/<li/);
    expect(html).toMatch(/<table/);
    expect(html).toMatch(/<th/);
  });

  it('preserves heading id injected by applyHeadingIds', () => {
    const html = renderMarkdown('# Hello World\n\n## Second');
    expect(html).toMatch(/<h1[^>]*\sid="hello-world"/);
    expect(html).toMatch(/<h2[^>]*\sid="second"/);
  });

  it('does not let a heading inject attributes via crafted markdown', () => {
    const html = renderMarkdown('# x" onmouseover="alert(1)');
    // no onmouseover ATTRIBUTE on any tag (it may appear as harmless text)
    expect(html).not.toMatch(/<[^>]*\sonmouseover\s*=/i);
  });

  it('result is safe for dangerouslySetInnerHTML (no active content anywhere)', () => {
    const attacks = [
      '<script>alert(1)</script>',
      '<img src=x onerror=alert(1)>',
      '<svg onload=alert(1)></svg>',
      '<math><mtext><script>alert(1)</script></mtext></math>',
      '<a href="javascript:alert(1)">x</a>',
      '<a href="data:text/html,<script>alert(1)</script>">x</a>',
      '<details ontoggle=alert(1) open>x</details>',
      '<video><source onerror=alert(1)></video>',
      '<style><img src=x onerror=alert(1)></style>',
    ];
    for (const a of attacks) {
      const html = renderMarkdown(a);
      expect(hasScriptExec(html)).toBe(false);
      expect(hasEventHandler(html)).toBe(false);
      expect(hasJsUrl(html)).toBe(false);
    }
  });
});
