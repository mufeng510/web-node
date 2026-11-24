import type { z } from 'zod';
import type {
  changePasswordSchema,
  loginSchema,
  meDtoSchema,
  sessionPayloadSchema,
  setupSchema,
  setupStatusSchema,
  userDtoSchema,
} from '../schemas/auth';

export type LoginInput = z.infer<typeof loginSchema>;
export type SetupInput = z.infer<typeof setupSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UserDto = z.infer<typeof userDtoSchema>;
export type MePayload = z.infer<typeof meDtoSchema>;
export type SessionPayload = z.infer<typeof sessionPayloadSchema>;
export type SetupStatus = z.infer<typeof setupStatusSchema>;
