# Security Best Practices

## Deployment

- Put Web Note behind **HTTPS** (reverse proxy or VPN). The app serves HTTP itself.
- Do not expose port 8080 directly to the internet.
- Run as a non-root user (the container does).
- Keep the host, Bun runtime and image updated.

## Secrets

- Generate `MASTER_ENCRYPTION_KEY` with `openssl rand -base64 32` and back it up separately.
- Never commit `.env` files; the repository already ignores them.
- Use dedicated library users instead of sharing the admin account.

## Access

- Give `viewer` to people who only need to read; reserve `admin` membership for library managers.
- Mark libraries `readOnly` where nobody should edit.
- Create expiring MCP tokens with the narrowest `read`/`write`/`git` flags.
- Review active sessions and revoke the ones you do not recognize.

## Content

- Markdown preview output is sanitized (DOMPurify) and the app sends a restrictive CSP. Still treat shared libraries as semi-trusted input.
- Keep regular backups of `APP_DATA_ROOT` and your libraries.

## Reporting

If you find a vulnerability, report it privately to the maintainers rather than opening a public issue with exploit details.
