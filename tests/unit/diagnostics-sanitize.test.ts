import { beforeEach, describe, expect, it, vi } from 'vitest';

// getEnv() 在密钥缺失时会 process.exit，必须在加载路由模块前设置。
process.env.MASTER_ENCRYPTION_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.DATA_ROOT = '/tmp';
process.env.APP_DATA_ROOT = '/tmp';

/** 假 DB 的可变状态；vi.hoisted 让 mock 工厂与测试共享同一份实例。 */
const state = vi.hoisted(() => ({
  rows: {} as Record<string, Record<string, unknown>[]>,
  existingTables: new Set<string>(),
  failingTables: new Set<string>(),
  sql: [] as string[],
}));

vi.mock('@backend/db/index', () => ({
  getDb: () => ({
    $client: {
      prepare(sql: string) {
        state.sql.push(sql);
        const isSqliteMaster = /sqlite_master/i.test(sql);
        const table = /\bFROM\s+([A-Za-z_][A-Za-z0-9_]*)/i.exec(sql)?.[1] ?? '';

        return {
          get(...params: unknown[]) {
            if (isSqliteMaster) {
              const name = String(params[params.length - 1] ?? '');
              return name && state.existingTables.has(name) ? { name } : undefined;
            }
            return {};
          },
          all() {
            if (state.failingTables.has(table)) throw new Error(`no such table: ${table}`);
            return state.rows[table] ?? [];
          },
        };
      },
    },
  }),
  closeDb: () => {},
  schema: {},
}));

// 路由带 admin 鉴权中间件：这里只测路由自身的查询/脱敏逻辑，放行即可。
vi.mock('@backend/middleware/auth.middleware', () => ({
  authMiddleware: () => async (_c: unknown, next: () => unknown) => next(),
  optionalAuthMiddleware: () => async (_c: unknown, next: () => unknown) => next(),
}));

const diagnosticsModule = await import('@backend/modules/diagnostics/routes');
const migrationModule = await import('@backend/modules/migration/routes');
const diagnostics = diagnosticsModule.default;
const migration = migrationModule.default;

type ExportBody = {
  success: boolean;
  data: Record<string, Record<string, unknown>[]>;
  meta: { exportedTables: string[]; failedTables: string[] };
};
type HealthBody = {
  data: { healthy: boolean; checks: Record<string, boolean>; notes?: string[] };
};

const SECRETS = {
  password_hash: '$argon2id$v=19$SECRET-PASSWORD-HASH',
  token_hash: 'SECRET-SESSION-TOKEN-HASH',
  api_key: 'sk-SECRET-API-KEY',
  credentials: 'ghp_SECRET_GIT_CREDENTIALS',
  secret: 'SECRET-WEBHOOK-SIGNING-KEY',
};

function resetState() {
  state.rows = {};
  state.existingTables = new Set();
  state.failingTables = new Set();
  state.sql = [];
}

beforeEach(resetState);

describe('诊断导出脱敏', () => {
  it('snake_case 敏感列的值不会出现在导出结果中，安全字段保留', async () => {
    state.rows = {
      users: [
        {
          id: 'u1',
          email: 'admin@example.com',
          password_hash: SECRETS.password_hash,
          role: 'admin',
        },
      ],
      sessions: [{ id: 's1', user_id: 'u1', token_hash: SECRETS.token_hash, expires_at: 1 }],
      mcp_tokens: [
        { id: 'm1', name: 'mcp', token_hash: 'SECRET-MCP-TOKEN-HASH', library_id: 'l1' },
      ],
      providers: [
        {
          id: 'p1',
          name: 'openai',
          base_url: 'https://api.openai.com',
          api_key: SECRETS.api_key,
          custom_headers: '{"Authorization":"Bearer SECRET-HEADER-KEY"}',
        },
      ],
      git_configs: [
        {
          id: 'g1',
          library_id: 'l1',
          credentials: SECRETS.credentials,
          remote_url: 'https://x/y.git',
        },
      ],
      // git_config / ai_index_config 可能内嵌凭据，按默认拒绝白名单整列排除。
      libraries: [
        {
          id: 'l1',
          name: 'lib',
          git_config: '{"credentials":"SECRET-EMBEDDED-CREDENTIALS"}',
          ai_index_config: '{"apiKey":"SECRET-EMBEDDED-KEY"}',
        },
      ],
      files: [{ id: 'f1', path: '/notes/a.md', name: 'a.md', hash: 'file-content-hash' }],
    };
    // 故意让一张表查询失败，验证不再静默跳过。
    state.failingTables.add('settings');

    const res = await diagnostics.request('/export');
    expect(res.status).toBe(200);
    const body = (await res.json()) as ExportBody;
    const raw = JSON.stringify(body);
    for (const secret of [
      ...Object.values(SECRETS),
      'SECRET-MCP-TOKEN-HASH',
      'SECRET-HEADER-KEY',
      'SECRET-EMBEDDED-CREDENTIALS',
      'SECRET-EMBEDDED-KEY',
    ]) {
      expect(raw).not.toContain(secret);
    }

    expect(body.data.users?.[0]).toEqual({ id: 'u1', email: 'admin@example.com', role: 'admin' });
    expect(body.data.providers?.[0]).toEqual({
      id: 'p1',
      name: 'openai',
      base_url: 'https://api.openai.com',
    });
    expect(body.data.files?.[0]).toMatchObject({ id: 'f1', path: '/notes/a.md' });

    expect(body.meta.exportedTables).toContain('users');
    expect(body.meta.exportedTables).not.toContain('settings');
    expect(body.meta.failedTables).toEqual(['settings']);
  });

  it('归一化后 camelCase / 大小写变体的敏感键也会被拦截（含无白名单的表）', () => {
    const row = diagnosticsModule.sanitizeExportRow('settings', {
      key: 'theme',
      value: 'dark',
      passwordHash: 'SECRET',
      Password_Hash: 'SECRET',
      TOKEN_HASH: 'SECRET',
      apiKey: 'SECRET',
      credentials: 'SECRET',
    });
    expect(row).toEqual({ key: 'theme', value: 'dark' });
  });

  it('白名单表新增未登记的字段时默认不导出（防止未来敏感字段泄漏）', () => {
    const row = diagnosticsModule.sanitizeExportRow('users', {
      id: 'u1',
      email: 'admin@example.com',
      future_secret_column: 'SECRET-NEW-FIELD',
    });
    expect(row).toEqual({ id: 'u1', email: 'admin@example.com' });
  });

  it('统一常量表覆盖已知敏感列，且安全列白名单不含任何敏感列', () => {
    for (const column of ['password_hash', 'token_hash', 'api_key', 'credentials']) {
      expect(diagnosticsModule.SENSITIVE_COLUMNS).toContain(column);
    }
    const sensitive = diagnosticsModule.SENSITIVE_COLUMNS.map(
      diagnosticsModule.normalizeColumnName
    );
    for (const columns of Object.values(diagnosticsModule.EXPORT_SAFE_COLUMNS)) {
      for (const column of columns) {
        expect(sensitive).not.toContain(diagnosticsModule.normalizeColumnName(column));
      }
    }
  });
});

describe('迁移状态查询使用真实表名', () => {
  it('/migration/status 返回 __drizzle_migrations 的数据，而非错表名的空列表', async () => {
    const expected = [{ id: 1, hash: 'abc123', created_at: 1700000000000 }];
    state.rows.__drizzle_migrations = expected;
    // 诱饵：若代码仍查旧表名，测试会拿到这份数据而失败。
    state.rows.drizzle_migrations = [{ id: 999, hash: 'WRONG-TABLE' }];

    const res = await migration.request('/status');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { migrations: unknown[] } };
    expect(body.data.migrations).toEqual(expected);
    expect(migrationModule.DRIZZLE_MIGRATIONS_TABLE).toBe('__drizzle_migrations');
    expect(state.sql.join('\n')).toContain('FROM __drizzle_migrations');
    expect(state.sql.some((sql) => /\bFROM\s+drizzle_migrations\b/i.test(sql))).toBe(false);
  });

  it('/health 在迁移表存在时健康，且查询正确表名', async () => {
    state.existingTables.add('__drizzle_migrations');

    const res = await diagnostics.request('/health');
    expect(res.status).toBe(200);
    const body = (await res.json()) as HealthBody;
    expect(body.data.healthy).toBe(true);
    expect(body.data.checks.migrations).toBe(true);
    expect(state.sql.join('\n')).toContain('FROM __drizzle_migrations');
  });

  it('/health 在迁移表不存在（尚未迁移）时不误判为不健康', async () => {
    const res = await diagnostics.request('/health');
    expect(res.status).toBe(200);
    const body = (await res.json()) as HealthBody;
    expect(body.data.healthy).toBe(true);
    expect(body.data.checks.migrations).toBe(true);
    expect(body.data.notes?.join(' ')).toContain('__drizzle_migrations');
    expect(state.sql.some((sql) => /\bFROM\s+drizzle_migrations\b/i.test(sql))).toBe(false);
  });
});
