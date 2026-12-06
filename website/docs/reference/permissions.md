# Permissions

Web Note has two independent permission systems.

## Application roles (global)

- **admin**: manage users, settings, providers, backups, migrations, diagnostics.
- **user**: normal access to the libraries shared with them.

## Library membership (per library)

| Role | Typical ability |
|---|---|
| `viewer` | read files |
| `member` | read + write files |
| `admin` | manage members and library settings |

The **owner** is recorded on the library. The share API accepts `read` / `write` / `admin` and maps them to `viewer` / `member` / `admin`. A library marked `readOnly` rejects writes regardless of membership.

## Agent and MCP permissions

- **Agent tasks** accept per-tool permissions `allow` / `ask` / `deny` for read, search, create, edit, delete and git operations. (Accepted on the request; enforcement is being completed.)
- **MCP tokens** are scoped to one library with `read`, `write` and `git` booleans, and can expire.

## Enforcement

Access checks run in the backend (`checkLibraryAccess`) for every library-scoped route; the frontend hides actions only as a convenience, never as the control.
