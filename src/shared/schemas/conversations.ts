import { z } from 'zod';

/** 对齐 `/ai/chat` 与 `/ai/conversations` 的 conversation schema，逐字搬迁，不改语义。 */
export const createConversationSchema = z.object({
  libraryId: z.string().min(1),
  title: z.string().max(255).optional(),
  initialMessage: z.string().optional(),
  currentNoteId: z.string().optional(),
});

export const updateConversationSchema = z.object({
  title: z.string().max(255).optional(),
  currentNoteId: z.string().optional(),
});
