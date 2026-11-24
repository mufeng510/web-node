import { copyFile, mkdir, unlink } from 'node:fs/promises';
import { zValidator } from '@hono/zod-validator';
import { desc, eq, lt } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { getEnv } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import { dbBackups } from '../../db/schema/settings.js';
import { authMiddleware } from '../../middleware/auth.middleware.js';
import type { Env } from '../../middleware/env.js';
import { NotFoundError } from '../../utils/errors.js';
import { createId } from '../../utils/id.js';

const backupRoutes = new Hono<Env>();

backupRoutes.use('*', authMiddleware(['admin']));

backupRoutes.get(
  '/',
  zValidator(
    'query',
    z.object({
      limit: z.coerce.number().int().positive().max(100).default(20),
      cursor: z.string().optional(),
    })
  ),
  async (c) => {
    const { limit, cursor } = c.req.valid('query');
    const db = getDb();

    const results = await db
      .select()
      .from(dbBackups)
      .where(cursor ? lt(dbBackups.createdAt, new Date(cursor)) : undefined)
      .orderBy(desc(dbBackups.createdAt))
      .limit(limit + 1)
      .execute();
    const hasMore = results.length > limit;
    const items = hasMore ? results.slice(0, limit) : results;
    const nextCursor = hasMore ? items[items.length - 1]?.createdAt.toISOString() : undefined;

    return c.json({ success: true, data: { items, nextCursor, hasMore } });
  }
);

backupRoutes.post('/', async (c) => {
  const db = getDb();
  const env = getEnv();

  const backupId = createId();
  const sourcePath = env.DATABASE_URL.replace('file:', '');
  const backupDir = `${env.APP_DATA_ROOT}/backups`;
  const backupPath = `${backupDir}/webnote_${new Date().toISOString().replace(/[:.]/g, '-')}_${backupId}.db`;

  // A plain copy of a WAL-mode database can miss the latest transactions.
  // Checkpoint first so the copied main file is self-contained.
  db.$client.exec('PRAGMA wal_checkpoint(TRUNCATE);');

  await mkdir(backupDir, { recursive: true });
  await copyFile(sourcePath, backupPath);

  const { stat } = await import('node:fs/promises');
  const stats = await stat(backupPath);

  await db.insert(dbBackups).values({
    id: backupId,
    path: backupPath,
    size: stats.size,
    status: 'completed',
  });

  // Honour DB_BACKUP_RETENTION_COUNT instead of letting backups grow forever.
  const historical = await db
    .select({ id: dbBackups.id, path: dbBackups.path })
    .from(dbBackups)
    .orderBy(desc(dbBackups.createdAt))
    .all();
  for (const old of historical.slice(env.DB_BACKUP_RETENTION_COUNT)) {
    await unlink(old.path).catch(() => undefined);
    await db.delete(dbBackups).where(eq(dbBackups.id, old.id));
  }

  return c.json({ success: true, data: { id: backupId, path: backupPath, size: stats.size } });
});

backupRoutes.get('/:id', async (c) => {
  const backupId = c.req.param('id');
  const db = getDb();

  const backup = await db.query.dbBackups.findFirst({ where: eq(dbBackups.id, backupId) });
  if (!backup) throw new NotFoundError('Backup', backupId);

  return c.json({ success: true, data: backup });
});

export default backupRoutes;
