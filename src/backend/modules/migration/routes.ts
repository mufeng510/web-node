import { Hono } from 'hono';
import { getDb } from '../../db/index.js';
import { authMiddleware } from '../../middleware/auth.middleware.js';
import type { Env } from '../../middleware/env.js';

const migrationRoutes = new Hono<Env>();

/**
 * drizzle-kit 记录已应用迁移的真实表名（注意双下划线前缀）。
 * 导出给诊断模块的健康检查共用，避免两处各写一份字符串再次写错。
 */
export const DRIZZLE_MIGRATIONS_TABLE = '__drizzle_migrations';

migrationRoutes.use('*', authMiddleware(['admin']));

migrationRoutes.get('/status', async (c) => {
  const db = getDb();

  try {
    const result = await db.$client
      .prepare(`SELECT * FROM ${DRIZZLE_MIGRATIONS_TABLE} ORDER BY created_at DESC`)
      .all();
    return c.json({ success: true, data: { migrations: result } });
  } catch {
    return c.json({ success: true, data: { migrations: [] } });
  }
});

migrationRoutes.post('/run', async (c) => {
  return c.json(
    { success: false, error: { code: 'NOT_IMPLEMENTED', message: 'Use CLI for migrations' } },
    501
  );
});

export default migrationRoutes;
