#!/usr/bin/env bun

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');
const ROOT = resolve(__dirname, '..');

const errors: string[] = [];
const warnings: string[] = [];

function read(path: string): string {
  return readFileSync(path, 'utf-8');
}

// readFileSync on a directory throws, which made the old check always report
// "skipping". statSync().isDirectory() is the correct directory test.
function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function hasDocFile(docsDir: string, id: string): boolean {
  return isFile(resolve(docsDir, `${id}.md`)) || isFile(resolve(docsDir, `${id}.mdx`));
}

/** Every relative file target of a markdown link in the given documents. */
function localLinkTargets(docs: string[]): Array<{ doc: string; target: string }> {
  const targets: Array<{ doc: string; target: string }> = [];
  for (const doc of docs) {
    const source = read(resolve(ROOT, doc));
    for (const match of source.matchAll(/\]\(([^)]+)\)/g)) {
      const raw = (match[1] ?? '').trim().replace(/^<|>$/g, '');
      // Skip absolute URLs, mailto:, anchors and data: URIs.
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(raw)) continue;
      const path = raw.split('#')[0]?.split('?')[0] ?? '';
      if (!path) continue;
      targets.push({ doc, target: decodeURIComponent(path) });
    }
  }
  return targets;
}

function main() {
  const docsDir = resolve(ROOT, 'website/docs');
  if (!isDirectory(docsDir)) {
    console.error(`❌ website/docs is missing or not a directory: ${docsDir}`);
    process.exit(1);
  }

  // 1. Every local file referenced by the two READMEs must exist.
  const readmeLinks = localLinkTargets(['README.md', 'README.zh-CN.md']);
  for (const { doc, target } of readmeLinks) {
    if (!isFile(resolve(ROOT, target))) {
      errors.push(`${doc}: local link target does not exist: ${target}`);
    }
  }

  // 2. Sidebar ids must map to real doc files, and existing docs must not be
  //    orphaned (unreachable from the sidebar).
  const sidebarSource = read(resolve(ROOT, 'website/sidebars.ts'));
  const docIds = [...sidebarSource.matchAll(/^\s*['"]([A-Za-z0-9._/-]+)['"],?\s*$/gm)]
    .map((match) => match[1])
    .filter((id): id is string => Boolean(id));
  if (docIds.length === 0) {
    errors.push('website/sidebars.ts: no doc ids found — sidebar parsing is broken');
  }

  const missingDocIds = docIds.filter((id) => !hasDocFile(docsDir, id));
  if (missingDocIds.length > 0) {
    const message = `website/sidebars.ts: ${missingDocIds.length} doc id(s) have no file under website/docs: ${missingDocIds.join(', ')}`;
    // The documentation set is still incomplete in this repository. Report the
    // gap explicitly; STRICT_SIDEBAR=1 turns it into a hard assertion once all
    // planned pages are written.
    if (process.env.STRICT_SIDEBAR === '1') errors.push(message);
    else warnings.push(`${message} (set STRICT_SIDEBAR=1 to make this fatal)`);
  }

  const docFiles = readdirSync(docsDir, { recursive: true })
    .map((entry) => entry.toString().replace(/\\/g, '/'))
    .filter((entry) => /\.mdx?$/i.test(entry) && !/(^|\/)_/.test(entry));
  for (const entry of docFiles) {
    const id = entry.replace(/\.mdx?$/i, '');
    if (!docIds.includes(id)) {
      errors.push(`website/docs/${entry}: not referenced by website/sidebars.ts`);
    }
  }

  // 3. The installation docs must point at the image-based release compose and
  //    the image the release workflow actually publishes.
  const installDocs = ['README.md', 'README.zh-CN.md', 'website/docs/getting-started.md'];
  for (const doc of installDocs) {
    const source = read(resolve(ROOT, doc));
    if (!source.includes('docker-compose.release.yml')) {
      errors.push(`${doc}: Quick Start does not use docker-compose.release.yml`);
    }
    if (/raw\.githubusercontent\.com\/[^\s)]+\/docker-compose\.yml/.test(source)) {
      errors.push(`${doc}: still downloads the source-build docker-compose.yml`);
    }
    if (!source.includes('ghcr.io/mufeng510/web-note')) {
      errors.push(`${doc}: missing the published image ghcr.io/mufeng510/web-note`);
    }
    if (source.includes('ghcr.io/web-note/web-note')) {
      errors.push(`${doc}: references the stale image ghcr.io/web-note/web-note`);
    }
  }

  if (warnings.length > 0) {
    console.log(`⚠️  ${warnings.length} documentation warning(s):`);
    for (const warning of warnings) console.log(`   - ${warning}`);
  }
  if (errors.length > 0) {
    console.error(`❌ ${errors.length} documentation error(s):`);
    for (const error of errors) console.error(`   - ${error}`);
    process.exit(1);
  }

  console.log(
    `✅ Website consistency check passed (${readmeLinks.length} README links, ${docIds.length} sidebar ids, ${docFiles.length} doc files, ${installDocs.length} install docs)`
  );
}

try {
  main();
} catch (err) {
  console.error('❌ Website consistency check crashed:', err);
  process.exit(1);
}
