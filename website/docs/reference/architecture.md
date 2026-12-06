# Architecture

Web Note is a single self-hosted service: a Hono API running on Bun serves the JSON API and the built React SPA.

```
Browser (React SPA)
   |  /api/v1/*  (session cookie + CSRF header)
Hono API on Bun  ──  SQLite (libsql) via Drizzle
   |                    |
   |                    └─ metadata: users, libraries, files, settings, audit
   └─ Library directories on disk (Markdown files, .webnote/, trash)
```

## Layers

- **Contract** (`src/shared/`): response envelope (`ApiResult`), request/response Zod schemas and DTOs shared by both sides.
- **Backend** (`src/backend/`): `app.ts` mounts ~20 route modules under `/api/v1` (auth, users, libraries, files, search, editor, git, ai, mcp, tasks, audit, backup, migration, diagnostics, notifications, webhooks, settings). Cross-cutting middleware handles request ids, errors, audit and CSRF.
- **Frontend** (`src/frontend/`): React + React Router + TanStack Query. Server data lives in Query caches, the session in Context, UI preferences in small persisted modules, and deep links in the route.
- **Storage**: library content is plain Markdown on disk; the database indexes files and holds application state.

## Design notes

The API is cookie-authenticated with CSRF protection (double-submit). Markdown preview output is sanitized before rendering. The OpenAPI document is generated from the shared schemas (`openapi.json`).
