# Git

Each library can have its own git remote for versioning and backup.

## Configure

1. Open the library's git settings (Settings → Git, or the diagnostics Git card).
2. Set the remote URL, branch, and auth type (`none`, `https` or `ssh`).
3. Add credentials if needed (stored encrypted with `MASTER_ENCRYPTION_KEY`).
4. Optionally enable **auto backup** with a cron schedule (default hourly).

## Common operations

- **Commit** library changes with a message.
- **Push** to the remote.
- **Pull** from the remote.

The diagnostics page shows branch, working-tree state, changed file count and remote.

## Notes

- Git operations run on the server, so the container needs `git` (the image includes it).
- SSH keys must be available to the server process.
- Auto-backup only commits; publishing still needs a push (configure it deliberately).
- Conflicts are reported as errors rather than silently resolved.
