# Docker

## Image

`ghcr.io/mufeng510/web-note` (tags are releases; `latest` follows the newest).

## Compose (recommended)

Use the image-based release compose from the repository:

```bash
curl -fLO https://raw.githubusercontent.com/mufeng510/web-node/main/docker-compose.release.yml
```

Minimal service:

```yaml
services:
  webnote:
    image: ghcr.io/mufeng510/web-note:latest
    ports:
      - "8080:8080"
    volumes:
      - ./data:/data
      - ./app-data:/app-data
    environment:
      - MASTER_ENCRYPTION_KEY=${MASTER_ENCRYPTION_KEY}
      - TZ=UTC
    restart: unless-stopped
```

## Volumes

| Path | Contents |
|---|---|
| `/data` | Your libraries (Markdown files) |
| `/app-data` | Database, backups, internal state |

## Ports and health

The container listens on 8080 and is checked with `GET /health`. The image runs as a non-root user and uses `tini` for signal handling; migrations run on startup.

## Required environment

`MASTER_ENCRYPTION_KEY` (>= 32 chars) is mandatory; see [Environment Variables](/docs/reference/environment-variables).
