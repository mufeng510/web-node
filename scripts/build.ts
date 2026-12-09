#!/usr/bin/env bun

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { $ } from 'bun';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');
const ROOT = resolve(__dirname, '..');

async function main() {
  console.log('🏗️  Building Web Note...');

  if (!existsSync(resolve(ROOT, 'dist'))) {
    mkdirSync(resolve(ROOT, 'dist'), { recursive: true });
  }

  console.log('📦 Installing dependencies...');
  await $`bun install --frozen-lockfile`.cwd(ROOT);

  // Gates, not advisories: any failure must stop the build (and therefore the
  // release) instead of shipping an unverified image.
  console.log('🔍 Running lint...');
  await $`bun run lint`.cwd(ROOT);

  console.log('🧪 Running tests...');
  // The release workflow exports NODE_ENV=production for the whole build step.
  // Tests must never inherit it: React's production build drops act(...) and
  // Vite resolves node builtins as browser stubs (node:crypto breaks). Vitest
  // only defaults NODE_ENV to 'test' when it is unset, so override explicitly.
  await $`bun run test`.cwd(ROOT).env({ ...process.env, NODE_ENV: 'test' });

  console.log('🏗️  Building frontend...');
  await $`bunx vite build`.cwd(ROOT);

  console.log('✅ Build complete!');
}

import { existsSync, mkdirSync } from 'node:fs';

main().catch((err) => {
  console.error('❌ Build failed:', err);
  process.exit(1);
});
