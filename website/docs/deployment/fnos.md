# fnOS (NAS)

Web Note runs on fnOS through Docker. The repository includes `scripts/fnos:package.ts` for packaging a fnOS app, but the supported deployment path is the container described in [Docker](/docs/deployment/docker).

## Outline

1. Install Docker (the fnOS app center provides a Docker app).
2. Create two directories on your storage volume, e.g. `/volume1/docker/webnote/data` and `/volume1/docker/webnote/app-data`.
3. Create a compose file or a container with:
   - image `ghcr.io/mufeng510/web-note`
   - port `8080`
   - bind mounts to those two directories (`/data`, `/app-data`)
   - a `MASTER_ENCRYPTION_KEY` environment variable (>= 32 chars)
4. Start it and open `http://<nas-ip>:8080`.

## Notes

- Keep the two directories on a volume with snapshots if available.
- The SQLite database lives in `app-data`; do not put it on a network share that does not support file locking.
- Put a TLS reverse proxy in front if the NAS is reachable from outside your LAN.
