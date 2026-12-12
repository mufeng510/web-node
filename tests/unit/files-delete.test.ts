import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Env } from '@backend/middleware/env.js';
import { errorHandler } from '@backend/middleware/error.js';
import fileRoutes from '@backend/modules/files/routes.js';
import { getTrashRelativePath, rewriteChildPath } from '@backend/modules/files/trash.js';
import { checkLibraryAccess } from '@backend/modules/libraries/access.js';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@backend/middleware/auth.middleware', () => ({
  authMiddleware:
    () => async (c: { set: (key: string, value: string) => void }, next: () => Promise<void>) => {
      c.set('userId', 'test-user');
      c.set('userRole', 'admin');
      await next();
    },
}));

vi.mock('@backend/modules/libraries/access', () => ({
  checkLibraryAccess: vi.fn(),
}));

// 当前环境里 zod 3.25.76 的命名导出 `z` 在 Vitest 下为 undefined（默认导出正常），
// 这里补回 `z` 以加载真实的 env 配置模块。
vi.mock('zod', async (importOriginal) => {
  const actual = await importOriginal<typeof import('zod')>();
  return { ...actual, z: actual };
});

const dbState = vi.hoisted(() => ({
  rows: [] as { id: string; path: string }[],
  updates: [] as { path?: string }[],
  currentPath: '',
}));

vi.mock('@backend/db/index', () => ({
  getDb: () => ({
    query: {
      files: {
        findFirst: async () => dbState.rows.find((row) => row.path === dbState.currentPath) ?? null,
      },
    },
    update: () => ({
      set: (values: { path?: string }) => {
        dbState.updates.push(values);
        return { where: async () => {} };
      },
    }),
    select: () => ({
      from: () => ({
        where: async () =>
          dbState.rows.filter((row) => row.path.startsWith(`${dbState.currentPath}/`)),
      }),
    }),
  }),
  closeDb: vi.fn(),
  schema: {},
}));

const mockedAccess = vi.mocked(checkLibraryAccess);

let dataRoot: string;
let libraryRoot: string;

function app(): Hono<Env> {
  const app = new Hono<Env>();
  app.route('/files', fileRoutes);
  app.onError(errorHandler);
  return app;
}

beforeAll(async () => {
  process.env.MASTER_ENCRYPTION_KEY = 'test-master-key-0123456789abcdef';
  dataRoot = await mkdtemp(join(tmpdir(), 'webnote-delete-'));
  process.env.DATA_ROOT = dataRoot;
  libraryRoot = join(dataRoot, 'notes');
  await mkdir(libraryRoot, { recursive: true });
});

afterAll(async () => {
  await rm(dataRoot, { recursive: true, force: true });
});

beforeEach(() => {
  dbState.rows = [];
  dbState.updates = [];
  dbState.currentPath = '';
  mockedAccess.mockResolvedValue({ library: { id: 'lib1', path: libraryRoot } } as never);
});

async function trashEntries(): Promise<string[]> {
  const trashDir = join(libraryRoot, '.webnote', 'trash');
  if (!existsSync(trashDir)) return [];
  return readdir(trashDir);
}

describe('DELETE 文件/文件夹', () => {
  it('磁盘存在但数据库无行的文件夹也能删除', async () => {
    await mkdir(join(libraryRoot, 'orphan', 'sub'), { recursive: true });
    await writeFile(join(libraryRoot, 'orphan', 'sub', 'a.md'), '# a');
    dbState.currentPath = 'orphan';

    const res = await app().request('/files/lib1/orphan', { method: 'DELETE' });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(existsSync(join(libraryRoot, 'orphan'))).toBe(false);
    expect(dbState.updates).toHaveLength(0);

    const entries = await trashEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toContain('orphan');
    expect(existsSync(join(libraryRoot, '.webnote', 'trash', entries[0]!, 'sub', 'a.md'))).toBe(
      true
    );
  });

  it('数据库有行但磁盘不存在时返回 404 而不是 500', async () => {
    dbState.rows = [{ id: 'ghost', path: 'ghost.md' }];
    dbState.currentPath = 'ghost.md';

    const res = await app().request('/files/lib1/ghost.md', { method: 'DELETE' });

    expect(res.status).toBe(404);
    expect(dbState.updates).toHaveLength(0);
  });

  it('磁盘和数据库都没有时返回 404', async () => {
    dbState.currentPath = 'missing.md';

    const res = await app().request('/files/lib1/missing.md', { method: 'DELETE' });

    expect(res.status).toBe(404);
  });

  it('不允许删除库的系统目录 .webnote', async () => {
    await mkdir(join(libraryRoot, '.webnote', 'trash'), { recursive: true });
    dbState.currentPath = '.webnote';

    const res = await app().request('/files/lib1/.webnote', { method: 'DELETE' });

    expect(res.status).toBe(400);
    expect(existsSync(join(libraryRoot, '.webnote'))).toBe(true);
  });

  it('文件夹自身的行与子行一起改写到回收站前缀', async () => {
    await mkdir(join(libraryRoot, 'folder', 'sub'), { recursive: true });
    await writeFile(join(libraryRoot, 'folder', 'sub', 'b.md'), '# b');
    dbState.rows = [
      { id: 'parent', path: 'folder' },
      { id: 'child', path: 'folder/sub/b.md' },
    ];
    dbState.currentPath = 'folder';

    const res = await app().request('/files/lib1/folder', { method: 'DELETE' });

    expect(res.status).toBe(200);
    expect(dbState.updates).toHaveLength(2);
    const parentPath = dbState.updates[0]!.path!;
    expect(parentPath).toMatch(/^\.webnote\/trash\//);
    expect(dbState.updates[1]!.path).toBe(`${parentPath}/sub/b.md`);
  });

  it('文件删除沿用原有行为：行指向回收站相对路径', async () => {
    await writeFile(join(libraryRoot, 'note.md'), '# note');
    dbState.rows = [{ id: 'f1', path: 'note.md' }];
    dbState.currentPath = 'note.md';

    const res = await app().request('/files/lib1/note.md', { method: 'DELETE' });

    expect(res.status).toBe(200);
    expect(dbState.updates).toHaveLength(1);
    expect(dbState.updates[0]!.path).toMatch(/^\.webnote\/trash\/\d+_note\.md_/);
  });
});

describe('回收站路径辅助函数', () => {
  it('getTrashRelativePath 扁平化路径并带时间戳和 id', () => {
    expect(getTrashRelativePath('a/b.md', 123, 'xyz')).toBe('.webnote/trash/123_a_b.md_xyz');
  });

  it('同名不同目录的路径生成不同条目', () => {
    const one = getTrashRelativePath('a/b.md', 123, 'id1');
    const two = getTrashRelativePath('a_b.md', 123, 'id2');
    expect(one).not.toBe(two);
  });

  it('rewriteChildPath 保留旧前缀之后的完整后缀', () => {
    expect(rewriteChildPath('folder/sub/b.md', 'folder', '.webnote/trash/x')).toBe(
      '.webnote/trash/x/sub/b.md'
    );
  });
});
