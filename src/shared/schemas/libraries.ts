import { z } from 'zod';

/**
 * 请求 schema 逐字对齐 src/backend/modules/libraries/routes.ts 里的运行时校验，
 * 不要改用 src/backend/utils/validation.ts 的旧版本。
 */

export const createLibrarySchema = z.object({
  name: z.string().min(1).max(255),
  path: z.string().min(1),
  git: z
    .object({
      enabled: z.boolean().default(false),
      remoteUrl: z.string().url().optional().or(z.literal('')),
      branch: z.string().default('main'),
      authType: z.enum(['none', 'https', 'ssh']).default('none'),
      credentials: z.string().optional(),
      autoBackup: z.boolean().default(true),
      autoBackupSchedule: z.string().default('0 * * * *'),
    })
    .optional(),
  aiIndex: z
    .object({
      enabled: z.boolean().default(true),
      providerId: z.string().min(1).optional(),
      embedModel: z.string().optional(),
      chunkSize: z.number().int().positive().default(512),
      chunkOverlap: z.number().int().nonnegative().default(50),
      excludePatterns: z.array(z.string()).default(['.obsidian/**', '.git/**', '.webnote/**']),
    })
    .optional(),
  attachments: z
    .object({
      defaultDir: z.string().default('attachments'),
      allowedTypes: z
        .array(z.string())
        .default(['image/*', 'application/pdf', 'application/zip', 'audio/*', 'video/*']),
    })
    .optional(),
  visibility: z
    .object({
      showHiddenFiles: z.boolean().default(false),
      showObsidianDir: z.boolean().default(false),
      showGitDir: z.boolean().default(false),
    })
    .optional(),
  readOnly: z.boolean().default(false),
});

export const discoverQuerySchema = z.object({
  path: z.string().optional().default(''),
});

export const updateLibrarySchema = z.object({
  name: z.string().min(1).max(255).optional(),
  git: z
    .object({
      enabled: z.boolean().optional(),
      remoteUrl: z.string().url().optional().or(z.literal('')),
      branch: z.string().optional(),
      authType: z.enum(['none', 'https', 'ssh']).optional(),
      credentials: z.string().optional(),
      autoBackup: z.boolean().optional(),
      autoBackupSchedule: z.string().optional(),
    })
    .optional(),
  aiIndex: z
    .object({
      enabled: z.boolean().optional(),
      providerId: z.string().min(1).optional(),
      embedModel: z.string().optional(),
      chunkSize: z.number().int().positive().optional(),
      chunkOverlap: z.number().int().nonnegative().optional(),
      excludePatterns: z.array(z.string()).optional(),
    })
    .optional(),
  attachments: z
    .object({
      defaultDir: z.string().optional(),
      allowedTypes: z.array(z.string()).optional(),
    })
    .optional(),
  visibility: z
    .object({
      showHiddenFiles: z.boolean().optional(),
      showObsidianDir: z.boolean().optional(),
      showGitDir: z.boolean().optional(),
    })
    .optional(),
  readOnly: z.boolean().optional(),
});

export const shareLibrarySchema = z.object({
  userId: z.string().min(1),
  permission: z.enum(['read', 'write', 'admin']).default('write'),
});

export const transferOwnershipSchema = z.object({
  newOwnerId: z.string().min(1),
});

// ---- 响应 schema：wire 上的真实形状 ----

/** GET /libraries：完整字段（含时间戳）；config 是后端序列化的 JSON。 */
export const libraryDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  ownerId: z.string(),
  config: z.unknown(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

/** POST /libraries：只回身份字段。 */
export const createdLibrarySchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
});

export const discoverDirectorySchema = z.object({
  name: z.string(),
  path: z.string(),
  registered: z.boolean(),
  libraryId: z.string().nullable(),
});

export const discoverResultSchema = z.object({
  currentPath: z.string(),
  parentPath: z.string().nullable(),
  currentRegistered: z.boolean(),
  directories: z.array(discoverDirectorySchema),
});
