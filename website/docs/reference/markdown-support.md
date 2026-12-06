# Markdown Support

Notes are plain Markdown files (`.md`, `.markdown`) stored in your library directories, so they remain usable by other tools.

## Rendering

The editor offers three modes: **WYSIWYG** (TipTap), **Source**, and **Read**. Read mode renders Markdown to HTML with `marked`, then sanitizes it with DOMPurify before inserting it into the page.

## Supported syntax

- Headings (with a generated outline and stable anchors), paragraphs, emphasis, blockquotes
- Ordered / unordered / task lists
- Tables, fenced code blocks, inline code
- Links and images
- `[[wiki links]]` for linking notes
- YAML frontmatter (parsed and indexed)

## Raw HTML

Inline HTML is allowed in Markdown, but active content (`<script>`, event handlers, `javascript:` URLs, `<iframe>`, `<object>`, `<embed>`, `<style>`, `<form>`, `<meta>`, `<base>`, `<link>`) is stripped before rendering. See [ADR-005-4](https://github.com/mufeng510/web-node/blob/main/docs/adr/005-4-markdown-xss-accepted-debt.md) for the sanitization details.

## Compatibility

Files stay Obsidian-compatible (`.obsidian` directories are hidden by default but respected). Attachments keep their original bytes.
