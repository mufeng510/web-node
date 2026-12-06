# Testing

## Unit and integration tests (Vitest)

```bash
bun run test            # or npx vitest run
bun run test:watch
bun run test:coverage   # enforces coverage thresholds
```

Tests live in `tests/unit/**`, run in jsdom, and stub `bun:sqlite` for the Node-based CI runner. The coverage gate is a ratchet: thresholds sit just below the current baseline and should only be raised.

## End-to-end tests (Playwright)

```bash
bun run test:e2e
```

E2E specs live in `tests/e2e/` and expect a running backend on `http://localhost:8080`. In CI the server is started separately (`CI=true` disables Playwright's own web server); locally `bun run dev` is reused if already running. CI runs the `chromium` and `mobile-chrome` projects; locally more devices are configured.

The setup-wizard specs are rerun-safe: they branch on `GET /api/v1/auth/setup-status`, because all projects share one database.

## Before opening a PR

```bash
bun run typecheck && bun run lint && bun run test && bun run build
```
