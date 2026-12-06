# Development Setup

## Prerequisites

- **Bun** (the repo pins `packageManager: bun@1.1.0`; Bun 1.4 was used for verification)
- Node.js >= 20 for some tooling
- Git, and a C toolchain if native modules (argon2, libsql) need to compile

## Install

```bash
git clone https://github.com/mufeng510/web-node.git
cd web-node
bun install
```

## Local configuration

Create the data directories and a local encryption key, then run migrations:

```bash
export MASTER_ENCRYPTION_KEY=<at least 32 characters>
export DATA_ROOT=/tmp/wn-data
export APP_DATA_ROOT=/tmp/wn-appdata
export DATABASE_URL=file:/tmp/wn-appdata/webnote.db
bun run scripts/db:migrate.ts
```

## Run

```bash
bun run dev        # backend on :8080 + Vite dev server on :5173
```

`scripts/dev.ts` starts both. The Vite config has no `root`, so pass the frontend directory when running Vite directly (`vite src/frontend`).

## Useful scripts

`typecheck`, `lint` (Biome), `test` (Vitest), `test:coverage`, `test:e2e` (Playwright), `build`, `openapi:generate`, `types:generate`.
