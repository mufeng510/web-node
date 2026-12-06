# API Reference

The API lives under `/api/v1` and is described by the generated OpenAPI document at [`openapi.json`](https://github.com/mufeng510/web-node/blob/main/openapi.json) in the repository.

## Response envelope

Successful JSON responses use:

```json
{ "success": true, "data": { } }
```

Errors use a failure envelope (`error.code`, `error.message`, optional `details`, `requestId`, `retryable`). Some acknowledgement endpoints return only `{ "success": true }`. `/health` is served at the root and returns `{ "status": "healthy", "timestamp": "..." }` without the envelope.

## Authentication

Browser calls authenticate with the `webnote_session` cookie. State-changing requests (`POST`/`PATCH`/`PUT`/`DELETE`) also require the `x-csrf-token` header. The token is issued in the `x-csrf-token` response header on login/setup and rotates; the frontend retries once automatically when the server reports a stale token.

MCP clients instead use an `Authorization: Bearer <token>` header for the MCP manifest.

## Errors

| Status | Meaning |
|---|---|
| 400 | Validation error |
| 401 | Not authenticated |
| 403 | Forbidden (or CSRF token stale) |
| 404 | Not found |
| 409 | Conflict (e.g. concurrent edit) |
| 429 | Rate limited |
| 500 | Unexpected error |

## Scope

The OpenAPI document covers the core routes; not every endpoint is documented yet. The source of truth for shapes is `src/shared/schemas`.
