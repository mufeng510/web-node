# Sharing

Web Note is multi-user: an admin creates users, and the library owner decides who can access a library.

## Share a library

1. Open the library settings as an owner or library admin.
2. Choose a user and a permission:
   - `read` -> viewer (read-only)
   - `write` -> member (read/write)
   - `admin` -> can manage the library and its members
3. Save. The member sees the library on their next load.

## Roles

See [Permissions](/docs/reference/permissions) for the global role vs. membership model.

## Transfer ownership

The owner can transfer a library to another user from the library settings.

## Revoke access

Remove the member entry; their next request to that library is rejected by the server.

## Tips

- Share a single library rather than your admin account.
- Use `read` for people who only need to consume notes.
- Mark a library `readOnly` if it should be browse-only for everyone.
