# MCP

Web Note exposes a Model Context Protocol manifest so AI tools can read and edit a library through a scoped token.

## Create a token

1. Open **Settings → MCP**.
2. Create a token for a library and choose permissions: `read`, `write`, `git`.
3. Copy the token: it is shown **once**.

Tokens can expire and can be revoked at any time.

## Use it

The manifest is available at:

```
GET /api/v1/mcp/<tokenId>/manifest
Authorization: Bearer <token>
```

The manifest is returned as JSON (`name`, `version`, `tools`). Configure your MCP-capable client with the server URL and the bearer token.

## Security

- A token is scoped to one library; it never grants admin access.
- Prefer `read` only unless the client must write.
- Revoke tokens you no longer use.
