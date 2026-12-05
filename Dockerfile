# Multi-stage build for Web Note
# Stage 1: Build frontend and backend
FROM oven/bun:1-alpine AS builder

WORKDIR /app

# Install build dependencies (npm needed for node-gyp upgrade)
RUN apk add --no-cache python3 make g++ sqlite-dev npm git

# Copy package files
COPY package.json bun.lock* ./

# Upgrade node-gyp to support Node 26, then install deps
RUN npm install -g node-gyp@latest
RUN bun install --frozen-lockfile

# Copy source code
COPY . .

# Generate types and OpenAPI
RUN bun run types:generate
RUN bun run openapi:generate

# Build frontend
RUN bunx vite build

# Prune devDependencies before the runtime stage copies node_modules.
# drizzle-kit stays installed: docker-entrypoint.sh runs migrations at startup.
RUN rm -rf node_modules && bun install --frozen-lockfile --production

# Stage 2: Production image
FROM oven/bun:1-alpine AS runner

WORKDIR /app

# Install runtime dependencies (git required for git auto-backup/push/pull)
RUN apk add --no-cache sqlite-libs tini git

# Create non-root user (GID 1000 may already exist in base image)
RUN addgroup -g 1001 -S webnote 2>/dev/null || true && \
    adduser -u 1001 -S webnote -G webnote 2>/dev/null || adduser -S webnote -G webnote || true

# Create data directories
RUN mkdir -p /data /app-data && \
    chown -R webnote:webnote /data /app-data

# Copy built artifacts
COPY --from=builder --chown=webnote:webnote /app/dist ./dist
COPY --from=builder --chown=webnote:webnote /app/node_modules ./node_modules
COPY --from=builder --chown=webnote:webnote /app/package.json ./

# Copy backend source (needed for Bun to run TypeScript directly)
COPY --from=builder --chown=webnote:webnote /app/src/backend ./src/backend

# Shared contract layer + tsconfig (Bun resolves the @shared/* path alias from it)
COPY --from=builder --chown=webnote:webnote /app/src/shared ./src/shared
COPY --from=builder --chown=webnote:webnote /app/tsconfig.json ./

# Copy only the migration script used by the entrypoint
COPY --from=builder --chown=webnote:webnote /app/scripts/db:migrate.ts ./scripts/db:migrate.ts

# Copy Drizzle config and migrations
COPY --from=builder --chown=webnote:webnote /app/drizzle.config.ts ./
COPY --from=builder --chown=webnote:webnote /app/src/backend/db/migrations ./src/backend/db/migrations

# Copy entrypoint script
COPY --from=builder --chown=webnote:webnote /app/docker-entrypoint.sh ./
RUN chmod +x ./docker-entrypoint.sh

# Set environment
ENV NODE_ENV=production
ENV PORT=8080
ENV DATA_ROOT=/data
ENV APP_DATA_ROOT=/app-data
ENV DATABASE_URL=file:/app-data/webnote.db

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:8080/health || exit 1

# Switch to non-root user
USER webnote

# Expose port
EXPOSE 8080

# Use tini for proper signal handling
ENTRYPOINT ["/sbin/tini", "--", "./docker-entrypoint.sh"]

# Start application
CMD ["bun", "run", "src/backend/index.ts"]