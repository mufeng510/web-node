# Release Process

Releases are cut from `main` by the maintainers; the exact pipeline is defined in [`.github/workflows/release.yml`](https://github.com/mufeng510/web-node/blob/main/.github/workflows/release.yml).

## What a release produces

- A versioned container image published to `ghcr.io/mufeng510/web-note`.
- Release notes on GitHub.

## Using a release

Pin the image tag in your `.env` (`WEB_NOTE_VERSION`) or compose file:

```bash
docker compose pull
docker compose up -d
```

Database migrations run automatically when the container starts.

## Before upgrading

1. Back up `APP_DATA_ROOT` (database + backups) and your libraries.
2. Keep `MASTER_ENCRYPTION_KEY` unchanged and backed up.
3. Read the release notes for breaking changes.
4. Upgrade, then check `GET /health`.

If you run from source, `git pull && bun install && bun run build` is the equivalent.
