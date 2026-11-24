#!/usr/bin/env bun

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { $ } from 'bun';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');
const ROOT = resolve(__dirname, '..');

async function main() {
  console.log('🔧 Starting development server...');

  await $`bun install --frozen-lockfile`.cwd(ROOT);

  console.log('📦 Running database migrations...');
  await $`bun run db:migrate`.cwd(ROOT);

  console.log('🚀 Starting backend and Vite dev server...');
  // The Vite root is src/frontend (that is where index.html lives), and the
  // proxy in vite.config.ts forwards /api and /events to the backend on 8080.
  await Promise.all([
    $`bun run src/backend/index.ts`.cwd(ROOT),
    $`bunx vite src/frontend --host 0.0.0.0`.cwd(ROOT),
  ]);
}

main().catch((err) => {
  console.error('❌ Dev server failed:', err);
  process.exit(1);
});
