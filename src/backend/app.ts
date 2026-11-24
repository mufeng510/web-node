import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import type { Context, Next } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { getEnv } from './config/env.js';
import { getDb } from './db/index.js';
import { auditMiddleware } from './middleware/audit.js';
import type { Env } from './middleware/env.js';
import { errorHandler } from './middleware/error.js';
import aiAgentRoutes from './modules/ai/agent/routes.js';
import aiChatRoutes from './modules/ai/chat/routes.js';
import conversationRoutes from './modules/ai/conversations/routes.js';
import aiIndexRoutes from './modules/ai/index/routes.js';
import aiProviderRoutes from './modules/ai/providers/routes.js';
import auditRoutes from './modules/audit/routes.js';
import { csrfMiddleware } from './modules/auth/csrf.js';
import authRoutes from './modules/auth/routes.js';
import backupRoutes from './modules/backup/routes.js';
import diagnosticsRoutes from './modules/diagnostics/routes.js';
import editorRoutes from './modules/editor/routes.js';
import fileRoutes from './modules/files/routes.js';
import gitRoutes from './modules/git/routes.js';
import libraryRoutes from './modules/libraries/routes.js';
import mcpRoutes from './modules/mcp/routes.js';
import migrationRoutes from './modules/migration/routes.js';
import notificationRoutes from './modules/notifications/routes.js';
import searchRoutes from './modules/search/routes.js';
import settingsRoutes from './modules/settings/routes.js';
import taskRoutes from './modules/tasks/routes.js';
import userRoutes from './modules/users/routes.js';
import webhookRoutes from './modules/webhooks/routes.js';

export function createApp() {
  const env = getEnv();
  const app = new Hono<Env>();

  app.use('*', logger());
  app.use('*', async (c: Context, next: Next) => {
    const requestId = c.req.header('x-request-id') || createId();
    c.set('requestId', requestId);
    c.header('x-request-id', requestId);
    await next();
  });
  app.onError(errorHandler);
  app.use('*', auditMiddleware());

  // CSRF 防护：状态改变方法必须带有效的 x-csrf-token（token 由登录/初始化响应头下发）。
  // Hono 的中间件对之后注册的路由才生效，所以必须放在所有 api.route() 之前。
  app.use('/api/*', csrfMiddleware());

  // Never combine `*` with credentials: browsers reject it, and reflecting an
  // arbitrary Origin would weaken the CSRF boundary. Same-origin deployments
  // need no CORS middleware at all.
  const corsOrigin = env.CORS_ORIGIN || env.FRONTEND_URL;
  if (corsOrigin) {
    app.use(
      '/api/*',
      cors({
        origin: corsOrigin,
        allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowHeaders: ['Content-Type', 'Authorization', 'x-csrf-token', 'x-request-id'],
        // x-csrf-token 由登录/初始化响应头下发，前端必须能读到它
        exposeHeaders: ['x-request-id', 'x-csrf-token'],
        credentials: true,
        maxAge: 86400,
      })
    );
  }

  app.get('/health', (c) => {
    const db = getDb();
    try {
      db.$client.prepare('SELECT 1').get();
      return c.json({ status: 'healthy', timestamp: new Date().toISOString() });
    } catch {
      return c.json({ status: 'unhealthy', timestamp: new Date().toISOString() }, 503);
    }
  });

  const api = app.basePath('/api/v1');
  api.route('/auth', authRoutes);
  api.route('/users', userRoutes);
  api.route('/libraries', libraryRoutes);
  api.route('/files', fileRoutes);
  api.route('/search', searchRoutes);
  api.route('/editor', editorRoutes);
  api.route('/git', gitRoutes);
  api.route('/ai/providers', aiProviderRoutes);
  api.route('/ai/chat', aiChatRoutes);
  api.route('/ai/agent', aiAgentRoutes);
  api.route('/ai/index', aiIndexRoutes);
  api.route('/ai/conversations', conversationRoutes);
  api.route('/mcp', mcpRoutes);
  api.route('/tasks', taskRoutes);
  api.route('/audit', auditRoutes);
  api.route('/backup', backupRoutes);
  api.route('/migration', migrationRoutes);
  api.route('/diagnostics', diagnosticsRoutes);
  api.route('/notifications', notificationRoutes);
  api.route('/webhooks', webhookRoutes);
  api.route('/settings', settingsRoutes);

  // Unknown API routes must not fall through to the SPA index.html — the
  // frontend would try to parse HTML as an JSON envelope.
  app.all('/api/*', (c) =>
    c.json({ success: false, error: { code: 'NOT_FOUND', message: 'API endpoint not found' } }, 404)
  );

  // Serve frontend static files from dist/public (production build)
  const publicDir = resolve(process.cwd(), 'dist/public');
  if (existsSync(publicDir)) {
    app.use('/*', serveStatic({ root: './dist/public' }));
    app.get('*', serveStatic({ root: './dist/public', path: '/index.html' }));
  }

  return app;
}

function createId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `${timestamp}${random}`;
}
