# Backup & Restore

## What to back up

| Item | Why |
|---|---|
| `APP_DATA_ROOT` (database, backups, trash) | users, sessions, settings, audit, file index |
| Library directories under `DATA_ROOT` | your actual Markdown and attachments |
| `MASTER_ENCRYPTION_KEY` | without it, stored secrets are unrecoverable |

## Built-in backups

- **Database backups** run automatically (`DB_BACKUP_ENABLED`, every `DB_BACKUP_INTERVAL_HOURS`, keeping `DB_BACKUP_RETENTION_COUNT`). They are listed under Settings → Backup and can also be created manually.
- **Git auto-backup** commits library changes on a cron schedule when git is configured for a library.
- **File trash**: deleted files go to `.webnote/trash` in their library and can be restored until cleanup.

## Restore the database

1. Stop the container.
2. Keep a copy of the current `webnote.db`.
3. Replace it with the backup you want.
4. Start the container and check `/health`.

Restoring a database also restores users and sessions from that point in time. Files on disk are not part of the database backup: restore libraries from your own file backups or git.
