# FAQ

**Where are my notes stored?**
As plain Markdown files under `DATA_ROOT` (each library is a directory). The database only indexes them.

**Can I keep using Obsidian?**
Yes. Files stay Markdown, `.obsidian/` is respected (hidden by default), and wiki links work.

**Is there a desktop app?**
No. Web Note runs in the browser (installable as a PWA from the browser menu).

**Can several people use it?**
Yes. Admins create users; library owners share libraries with `read`/`write`/`admin` permissions.

**I forgot the admin password.**
An admin can reset another user's password from Users settings; with no admin available, you need database access. Login lockout clears after `AUTH_LOCKOUT_MINUTES`.

**I lost `MASTER_ENCRYPTION_KEY`.**
Encrypted secrets (git credentials, AI provider keys) cannot be recovered. Notes themselves are unaffected. Keep the key backed up.

**How do I update?**
Pull the new image tag and restart; migrations run on startup. See [Upgrade](/docs/deployment/upgrade).

**Is my data sent anywhere?**
Only to the AI providers you configure, when you use AI features.

**Why is a first write request returning 403?**
Web Note rotates CSRF tokens; the client retries once automatically. A manual `curl` must resend with the new `x-csrf-token`.
