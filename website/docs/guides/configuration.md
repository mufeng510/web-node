# Configuration

Settings are grouped in the app's settings area (`/settings?tab=...`).

| Tab | What it configures |
|---|---|
| Account | Email, profile, font size |
| Security | Password change, active sessions, logout-all |
| Users | (admin) create users, roles, lock/unlock, revoke sessions |
| Audit | (admin) audit log browser |
| Git | Per-library remote, branch, credentials, auto-backup schedule |
| AI | Providers, default models, indexing |
| MCP | Tokens for MCP clients |
| Backup | Database backups (create, list) |
| Migration | Database migration status |
| Diagnostics | Health, storage, git state, providers, backups, export |

## Where values live

- **Server**: settings table, encrypted secrets, `.webnote/config.json` per library.
- **Browser**: `theme`, `locale`, `currentLibraryId`, sidebar widths, expanded folders.

## Environment

Deployment-level configuration (paths, ports, limits) comes from environment variables: see [Environment Variables](/docs/reference/environment-variables) and [Configuration](/docs/reference/configuration).
