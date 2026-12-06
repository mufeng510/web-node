# Encryption

## At rest

- **`MASTER_ENCRYPTION_KEY`** (>= 32 characters, required) encrypts secrets stored in the database: git credentials, AI provider API keys and similar values. Keep it stable across upgrades and out of the repository.
- **Hashed secrets**: session tokens, CSRF tokens and MCP tokens are stored as hashes, so a database leak does not expose usable credentials.
- **Passwords** use argon2id hashes.

## In transit

Web Note itself serves HTTP. Put it behind a TLS-terminating reverse proxy (or VPN) for anything beyond localhost, so cookie authentication is not sent in clear text.

## What is *not* encrypted

Your notes are ordinary files on disk. Encryption at rest for the library filesystem (e.g. disk encryption) is the operator's responsibility.

## Operational rules

- Back up `MASTER_ENCRYPTION_KEY` separately from the database: without it, encrypted secrets cannot be recovered.
- Rotating the key requires re-encrypting stored secrets; do it with the app stopped and a verified backup.
