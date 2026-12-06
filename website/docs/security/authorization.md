# Authorization

See also [Permissions](/docs/reference/permissions).

## Model

Web Note separates **global roles** (`admin` / `user`) from **per-library membership** (`viewer` / `member` / `admin`) plus the library **owner**.

## Where checks run

Every library-scoped route calls `checkLibraryAccess(userId, libraryId, requiredRole?)` on the server. The file, search, editor, git, AI and MCP modules all depend on it, so a shared library exposes only what the membership allows. The UI mirrors these rules, but hiding a button is not the security boundary.

## Read-only libraries

A library can be marked `readOnly`; all mutating file operations then fail even for members.

## Tokens

MCP bearer tokens are scoped to one library with `read`, `write`, `git` flags, so automation never inherits your full session.

## Admin surface

User management, settings, backups, migrations and diagnostics require the global `admin` role in addition to library access.
