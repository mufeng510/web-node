# Audit Log

Web Note records security-relevant actions in the `audit_logs` table.

## What is recorded

Authentication events (login, logout, failed login, password change), user administration (create/update/delete/unlock), sessions (create/revoke), library operations (create/update/delete/share/transfer), file operations (create/update/delete/move/rename/restore/permanent delete), git operations, AI provider changes, agent task lifecycle, MCP token creation/revocation and requests, settings updates, backups, restores and migrations.

Each row stores the acting user, library (when relevant), action, resource, metadata, IP and user agent.

## How it is written

Entries are queued in memory and flushed to the database in batches (every few seconds, and on graceful shutdown). The queue is bounded, so a database outage cannot exhaust memory.

## Reading it

Admins can browse the log under **Settings → Audit**. Entries older than `AUDIT_RETENTION_DAYS` (default 90) are cleaned up.

## Privacy

Metadata can include email addresses or file paths; treat audit exports as personal data.
