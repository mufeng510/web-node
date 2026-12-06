# Changelog

Release notes are maintained on GitHub:

- [Releases](https://github.com/mufeng510/web-node/releases)

Each release lists the image tag (`ghcr.io/mufeng510/web-note:<version>`), notable changes and upgrade notes.

## Architecture decisions

Significant internal changes are documented as ADRs in `docs/adr/` (contract layer, OpenAPI generation, state management, Markdown sanitization, socket.io removal).

## Upgrading

```bash
docker compose pull
docker compose up -d
```

Migrations run automatically; see [Upgrade](/docs/deployment/upgrade).
