import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fileRoutes from '@backend/modules/files/routes.js';
import { checkLibraryAccess } from '@backend/modules/libraries/access.js';
import { PathTraversalError, SymlinkEscapeError } from '@backend/utils/errors.js';
import {
  getAbsolutePath,
  getLibraryRoot,
  getRelativePath,
  isPathInLibrary,
  validateSymlink,
} from '@backend/utils/path.js';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

process.env.MASTER_ENCRYPTION_KEY = 'test-master-key-0123456789abcdef01234567';

vi.mock('@backend/middleware/auth.middleware.js', () => ({
  authMiddleware:
    () => async (c: { set: (key: string, value: string) => void }, next: () => Promise<void>) => {
      c.set('userId', 'test-user');
      c.set('userRole', 'admin');
      await next();
    },
}));

vi.mock('@backend/modules/libraries/access.js', () => ({
  checkLibraryAccess: vi.fn(),
}));

const capturedTrashPaths: string[] = [];

vi.mock('@backend/db/index.js', () => ({
  getDb: () => ({
    query: {
      files: {
        findFirst: async () => ({ id: 'f1', version: 1 }),
        findMany: async () => [],
      },
    },
    update: () => ({
      set: (values: { path?: string }) => {
        if (values.path !== undefined) capturedTrashPaths.push(values.path);
        return { where: async () => {} };
      },
    }),
    select: () => ({
      from: () => ({ where: async () => [] }),
    }),
    insert: () => ({ values: async () => {} }),
  }),
  closeDb: vi.fn(),
  schema: {},
}));

let dataRoot: string;
let libraryRoot: string;

function app(): Hono {
  const app = new Hono();
  app.route('/files', fileRoutes);
  return app;
}

beforeAll(async () => {
  dataRoot = await mkdtemp(join(tmpdir(), 'webnote-path-guard-'));
  process.env.DATA_ROOT = dataRoot;
  libraryRoot = getLibraryRoot('notes');
  await mkdir(join(libraryRoot, 'notes', '2026'), { recursive: true });
  await mkdir(join(libraryRoot, 'a'), { recursive: true });
  await writeFile(join(libraryRoot, 'notes', '2026', 'a.md'), '# a');
  await writeFile(join(libraryRoot, 'safe.md'), '# safe');
  await writeFile(join(libraryRoot, 'a', 'b.md'), '# nested');
  await writeFile(join(libraryRoot, 'a_b.md'), '# flattened');
  await writeFile(join(dataRoot, 'outside.md'), '# outside');
});

afterAll(async () => {
  await rm(dataRoot, { recursive: true, force: true });
});

describe('getAbsolutePath 边界校验', () => {
  it('正常多段相对路径仍指向库内', () => {
    const abs = getAbsolutePath(libraryRoot, 'notes/2026/a.md');
    expect(abs).toBe(join(libraryRoot, 'notes', '2026', 'a.md'));
    expect(isPathInLibrary(libraryRoot, abs)).toBe(true);
  });

  it('允许 resolve 后仍在库内的 .. 段', () => {
    const abs = getAbsolutePath(libraryRoot, 'notes/../safe.md');
    expect(abs).toBe(join(libraryRoot, 'safe.md'));
  });

  it.each([
    '../../etc/passwd',
    'a/../../../x',
    '/etc/passwd',
    '..\\..\\etc\\passwd',
    'a\\..\\..\\..\\x',
    '\\etc\\passwd',
  ])('拒绝逃逸或绝对路径：%s', (input) => {
    expect(() => getAbsolutePath(libraryRoot, input)).toThrow(PathTraversalError);
  });
});

describe('库内判定与符号链接逃逸', () => {
  it('isPathInLibrary 区分库内/库外', () => {
    expect(isPathInLibrary(libraryRoot, join(libraryRoot, 'safe.md'))).toBe(true);
    expect(isPathInLibrary(libraryRoot, join(dataRoot, 'outside.md'))).toBe(false);
  });

  it('validateSymlink 对库外目标抛错', () => {
    expect(() => validateSymlink(libraryRoot, 'link', join(dataRoot, 'outside.md'))).toThrow(
      SymlinkEscapeError
    );
  });

  it('getAbsolutePath 拦截指向库外的文件符号链接', async () => {
    const link = join(libraryRoot, 'escape-link.md');
    await symlink(join(dataRoot, 'outside.md'), link);
    expect(() => getAbsolutePath(libraryRoot, 'escape-link.md')).toThrow(SymlinkEscapeError);
  });

  it('getAbsolutePath 拦截符号链接目录 + 尚不存在的文件名', async () => {
    const link = join(libraryRoot, 'outside-dir');
    await symlink(dataRoot, link);
    expect(() => getAbsolutePath(libraryRoot, 'outside-dir/new.txt')).toThrow(SymlinkEscapeError);
  });
});

describe('JSON body 路径字段校验', () => {
  beforeAll(() => {
    vi.mocked(checkLibraryAccess).mockResolvedValue({
      library: { id: 'lib1', path: libraryRoot },
    } as never);
  });

  it('创建文件的 path 拒绝 .. 段', async () => {
    const res = await app().request('/files/lib1/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: '../../etc/passwd', content: 'x' }),
    });
    expect(res.status).toBe(400);
  });

  it('移动的 targetPath 拒绝反斜杠 .. 变体', async () => {
    const res = await app().request('/files/lib1/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        moves: [{ sourcePath: 'safe.md', targetPath: '..\\..\\etc\\passwd' }],
      }),
    });
    expect(res.status).toBe(400);
  });
});

describe('回收站路径拼接', () => {
  beforeAll(() => {
    vi.mocked(checkLibraryAccess).mockResolvedValue({
      library: { id: 'lib1', path: libraryRoot },
    } as never);
  });

  it('DB 中的路径只有一层 .webnote/trash 前缀且相对库根', async () => {
    capturedTrashPaths.length = 0;
    const res = await app().request('/files/lib1/safe.md', { method: 'DELETE' });
    expect(res.status).toBe(200);
    expect(capturedTrashPaths).toHaveLength(1);

    const stored = capturedTrashPaths[0]!;
    expect(stored).toMatch(/^\.webnote\/trash\//);
    expect(stored).not.toContain('.webnote/trash/.webnote/trash');
    expect(stored.startsWith('/')).toBe(false);
    expect(stored.startsWith('..')).toBe(false);

    // 与真实落盘位置一致：getRelativePath(库根, 回收站绝对路径)
    const absoluteTrash = join(libraryRoot, '.webnote', 'trash', stored.split('/').at(-1)!);
    expect(getRelativePath(libraryRoot, absoluteTrash)).toBe(stored);
  });

  it('扁平化后同名的文件不会被覆盖', async () => {
    capturedTrashPaths.length = 0;
    for (const path of ['a/b.md', 'a_b.md']) {
      const res = await app().request(`/files/lib1/${path}`, { method: 'DELETE' });
      expect(res.status).toBe(200);
    }
    expect(capturedTrashPaths).toHaveLength(2);
    expect(capturedTrashPaths[0]).not.toBe(capturedTrashPaths[1]);
  });
});
