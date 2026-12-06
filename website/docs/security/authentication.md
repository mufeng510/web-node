# Authentication

## Setup

On a fresh instance, the first visit opens the setup wizard. Creating the first account also creates the admin user; afterwards the wizard is disabled.

## Login

- Passwords are hashed with **argon2id**.
- After `AUTH_MAX_LOGIN_ATTEMPTS` failures the account is locked for `AUTH_LOCKOUT_MINUTES`.
- A successful login creates a server-side session.

## Sessions

The session is an opaque token in an `HttpOnly`, `SameSite=Lax` cookie (`webnote_session`), valid for `SESSION_MAX_AGE_DAYS` (default 30). Sessions are stored hashed in the database and can be listed and revoked from Settings.

## CSRF

State-changing requests require `x-csrf-token`, paired with a separate CSRF cookie (double-submit, hash-stored server-side). The token rotates on login and after a stale-token error; the frontend retries once transparently.

## Account management

- **Logout** revokes the current session; **Logout all** revokes every other session.
- **Change password** requires the current password and ends the session (you sign in again).
- Admins can unlock or deactivate users and revoke their sessions.
