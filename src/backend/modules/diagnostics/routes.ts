import { Hono } from 'hono';
import { getEnv } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import { authMiddleware } from '../../middleware/auth.middleware.js';
import type { Env } from '../../middleware/env.js';
import { DRIZZLE_MIGRATIONS_TABLE } from '../migration/routes.js';

const diagnosticsRoutes = new Hono<Env>();

diagnosticsRoutes.use('*', authMiddleware(['admin']));

/**
 * 诊断导出中绝不允许出现的列名。真实 SQLite schema 使用 snake_case
 * （见 db/migrations/0000_outstanding_ink.sql），旧代码写成 camelCase 导致脱敏失效。
 * 这里额外收录可能内嵌凭据的配置列，以及 webhooks.secret。
 */
export const SENSITIVE_COLUMNS = [
  'password_hash',
  'token_hash',
  'api_key',
  'credentials',
  'secret',
  'git_config',
  'ai_index_config',
  'custom_headers',
] as const;

/** 归一化列名：snake_case / camelCase / kebab-case 视为同一列，堵住拼写变体。 */
export function normalizeColumnName(name: string): string {
  return name.replace(/[_-]/g, '').toLowerCase();
}

const SENSITIVE_KEYS = new Set(SENSITIVE_COLUMNS.map(normalizeColumnName));

/**
 * 含认证/集成凭据的表采用默认拒绝（default-deny）白名单：
 * 只有列出的列会被导出。今后这些表新增列时，未显式登记即自动排除，
 * 不会因漏改脱敏列表而泄漏新敏感字段。
 */
export const EXPORT_SAFE_COLUMNS: Record<string, readonly string[]> = {
  users: [
    'id',
    'email',
    'role',
    'is_active',
    'failed_login_attempts',
    'locked_until',
    'last_login_at',
    'created_at',
    'updated_at',
  ],
  sessions: ['id', 'user_id', 'device_info', 'ip', 'expires_at', 'created_at', 'last_activity_at'],
  mcp_tokens: [
    'id',
    'name',
    'library_id',
    'permissions',
    'expires_at',
    'revoked_at',
    'last_used_at',
    'created_at',
  ],
  providers: [
    'id',
    'name',
    'type',
    'base_url',
    'chat_model',
    'embed_model',
    'rerank_model',
    'capabilities',
    'is_default',
    'discovered_models',
    'last_tested_at',
    'last_test_result',
    'created_at',
    'updated_at',
  ],
  git_configs: [
    'id',
    'library_id',
    'remote_url',
    'branch',
    'auth_type',
    'auto_backup',
    'auto_backup_schedule',
    'last_backup_at',
    'last_commit_hash',
    'created_at',
    'updated_at',
  ],
  // libraries.git_config 可能内嵌加密后的 Git 凭据，整列不导出。
  libraries: ['id', 'name', 'path', 'owner_id', 'config', 'created_at', 'updated_at'],
};

/** 对导出行脱敏：先过全局敏感列黑名单，再按表应用安全列白名单。 */
export function sanitizeExportRow(
  table: string,
  row: Record<string, unknown>
): Record<string, unknown> {
  const safeColumns = EXPORT_SAFE_COLUMNS[table];
  const sanitized: Record<string, unknown> = {};
  for (const [column, value] of Object.entries(row)) {
    if (SENSITIVE_KEYS.has(normalizeColumnName(column))) continue;
    if (safeColumns && !safeColumns.includes(column)) continue;
    sanitized[column] = value;
  }
  return sanitized;
}

diagnosticsRoutes.get('/health', async (c) => {
  const db = getDb();
  const env = getEnv();

  const checks: Record<string, boolean> = {
    database: false,
    dataRoot: false,
    appDataRoot: false,
    migrations: false,
  };

  try {
    db.$client.prepare('SELECT 1').get();
    checks.database = true;
  } catch {}

  try {
    await import('node:fs/promises').then((fs) => fs.access(env.DATA_ROOT));
    checks.dataRoot = true;
  } catch {}

  try {
    await import('node:fs/promises').then((fs) => fs.access(env.APP_DATA_ROOT));
    checks.appDataRoot = true;
  } catch {}

  const healthNotes: string[] = [];

  try {
    // 先确认迁移表是否存在：全新库尚未执行迁移时没有该表，属于合法状态，
    // 不能因此把整个健康检查判为不健康（旧代码用错了表名，恒为 503）。
    const migrationsTable = db.$client
      .prepare('SELECT name FROM sqlite_master WHERE type = ? AND name = ?')
      .get('table', DRIZZLE_MIGRATIONS_TABLE) as { name: string } | undefined;

    if (!migrationsTable) {
      healthNotes.push(
        `migrations: table '${DRIZZLE_MIGRATIONS_TABLE}' not present; no migrations applied yet`
      );
    } else {
      await db.$client.prepare(`SELECT * FROM ${DRIZZLE_MIGRATIONS_TABLE} LIMIT 1`).all();
    }
    checks.migrations = true;
  } catch {
    // 真正的查询错误（锁库、表损坏等）才保留 checks.migrations = false → 503。
  }

  const healthy = Object.values(checks).every((v) => v === true);

  return c.json(
    {
      success: true,
      data: {
        healthy,
        checks,
        ...(healthNotes.length > 0 ? { notes: healthNotes } : {}),
        timestamp: new Date().toISOString(),
      },
    },
    healthy ? 200 : 503
  );
});

diagnosticsRoutes.get('/status', async (c) => {
  const db = getDb();
  const env = getEnv();

  const dbSize = db.$client
    .prepare('SELECT page_count * page_size as size FROM pragma_page_count(), pragma_page_size()')
    .get() as { size: number } | undefined;
  const userCount = db.$client.prepare('SELECT COUNT(*) as count FROM users').get() as
    | { count: number }
    | undefined;
  const libraryCount = db.$client.prepare('SELECT COUNT(*) as count FROM libraries').get() as
    | { count: number }
    | undefined;
  const fileCount = db.$client.prepare('SELECT COUNT(*) as count FROM files').get() as
    | { count: number }
    | undefined;
  const sessionCount = db.$client
    .prepare('SELECT COUNT(*) as count FROM sessions WHERE expires_at > datetime("now")')
    .get() as { count: number } | undefined;

  return c.json({
    success: true,
    data: {
      version: '0.1.0',
      environment: env.NODE_ENV,
      database: {
        size: dbSize?.size || 0,
        tables: {
          users: userCount?.count || 0,
          libraries: libraryCount?.count || 0,
          files: fileCount?.count || 0,
          activeSessions: sessionCount?.count || 0,
        },
      },
      storage: { dataRoot: env.DATA_ROOT, appDataRoot: env.APP_DATA_ROOT },
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      timestamp: new Date().toISOString(),
    },
  });
});

diagnosticsRoutes.get('/export', async (c) => {
  const db = getDb();

  const tables = [
    'users',
    'sessions',
    'libraries',
    'library_members',
    'files',
    'search_index',
    'ai_indexes',
    'ai_index_chunks',
    'conversations',
    'messages',
    'tasks',
    'task_steps',
    'task_rollbacks',
    'audit_logs',
    'git_configs',
    'git_commits',
    'providers',
    'mcp_tokens',
    'settings',
    'db_backups',
  ];

  const exportData: Record<string, unknown[]> = {};
  const failedTables: string[] = [];

  for (const table of tables) {
    try {
      // `[]` is bun:sqlite's ParamsType: no bindings are passed for this statement.
      const rows = db.$client.prepare<Record<string, unknown>, []>(`SELECT * FROM ${table}`).all();
      exportData[table] = rows.map((row) => sanitizeExportRow(table, row));
    } catch {
      // 不再静默跳过：失败的表名随响应返回，调用方可判断导出是否完整。
      failedTables.push(table);
    }
  }

  return c.json({
    success: true,
    data: exportData,
    meta: { exportedTables: Object.keys(exportData), failedTables },
  });
});

export default diagnosticsRoutes;
