# Upgrade

## Docker

1. **Back up first**: copy `APP_DATA_ROOT` (database + backups) and keep `MASTER_ENCRYPTION_KEY`.
2. Note the new release tag.
3. Update the tag (`.env` `WEB_NOTE_VERSION` or the compose file).
4. Pull and recreate:

```bash
docker compose pull
docker compose up -d
```

Migrations run automatically when the container starts. Watch the logs for errors, then check `GET /health`.

## From source

```bash
git pull
bun install
bun run build
# restart the backend process
```

## Rollback

Stop the app, restore the previous image tag **and** the matching database backup (migrations are forward-only), then start again.
