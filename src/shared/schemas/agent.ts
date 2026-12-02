import { z } from 'zod';

const permissionLevel = z.enum(['allow', 'ask', 'deny']);

/**
 * 对齐 src/backend/modules/ai/agent/routes.ts `agentRoutes.post('/tasks')` 的运行时校验，逐字搬迁。
 * 注意：handler 当前接受 `permissions` 但丢弃（不强制），这里只对齐 wire 输入，不改行为。
 */
export const createAgentTaskSchema = z.object({
  conversationId: z.string().min(1),
  goal: z.string().min(1).max(5000),
  libraryId: z.string().min(1),
  providerId: z.string().min(1).optional(),
  model: z.string().optional(),
  parameters: z
    .object({
      temperature: z.number().min(0).max(2).optional(),
      topP: z.number().min(0).max(1).optional(),
      maxTokens: z.number().int().positive().optional(),
    })
    .optional(),
  permissions: z
    .object({
      read: permissionLevel.default('allow'),
      search: permissionLevel.default('allow'),
      create: permissionLevel.default('ask'),
      edit: permissionLevel.default('ask'),
      delete: permissionLevel.default('ask'),
      gitCommit: permissionLevel.default('ask'),
      gitPush: permissionLevel.default('ask'),
      gitPull: permissionLevel.default('ask'),
    })
    .optional(),
});
