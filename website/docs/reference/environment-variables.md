# Environment Variables

Web Note reads configuration from environment variables at startup; invalid values abort the process with a message naming the field. Defaults below come from `src/backend/config/env.ts`.

## Core

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | `development` \| `production` \| `test` |
| `PORT` | `8080` | HTTP port |
| `DATA_ROOT` | `/data` | Root directory that holds your libraries |
| `APP_DATA_ROOT` | `/app-data` | Database, backups and internal state |
| `DATABASE_URL` | `file:./app-data/webnote.db` | libsql URL or `file:` path |
| `MASTER_ENCRYPTION_KEY` | **(required, >= 32 chars)** | Encrypts stored secrets (git credentials, AI provider keys) |
| `TZ` | `UTC` | Timezone |

## Sessions & auth

| Variable | Default |
|---|---|
| `SESSION_SECRET` | optional |
| `SESSION_MAX_AGE_DAYS` | `30` |
| `SESSION_CLEANUP_INTERVAL_HOURS` | `24` |
| `SESSION_COOKIE_NAME` | `webnote_session` |
| `CSRF_COOKIE_NAME` | `webnote_csrf` |
| `AUTH_MAX_LOGIN_ATTEMPTS` | `5` |
| `AUTH_LOCKOUT_MINUTES` | `5` |

## Background work

`LOG_LEVEL` (`info`), `LOG_RETENTION_DAYS` (`30`), `AUDIT_RETENTION_DAYS` (`90`),
`DB_BACKUP_ENABLED` (`true`), `DB_BACKUP_INTERVAL_HOURS` (`24`), `DB_BACKUP_RETENTION_COUNT` (`7`),
`FILE_WATCHER_DEBOUNCE_MS` (`300`), `FILE_WATCHER_MAX_EVENTS` (`1000`),
`SEARCH_INDEX_BATCH_SIZE` (`100`), `SEARCH_INDEX_DEBOUNCE_MS` (`1000`),
`AI_INDEX_BATCH_SIZE` (`50`), `AI_INDEX_CONCURRENCY` (`2`), `AI_INDEX_CHUNK_SIZE` (`512`), `AI_INDEX_CHUNK_OVERLAP` (`50`),
`AI_REQUEST_TIMEOUT_MS` (`120000`), `AI_STREAM_TIMEOUT_MS` (`300000`),
`AGENT_MAX_STEPS` (`50`), `AGENT_TASK_TIMEOUT_MS` (`600000`), `AGENT_CONCURRENCY` (`3`),
`MCP_TOKEN_DEFAULT_EXPIRY_DAYS` (`365`).

## Git

`GIT_AUTO_BACKUP_ENABLED` (`true`), `GIT_AUTO_BACKUP_DEFAULT_SCHEDULE` (`0 * * * *`).

## Networking

`CORS_ORIGIN` (optional), `FRONTEND_URL` (optional), `RATE_LIMIT_WINDOW_MS` (`60000`), `RATE_LIMIT_MAX_REQUESTS` (`100`).
