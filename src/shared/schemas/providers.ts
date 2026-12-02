import { z } from 'zod';

/** 对齐 src/backend/modules/ai/providers/routes.ts POST `/` 的运行时校验，逐字搬迁，不改语义。 */
export const createProviderSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(['openai', 'ollama', 'lm-studio', 'custom']),
  baseUrl: z.string().url(),
  apiKey: z.string().optional(),
  chatModel: z.string().min(1),
  embedModel: z.string().optional(),
  rerankModel: z.string().optional(),
  customHeaders: z.record(z.string()).optional(),
  isDefault: z.boolean().default(false),
});
