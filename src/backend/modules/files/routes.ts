import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { zValidator } from '@hono/zod-validator';
import { and, eq, like, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { getDb } from '../../db/index.js';
import { files } from '../../db/schema/files.js';
import { auditLog } from '../../middleware/audit.js';
import { authMiddleware } from '../../middleware/auth.middleware.js';
import type { Env } from '../../middleware/env.js';
import {
  AuthorizationError,
  ConcurrencyError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { createId } from '../../utils/id.js';
import { getAbsolutePath, getLibraryRoot } from '../../utils/path.js';
import { checkLibraryAccess } from '../libraries/access.js';
import { readLibraryConfig } from '../libraries/config.js';
import { getTrashRelativePath, rewriteChildPath } from './trash.js';

const fileRoutes = new Hono<Env>();

/** Keep descendant rows pointing at the new location after moving a folder. */
async function updateChildPaths(
  db: ReturnType<typeof getDb>,
  libraryId: string,
  oldPrefix: string,
  newPrefix: string
) {
  const children = await db
    .select({ id: files.id, path: files.path })
    .from(files)
    .where(and(eq(files.libraryId, libraryId), like(files.path, `${oldPrefix}/%`)));
  for (const child of children) {
    await db
      .update(files)
      .set({ path: rewriteChildPath(child.path, oldPrefix, newPrefix), updatedAt: new Date() })
      .where(eq(files.id, child.id));
  }
}

fileRoutes.use('*', authMiddleware());

/** 库内相对路径：拒绝 .. 段、绝对路径和反斜杠变体（Hono 会解码 %2F） */
const safeRelativePath = z
  .string()
  .min(1)
  .refine((value) => !value.split(/[\\/]/).includes('..'), 'Path must not contain ".." segments')
  .refine((value) => !/^(\/|[A-Za-z]:[\\/]|\\\\)/.test(value), 'Path must be relative');

/** 文件名/目录名：不允许路径分隔符或 .. */
const safeFileName = z
  .string()
  .min(1)
  .max(255)
  .refine((value) => value !== '.' && value !== '..' && !/[\\/]/.test(value), 'Invalid file name');

fileRoutes.get('/:libraryId/tree', async (c) => {
  const userId = c.get('userId');
  const libraryId = c.req.param('libraryId');
  const showHidden = c.req.query('hidden') === 'true';
  const showObsidian = c.req.query('obsidian') === 'true';
  const showGit = c.req.query('git') === 'true';
  const maxDepth = Number.parseInt(c.req.query('depth') || '10');

  const { library } = await checkLibraryAccess(userId, libraryId);
  const config = await readLibraryConfig(library.path);

  const { scanLibraryTree } = await import('../libraries/scanner.js');
  const tree = await scanLibraryTree(library.path, {
    showHidden: showHidden || config?.visibility?.showHiddenFiles,
    showObsidian: showObsidian || config?.visibility?.showObsidianDir,
    showGit: showGit || config?.visibility?.showGitDir,
    maxDepth,
  });

  return c.json({ success: true, data: { tree } });
});

fileRoutes.get('/:libraryId/:filePath{.+$}', async (c) => {
  const userId = c.get('userId');
  const libraryId = c.req.param('libraryId');
  const filePath = c.req.param('filePath') || '';

  const { library } = await checkLibraryAccess(userId, libraryId);
  const absolutePath = getAbsolutePath(library.path, filePath);

  try {
    const content = await readFile(absolutePath, 'utf-8');
    const stats = await stat(absolutePath);

    return c.json({
      success: true,
      data: {
        path: filePath,
        content,
        size: stats.size,
        mtime: stats.mtime,
        isDir: stats.isDirectory(),
        mimeType: getMimeType(filePath),
      },
    });
  } catch (_error) {
    throw new NotFoundError('File', filePath);
  }
});

fileRoutes.post(
  '/:libraryId/',
  zValidator(
    'json',
    z.object({
      path: safeRelativePath,
      content: z.string().optional(),
      isDir: z.boolean().default(false),
    })
  ),
  async (c) => {
    const userId = c.get('userId');
    const libraryId = c.req.param('libraryId');
    const { path, content = '', isDir } = c.req.valid('json');

    const { library } = await checkLibraryAccess(userId, libraryId, 'member');
    const config = await readLibraryConfig(library.path);
    if (config?.readOnly) throw new AuthorizationError('Library is read-only');

    const absolutePath = getAbsolutePath(library.path, path);
    const parentDir = dirname(absolutePath);

    await mkdir(parentDir, { recursive: true });

    if (isDir) {
      await mkdir(absolutePath, { recursive: true });
    } else {
      await writeFile(absolutePath, content, 'utf-8');
    }

    const stats = await stat(absolutePath);
    const db = getDb();
    const fileId = createId();
    await db.insert(files).values({
      id: fileId,
      libraryId,
      path,
      name: path.split('/').pop() || '',
      isDir,
      size: stats.size,
      mimeType: isDir ? undefined : getMimeType(path),
      mtime: stats.mtime,
    });

    auditLog({
      userId,
      libraryId,
      action: 'file.create',
      resourceType: 'file',
      resourceId: fileId,
      metadata: { path, isDir },
    });

    return c.json({ success: true, data: { id: fileId, path } }, 201);
  }
);

fileRoutes.patch(
  '/:libraryId/:filePath{.+$}',
  zValidator(
    'json',
    z.object({
      content: z.string().optional(),
      frontmatter: z.record(z.unknown()).optional(),
      expectedHash: z.string().optional(),
      expectedVersion: z.number().int().nonnegative().optional(),
    })
  ),
  async (c) => {
    const userId = c.get('userId');
    const libraryId = c.req.param('libraryId');
    const filePath = c.req.param('filePath') || '';
    const { content, expectedHash, expectedVersion } = c.req.valid('json');

    const { library } = await checkLibraryAccess(userId, libraryId, 'member');
    const config = await readLibraryConfig(library.path);
    if (config?.readOnly) throw new AuthorizationError('Library is read-only');

    const absolutePath = getAbsolutePath(library.path, filePath);
    const db = getDb();

    const existing = await db.query.files.findFirst({
      where: and(eq(files.libraryId, libraryId), eq(files.path, filePath)),
    });
    if (!existing) throw new NotFoundError('File', filePath);

    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      throw new ConcurrencyError(expectedVersion, existing.version);
    }

    if (expectedHash) {
      const crypto = await import('node:crypto');
      const currentHash = crypto
        .createHash('sha256')
        .update(await readFile(absolutePath, 'utf-8'))
        .digest('hex');
      if (currentHash !== expectedHash) {
        throw new ConcurrencyError(0, 0);
      }
    }

    if (content !== undefined) {
      // A shared `.tmp` name makes concurrent saves clobber each other.
      const tempPath = `${absolutePath}.${createId()}.tmp`;
      await writeFile(tempPath, content, 'utf-8');
      await rename(tempPath, absolutePath);
    }

    const stats = await stat(absolutePath);
    // Carry the expected version into the write condition: a concurrent save
    // that slipped past the earlier check must not be reported as success.
    const updated = await db
      .update(files)
      .set({ size: stats.size, mtime: stats.mtime, version: sql`${files.version} + 1` })
      .where(
        expectedVersion === undefined
          ? eq(files.id, existing.id)
          : and(eq(files.id, existing.id), eq(files.version, expectedVersion))
      )
      .returning({ id: files.id });
    if (expectedVersion !== undefined && updated.length === 0) {
      throw new ConcurrencyError(expectedVersion, existing.version + 1);
    }

    auditLog({
      userId,
      libraryId,
      action: 'file.update',
      resourceType: 'file',
      resourceId: existing.id,
      metadata: { path: filePath },
    });

    return c.json({ success: true, data: { version: existing.version + 1 } });
  }
);

fileRoutes.post(
  '/:libraryId/move',
  zValidator(
    'json',
    z.object({
      moves: z
        .array(
          z.object({
            sourcePath: safeRelativePath,
            targetPath: safeRelativePath,
          })
        )
        .min(1)
        .max(100),
    })
  ),
  async (c) => {
    const userId = c.get('userId');
    const libraryId = c.req.param('libraryId');
    const { moves } = c.req.valid('json');

    const { library } = await checkLibraryAccess(userId, libraryId, 'member');
    const config = await readLibraryConfig(library.path);
    if (config?.readOnly) throw new AuthorizationError('Library is read-only');

    const db = getDb();
    const results: any[] = [];

    for (const { sourcePath, targetPath } of moves) {
      try {
        const sourceAbs = getAbsolutePath(library.path, sourcePath);
        const targetAbs = getAbsolutePath(library.path, targetPath);

        if (existsSync(targetAbs)) {
          throw new ValidationError(`Target already exists: ${targetPath}`);
        }
        await mkdir(dirname(targetAbs), { recursive: true });
        await rename(sourceAbs, targetAbs);

        await db
          .update(files)
          .set({ path: targetPath, name: targetPath.split('/').pop() || '', updatedAt: new Date() })
          .where(and(eq(files.libraryId, libraryId), eq(files.path, sourcePath)));
        await updateChildPaths(db, libraryId, sourcePath, targetPath);

        results.push({ sourcePath, targetPath, success: true });
      } catch (error) {
        results.push({
          sourcePath,
          targetPath,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    auditLog({
      userId,
      libraryId,
      action: 'file.move',
      resourceType: 'file',
      metadata: { moves: results },
    });

    return c.json({
      success: results.every((result: { success: boolean }) => result.success),
      data: { results },
    });
  }
);

fileRoutes.post(
  '/:libraryId/rename',
  zValidator(
    'json',
    z.object({
      renames: z
        .array(
          z.object({
            path: safeRelativePath,
            newName: safeFileName,
          })
        )
        .min(1)
        .max(100),
    })
  ),
  async (c) => {
    const userId = c.get('userId');
    const libraryId = c.req.param('libraryId');
    const { renames } = c.req.valid('json');

    const { library } = await checkLibraryAccess(userId, libraryId, 'member');
    const config = await readLibraryConfig(library.path);
    if (config?.readOnly) throw new AuthorizationError('Library is read-only');

    const db = getDb();
    const results: any[] = [];

    for (const { path, newName } of renames) {
      try {
        const dir = dirname(path);
        const newPath = dir === '.' ? newName : join(dir, newName);
        const sourceAbs = getAbsolutePath(library.path, path);
        const targetAbs = getAbsolutePath(library.path, newPath);

        if (existsSync(targetAbs)) {
          throw new ValidationError(`Target already exists: ${newPath}`);
        }
        await rename(sourceAbs, targetAbs);

        await db
          .update(files)
          .set({ path: newPath, name: newName, updatedAt: new Date() })
          .where(and(eq(files.libraryId, libraryId), eq(files.path, path)));
        await updateChildPaths(db, libraryId, path, newPath);

        results.push({ path, newPath, success: true });
      } catch (error) {
        results.push({
          path,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    auditLog({
      userId,
      libraryId,
      action: 'file.rename',
      resourceType: 'file',
      metadata: { renames: results },
    });

    return c.json({
      success: results.every((result: { success: boolean }) => result.success),
      data: { results },
    });
  }
);

fileRoutes.delete('/:libraryId/:filePath{.+$}', async (c) => {
  const userId = c.get('userId');
  const libraryId = c.req.param('libraryId');
  const filePath = c.req.param('filePath') || '';

  const { library } = await checkLibraryAccess(userId, libraryId, 'member');
  const config = await readLibraryConfig(library.path);
  if (config?.readOnly) throw new AuthorizationError('Library is read-only');

  // 以磁盘为准之后，没有 files 行的系统目录也会被当成可删目标；
  // .webnote 存着回收站/配置/索引，永远不是用户内容。
  if (filePath.split('/')[0] === '.webnote') {
    throw new ValidationError('Cannot delete the library system directory');
  }

  const absolutePath = getAbsolutePath(library.path, filePath);
  // 父目录通常只有磁盘上的文件、没有 files 行（编辑器保存时只建目录），
  // 所以以磁盘为准判断目标是否存在，数据库行不再是删除的前置条件。
  try {
    await stat(absolutePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new NotFoundError('File', filePath);
    }
    throw error;
  }

  const libraryRoot = getLibraryRoot(library.path);
  const trashDir = join(libraryRoot, '.webnote', 'trash');
  // createId() 带时间戳 + 实例号 + 递增计数，保证同毫秒/同名文件不互相覆盖
  const trashRelativePath = getTrashRelativePath(filePath);
  const trashPath = join(libraryRoot, ...trashRelativePath.split('/'));
  await mkdir(trashDir, { recursive: true });
  try {
    await rename(absolutePath, trashPath);
  } catch (error) {
    // 目标在 stat 之后被并发删除：按不存在处理而不是 500。
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new NotFoundError('File', filePath);
    }
    throw error;
  }

  const db = getDb();
  const existing = await db.query.files.findFirst({
    where: and(eq(files.libraryId, libraryId), eq(files.path, filePath)),
  });
  if (existing) {
    await db
      .update(files)
      .set({ path: trashRelativePath, updatedAt: new Date() })
      .where(eq(files.id, existing.id));
  }
  // 文件夹自身的行可能不存在，但其子文件的行仍指向旧前缀，必须一起搬走。
  await updateChildPaths(db, libraryId, filePath, trashRelativePath);

  auditLog({
    userId,
    libraryId,
    action: 'file.delete',
    resourceType: 'file',
    resourceId: existing?.id,
    metadata: { path: filePath, trashPath },
  });

  return c.json({ success: true });
});

fileRoutes.post('/:libraryId/upload', async (c) => {
  const userId = c.get('userId');
  const libraryId = c.req.param('libraryId');
  const body = await c.req.parseBody();
  const file = body.file as File;
  const targetDirInput = (body.targetDir as string) || 'attachments';
  const _overwrite = body.overwrite === 'true';

  if (!file) throw new ValidationError('No file provided');

  const parsedTargetDir = safeRelativePath.safeParse(targetDirInput);
  if (!parsedTargetDir.success) throw new ValidationError('Invalid targetDir');
  const targetDir = parsedTargetDir.data;

  const { library } = await checkLibraryAccess(userId, libraryId, 'member');
  const config = await readLibraryConfig(library.path);
  if (config?.readOnly) throw new AuthorizationError('Library is read-only');

  const targetAbs = getAbsolutePath(library.path, targetDir);
  await mkdir(targetAbs, { recursive: true });

  const fileName = file.name;
  if (!safeFileName.safeParse(fileName).success) throw new ValidationError('Invalid file name');
  const destPath = join(targetAbs, fileName);
  const relativeDest = join(targetDir, fileName);

  const arrayBuffer = await file.arrayBuffer();
  await writeFile(destPath, Buffer.from(arrayBuffer));

  const stats = await stat(destPath);
  const db = getDb();
  const fileId = createId();
  await db.insert(files).values({
    id: fileId,
    libraryId,
    path: relativeDest,
    name: fileName,
    isDir: false,
    size: stats.size,
    mimeType: file.type || getMimeType(fileName),
    mtime: stats.mtime,
  });

  auditLog({
    userId,
    libraryId,
    action: 'file.upload',
    resourceType: 'file',
    resourceId: fileId,
    metadata: { path: relativeDest, size: stats.size },
  });

  return c.json({ success: true, data: { id: fileId, path: relativeDest } });
});

function getMimeType(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase();
  const mimeTypes: Record<string, string> = {
    md: 'text/markdown',
    markdown: 'text/markdown',
    txt: 'text/plain',
    json: 'application/json',
    yaml: 'application/yaml',
    yml: 'application/yaml',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    pdf: 'application/pdf',
    zip: 'application/zip',
  };
  return mimeTypes[ext || ''] || 'application/octet-stream';
}

export default fileRoutes;
