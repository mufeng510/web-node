import { z } from 'zod';

/** 对齐 src/backend/modules/mcp/routes.ts `POST /tokens` 的运行时校验，逐字搬迁，不改语义。 */
export const createMcpTokenSchema = z.object({
  name: z.string().min(1).max(100),
  libraryId: z.string().min(1),
  permissions: z.object({
    read: z.boolean().default(true),
    write: z.boolean().default(false),
    git: z.boolean().default(false),
  }),
  expiresAt: z.string().datetime().optional(),
});
