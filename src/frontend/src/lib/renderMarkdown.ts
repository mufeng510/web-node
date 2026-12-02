import DOMPurify from 'isomorphic-dompurify';
import { marked } from 'marked';
import { applyHeadingIds, outlineOf } from './markdownOutline';

/**
 * Render Markdown to SAFE HTML for `dangerouslySetInnerHTML`.
 *
 * Pipeline order matters (mXSS): sanitize `marked.parse` output FIRST (and it
 * runs `applyHeadingIds`, which re-parses via innerHTML + injects a safe `id`),
 * then sanitize the final string AGAIN. `applyHeadingIds` only injects a slugged
 * `id` (slugify strips quotes/angle brackets), but a second pass is defense in
 * depth. `dangerouslySetInnerHTML` receives sanitized output only.
 */

const SANITIZE_CONFIG = {
  // Drop active/embedding/form elements; DOMPurify already removes <script>,
  // on* event handlers, javascript:/data-script URLs, etc. This is defense in
  // depth + a readable allowlist stance, not a weakening.
  FORBID_TAGS: [
    'script',
    'style',
    'iframe',
    'frame',
    'frameset',
    'object',
    'embed',
    'applet',
    'form',
    'input',
    'button',
    'select',
    'textarea',
    'option',
    'link',
    'meta',
    'base',
    'noscript',
    'template',
    'svg',
    'math',
  ],
  FORBID_ATTR: [
    'style',
    'onerror',
    'onclick',
    'onload',
    'onmouseover',
    'onmouseenter',
    'onmouseleave',
    'onmousedown',
    'onmouseup',
    'onfocus',
    'onblur',
    'onchange',
    'oninput',
    'onsubmit',
    'onreset',
    'onkeydown',
    'onkeyup',
    'onkeypress',
    'ondblclick',
    'oncontextmenu',
    'onwheel',
    'oncopy',
    'oncut',
    'onpaste',
    'onanimationstart',
    'onanimationend',
    'ontransitionend',
    'onpointerdown',
    'onpointerup',
  ],
};

function sanitize(html: string): string {
  return DOMPurify.sanitize(html, { ...SANITIZE_CONFIG });
}

export function renderMarkdown(content: string): string {
  const rawHtml = marked.parse(content) as string;
  const sanitized = sanitize(rawHtml);
  const withIds = applyHeadingIds(sanitized, outlineOf(content));
  return sanitize(withIds);
}
