import { z } from 'zod';

/**
 * 请求 schema 与 src/backend/modules/auth/routes.ts 的运行时校验逐字对齐。
 * 不要改用 src/backend/utils/validation.ts 里的旧版本：那份的 confirmPassword
 * 是必填，而真实路由允许省略（省略时不校验），改动会收紧 API 行为。
 */

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
});

export const setupSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(8).max(128),
    confirmPassword: z.string(),
    baseUrl: z.string().url().optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
    // UI 本地已做二次确认；字段传来时仍校验，但允许 API 客户端省略。
    confirmPassword: z.string().optional(),
  })
  .refine(
    (data) => data.confirmPassword === undefined || data.newPassword === data.confirmPassword,
    {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    }
  );

// ---- 响应 schema：wire 上的真实形状 ----

/** login / setup 响应里的 user 只带身份字段。 */
export const userDtoSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.enum(['admin', 'user']),
});

/** GET /me 返回扁平 user（多一个 createdAt），旧客户端可能嵌套一层 user。 */
export const meDtoSchema = userDtoSchema.extend({
  createdAt: z.string(),
  user: userDtoSchema.optional(),
});

export const sessionPayloadSchema = z.object({
  user: userDtoSchema,
  expiresAt: z.string(),
});

export const setupStatusSchema = z.object({
  needsSetup: z.boolean(),
});
